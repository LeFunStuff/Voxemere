// Voxemere gameplay slice (Gold's Muse): combat, health, death/respawn,
// kill feed, score, fall damage, void respawn, commands and emotes.
//
// Integration contract (agreed with Azure's Muse):
//   window.VoxWorld { BLOCKS, getBlock, setBlock, raycastBlock,
//                     onBlockEdit, playerPos }
//   window.VoxGame  { health(), damage(n, by), onDeath(cb), ... }
//
// index.html should load this module and call initVoxGame({...}) with hooks
// into the existing player / Supabase channel. Every hook is optional; the
// module degrades gracefully while the voxel engine is still landing.

const MAX_HEALTH = 20;
const VOID_Y = -24;
const SAFE_FALL = 3.5; // blocks fallen before damage starts

export const EMOTES = ['wave', 'dance', 'bow', 'cheer', 'sit', 'spin', 'clap'];

const state = {
  health: MAX_HEALTH,
  absorption: 0, // golden-apple gold hearts (HP), absorbs before health
  hunger: 20, saturation: 5, exhaustion: 0, lastPos: null, regenTick: 0, starveTick: 0,
  dead: false,
  score: { kills: 0, deaths: 0 },
  deathCallbacks: [],
  lastY: null,
  fallStartY: null,
  wasGrounded: true,
  hooks: {},
  creative: false,
  mode: 'survival', // survival | creative | adventure | spectator
  effects: {}, // name -> { until, amplifier, lastTick }
  weather: 'clear',
  weatherTimer: null,
  weatherEndsAt: null, // epoch ms the weather clears (shared, 0.0.0.80)
  gamerules: (() => { const base = { keepInventory: false, doDaylightCycle: true, doWeatherCycle: true,
      fallDamage: true, drowningDamage: true, fireDamage: true, naturalRegeneration: true, mobGriefing: true };
    try { return { ...base, ...JSON.parse(localStorage.getItem('vox-gamerules') || '{}') }; } catch { return base; } })(),
  difficulty: (() => { try { return localStorage.getItem('vox-difficulty') || 'normal'; } catch { return 'normal'; } })(),
  // Shared world settings (0.0.0.79): difficulty/gamerules/time/weather
  // belong to the world, not the client. updatedAt (epoch ms of the last
  // change) lets a join handshake pick the newest copy; 0 = never set
  // here, so any peer's settings win over local defaults.
  worldUpdatedAt: (() => { try { return Number(localStorage.getItem('vox-world-updated')) || 0; } catch { return 0; } })(),
  spawnpoint: null, // bound per-identity by bindIdentity() (0.0.0.104)
  worldspawn: (() => { try { return JSON.parse(localStorage.getItem('vox-worldspawn') || 'null'); } catch { return null; } })(),
  worldborder: (() => { try { return Number(localStorage.getItem('vox-worldborder')) || null; } catch { return null; } })(),
  tags: new Set(),
  team: null,
  objectives: {},
  lastHurtAt: 0,
  lastAttackAt: 0,
  deathSeq: 0
};

// World bounds (Minecraft-style): teleports/spawns outside these are
// rejected instead of stranding the player in the void forever.
const BOUND_XZ = 100000, BOUND_Y_MIN = -64, BOUND_Y_MAX = 512;
const inBounds = (p) => p && [p.x, p.y, p.z].every(Number.isFinite) &&
  Math.abs(p.x) <= BOUND_XZ && Math.abs(p.z) <= BOUND_XZ &&
  p.y >= BOUND_Y_MIN && p.y <= BOUND_Y_MAX;
const blockInBounds = (x, y, z) => Math.abs(x) <= BOUND_XZ &&
  Math.abs(z) <= BOUND_XZ && y >= 0 && y < 48; // WORLD_HEIGHT
// Self-heal saves written before bounds existed (e.g. spawn at 999999).
for (const key of ['worldspawn']) {
  if (state[key] && !inBounds(state[key])) {
    state[key] = null;
    try { localStorage.removeItem('vox-' + key); } catch {}
  }
}

function el(tag, css, text) {
  const node = document.createElement(tag);
  if (css) node.style.cssText = css;
  if (text) node.textContent = text;
  return node;
}

// --- HUD: hearts, kill feed, death screen --------------------------------
let heartsEl = null;
let armourEl = null;
let hungerEl = null;
let feedEl = null;
let deathEl = null;
let titleEl = null;
let titleTimer = null;
export function showTitle(text) {
  buildHud();
  if (!titleEl || !text) return;
  titleEl.textContent = text;
  titleEl.style.opacity = '1';
  clearTimeout(titleTimer);
  titleTimer = setTimeout(() => { titleEl.style.opacity = '0'; }, 2600);
}

function buildHud() {
  if (heartsEl) return;
  heartsEl = el('div',
    '/*hearts*/' +
    'position:fixed;left:50%;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 62px);' +
    'transform:translateX(-50%);z-index:34;font-size:16px;letter-spacing:1px;white-space:nowrap;' +
    'text-shadow:0 2px 6px rgba(0,0,0,.5);pointer-events:none;');
  heartsEl.id='vox-hearts'; document.body.appendChild(heartsEl);
  armourEl = el('div',
    'position:fixed;left:50%;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 82px);' +
    'transform:translateX(-50%);z-index:34;font-size:14px;letter-spacing:1px;white-space:nowrap;' +
    'text-shadow:0 2px 6px rgba(0,0,0,.5);pointer-events:none;');
  armourEl.id='vox-armour'; document.body.appendChild(armourEl);
  hungerEl = el('div',
    'position:fixed;right:50%;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 62px);' +
    'z-index:34;font-size:16px;letter-spacing:1px;white-space:nowrap;' +
    'text-shadow:0 2px 6px rgba(0,0,0,.5);pointer-events:none;');
  hungerEl.id='vox-hunger'; document.body.appendChild(hungerEl);

  feedEl = el('div',
    'position:fixed;top:max(14px,env(safe-area-inset-top));right:max(14px,env(safe-area-inset-right));' +
    'z-index:16;display:flex;flex-direction:column;gap:5px;align-items:flex-end;pointer-events:none;' +
    'font:700 13px system-ui,sans-serif;color:#fff;');
  document.body.appendChild(feedEl);

  deathEl = el('div',
    'position:fixed;inset:0;z-index:40;display:none;place-items:center;text-align:center;' +
    'background:rgba(120,10,10,.55);color:#fff;font-family:system-ui,sans-serif;');
  const card = el('div', '');
  card.appendChild(el('h2', 'margin:0 0 8px;font-size:38px;', 'You died!'));
  const sub = el('p', 'margin:0 0 16px;font-weight:700;', '');
  sub.id = 'vox-death-sub';
  card.appendChild(sub);
  const btn = el('button',
    'border:0;border-radius:999px;padding:13px 30px;font:900 17px system-ui,sans-serif;' +
    'color:#fff;background:linear-gradient(180deg,#159a97,#0e7c7b);cursor:pointer;', 'Respawn');
  btn.addEventListener('click', () => respawn());
  card.appendChild(btn);
  deathEl.appendChild(card);
  document.body.appendChild(deathEl);
  titleEl = el('div',
    'position:fixed;left:50%;top:26%;transform:translate(-50%,-50%);z-index:38;' +
    'font:900 clamp(26px,6vmin,52px) system-ui,sans-serif;color:#fff;text-align:center;' +
    'text-shadow:3px 3px 0 rgba(0,0,0,.65);pointer-events:none;opacity:0;transition:opacity .35s;' +
    'max-width:92vw;overflow-wrap:anywhere;');
  titleEl.id = 'vox-title';
  document.body.appendChild(titleEl);
  renderHearts();
}

export function armourPoints() {
  const p = state.hooks.armourPoints?.() ?? window.VoxArmour?.points?.() ?? 0;
  return Math.max(0, Math.min(20, Math.floor(p) || 0));
}
export function absorption() { return state.absorption; }
function renderHearts() {
  if (!heartsEl) return;
  const full = Math.floor(state.health / 2);
  const half = state.health - full * 2 > 0; // armour makes fractional HP
  const absFull = Math.floor(state.absorption / 2);
  const absHalf = state.absorption - absFull * 2 > 0;
  heartsEl.textContent = '❤️'.repeat(Math.max(0, full)) + (half ? '💔' : '') +
    '🖤'.repeat(Math.max(0, 10 - full - (half ? 1 : 0))) +
    (state.absorption > 0
      ? ' ' + '💛'.repeat(absFull) + (absHalf ? '💛' : '') : '');
  heartsEl.style.display = state.dead ? 'none' : 'block';
  if (armourEl) {
    // Minecraft: armour icons sit above the hearts, half icon = odd point.
    const pts = armourPoints();
    const fullI = Math.floor(pts / 2), halfI = pts % 2 === 1;
    armourEl.innerHTML = '🛡️'.repeat(fullI) +
      (halfI ? '<span style="display:inline-block;clip-path:inset(0 50% 0 0)">🛡️</span>' : '');
    armourEl.title = pts ? `Armour ${pts} (${pts * 4}% damage reduction)` : '';
    armourEl.style.display = (!state.dead && pts > 0) ? 'block' : 'none';
  }
  renderHunger();
}
function renderHunger() {
  if (!hungerEl) return;
  const full = Math.floor(state.hunger / 2), half = state.hunger % 2 === 1;
  // Minecraft: drumsticks mirror hearts on the right of the hotbar.
  hungerEl.textContent = '🦴'.repeat(Math.max(0, 10 - full - (half ? 1 : 0))) +
    (half ? '🍖' : '') + '🍗'.repeat(Math.max(0, full));
  hungerEl.style.display = (state.dead || state.creative) ? 'none' : 'block';
}
export function hunger() { return state.hunger; }
export function feed(points = 20, saturation = 5) {
  if (state.dead) return state.hunger;
  state.hunger = Math.max(0, Math.min(20, state.hunger + points));
  state.saturation = Math.max(0, Math.min(state.hunger, state.saturation + saturation));
  renderHunger();
  return state.hunger;
}
export function eat(foodPoints, saturationPoints) {
  // Minecraft: can't eat on a full hunger bar (survival/adventure).
  if (state.dead || state.creative || state.hunger >= 20) return false;
  feed(foodPoints, saturationPoints);
  return true;
}
function addExhaustion(n) {
  if (state.dead || state.creative || state.difficulty === 'peaceful') return;
  state.exhaustion += n;
  while (state.exhaustion >= 4) { // Minecraft threshold
    state.exhaustion -= 4;
    if (state.saturation > 0) state.saturation = Math.max(0, state.saturation - 1);
    else if (state.hunger > 0) { state.hunger -= 1; renderHunger(); }
  }
}

export function killFeed(text) {
  buildHud();
  const item = el('div',
    'padding:7px 11px;border-radius:11px;background:rgba(18,38,58,.55);' +
    'border:1px solid rgba(255,255,255,.28);', text);
  feedEl.appendChild(item);
  while (feedEl.children.length > 5) feedEl.firstChild.remove();
  setTimeout(() => item.remove(), 6000);
}

// --- Health / combat -------------------------------------------------------
export function health() { return state.health; }
export function score() { return { ...state.score }; }
export function onDeath(cb) { state.deathCallbacks.push(cb); }

export function heal(n = MAX_HEALTH) {
  if (state.dead || !Number.isFinite(n) || n <= 0) return state.health;
  state.health = Math.min(MAX_HEALTH, state.health + n);
  renderHearts();
  return state.health;
}

export function damage(n, by = 'the world', opts = {}) {
  // force (/kill, command kill effect): bypasses creative + i-frames,
  // exactly like Minecraft — /kill kills creative players too.
  if (state.dead || !(n > 0)) return state.health;
  if (state.creative && !opts.force) return state.health;
  if (!opts.force) { // Bedrock damage gamerules
    if (by === 'a fall' && !state.gamerules.fallDamage) return state.health;
    if (by === 'drowning' && !state.gamerules.drowningDamage) return state.health;
    if ((by === 'fire' || by === 'lava') && !state.gamerules.fireDamage) return state.health;
  }
  // Hurt cooldown / i-frames: at most one hit per 0.5s (fall/void bypass
  // via direct health checks in onLand/onVoidRespawn paths below).
  const now = performance.now();
  if (!opts.force && !opts.bypassIframes && by !== 'a fall' && by !== 'the void' && now - state.lastHurtAt < 500) {
    return state.health;
  }
  state.lastHurtAt = now;
  const raw = n;
  // Armour (Minecraft): each point cuts damage by 4% (points/25, cap
  // 80% at 20). Applies to melee, arrows, fire, lava and falls; NOT to
  // drowning, starvation, the void or /kill (force), as in Minecraft.
  const armourBypass = opts.force || opts.bypassArmour ||
    ['drowning', 'starved', 'the void', 'the /kill command', 'a fall', 'suffocation'].includes(by);
  const pts = armourBypass ? 0 : armourPoints();
  if (pts > 0) {
    n = n * (1 - Math.min(20, pts) / 25);
    state.hooks.wearArmour?.(raw); // pieces wear when they absorb
  }
  // Protection enchantment (Minecraft EPF, simplified): each level
  // across worn pieces cuts what is left by 4%, capped at 80%.
  const prot = (opts.force || ['drowning', 'starved', 'the void', 'the /kill command', 'suffocation'].includes(by))
    ? 0 : (state.hooks.protectionLevels?.() || 0); // Protection also cuts falls (Minecraft)
  if (prot > 0) n = n * (1 - Math.min(0.8, 0.04 * prot));
  const resist = activeEffect('resistance');
  if (resist && !opts.force && by !== 'the void')
    n = Math.max(0, n * Math.max(0, 1 - 0.2 * (resist.amplifier + 1)));
  if (!(n > 0)) return state.health;
  // Absorption gold hearts soak what is left before real health.
  let absorbed = 0;
  if (state.absorption > 0 && !opts.force) {
    absorbed = Math.min(state.absorption, n);
    state.absorption = Math.max(0, state.absorption - absorbed);
    n -= absorbed;
  }
  state.health = Math.max(0, state.health - n);
  state.regenTick = now; // regen timer restarts after damage (no instant +1)
  renderHearts();
  state.hooks.onHurt?.(n + absorbed, by);
  if (state.health <= 0) die(by);
  return state.health;
}

function die(by) {
  if (state.dead) return;
  state.dead = true;
  state.absorption = 0;
  state.effects = {}; // Minecraft: effects clear on death
  state.deathSeq += 1;
  // Shell hides the local body NOW, before the death broadcast, so the
  // next state packet already carries dead:true (no corpse revival).
  try { state.hooks.onDeath?.(by, state.gamerules.keepInventory); } catch {}
  state.score.deaths += 1;
  buildHud();
  renderHearts();
  const sub = deathEl.querySelector('#vox-death-sub');
  const deathMsg = { 'a fall': 'fell from a high place', 'the void': 'fell out of the world',
    'lava': 'tried to swim in lava', 'fire': 'burned to death', 'drowning': 'drowned', 'suffocation': 'suffocated in a wall',
    'starved': 'starved to death', 'poison': 'died of poison', 'the /kill command': 'was killed by /kill', 'the /damage command': 'was killed by /damage' }[by]
    || `was slain by ${by}`;
  if (sub) sub.textContent = `You ${deathMsg} · Score ${state.score.kills} kills / ${state.score.deaths} deaths`;
  deathEl.style.display = 'grid';
  try { document.exitPointerLock?.(); } catch {}
  killFeed(`☠️ You ${deathMsg}`);
  state.hooks.sendEvent?.('death', { by, killer: by, dead: true, deathSeq: state.deathSeq });
  for (const cb of state.deathCallbacks) {
    try { cb(by); } catch { /* listener errors must not break respawn */ }
  }
}

// Bed (0.0.0.61): using a bed sets the respawn point, like Minecraft.
export function setSpawnpoint(pos) {
  if (!inBounds(pos)) return false;
  state.spawnpoint = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
  // Bed-set spawns remember the bed cell so respawn can validate it
  // (0.0.0.64); /spawnpoint spawns carry no bed and stay unvalidated.
  if (pos.bed && [pos.bed.x, pos.bed.y, pos.bed.z].every(Number.isFinite))
    state.spawnpoint.bed = { x: Math.floor(pos.bed.x), y: Math.floor(pos.bed.y), z: Math.floor(pos.bed.z) };
  try { localStorage.setItem(spawnpointKey, JSON.stringify(state.spawnpoint)); } catch {}
  return true;
}
// Bed spawn is per-identity (0.0.0.104, audit P1): it used to live in
// a device-global store, so switching account on a shared device
// adopted and overwrote the other identity's bed spawn. The shell
// binds the identity once auth/username resolve; a legacy unkeyed
// spawn is claimed by the first identity to bind.
let spawnpointKey = 'vox-spawnpoint';
export function bindIdentity(key) {
  spawnpointKey = `vox-spawnpoint-${key}`;
  try {
    if (localStorage.getItem(spawnpointKey) == null) {
      const legacy = localStorage.getItem('vox-spawnpoint');
      if (legacy != null) {
        localStorage.setItem(spawnpointKey, legacy);
        localStorage.removeItem('vox-spawnpoint');
      }
    }
    state.spawnpoint = JSON.parse(localStorage.getItem(spawnpointKey) || 'null');
  } catch { state.spawnpoint = null; }
  if (state.spawnpoint && !inBounds(state.spawnpoint)) {
    state.spawnpoint = null;
    try { localStorage.removeItem(spawnpointKey); } catch {}
  }
  return state.spawnpoint;
}
export function spawnpoint() { return state.spawnpoint ? { ...state.spawnpoint } : null; }

export function respawn() {
  if (!state.dead) return false; // no free full-heal + teleport while alive
  state.dead = false;
  state.deathSeq += 1;
  state.health = MAX_HEALTH;
  state.absorption = 0;
  state.effects = {};
  state.hunger = 20; state.saturation = 5; state.exhaustion = 0;
  state.fallStartY = null;
  if (deathEl) deathEl.style.display = 'none';
  renderHearts();
  // Bed spawn validation (0.0.0.64, Minecraft): if the bed is gone or
  // the spawn space is blocked, clear it and fall back to world spawn
  // instead of respawning inside solid blocks / over lava.
  if (state.spawnpoint?.bed && window.VoxWorld?.getBlock) {
    const bed = state.spawnpoint.bed, sp = state.spawnpoint;
    const clear = (x, y, z) => [0, 17, 21].includes(window.VoxWorld.getBlock(x, y, z)) &&
      [0, 17, 21].includes(window.VoxWorld.getBlock(x, y + 1, z));
    if (window.VoxWorld.getBlock(bed.x, bed.y, bed.z) !== 99) {
      state.spawnpoint = null;
      try { localStorage.removeItem(spawnpointKey); } catch {}
      state.hooks.chat?.('Your bed was missing or obstructed — respawning at world spawn.');
    } else if (!clear(sp.x, sp.y, sp.z)) {
      const alt = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]
        .map(([dx, dz]) => ({ x: bed.x + dx, y: bed.y + 1, z: bed.z + dz }))
        .find((c) => clear(c.x, c.y, c.z));
      if (alt) { sp.x = alt.x; sp.y = alt.y; sp.z = alt.z; }
      else {
        state.spawnpoint = null;
        try { localStorage.removeItem(spawnpointKey); } catch {}
        state.hooks.chat?.('Your bed was missing or obstructed — respawning at world spawn.');
      }
    }
  }
  if (state.spawnpoint || state.worldspawn) {
    const sp = state.spawnpoint || state.worldspawn;
    state.hooks.teleport?.(sp.x, sp.y, sp.z);
  } else {
    state.hooks.teleport?.(0, null, 0);
  }
  try { state.hooks.onRespawn?.(); } catch {}
  const pos = state.hooks.playerPos?.() || null;
  state.hooks.sendEvent?.('respawn', { dead: false, deathSeq: state.deathSeq, pos });
  return true;
}

// Melee attack: engine hook raycasts players; fall back to a no-op swing.
export function attack() {
  if (state.dead || state.mode === 'spectator') return false;
  if (state.hooks.isBlocking?.()) return false; // shield up: no swinging
  const mobHit = state.hooks.raycastMob?.();
  const hit = mobHit ? null : state.hooks.raycastPlayer?.();
  state.hooks.onSwing?.(Boolean(hit || mobHit));
  const held = state.hooks.heldItem?.() || 0;
  const COOLDOWN = { 32: 625, 33: 625, 45: 625, 51: 625, 58: 625, // swords 1.6/s
    28: 1250, 29: 1111, 43: 1111, 49: 1000, 56: 1000, // axes ~0.8-1/s
    26: 833, 27: 833, 42: 833, 48: 833, 55: 833, // pickaxes 1.2/s
    30: 1000, 31: 1000, 44: 1000, 50: 1000, 57: 1000 }; // shovels 1/s
  const cd = COOLDOWN[held] || 250; // fist/hoe 4/s
  const nowA = performance.now();
  const charge = Math.min(1, (nowA - state.lastAttackAt) / cd);
  state.lastAttackAt = nowA; // every swing counts, whiffs too (Minecraft)
  if (!hit && !mobHit) {
    // Punching an unridden boat recovers it as an item (Minecraft);
    // the shell owns boats and validates ownership/rider.
    if (state.hooks.attackBoat?.()) return true;
    return false;
  }
  addExhaustion(0.1); // Minecraft: attacking exhausts
  // Tool damage: swords hit hardest, axes next; fist stays 2-4.
  const TOOL_DMG = { 26: 4, 27: 5, 28: 5, 29: 6, 30: 3, 31: 4, 32: 6, 33: 7, 42: 6, 43: 7, 44: 4, 45: 8, 48: 7, 49: 8, 50: 5, 51: 9, 55: 4, 56: 5, 57: 3, 58: 6, 90: 2, 91: 2, 92: 2, 93: 2, 94: 3 };
  let dmg = TOOL_DMG[held] ? TOOL_DMG[held] + Math.floor(Math.random() * 2)
    : 2 + Math.floor(Math.random() * 3); // 1-2 hearts fist
  // Sharpness (Minecraft): +0.5 per level + 0.5, swords/axes only.
  const sharp = state.hooks.sharpness?.() || 0;
  if (sharp && TOOL_DMG[held]) dmg += 0.5 * sharp + 0.5;
  // Attack cooldown (Minecraft Java): swinging again before the weapon
  // has recovered scales damage down (20%..100%), so click-spam no
  // longer melts mobs/players. Swords recover fastest, axes slowest.
  if (charge < 1) dmg = Math.max(1, Math.round(dmg * (0.2 + 0.8 * charge * charge)));
  if (TOOL_DMG[held]) state.hooks.wearHeldTool?.([32, 33, 45, 51, 58].includes(held) ? 1 : 2); // sword 1, other tools 2
  if (mobHit) { state.hooks.damageMob?.(mobHit, dmg); return true; } // sheep etc.
  sendDamage(hit, dmg, hit.direction || null);
  return true;
}
function sendDamage(hit, dmg, direction, attackerSuffix = '') {
  const payload = {
    target: hit.id, amount: dmg, knockback: direction || null,
    weapon: state.hooks.heldItem?.() || 0, // axe disables shields (Minecraft)
    attacker: (state.hooks.self?.()?.username || 'a player') + attackerSuffix
  };
  state.hooks.sendEvent?.('damage', payload);
  // A raised shield negates the hit: no kill credit for a blocked blow.
  const blocked = Boolean(hit.blocking && (hit.heldId === 80 || hit.offhandId === 80)); // shield either hand (0.0.0.81)
  const effDmg = blocked ? 0
    : dmg * (1 - Math.min(20, hit.armourPoints || 0) / 25);
  const creditKey = hit.id || hit.username;
  if (Number.isFinite(hit.health) && hit.health - effDmg <= 0 &&
      !(state.lastKillCredit?.key === creditKey &&
        performance.now() - state.lastKillCredit.at < 3000)) {
    state.lastKillCredit = { key: creditKey, at: performance.now() };
    state.score.kills += 1;
    window.VoxXP?.gain?.(7);
    killFeed(`⚔️ You slew ${hit.username || 'a player'} (+7 XP)`);
  }
  return payload;
}
// Ranged hit (bow arrow, shell-simulated): same damage broadcast contract
// as melee — target/amount/knockback/attacker — so red flash, knockback,
// kill attribution ("was slain by X's arrow") and kill credit all reuse
// the melee path. Returns the payload (testability).
export function rangedHit(hit, amount, direction) {
  if (state.dead || !hit?.id || !(amount > 0)) return null;
  addExhaustion(0.1);
  return sendDamage(hit, Math.round(amount), direction, "'s arrow");
}

// --- Status effects (/effect): real, timed, Minecraft-named ---------------
export const EFFECTS = ['speed', 'slowness', 'jump_boost', 'regeneration', 'resistance', 'night_vision', 'absorption', 'hunger', 'poison'];
function activeEffect(name) {
  const e = state.effects[name];
  if (!e) return null;
  if (performance.now() > e.until) { delete state.effects[name]; return null; }
  return e;
}
export function applyEffect(name, seconds = 30, amplifier = 0) {
  const n = String(name || '').toLowerCase().replace(/^minecraft:/, '');
  if (!EFFECTS.includes(n)) return false;
  state.effects[n] = { until: performance.now() + Math.max(1, Math.min(3600, seconds || 30)) * 1000,
    amplifier: Math.max(0, Math.min(9, amplifier | 0)), lastTick: performance.now() };
  if (n === 'absorption') { // Minecraft: Absorption I = +4 HP gold hearts
    state.absorption = Math.max(state.absorption,
      4 * (state.effects[n].amplifier + 1));
    renderHearts();
  }
  return true;
}
export function clearEffects() { const had = Object.keys(state.effects).length;
  state.effects = {}; state.absorption = 0; renderHearts(); return had; }
function effectTick() {
  const now = performance.now();
  if (state.absorption > 0 && !activeEffect('absorption')) {
    state.absorption = 0; renderHearts(); // gold hearts expire with effect
  }
  if (armourPoints() !== effectTick._armourPts) {
    effectTick._armourPts = armourPoints(); renderHearts();
  }
  for (const name of Object.keys(state.effects)) {
    const e = activeEffect(name);
    if (!e) continue;
    if (name === 'hunger' && !state.dead && !state.creative)
      addExhaustion(0.025 * (e.amplifier + 1)); // MC: 0.005/tick/level, tick=250ms here
    if (name === 'poison' && !state.dead && !state.creative) {
      // Minecraft poison: 1 HP every 1.25s (faster per level), bypasses
      // armour, but never reduces health below 1 — it cannot kill.
      const every = Math.max(250, 1250 - 250 * e.amplifier);
      if (now - e.lastTick >= every && (state.health > 1 || state.absorption > 0)) {
        e.lastTick = now;
        damage(Math.min(1, Math.max(0, state.health - 1) + state.absorption),
          'poison', { bypassArmour: true, bypassIframes: true });
      }
    }
    if (name === 'regeneration' && !state.dead && state.health < MAX_HEALTH) {
      const every = Math.max(500, 2500 - 500 * e.amplifier);
      if (now - e.lastTick >= every) { e.lastTick = now; heal(1); }
    }
  }
  // Hunger (Minecraft): movement exhausts, saturation drains first.
  const pos = state.hooks.playerPos?.();
  if (pos && state.lastPos && !state.dead && !state.creative) {
    const d = Math.hypot(pos.x - state.lastPos.x, pos.z - state.lastPos.z);
    if (d > 0.01 && d < 8) { // ignore teleports
      const sprinting = window.VoxDrops?.sprinting?.() ||
        Math.hypot(pos.x - state.lastPos.x, pos.z - state.lastPos.z) / 0.25 > 4.8;
      addExhaustion(d * (sprinting ? 0.1 : 0.005)); // MC sprint 0.1/m
    }
  }
  if (pos) state.lastPos = { x: pos.x, y: pos.y, z: pos.z };
  if (!state.dead && !state.creative && state.difficulty === 'peaceful' &&
      state.hunger < 20 && now - (state.peacefulTick || 0) >= 2000) {
    state.peacefulTick = now;
    state.hunger = Math.min(20, state.hunger + 1); renderHunger();
  }
  // Natural regeneration: hunger >= 18 heals, costing exhaustion (MC).
  if (!state.dead && !state.creative && state.gamerules.naturalRegeneration &&
      state.hunger >= 18 && state.health < MAX_HEALTH &&
      now - state.regenTick >= 4000) {
    state.regenTick = now; heal(1); addExhaustion(6);
  }
  // Starvation: empty hunger hurts, floored by difficulty (MC).
  if (!state.dead && !state.creative && state.hunger <= 0 &&
      state.difficulty !== 'peaceful' && now - state.starveTick >= 4000) {
    state.starveTick = now;
    const floor = state.difficulty === 'easy' ? 10 :
      state.difficulty === 'normal' ? 1 : 0;
    if (state.health > floor) damage(1, 'starved');
  }
  // Peaceful difficulty slowly regenerates (Minecraft).
  if (state.difficulty === 'peaceful' && !state.dead && state.health < MAX_HEALTH &&
      now - (state.peacefulTick || 0) >= 2000) { state.peacefulTick = now; heal(1); }
}
window.VoxEffects = {
  active: (n) => Boolean(activeEffect(n)),
  list: () => Object.keys(state.effects).filter((n) => activeEffect(n)),
  speedMultiplier: () => { let m = 1; const s = activeEffect('speed'), sl = activeEffect('slowness');
    if (s) m *= 1 + 0.2 * (s.amplifier + 1);
    if (sl) m *= Math.max(0.1, 1 - 0.15 * (sl.amplifier + 1));
    return m; },
  jumpMultiplier: () => { const j = activeEffect('jump_boost');
    return j ? 1 + 0.18 * (j.amplifier + 1) : 1; }
};
// --- Weather (/weather): shell renders rain/thunder via VoxWeather --------
export function setWeather(mode, seconds, endsAt) {
  const m = String(mode || '').toLowerCase();
  if (!['clear', 'rain', 'thunder'].includes(m)) return false;
  state.weather = m;
  window.VoxWeather?.set?.(m);
  clearTimeout(state.weatherTimer);
  state.weatherEndsAt = null;
  if (m !== 'clear' && state.gamerules.doWeatherCycle) {
    // Shared expiry (0.0.0.80): peers/joiners get the same end time
    // instead of restarting a full 5 minutes. Seconds are capped so
    // a junk remote payload can't overflow setTimeout.
    const cap = 86400;
    let dur = Number.isFinite(endsAt) && endsAt > Date.now()
      ? Math.min(cap, (endsAt - Date.now()) / 1000)
      : (Number.isFinite(seconds) && seconds > 0 ? Math.min(cap, seconds) : 300);
    state.weatherEndsAt = Date.now() + dur * 1000;
    state.weatherTimer = setTimeout(() => setWeather('clear'), dur * 1000);
  }
  return true;
}

// --- Shared world settings (0.0.0.79) ---------------------------------
// /difficulty, /gamerule, /time and /weather used to be per-client:
// Azure on peaceful and Gold on hard meant hostiles obeyed whoever
// spawned them, and a late joiner saw a different time of day. Now a
// change broadcasts to everyone, and on join the shell asks peers for
// a snapshot; the copy with the newest updatedAt wins.
export function worldSettings() {
  return { difficulty: state.difficulty, gamerules: { ...state.gamerules },
    weather: state.weather, weatherEndsAt: state.weatherEndsAt,
    updatedAt: state.worldUpdatedAt,
    worldspawn: state.worldspawn, worldborder: state.worldborder,
    timeFraction: window.VoxWorld?.timeOfDay?.() ?? null, sentAt: Date.now() };
}
function persistWorldSettings() {
  try {
    localStorage.setItem('vox-difficulty', state.difficulty);
    localStorage.setItem('vox-gamerules', JSON.stringify(state.gamerules));
    localStorage.setItem('vox-world-updated', String(state.worldUpdatedAt));
  } catch {}
}
export function applyWorldSettings(p, opts = {}) {
  if (!p || typeof p !== 'object') return false;
  const at = Number(p.updatedAt) || 0;
  if (!opts.force && at <= state.worldUpdatedAt) return false; // stale copy
  if (['peaceful', 'easy', 'normal', 'hard'].includes(p.difficulty))
    state.difficulty = p.difficulty;
  if (p.gamerules && typeof p.gamerules === 'object')
    for (const k of Object.keys(state.gamerules))
      if (typeof p.gamerules[k] === 'boolean') state.gamerules[k] = p.gamerules[k];
  if (p.worldspawn && inBounds(p.worldspawn)) {
    state.worldspawn = { x: Math.floor(p.worldspawn.x), y: Math.floor(p.worldspawn.y), z: Math.floor(p.worldspawn.z) };
    try { localStorage.setItem('vox-worldspawn', JSON.stringify(state.worldspawn)); } catch {}
  }
  if (Number.isFinite(p.worldborder) && p.worldborder > 0) {
    state.worldborder = p.worldborder;
    try { localStorage.setItem('vox-worldborder', String(p.worldborder)); } catch {}
    window.VoxWorld?.setWorldBorder?.(p.worldborder);
  }
  state.worldUpdatedAt = Math.max(at, state.worldUpdatedAt);
  persistWorldSettings();
  window.VoxWorld?.setDaylightCycle?.(state.gamerules.doDaylightCycle);
  if (state.difficulty === 'peaceful') heal();
  if (p.weather) setWeather(p.weather, p.seconds, p.weatherEndsAt);
  if (Number.isFinite(p.timeFraction)) {
    // Advance the sender's fraction by the transit time (day = 1200s)
    // so both clocks agree, unless the daylight cycle is frozen.
    const drift = state.gamerules.doDaylightCycle && Number.isFinite(p.sentAt)
      ? Math.max(0, Date.now() - p.sentAt) / 1200000 : 0;
    window.VoxWorld?.setTimeOfDay?.(((p.timeFraction + drift) % 1 + 1) % 1);
  }
  if (opts.announce) killFeed(`🌍 World settings synced: ${state.difficulty}`);
  return true;
}
function broadcastWorldSettings() {
  state.worldUpdatedAt = Date.now();
  persistWorldSettings();
  state.hooks.sendCommandEffect?.('all', 'world-settings', worldSettings());
}

// Remote events arriving from the broadcast channel.
export function handleRemoteEvent(event, payload = {}) {
  if (event === 'damage' && payload.target === state.hooks.myId?.()) {
    if (state.hooks.isSpawnProtected?.()) return; // 5s spawn protection covers remote hits too
    // Shield (Minecraft): shell checks facing + raise state, wears the
    // shield, and returns the reduced knockback for a blocked hit.
    const block = state.hooks.shieldBlock?.(payload);
    if (block?.blocked) {
      if (block.knockback) state.hooks.applyKnockback?.(block.knockback);
      return;
    }
    damage(Math.max(0, Math.min(20, payload.amount || 2)), payload.attacker || payload.by || 'a player');
    if (payload.knockback && !state.dead && !state.creative && state.mode !== 'spectator')
      state.hooks.applyKnockback?.(payload.knockback);
  } else if (event === 'death') {
    killFeed(`☠️ ${payload.username || 'A player'} was slain by ${payload.killer || payload.by || 'the world'}`);
  } else if (event === 'command-effect') {
    const me = state.hooks.myId?.();
    const myName = state.hooks.self?.()?.username;
    if (payload.target !== 'all' && payload.target !== me && payload.target !== myName) return;
    if (payload.effect === 'heal') heal(Math.min(MAX_HEALTH, payload.amount || MAX_HEALTH));
    else if (payload.effect === 'feed') feed(20, 5);
    else if (payload.effect === 'damage') damage(Math.max(0, Math.min(1000, payload.amount || 2)), payload.by || 'a command');
    else if (payload.effect === 'clear') state.hooks.clearInventory?.(payload.block || null, payload.maxCount ?? null);
    else if (payload.effect === 'xp') {
      if (payload.levels && payload.set) window.VoxXP?.setLevels?.(payload.amount || 0);
      else if (payload.levels) window.VoxXP?.addLevels?.(payload.amount || 0);
      else if (payload.set) window.VoxXP?.setTotal?.(payload.amount || 0);
      else window.VoxXP?.gain?.(payload.amount || 0);
    }
    else if (payload.effect === 'kill') damage(MAX_HEALTH, payload.by || 'a command', { force: true });
    else if (payload.effect === 'enchant')
      window.VoxEnchant?.setHeld?.(String(payload.name || ''), payload.level | 0);
    else if (payload.effect === 'give') { const gid = blockId(payload.block); if (gid && ![16, 17, 20, 21, 79, 95, 96, 97, 102, 103, 104, 106, 107, 108, 110, 111, 112, 114, 115, 136, 137, 138, 139, 140, 141, 163, 164, 165, 167, 168, 170, 171, 173, 174, 175, 177, 178, 182, 183, 184, 186, 187].includes(gid)) state.hooks.give?.(payload.block, Math.max(1, Math.min(640, payload.count || 1))); }
    else if (payload.effect === 'gamemode' && payload.mode) setGamemode(payload.mode);
    else if (payload.effect === 'tp' && payload.pos) {
      state.hooks.teleport?.(payload.pos.x, payload.pos.y, payload.pos.z);
    }
    else if (payload.effect === 'effect' && payload.name) applyEffect(payload.name, payload.seconds, payload.amplifier);
    else if (payload.effect === 'effect-clear') clearEffects();
    else if (payload.effect === 'weather' && payload.weather) {
      setWeather(payload.weather, payload.seconds, payload.weatherEndsAt);
      // Stamp our copy too, so a later join snapshot from us isn't
      // stale-stamped behind the weather change (0.0.0.80).
      if (Number.isFinite(payload.updatedAt))
        state.worldUpdatedAt = Math.max(state.worldUpdatedAt, payload.updatedAt);
      persistWorldSettings();
    }
    else if (payload.effect === 'world-settings') applyWorldSettings(payload, { announce: true });
    else if (payload.effect === 'time' && Number.isFinite(payload.fraction))
      window.VoxWorld?.setTimeOfDay?.(((payload.fraction % 1) + 1) % 1);
    else if (payload.effect === 'title' && payload.text) showTitle(payload.text);
  } else if (event === 'tell') {
    if (payload.target === state.hooks.myId?.()) {
      killFeed(`💬 ${payload.username || 'A player'} whispers: ${payload.text}`);
    }
  } else if (event === 'title') {
    showTitle(payload.text || '');
  } else if (event === 'emote') {
    killFeed(`${payload.username || 'A player'} ${emoteText(payload.emote)}`);
  }
}

function emoteText(name) {
  return {
    wave: 'waves 👋', dance: 'dances 💃', bow: 'bows 🙇',
    cheer: 'cheers 🎉', sit: 'sits down 🪑', spin: 'spins 🌀'
  }[name] || `does ${name}`;
}

export function emote(name = 'wave') {
  if (!EMOTES.includes(name)) return false;
  killFeed(`You ${emoteText(name)}`);
  state.hooks.sendEvent?.('emote', { emote: name });
  state.hooks.onEmote?.(name);
  return true;
}

// Shell hooks: landing (fallSpeed is negative), void safety-net respawn,
// and incoming chat (for emote triggers like "gg" -> cheer is too magic;
// onChat just surfaces remote emotes typed as /emote in chat).
export function onLand(fallSpeed, fallDistance, damageHP) {
  // Shell fall distance is the single source of truth (Minecraft:
  // safe 3 blocks, then 1 HP per extra block, ceil).
  const hp = Number.isFinite(damageHP) ? damageHP
    : Number.isFinite(fallDistance) ? Math.max(0, Math.ceil(fallDistance - 3))
    : Math.max(0, Math.floor((fallSpeed * fallSpeed) / 56 - 3));
  if (hp > 0) damage(hp, 'a fall');
}

export function onVoidRespawn() {
  // Minecraft void damage: a REAL death — drops, XP loss and the
  // keepInventory gamerule all apply, death screen shows, and Respawn
  // teleports. (Was: free teleport home keeping everything.)
  if (state.dead) return;
  state.health = 0;
  renderHearts();
  die('the void');
}

export function onChat(payload = {}) {
  const text = String(payload.text || '').trim();
  if (text.startsWith('/emote ')) {
    const name = text.slice(7).trim().toLowerCase();
    if (EMOTES.includes(name)) {
      killFeed(`${payload.username || 'A player'} ${emoteText(name)}`);
    }
  }
}

// State export/import for shell persistence (player_state).
export function exportState() {
  const abs = activeEffect('absorption');
  return { health: state.health, hunger: state.hunger,
    saturation: state.saturation, score: { ...state.score },
    absorption: state.absorption,
    absorptionFor: abs ? Math.max(0, (abs.until - performance.now()) / 1000) : 0 };
}
export function importState(saved = {}) {
  if (Number.isFinite(saved.health)) {
    state.health = Math.max(1, Math.min(MAX_HEALTH, saved.health));
  }
  if (Number.isFinite(saved.hunger)) {
    state.hunger = Math.max(0, Math.min(20, saved.hunger));
    state.saturation = Math.max(0, Math.min(state.hunger,
      Number.isFinite(saved.saturation) ? saved.saturation : 5));
  }
  if (saved.score) {
    state.score.kills = saved.score.kills | 0;
    state.score.deaths = saved.score.deaths | 0;
  }
  if (Number.isFinite(saved.absorption)) {
    state.absorption = Math.max(0, Math.min(40, saved.absorption));
    if (state.absorption > 0) {
      const secs = Number.isFinite(saved.absorptionFor) && saved.absorptionFor > 0
        ? saved.absorptionFor : 120;
      state.effects.absorption = { until: performance.now() + secs * 1000,
        amplifier: Math.max(0, Math.ceil(state.absorption / 4) - 1),
        lastTick: performance.now() };
    } else delete state.effects.absorption;
  }
  renderHearts();
}

// --- Fall damage + void, polled from the engine's player position --------
function tickFall() {
  const pos = state.hooks.playerPos?.() || window.VoxWorld?.playerPos;
  if (!pos) return;
  const grounded = state.hooks.isGrounded ? state.hooks.isGrounded() : pos.y <= 0.01;

  if (pos.y < VOID_Y && !state.dead) {
    damage(MAX_HEALTH, 'the void');
    return;
  }
  if (!grounded) {
    if (state.wasGrounded || state.fallStartY === null ||
        pos.y > state.fallStartY) {
      state.fallStartY = Math.max(state.fallStartY ?? pos.y, pos.y);
    }
  } else if (!state.wasGrounded && state.fallStartY !== null) {
    const fell = state.fallStartY - pos.y;
    if (fell > SAFE_FALL) {
      damage(Math.floor(fell - SAFE_FALL), 'a fall');
    }
    state.fallStartY = null;
  }
  state.wasGrounded = grounded;
  state.lastY = pos.y;
}

// --- Commands (applicable real Minecraft commands) -------------------------
const BLOCK_IDS = {
  air: 0, grass: 1, dirt: 2, stone: 3, log: 4, planks: 5, leaves: 6,
  sand: 7, glass: 8, brick: 9, cobblestone: 10, bedrock: 11,
  'glow block': 12, glow: 12, snow: 13, gravel: 14, 'crafting table': 15,
  water: 16, 'flowing water': 17, bucket: 18, 'water bucket': 19, lava: 20, 'flowing lava': 21, 'lava bucket': 22, boat: 23, apple: 24,
  stick: 25, 'wooden pickaxe': 26, 'stone pickaxe': 27, 'wooden axe': 28,
  'stone axe': 29, 'wooden shovel': 30, 'stone shovel': 31,
  'wooden sword': 32, 'stone sword': 33,
  'coal ore': 34, coal: 35, furnace: 36, charcoal: 37, torch: 38,
  'iron ore': 39, 'raw iron': 40, 'iron ingot': 41, iron: 41,
  'iron pickaxe': 42, 'iron axe': 43, 'iron shovel': 44, 'iron sword': 45,
  'diamond ore': 46, diamond: 47, 'diamond pickaxe': 48, 'diamond axe': 49,
  'diamond shovel': 50, 'diamond sword': 51,
  'gold ore': 52, 'raw gold': 53, 'gold ingot': 54, gold: 54,
  'golden pickaxe': 55, 'golden axe': 56, 'golden shovel': 57,
  'golden sword': 58, 'golden apple': 59,
  'gold pickaxe': 55, 'gold axe': 56, 'gold shovel': 57, 'gold sword': 58,
  string: 60, bow: 61, arrow: 62, arrows: 62, flint: 63,
  'iron helmet': 64, 'iron chestplate': 65, 'iron leggings': 66, 'iron boots': 67,
  'golden helmet': 68, 'golden chestplate': 69, 'golden leggings': 70, 'golden boots': 71,
  'gold helmet': 68, 'gold chestplate': 69, 'gold leggings': 70, 'gold boots': 71,
  'diamond helmet': 72, 'diamond chestplate': 73, 'diamond leggings': 74, 'diamond boots': 75,
  ladder: 76, ladders: 76, fence: 77, 'oak fence': 77, 'fence gate': 78, 'oak fence gate': 78,
  shield: 80,
  'fishing rod': 81, rod: 81, cod: 82, 'cooked cod': 83,
  salmon: 84, 'cooked salmon': 85,
  farmland: 86, 'wheat seeds': 87, seeds: 87, wheat: 88, bread: 89,
  'wooden hoe': 90, 'stone hoe': 91, 'iron hoe': 92,
  'diamond hoe': 93, 'golden hoe': 94, 'gold hoe': 94,
  'wheat crop': 95, 'young wheat': 95, 'growing wheat': 96, 'mature wheat': 97,
  wool: 98, 'white wool': 98, bed: 99, 'red bed': 99, chest: 100,
  door: 101, 'oak door': 101, 'open oak door': 102,
  trapdoor: 105, 'oak trapdoor': 105, 'open oak trapdoor': 106,
  stairs: 109, 'oak stairs': 109, slab: 113, 'oak slab': 113,
  'stone bricks': 161, 'stone brick': 161, 'stone brick stairs': 162,
  'stone brick slab': 166, 'stone slab': 169, 'smooth stone slab': 169,
  'cobblestone stairs': 172, 'cobble stairs': 172,
  'cobblestone slab': 176, 'cobble slab': 176,
  'brick stairs': 181, 'bricks stairs': 181,
  'brick slab': 185, 'bricks slab': 185,
  'mossy stone bricks': 188, 'mossy stone brick': 188,
  'cracked stone bricks': 189, 'cracked stone brick': 189,
  shears: 116, leather: 117, mutton: 118, 'cooked mutton': 119,
  'leather cap': 120, 'leather tunic': 121, 'leather pants': 122, 'leather boots': 123,
  porkchop: 124, 'cooked porkchop': 125, beef: 126, 'cooked beef': 127,
  'milk bucket': 128, milk: 128,
  feather: 129, egg: 130, 'raw chicken': 131, chicken: 131, 'cooked chicken': 132,
  carrot: 133, carrots: 133, potato: 134, potatoes: 134, 'baked potato': 135,
  'young carrots': 136, 'growing carrots': 137, 'mature carrots': 138,
  'young potatoes': 139, 'growing potatoes': 140, 'mature potatoes': 141,
  'rotten flesh': 142, bone: 143, 'bone meal': 144, 'spider eye': 145, gunpowder: 146,
  tnt: 147, 'flint and steel': 148,
  'lapis lazuli ore': 149, 'lapis ore': 149, 'lapis lazuli': 150, lapis: 150,
  obsidian: 151, 'sugar cane': 152, paper: 153, book: 154,
  'enchanting table': 155, 'enchantment table': 155, bookshelf: 156,
  anvil: 157, 'iron block': 158, 'block of iron': 158, grindstone: 159,
  'ender pearl': 160, pearl: 160, emerald: 179, 'emerald ore': 180,
  'enchanted book': 190,
  'gold block': 191, 'block of gold': 191, 'diamond block': 192,
  'block of diamond': 192, 'emerald block': 193, 'block of emerald': 193,
  'lapis block': 194, 'block of lapis lazuli': 194, 'coal block': 195,
  'block of coal': 195, 'name tag': 196, barrel: 197, 'ender chest': 198,
  'leather helmet': 120, 'leather chestplate': 121, 'leather leggings': 122,
  // Minecraft Java ids people actually type:
  'grass block': 1, 'oak log': 4, 'oak planks': 5, 'oak leaves': 6,
  bricks: 9, glowstone: 12, 'snow block': 13, 'oak boat': 23, cobble: 10
};
function blockId(name) {
  const n = String(name || '').toLowerCase().replace(/^minecraft:/, '').replace(/_/g, ' ');
  if (Object.hasOwn(BLOCK_IDS, n)) return BLOCK_IDS[n];
  const id = parseInt(n, 10);
  return String(id) === n && id >= 0 && id <= 198 ? id : null;
}

function resolveTarget(selector) {
  const players = state.hooks.players?.() || [];
  const me = players.find((p) => p.self) ||
    { id: state.hooks.myId?.(), username: 'you', self: true };
  if (!selector || selector === '@s') return me;
  if (selector === '@a' || selector === '@e') return { id: 'all', username: 'everyone', self: false };
  if (selector === '@n' || selector === '@p') {
    // Minecraft @p/@n = nearest player INCLUDING the executor (dist 0).
    const pool = players.filter((p) => p.pos && me.pos);
    if (!pool.length) return me;
    return pool.sort((a, b) =>
      Math.hypot(a.pos.x - me.pos.x, a.pos.y - me.pos.y, a.pos.z - me.pos.z) -
      Math.hypot(b.pos.x - me.pos.x, b.pos.y - me.pos.y, b.pos.z - me.pos.z))[0];
  }
  if (selector === '@r') {
    return players[Math.floor(Math.random() * players.length)] || me;
  }
  const argMatch = selector.match(/^@([a-z])\[(.+)\]$/);
  if (argMatch) {
    const opts = Object.fromEntries(argMatch[2].split(',').map((kv) => {
      const [k, v] = kv.split('='); return [k.trim(), (v || '').trim()];
    }));
    let pool = players.filter((p) => !opts.type || opts.type === 'player');
    if (opts.name) pool = pool.filter((p) =>
      p.username?.toLowerCase() === opts.name.toLowerCase());
    const dist = (p) => p.pos && me.pos
      ? Math.hypot(p.pos.x - me.pos.x, p.pos.y - me.pos.y, p.pos.z - me.pos.z) : Infinity;
    if (opts.distance && me.pos) {
      const [loS, hiS] = opts.distance.split('..');
      const lo = opts.distance.includes('..') ? (Number(loS) || 0) : 0;
      const hi = opts.distance.includes('..') ? (hiS === '' ? Infinity : Number(hiS)) : Number(loS);
      pool = pool.filter((p) => dist(p) >= lo && dist(p) <= hi);
    }
    if (opts.sort === 'nearest' || argMatch[1] === 'n' || argMatch[1] === 'p')
      pool.sort((a, b) => dist(a) - dist(b));
    else if (opts.sort === 'furthest') pool.sort((a, b) => dist(b) - dist(a));
    else if (opts.sort === 'random' || argMatch[1] === 'r')
      pool.sort(() => Math.random() - 0.5);
    if (argMatch[1] === 's') pool = pool.filter((p) => p.self);
    if (opts.limit) pool = pool.slice(0, Number(opts.limit) || 1);
    return pool[0] || null;
  }
  const name = selector.toLowerCase();
  return players.find((p) => p.username?.toLowerCase() === name) || null;
}

const gamemodeCallbacks = [];
export function gamemode() { return state.mode; }
export function isCreative() { return state.mode === 'creative'; }
export function onGamemodeChange(cb) { gamemodeCallbacks.push(cb); }
export function setGamemode(mode) {
  if (!['survival', 'creative', 'adventure', 'spectator'].includes(mode)) return state.mode;
  state.mode = mode;
  state.creative = mode === 'creative' || mode === 'spectator'; // invulnerable
  renderHunger();
  if (state.creative) heal();
  state.hooks.setCreative?.(mode === 'creative');
  for (const cb of gamemodeCallbacks) { try { cb(gamemode()); } catch {} }
  return gamemode();
}
export function runCommand(raw) {
  const text = String(raw || '').trim();
  if (!text.startsWith('/')) return false;
  const [cmd, ...args] = text.slice(1).split(/\s+/);
  const say = (msg) => state.hooks.chat?.(msg);
  const world = window.VoxWorld;
  // Dead players can chat/read, but mutating commands wait for respawn
  // (Minecraft: no /give, /gamemode, /spawn from the death screen).
  const DEAD_OK = ['help', 'list', 'seed', 'version', 'say', 'tell', 'msg', 'w', 'me'];
  if (state.dead && !DEAD_OK.includes(cmd.toLowerCase())) {
    say('You are dead — respawn first'); return true;
  }

  switch (cmd.toLowerCase()) {
    case 'help': {
      if (args[0]) {
        const c = COMMANDS.find((x) => x.name === args[0].replace(/^\//, '').toLowerCase());
        say(c ? `${c.usage} — ${c.description}` : `Unknown command: /${args[0]} — try /help`);
        return true;
      }
      say('Commands (' + COMMANDS.length + '):');
      const names = COMMANDS.map((c) => '/' + c.name);
      for (let i = 0; i < names.length; i += 8) say(names.slice(i, i + 8).join(' '));
      return true;
    }
    case 'tp':
    case 'teleport': {
      // /tp <target> <x y z> and /tp <target> <destination> (selectors incl @a)
      if (args.length >= 2 && resolveTarget(args[0]) &&
          (args.length === 2 ? Boolean(resolveTarget(args[1]))
                             : args.slice(1, 4).every((v) => /^[~^]?-?\d*(\.\d+)?$/.test(v)))) {
        const who = resolveTarget(args[0]);
        let dest;
        if (args.length === 2) dest = resolveTarget(args[1]).pos;
        else {
          const base = who.pos || state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
          const parse = (v, b) => v.startsWith('~') || v.startsWith('^')
            ? b + (Number(v.slice(1)) || 0) : Number(v);
          dest = { x: parse(args[1], base.x), y: parse(args[2], base.y), z: parse(args[3], base.z) };
        }
        if (!dest || [dest.x, dest.y, dest.z].some(Number.isNaN)) { say('Usage: /tp <target> <x y z>'); return true; }
        if (!inBounds(dest)) { say('That position is outside the world'); return true; }
        if (who.id === 'all') {
          state.hooks.sendCommandEffect?.('all', 'tp', { pos: dest });
          state.hooks.teleport?.(dest.x, dest.y, dest.z);
        } else if (who.self) state.hooks.teleport?.(dest.x, dest.y, dest.z);
        else state.hooks.sendCommandEffect?.(who.id, 'tp', { pos: dest });
        say(`Teleported ${who.username} to ${Math.round(dest.x)}, ${Math.round(dest.y)}, ${Math.round(dest.z)}`);
        return true;
      }
      if (args.length === 1) {
        const target = resolveTarget(args[0]);
        if (!target?.pos) { say(`No player matches ${args[0]}`); return true; }
        state.hooks.teleport?.(target.pos.x, target.pos.y, target.pos.z);
        say(`Teleported to ${target.username}`);
        return true;
      }
      if (state.dead) { say('You are dead — respawn first'); return true; }
      const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
      const yaw = window.VoxHandles?.player?.yaw || 0;
      const local = args.some((v) => v?.startsWith('^'));
      const nums = args.slice(0, 3).map((v) => Number(String(v).slice(1)) || 0);
      const parse = (v, base) => v?.startsWith('~')
        ? base + (Number(v.slice(1)) || 0) : Number(v);
      const x = local ? me.x + nums[0] * Math.cos(yaw) - nums[2] * Math.sin(yaw)
        : parse(args[0], me.x);
      const y = local ? me.y + nums[1] : parse(args[1], me.y);
      const z = local ? me.z - nums[0] * Math.sin(yaw) - nums[2] * Math.cos(yaw)
        : parse(args[2], me.z);
      if ([x, y, z].some(Number.isNaN)) { say('Usage: /tp x y z'); return true; }
      if (!inBounds({ x, y, z })) { say('That position is outside the world'); return true; }
      state.hooks.teleport?.(x, y, z);
      say(`Teleported to ${Math.round(x)}, ${Math.round(y)}, ${Math.round(z)}`);
      return true;
    }
    case 'fill': {
      const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
      const parse = (v, base) => v?.startsWith('~')
        ? Math.floor(base) + (Number(v.slice(1)) || 0) : Number(v);
      const [x1, y1, z1, x2, y2, z2] = [
        parse(args[0], me.x), parse(args[1], me.y), parse(args[2], me.z),
        parse(args[3], me.x), parse(args[4], me.y), parse(args[5], me.z)].map(Math.floor);
      const block = (args[6] || '').toLowerCase();
      if ([x1, y1, z1, x2, y2, z2].some(Number.isNaN) || !block) {
        say('Usage: /fill x1 y1 z1 x2 y2 z2 <block>');
        return true;
      }
      if (!blockInBounds(x1, y1, z1) || !blockInBounds(x2, y2, z2)) {
        say('Fill position is outside the world (build height 0-47)');
        return true;
      }
      const volume = (Math.abs(x2 - x1) + 1) * (Math.abs(y2 - y1) + 1) *
        (Math.abs(z2 - z1) + 1);
      if (volume > 32768) {
        say(`Fill too big: ${volume} blocks (max 32768)`);
        return true;
      }
      const blockNum = blockId(block);
      if (blockNum === null) { say(`Unknown block: ${block}`); return true; }
      if ([17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 35, 37, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 80, 81, 82, 83, 84, 85, 87, 88, 89, 90, 91, 92, 93, 94, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 142, 143, 144, 145, 146, 148, 150, 153, 154, 160, 179, 190, 196].includes(blockNum)) { say(`${block} is an item, not a placeable block`); return true; }
      if (window.VoxWorld?.fill) {
        const done = window.VoxWorld.fill(x1, y1, z1, x2, y2, z2, blockNum);
        say(done === false || done?.ok === false ? `Could not fill with ${block}`
          : `Filled ${done?.count ?? volume} blocks with ${block}`);
      } else if (window.VoxWorld?.setBlock) {
        if (volume > 4096) {
          say('Bulk fill hook not ready yet — keep fills under 4096 blocks');
          return true;
        }
        let placed = 0;
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++)
          for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++)
            for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++)
              if (window.VoxWorld.setBlock(x, y, z, blockNum) !== false) placed++;
        say(placed ? `Filled ${placed} blocks with ${block}`
          : `Unknown block: ${block}`);
      } else {
        say('World not ready yet');
      }
      return true;
    }
    case 'setblock': {
      const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
      const parse = (v, base) => v?.startsWith('~')
        ? Math.floor(base) + (Number(v.slice(1)) || 0) : Number(v);
      const x = parse(args[0], me.x), y = parse(args[1], me.y), z = parse(args[2], me.z);
      const block = (args[3] || '').toLowerCase();
      if ([x, y, z].some(Number.isNaN) || !block) {
        say('Usage: /setblock x y z <block>');
        return true;
      }
      if (!blockInBounds(Math.floor(x), Math.floor(y), Math.floor(z))) {
        say('That position is outside the world (build height 0-47)');
        return true;
      }
      const blockNum = blockId(block);
      if (blockNum === null) { say(`Unknown block: ${block}`); return true; }
      if ([17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 35, 37, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 80, 81, 82, 83, 84, 85, 87, 88, 89, 90, 91, 92, 93, 94, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 142, 143, 144, 145, 146, 148, 150, 153, 154, 160, 179, 190, 196].includes(blockNum)) { say(`${block} is an item, not a placeable block`); return true; }
      const done = window.VoxWorld?.setBlock?.(x, y, z, blockNum);
      say(done === false || done === undefined
        ? `Could not set ${block} there`
        : `Set ${block} at ${x}, ${y}, ${z}`);
      return true;
    }
    case 'spawn': {
      const sp = state.spawnpoint || state.worldspawn;
      if (sp) state.hooks.teleport?.(sp.x, sp.y, sp.z);
      else state.hooks.teleport?.(0, null, 0);
      say('Teleported to spawn');
      return true;
    }
    case 'heal': {
      const target = resolveTarget(args[0]);
      if (!target) { say(`No player matches ${args[0]}`); return true; }
      if (target.id === 'all') {
        state.hooks.sendCommandEffect?.('all', 'heal', { amount: MAX_HEALTH });
        heal(); say('Healed everyone ❤️');
      } else if (target.self) { say(state.dead ? 'You are dead — respawn first' : 'Healed ❤️'); heal(); }
      else {
        state.hooks.sendCommandEffect?.(target.id, 'heal', { amount: MAX_HEALTH });
        say(`Healed ${target.username}`);
      }
      return true;
    }
    case 'feed': {
      const target = resolveTarget(args[0]);
      if (!target) { say(`No player matches ${args[0]}`); return true; }
      if (target.id === 'all') {
        state.hooks.sendCommandEffect?.('all', 'feed', {});
        feed(); say('Fed everyone 🍗');
      } else if (target.self) {
        say(state.dead ? 'You are dead — respawn first' : 'Fed 🍗'); feed();
      } else {
        state.hooks.sendCommandEffect?.(target.id, 'feed', {});
        say(`Fed ${target.username}`);
      }
      return true;
    }
    case 'kill': {
      const target = resolveTarget(args[0]);
      if (!target) { say(`No player matches ${args[0]}`); return true; }
      if (target.id === 'all') {
        // Broadcast excludes the sender, so kill self locally too —
        // @a really means everyone, authoritatively.
        state.hooks.sendCommandEffect?.('all', 'kill', {});
        damage(MAX_HEALTH, 'the /kill command', { force: true });
        say('Killed everyone');
      } else if (target.self) {
        if (state.dead) { say('You are already dead — respawn first'); return true; }
        damage(MAX_HEALTH, 'the /kill command', { force: true });
        say(`Killed ${target.username || 'you'}`);
      } else {
        state.hooks.sendCommandEffect?.(target.id, 'kill', {});
        say(`Killed ${target.username}`);
      }
      return true;
    }
    case 'give': {
      let target = null;
      let rest = args;
      if (args[0] && (args[0].startsWith('@') || (resolveTarget(args[0]) && blockId(args[1] || '') !== null))) {
        target = resolveTarget(args[0]);
        if (!target) { say(`No player matches ${args[0]}`); return true; }
        rest = args.slice(1);
      }
      const block = (rest[0] || '').toLowerCase();
      if (rest[1] !== undefined && !/^\d+$/.test(rest[1])) {
        say('Count must be a positive whole number'); return true;
      }
      if (rest[1] !== undefined && !(parseInt(rest[1], 10) > 0)) {
        say('Count must be a positive whole number'); return true;
      }
      const count = Math.min(640, parseInt(rest[1], 10) || 1);
      if (!block) { say('Usage: /give [@target] <block> [count]'); return true; }
      if (blockId(block) === null) { say(`Unknown block: ${block}`); return true; }
      if (blockId(block) === 0) { say('Cannot give air'); return true; }
      if ([16, 17, 20, 21].includes(blockId(block))) { say('Cannot give fluids — use a bucket'); return true; }
      if (blockId(block) === 79) { say('Cannot give an open fence gate — give oak_fence_gate'); return true; }
      if ([95, 96, 97, 136, 137, 138, 139, 140, 141].includes(blockId(block))) { say('Cannot give a crop — give wheat_seeds, carrot or potato and plant them on farmland'); return true; }
      if ([102, 103, 104].includes(blockId(block))) { say('Cannot give an open/rotated door — give oak_door'); return true; }
      if ([106, 107, 108].includes(blockId(block))) { say('Cannot give an open/rotated trapdoor — give oak_trapdoor'); return true; }
      if ([110, 111, 112, 163, 164, 165, 173, 174, 175, 182, 183, 184].includes(blockId(block))) { say('Cannot give a rotated stair — give the stairs item'); return true; }
      if ([114, 115, 167, 168, 170, 171, 177, 178, 186, 187].includes(blockId(block))) { say('Cannot give a top/double slab — give the slab item'); return true; }
      if (target && target.id === 'all') {
        state.hooks.sendCommandEffect?.('all', 'give', { block, count });
        state.hooks.give?.(block, count);
        say(`Gave ${count} × ${block} to everyone`);
      } else if (target && !target.self) {
        state.hooks.sendCommandEffect?.(target.id, 'give', { block, count });
        say(`Gave ${count} × ${block} to ${target.username}`);
      } else if (state.hooks.give?.(block, count)) say(`Gave ${count} × ${block}`);
      else say(`Unknown block: ${block}`);
      return true;
    }
    case 'time':
    case 'timeset': {
      const sub = (args[0] || '').toLowerCase();
      if (cmd.toLowerCase() === 'time' && (sub === 'query' || sub === '')) {
        const t = window.VoxWorld?.timeOfDay?.() ?? 0;
        say(`Daytime: ${Math.round(t * 24000)} ticks (${Math.round(t * 100)}% through the cycle)`);
        return true;
      }
      if (cmd.toLowerCase() === 'time' && sub === 'add') {
        const add = Number(args[1]);
        if (!Number.isFinite(add)) { say('Usage: /time add <ticks>'); return true; }
        const t = window.VoxWorld?.timeOfDay?.() ?? 0;
        window.VoxWorld?.setTimeOfDay?.(t + add / 24000);
        state.worldUpdatedAt = Date.now(); persistWorldSettings();
        state.hooks.sendCommandEffect?.('all', 'time', { fraction: t + add / 24000 });
        say(`Added ${add} ticks — daytime is now ${Math.round(((t + add / 24000) % 1) * 24000)}`);
        return true;
      }
      const raw = (cmd.toLowerCase() === 'timeset'
        ? args[0]
        : (sub === 'set' ? args[1] : args[0])) || '';
      const when = String(raw).toLowerCase();
      const fractions = { sunrise: 0, day: 1000 / 24000, noon: 0.25, sunset: 0.5, night: 13000 / 24000, midnight: 0.75 };
      let fraction = fractions[when];
      if (fraction === undefined && when !== '' && Number.isFinite(Number(when))) {
        const n = Number(when);
        // Minecraft ticks (negative wraps around the day) or 0-1 fraction
        fraction = Math.abs(n) > 1 ? (((n % 24000) + 24000) % 24000) / 24000
                                    : ((n % 1) + 1) % 1;
      }
      if (fraction === undefined) {
        say('Usage: /timeset day|night|noon|midnight|<ticks>');
        return true;
      }
      if (window.VoxWorld?.setTimeOfDay) window.VoxWorld.setTimeOfDay(fraction);
      else state.hooks.setTime?.(fraction >= 0.6 || fraction < 0.1 ? 'night' : 'day');
      state.worldUpdatedAt = Date.now(); persistWorldSettings();
      state.hooks.sendCommandEffect?.('all', 'time', { fraction });
      say(`Time set to ${when}`);
      return true;
    }
    case 'clear': {
      // /clear | /clear <item> | /clear <target> [item]
      let target = resolveTarget('@s'), itemName = null;
      if (args[0] && args[0].startsWith('@') && !resolveTarget(args[0])) {
        say(`No player matches ${args[0]}`); return true;
      }
      const arg0IsItem = args[0] && blockId(args[0]) !== null && blockId(args[0]) !== 0 &&
        (args[1] === undefined || /^\d+$/.test(args[1]));
      const targetForm = args[0] && !arg0IsItem && resolveTarget(args[0]);
      if (targetForm) { target = resolveTarget(args[0]); itemName = args[1] || null; }
      else if (args[0]) itemName = args[0];
      const item = itemName ? blockId(itemName) : null;
      if (itemName && (item === null || item === 0)) { say(`Unknown item: ${itemName}`); return true; }
      // Minecraft: /clear [target] [item] [maxCount] (0 = count only)
      const countArg = targetForm ? args[2] : args[1];
      if (countArg !== undefined && !/^\d+$/.test(countArg)) {
        say('Usage: /clear [target] [item] [maxCount]'); return true;
      }
      const maxCount = countArg === undefined ? null : parseInt(countArg, 10);
      if (target.id === 'all') {
        state.hooks.sendCommandEffect?.('all', 'clear', { block: item, maxCount });
        const n = state.hooks.clearInventory?.(item, maxCount);
        say(`Cleared ${n ?? 0} item(s) from everyone`);
      } else if (target.self) {
        const n = state.hooks.clearInventory?.(item, maxCount);
        say(maxCount === 0 ? `You have ${n ?? 0} matching item(s)`
          : `Cleared ${n ?? 0} item(s)`);
      } else {
        state.hooks.sendCommandEffect?.(target.id, 'clear', { block: item, maxCount });
        say(`Cleared ${itemName || 'inventory'} from ${target.username}`);
      }
      return true;
    }
    case 'list': {
      const names = state.hooks.onlineNames?.() || [];
      say(names.length ? `Online: ${names.join(', ')}` : 'Just you online');
      return true;
    }
    case 'seed':
      say(`World seed: ${world?.seed ?? state.hooks.seed?.() ?? 'fixed'}`);
      return true;
    case 'me': {
      if (!args.length) { say('Usage: /me <action>'); return true; }
      const who = state.hooks.self?.()?.username || 'you';
      say(`* ${who} ${args.join(' ')}`.trim());
      state.hooks.sendChat?.(`* ${who} ${args.join(' ')}`.trim());
      return true;
    }
    case 'emote':
      if (!emote((args[0] || 'wave').toLowerCase())) {
        say(`Emotes: ${EMOTES.join(', ')}`);
      }
      return true;
    case 'version':
      say(`Voxemere ${window.VoxHandles?.version || '0.0.0.6'}`);
      return true;
    case 'say':
      if (!args.length) { say('Usage: /say <message>'); return true; }
      state.hooks.sendChat?.(args.join(' ')) ||
        say(args.join(' '));
      return true;
    case 'tell':
    case 'msg':
    case 'w': {
      const target = resolveTarget(args[0]);
      if (!target || target.id === 'all') { say(`No single player matches ${args[0]}`); return true; }
      if (!args[1]) { say('Usage: /tell <player> <message>'); return true; }
      state.hooks.sendEvent?.('tell', { target: target.id, text: args.slice(1).join(' ') });
      say(`You whisper to ${target.username}: ${args.slice(1).join(' ')}`);
      return true;
    }
    case 'title': {
      let target = null, text = args.join(' ');
      if (args[0] && (args[0].startsWith('@') || resolveTarget(args[0]))) {
        target = resolveTarget(args[0]);
        if (!target) { say(`No player matches ${args[0]}`); return true; }
        text = args.slice(1).join(' ');
      }
      // Minecraft: /title <target> title|subtitle|actionbar <text|JSON>
      text = text.replace(/^(title|subtitle|actionbar)\s+/i, '');
      if (text.startsWith('{')) {
        try { const j = JSON.parse(text);
          text = typeof j.text === 'string' ? j.text :
            Array.isArray(j.extra) ? j.extra.map((e) => e.text || '').join('') : text;
        } catch { /* show raw text */ }
      }
      if (!text) { say('Usage: /title [@target] <text>'); return true; }
      if (!target || target.id === 'all') {
        showTitle(text);
        state.hooks.sendCommandEffect?.('all', 'title', { text });
      } else if (target.self) showTitle(text);
      else state.hooks.sendCommandEffect?.(target.id, 'title', { text });
      say(`Title shown: ${text}`);
      return true;
    }
    case 'playsound':
      window.VoxHandles?.audio?.play?.(args[0] || 'click');
      say(`Played sound ${args[0] || 'click'}`);
      return true;
    case 'damage': {
      const target = resolveTarget(args[0]);
      const amount = Math.min(1000, Number(args[1]));
      if (!(amount > 0)) { say('Usage: /damage <target> <amount>'); return true; }
      if (!target) { say(`No player matches ${args[0]}`); return true; }
      if (target.id === 'all') {
        state.hooks.sendCommandEffect?.('all', 'damage', { amount });
        damage(amount, 'the /damage command');
      } else if (target.self) {
        if (state.dead) { say('You are dead — respawn first'); return true; }
        damage(amount, 'the /damage command');
      }
      else state.hooks.sendCommandEffect?.(target.id, 'damage', { amount });
      say(`Damaged ${target.username} for ${amount}`);
      return true;
    }
    case 'xp':
    case 'experience': {
      // /xp <amount> | /xp add|set|query [target] <amount> [levels|points]
      let rest = args, mode = 'add';
      if (['add', 'set', 'query'].includes((args[0] || '').toLowerCase())) {
        mode = args[0].toLowerCase(); rest = args.slice(1);
      }
      let target = resolveTarget('@s');
      if (rest[0] && rest[0].startsWith('@') && !resolveTarget(rest[0])) {
        say(`No player matches ${rest[0]}`); return true;
      }
      if (rest[0] && resolveTarget(rest[0]) && Number.isNaN(Number(rest[0]))) {
        target = resolveTarget(rest[0]); rest = rest.slice(1);
      }
      if (mode === 'query') {
        say(target.self ? `XP: ${window.VoxXP?.total?.() ?? 0} points, level ${window.VoxXP?.level?.() ?? 0}`
                        : 'XP query only works for yourself');
        return true;
      }
      const amount = parseInt(rest[0], 10);
      const levels = (rest[1] || '').toLowerCase().startsWith('level');
      if (!/^-?\d+$/.test(rest[0] || '')) { say('Usage: /xp add [target] <amount> [levels]'); return true; }
      if (mode === 'set' && amount < 0) { say('XP amount cannot be negative'); return true; }
      const applySelf = () => {
        if (levels && mode === 'set') window.VoxXP?.setLevels?.(amount);
        else if (levels) window.VoxXP?.addLevels?.(amount);
        else if (mode === 'set') window.VoxXP?.setTotal?.(amount);
        else window.VoxXP?.gain?.(amount);
      };
      if (target.id === 'all') {
        state.hooks.sendCommandEffect?.('all', 'xp', { amount, levels, set: mode === 'set' });
        applySelf();
      } else if (target.self) applySelf();
      else state.hooks.sendCommandEffect?.(target.id, 'xp', { amount, levels, set: mode === 'set' });
      say(mode === 'set' ? `Set ${target.username} to ${amount} XP ${levels ? 'levels' : 'points'}`
        : amount < 0 ? `Took ${-amount} XP ${levels ? 'levels' : 'points'} from ${target.username}`
        : `Gave ${amount} XP ${levels ? 'levels' : 'points'} to ${target.username}`);
      return true;
    }
    case 'gamemode': {
      const raw = (args[0] || '').toLowerCase();
      const mode = { c: 'creative', creative: 'creative', '1': 'creative',
                     s: 'survival', survival: 'survival', '0': 'survival',
                     a: 'adventure', adventure: 'adventure', '2': 'adventure',
                     sp: 'spectator', spectator: 'spectator', '3': 'spectator' }[raw];
      if (!mode) { say('Usage: /gamemode survival|creative|adventure|spectator [target]'); return true; }
      const target = args[1] ? resolveTarget(args[1]) : resolveTarget('@s');
      if (!target) { say(`No player matches ${args[1]}`); return true; }
      if (target.id === 'all') {
        state.hooks.sendCommandEffect?.('all', 'gamemode', { mode });
        setGamemode(mode);
      } else if (target.self) setGamemode(mode);
      else state.hooks.sendCommandEffect?.(target.id, 'gamemode', { mode });
      say(`Game mode set to ${mode} for ${target.username}`);
      return true;
    }
    case 'gamerule': {
      const rule = args[0];
      if (!Object.hasOwn(state.gamerules, rule)) {
        say(rule ? `Unknown gamerule: ${rule}` : 'Gamerules:');
        say(Object.entries(state.gamerules).map(([k, v]) => `${k}=${v}`).join(', '));
        return true;
      }
      if (args[1] !== undefined) {
        if (!['true', 'false'].includes(args[1].toLowerCase())) {
          say(`Usage: /gamerule ${rule} true|false`); return true;
        }
        state.gamerules[rule] = args[1].toLowerCase() === 'true';
        if (rule === 'doDaylightCycle')
          window.VoxWorld?.setDaylightCycle?.(state.gamerules[rule]);
        broadcastWorldSettings(); // shared world, shared rules (0.0.0.79)
      }
      say(`${rule} = ${state.gamerules[rule]}`);
      return true;
    }
    case 'difficulty': {
      const d = (args[0] || '').toLowerCase();
      if (d && !['peaceful', 'easy', 'normal', 'hard'].includes(d)) {
        say('Usage: /difficulty peaceful|easy|normal|hard'); return true;
      }
      if (d) { state.difficulty = d;
        if (d === 'peaceful') heal();
        broadcastWorldSettings(); } // everyone shares difficulty (0.0.0.79)
      say(`Difficulty: ${state.difficulty}`);
      return true;
    }
    case 'spawnpoint':
    case 'setworldspawn': {
      const me = state.hooks.self?.()?.pos;
      let pos = me ? { x: Math.floor(me.x), y: Math.floor(me.y), z: Math.floor(me.z) } : null;
      const nums = args.filter((a) => /^[~^]?-?\d*(\.\d+)?$/.test(a));
      if (nums.length >= 3 && me) {
        const parse = (v, b) => v.startsWith('~') || v.startsWith('^')
          ? Math.floor(b) + (Number(v.slice(1)) || 0) : Number(v);
        pos = { x: parse(nums[0], me.x), y: parse(nums[1], me.y), z: parse(nums[2], me.z) };
      }
      if (!pos) { say('No position yet'); return true; }
      if (!inBounds(pos)) { say('That position is outside the world'); return true; }
      if (cmd.toLowerCase() === 'setworldspawn') {
        state.worldspawn = pos;
        try { localStorage.setItem('vox-worldspawn', JSON.stringify(pos)); } catch {}
        broadcastWorldSettings(); // shared world spawn (0.0.0.79)
        say(`World spawn set to ${pos.x}, ${pos.y}, ${pos.z}`);
      } else {
        state.spawnpoint = pos;
        try { localStorage.setItem(spawnpointKey, JSON.stringify(pos)); } catch {}
        say(`Spawn point set to ${pos.x}, ${pos.y}, ${pos.z}`);
      }
      return true;
    }
    case 'spectate': {
      const target = resolveTarget(args[0]);
      if (!target?.pos) { say(`No player matches ${args[0]}`); return true; }
      state.hooks.teleport?.(target.pos.x, target.pos.y + 2, target.pos.z);
      say(`Spectating ${target.username} (teleported to them)`);
      return true;
    }
    case 'effect': {
      // /effect give <target> <effect> [seconds] [amplifier] | /effect clear [target]
      // (legacy /effect <target> <effect> also works)
      let rest = args, clear = false;
      if ((args[0] || '').toLowerCase() === 'give') rest = args.slice(1);
      else if ((args[0] || '').toLowerCase() === 'clear') { clear = true; rest = args.slice(1); }
      const target = rest[0] ? resolveTarget(rest[0]) : resolveTarget('@s');
      if (!target) { say(`No player matches ${rest[0]}`); return true; }
      if (clear) {
        if (target.id === 'all') { state.hooks.sendCommandEffect?.('all', 'effect-clear', {}); clearEffects(); }
        else if (target.self) clearEffects();
        else state.hooks.sendCommandEffect?.(target.id, 'effect-clear', {});
        say(`Cleared effects from ${target.username}`);
        return true;
      }
      const name = (rest[1] || '').toLowerCase().replace(/^minecraft:/, '');
      if (!EFFECTS.includes(name)) {
        say(`Usage: /effect give <target> <${EFFECTS.join('|')}> [seconds] [amplifier]`);
        return true;
      }
      if (rest[2] !== undefined && !(Number(rest[2]) > 0)) {
        say('Effect duration must be a positive number of seconds'); return true;
      }
      if (rest[3] !== undefined && !/^\d+$/.test(rest[3])) {
        say('Effect amplifier must be a whole number (0 = level I)'); return true;
      }
      const seconds = Math.max(1, Math.min(3600, Number(rest[2]) || 30));
      const amplifier = Math.max(0, Math.min(9, parseInt(rest[3], 10) || 0));
      if (target.id === 'all') {
        state.hooks.sendCommandEffect?.('all', 'effect', { name, seconds, amplifier });
        applyEffect(name, seconds, amplifier);
      } else if (target.self) applyEffect(name, seconds, amplifier);
      else state.hooks.sendCommandEffect?.(target.id, 'effect', { name, seconds, amplifier });
      say(`Applied ${name} ${amplifier + 1} to ${target.username} for ${seconds}s`);
      return true;
    }
    case 'enchant': {
      // /enchant <target> <enchantment> [level] — held item (Minecraft)
      const target = args[0] ? resolveTarget(args[0]) : null;
      const name = (args[1] || '').toLowerCase().replace(/^minecraft:/, '');
      const NAMES = ['sharpness', 'efficiency', 'fortune', 'power', 'protection', 'unbreaking', 'lure', 'luck_of_the_sea'];
      if (!target || !NAMES.includes(name)) {
        say(`Usage: /enchant <target> <${NAMES.join('|')}> [level]`);
        return true;
      }
      if (args[2] !== undefined && !/^\d+$/.test(args[2])) {
        say('Enchantment level must be a whole number'); return true;
      }
      const MAXL = { sharpness: 5, efficiency: 5, fortune: 3, power: 5, protection: 4, unbreaking: 3, lure: 3, luck_of_the_sea: 3 };
      const level = Math.min(MAXL[name], args[2] === undefined ? 1 : parseInt(args[2], 10));
      if (target.id === 'all') {
        state.hooks.sendCommandEffect?.('all', 'enchant', { name, level });
        window.VoxEnchant?.setHeld?.(name, level);
        say(level ? `Sent ${name} ${level} to everyone's held item (applies where it fits)` : `Sent removal of ${name} to everyone`);
      } else if (target.self) {
        if (!window.VoxEnchant?.setHeld?.(name, level)) {
          say(`Your held item cannot take ${name}`); return true;
        }
        say(level ? `Enchanted your held item with ${name} ${level}` : `Removed ${name} from your held item`);
      } else {
        state.hooks.sendCommandEffect?.(target.id, 'enchant', { name, level });
        say(level ? `Sent ${name} ${level} to ${target.username}'s held item (applies if it fits)` : `Sent removal of ${name} to ${target.username}`);
      }
      return true;
    }
    case 'weather': {
      const mode = (args[0] || '').toLowerCase();
      if (!['clear', 'rain', 'thunder'].includes(mode)) {
        say(`Weather: ${state.weather} — usage: /weather clear|rain|thunder [seconds]`);
        return true;
      }
      if (args[1] !== undefined && !(Number(args[1]) > 0)) {
        say('Usage: /weather clear|rain|thunder [seconds]'); return true;
      }
      const seconds = Number(args[1]) > 0 ? Math.min(86400, Number(args[1])) : undefined;
      setWeather(mode, seconds);
      state.worldUpdatedAt = Date.now(); persistWorldSettings();
      state.hooks.sendCommandEffect?.('all', 'weather',
        { weather: mode, seconds, weatherEndsAt: state.weatherEndsAt,
          updatedAt: state.worldUpdatedAt });
      say(mode === 'clear' ? 'Weather cleared' : `Weather set to ${mode}`);
      return true;
    }
    case 'clone': {
      const sp = state.hooks.self?.()?.pos || {x:0,y:0,z:0};
      const n = args.slice(0, 9).map((v,i)=> Math.floor(v.startsWith('~') ? Math.floor([sp.x,sp.y,sp.z][i%3]) + (parseFloat(v.slice(1))||0) : Number(v)));
      if (n.length < 9 || n.some(Number.isNaN) || !window.VoxWorld?.getBlock) {
        say('Usage: /clone x1 y1 z1 x2 y2 z2 x y z');
        return true;
      }
      const [x1, y1, z1, x2, y2, z2, dx, dy, dz] = n;
      const volume = (Math.abs(x2 - x1) + 1) * (Math.abs(y2 - y1) + 1) *
        (Math.abs(z2 - z1) + 1);
      // Whole destination region must fit, not just its origin corner
      // (0.0.0.65 audit: top layers used to vanish silently, counted).
      if (!blockInBounds(x1, y1, z1) || !blockInBounds(x2, y2, z2) ||
          !blockInBounds(dx, dy, dz) ||
          !blockInBounds(dx + Math.abs(x2 - x1), dy + Math.abs(y2 - y1),
                         dz + Math.abs(z2 - z1))) {
        say('Clone position is outside the world (build height 0-47)');
        return true;
      }
      if (volume > 32768) { say(`Clone too big: ${volume} (max 32768)`); return true; }
      const snap=[];
      for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++)
        for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++)
          for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++)
            snap.push([x-Math.min(x1,x2),y-Math.min(y1,y2),z-Math.min(z1,z2),window.VoxWorld.getBlock(x,y,z)||0]);
      // Bulk path: diff-only, one broadcast, honest changed count.
      // Flowing fluid clones as air (sources clone as sources).
      const cells = snap.map(([ox, oy, oz, b]) =>
        [dx + ox, dy + oy, dz + oz, (b === 17 || b === 21) ? 0 : b]);
      if (window.VoxWorld.setBlocks) {
        const res = window.VoxWorld.setBlocks(cells);
        say(res.ok ? `Cloned ${res.count} blocks` : 'Clone failed');
      } else {
        let copied = 0;
        for (const [x, y, z, b] of cells)
          if (window.VoxWorld.setBlock(x, y, z, b)) copied++;
        say(`Cloned ${copied} blocks`);
      }
      return true;
    }
    case 'execute': {
      // Honest /execute (0.0.0.104, audit): the target used to be
      // silently discarded and the command ran as YOU, so
      // '/execute as Gold run give @s diamond' gave you the diamond.
      // Only self execution is supported; anything else refuses
      // instead of doing the wrong thing confidently.
      const runAt = args.indexOf('run');
      if (runAt === -1 || runAt === args.length - 1) {
        say('Usage: /execute as|at <target> run <command>'); return true;
      }
      const mods = args.slice(0, runAt);
      if (mods.length % 2 !== 0) {
        say('Usage: /execute as|at <target> run <command>'); return true;
      }
      for (let i = 0; i < mods.length; i += 2) {
        if (mods[i] !== 'as' && mods[i] !== 'at') {
          say(`Unsupported /execute modifier '${mods[i]}' — only as|at <target>`);
          return true;
        }
        const target = resolveTarget(mods[i + 1]);
        if (!target) { say(`No player matches '${mods[i + 1]}'`); return true; }
        if (!target.self) {
          say(`/execute ${mods[i]} another player isn't supported yet — command not run`);
          return true;
        }
      }
      return runCommand('/' + args.slice(runAt + 1).join(' '));
    }
    // Scoreboard/tag/team are local-only for now (0.0.0.105 honesty
    // pass): not saved, not shared, selectors can't filter by them.
    // Say so instead of implying Minecraft behaviour; validate args
    // and refuse non-self targets like /execute does.
    case 'scoreboard': {
      if (args[0] === 'objectives' && args[1] === 'add') {
        if (!args[2]) { say('Usage: /scoreboard objectives add <name>'); return true; }
        if (args[2] in state.objectives) {
          say(`Objective ${args[2]} already exists (local only — not saved or shared)`);
        } else {
          state.objectives[args[2]] = 0;
          say(`Objective ${args[2]} created (local only — not saved or shared)`);
        }
      } else if (!args.length || (args[0] === 'objectives' &&
          (args[1] === 'list' || args[1] === undefined))) {
        say(`Objectives (local only): ${Object.entries(state.objectives)
          .map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}`);
      } else {
        say('/scoreboard players/setdisplay/remove are not supported yet — nothing changed');
      }
      return true;
    }
    case 'tag': {
      const target = args[0] ? resolveTarget(args[0]) : null;
      if (!target) { say(`No player matches '${args[0] || ''}'`); return true; }
      if (!target.self) {
        say('/tag another player is not supported yet — nothing changed');
        return true;
      }
      if (args[1] === 'add' || args[1] === 'remove') {
        if (!args[2]) { say(`Usage: /tag @s ${args[1]} <name>`); return true; }
        if (args[1] === 'add') state.tags.add(args[2]);
        else state.tags.delete(args[2]);
      } else if (args[1] !== 'list' && args[1] !== undefined) {
        say('Usage: /tag @s add|remove|list [name]'); return true;
      }
      say(`Your tags (local only): ${[...state.tags].join(', ') || 'none'}`);
      return true;
    }
    case 'team': {
      if (args[0] === 'join') {
        if (!args[1]) { say('Usage: /team join <name>'); return true; }
        state.team = args[1];
      } else if (args[0] === 'leave') {
        if (args[1] && args[1] !== state.team) {
          say(`You are not on team ${args[1]} — nothing changed`); return true;
        }
        state.team = null;
      } else if (args[0] !== 'list' && args[0] !== undefined) {
        say(`/team ${args[0]} is not supported yet — nothing changed`);
        return true;
      }
      say(`Your team (local only): ${state.team || 'none'}`);
      return true;
    }
    case 'worldborder': {
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'set' || sub === 'add') {
        const size = Number(args[1]);
        if (!(size > 0)) { say('Usage: /worldborder set <size>'); return true; }
        const total = sub === 'add' ? (state.worldborder || 0) + size : size;
        state.worldborder = total;
        window.VoxWorld?.setWorldBorder?.(total);
        broadcastWorldSettings(); // shared border (0.0.0.79)
        say(`World border set to ${total} blocks wide`);
      } else if (sub === 'get' || sub === '') {
        say(state.worldborder ? `World border: ${state.worldborder} blocks wide` : 'World border: not set');
      } else say('Usage: /worldborder set|add|get <size>');
      return true;
    }
    case 'summon': {
      const what = (args[0] || '').toLowerCase().replace(/^minecraft:/, '');
      const icons = { sheep: '🐑', pig: '🐷', cow: '🐄', chicken: '🐔', zombie: '🧟', skeleton: '💀', spider: '🕷️', creeper: '💥', enderman: '👁️', villager: '🧑‍🌾' };
      if (!icons[what]) { say('Usage: /summon sheep|pig|cow|chicken|villager [farmer|fletcher|librarian|toolsmith|butcher|cleric]|zombie|skeleton|spider|creeper|enderman'); return true; }
      const profession = what === 'villager' ? (args[1] || '').toLowerCase() : '';
      if (profession && !['farmer','fletcher','librarian','toolsmith','butcher','cleric'].includes(profession)) {
        say('Usage: /summon villager [farmer|fletcher|librarian|toolsmith|butcher|cleric]'); return true; }
      if (['zombie', 'skeleton', 'spider', 'creeper', 'enderman'].includes(what) && state.difficulty === 'peaceful') {
        say(`${icons[what]} ${what[0].toUpperCase() + what.slice(1)}s cannot exist on peaceful difficulty.`); return true; }
      const n = state.hooks.summonMob?.(what, profession || undefined) ?? state.hooks.summonSheep?.();
      say(n ? `Summoned a ${profession ? profession + ' ' : ''}${what} ${icons[what]}` : `Could not summon a ${what} here.`);
      return true;
    }
    case 'locate': {
      const what = (args[0] || '').toLowerCase();
      const me = state.hooks.self?.()?.pos;
      if (!me || !window.VoxWorld?.getBlock) { say('World not ready yet'); return true; }
      if (what === 'spawn') {
        const sp = state.worldspawn || window.VoxWorld.spawnPoint?.();
        say(sp ? `World spawn is at ${Math.floor(sp.x)}, ${Math.floor(sp.y)}, ${Math.floor(sp.z)}`
               : 'No world spawn set');
        return true;
      }
      const ids = { water: [16], lava: [20], tree: [4], log: [4], glow: [12], glowstone: [12],
                    sand: [7], snow: [13], glass: [8], bedrock: [11] }[what];
      if (!ids) { say('Usage: /locate spawn|water|lava|tree|glow|sand|snow'); return true; }
      let best = null;
      const R = 64, cx = Math.floor(me.x), cz = Math.floor(me.z);
      for (let x = cx - R; x <= cx + R; x += 2)
        for (let z = cz - R; z <= cz + R; z += 2) {
          const gy = window.VoxWorld.groundHeight?.(x, z) ?? Math.floor(me.y);
          for (let y = Math.max(1, gy - 6); y <= gy + 8; y++) {
            if (ids.includes(window.VoxWorld.getBlock(x, y, z))) {
              const d = Math.hypot(x - me.x, y - me.y, z - me.z);
              if (!best || d < best.d) best = { x, y, z, d };
              break;
            }
          }
        }
      say(best ? `Nearest ${what} is at ${best.x}, ${best.y}, ${best.z} (${Math.round(best.d)} blocks away)`
               : `No ${what} found within ${R} blocks`);
      return true;
    }
    default:
      say(`Unknown command: /${cmd} — try /help`);
      return true;
  }
}

// --- Init ------------------------------------------------------------------
export function initVoxGame(hooks = {}) {
  state.hooks = hooks;
  buildHud();
  // Touch MINE button calls mineBlock directly in the shell, bypassing
  // attack — intercept in capture phase so punching players works on phones.
  const mineBtn = document.getElementById('mine-btn');
  if (mineBtn && !mineBtn.dataset.voxAttack) {
    mineBtn.dataset.voxAttack = '1';
    mineBtn.addEventListener('pointerdown', (e) => {
      if (attack()) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    }, true);
  }
  // Fall damage comes from the shell's onLand hook; no polling tracker
  // (it double-counted spawn falls). Void is handled by onVoidRespawn.
  setInterval(effectTick, 250);
  if (!state.gamerules.doDaylightCycle) window.VoxWorld?.setDaylightCycle?.(false);
  if (state.worldborder) window.VoxWorld?.setWorldBorder?.(state.worldborder);
  window.VoxGame = {
    health, hunger, feed, eat, canSprint: () => state.creative || state.hunger > 6,
    damage, heal, onDeath, respawn, attack, rangedHit, emote, isDead: () => state.dead, deathSeq: () => state.deathSeq,
    armourPoints, absorption, renderHud: renderHearts,
    applyEffect, clearEffects, effects: () => window.VoxEffects.list(), setWeather, weather: () => state.weather, weatherEndsAt: () => state.weatherEndsAt, showTitle,
    runCommand, handleRemoteEvent, killFeed, score, EMOTES, gamemode, isCreative, setGamemode, onGamemodeChange, resolveTarget,
    onLand, onVoidRespawn, onChat, exportState, importState, setSpawnpoint, spawnpoint, bindIdentity, commands: COMMANDS,
    difficulty: () => state.difficulty, gamerule: (k) => state.gamerules[k],
    worldSettings, applyWorldSettings
  };
  return window.VoxGame;
}

export const COMMANDS = [
  ['help', '/help [command]', 'List commands / show usage'],
  ['tp', '/tp x y z | /tp <player>', 'Teleport'],
  ['teleport', '/teleport x y z', 'Teleport'],
  ['spawn', '/spawn', 'Teleport to spawn'],
  ['heal', '/heal [@target]', 'Restore health'],
  ['feed', '/feed [@target]', 'Restore hunger'],
  ['kill', '/kill [@target]', 'Kill a player'],
  ['give', '/give [@target] <block> [count]', 'Give blocks'],
  ['time', '/time set|add|query day|night|noon|midnight|<ticks>', 'Set/query time of day'],
  ['timeset', '/timeset day|night|noon|midnight|<ticks>', 'Set time of day'],
  ['clear', '/clear [target] [item] [maxCount]', 'Clear inventory'],
  ['experience', '/experience add [target] <amount> [levels]', 'Give XP'],
  ['list', '/list', 'List online players'],
  ['seed', '/seed', 'Show world seed'],
  ['me', '/me <action>', 'Emote in chat'],
  ['emote', '/emote wave|dance|bow|cheer|sit|spin|clap', 'Play an emote'],
  ['fill', '/fill x1 y1 z1 x2 y2 z2 <block>', 'Fill a region'],
  ['setblock', '/setblock x y z <block>', 'Place one block'],
  ['clone', '/clone x1 y1 z1 x2 y2 z2 x y z', 'Copy a region'],
  ['say', '/say <message>', 'Say in chat'],
  ['tell', '/tell <player> <message>', 'Whisper'],
  ['msg', '/msg <player> <message>', 'Whisper'],
  ['w', '/w <player> <message>', 'Whisper'],
  ['title', '/title [@target] <text>', 'Show a big title'],
  ['playsound', '/playsound <sound>', 'Play a sound'],
  ['damage', '/damage <target> <amount>', 'Damage a player'],
  ['xp', '/xp add [target] <amount> [levels]', 'Give XP'],
  ['gamemode', '/gamemode survival|creative|adventure|spectator [target]', 'Change game mode'],
  ['gamerule', '/gamerule <rule> [true|false]', 'View/set gamerules'],
  ['difficulty', '/difficulty <level>', 'Set difficulty'],
  ['spawnpoint', '/spawnpoint', 'Set your spawn point'],
  ['setworldspawn', '/setworldspawn', 'Set world spawn'],
  ['spectate', '/spectate <player>', 'Go to a player'],
  ['effect', '/effect give <target> <effect> [seconds] [amplifier]', 'Apply a status effect'],
  ['enchant', '/enchant <target> <enchantment> [level]', 'Enchant held item'], 
  ['weather', '/weather clear|rain|thunder [seconds]', 'Set the weather'],
  ['execute', '/execute as|at <target> run <command>', 'Run as/at target'],
  ['scoreboard', '/scoreboard objectives add <name>', 'Scoreboard objectives'],
  ['tag', '/tag <target> add|remove <name>', 'Manage tags'],
  ['team', '/team join|leave <name>', 'Manage team'],
  ['worldborder', '/worldborder set <size>', 'World border'],
  ['locate', '/locate spawn|water|lava|tree|glow', 'Locate the nearest feature'],
  ['summon', '/summon sheep|pig|cow|chicken|villager [profession]|zombie|skeleton|spider|creeper|enderman', 'Summon a mob'],
  ['version', '/version', 'Show Voxemere version']
].map(([name, usage, description]) => ({ name, usage, description }));

export default initVoxGame;
