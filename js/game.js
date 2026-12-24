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

export const EMOTES = ['wave', 'dance', 'bow', 'cheer', 'sit', 'spin'];

const state = {
  health: MAX_HEALTH,
  dead: false,
  score: { kills: 0, deaths: 0 },
  deathCallbacks: [],
  lastY: null,
  fallStartY: null,
  wasGrounded: true,
  hooks: {}
};

function el(tag, css, text) {
  const node = document.createElement(tag);
  if (css) node.style.cssText = css;
  if (text) node.textContent = text;
  return node;
}

// --- HUD: hearts, kill feed, death screen --------------------------------
let heartsEl = null;
let feedEl = null;
let deathEl = null;

function buildHud() {
  if (heartsEl) return;
  heartsEl = el('div',
    'position:fixed;left:50%;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 54px);' +
    'transform:translateX(-50%);z-index:15;font-size:19px;letter-spacing:2px;' +
    'text-shadow:0 2px 6px rgba(0,0,0,.5);pointer-events:none;');
  document.body.appendChild(heartsEl);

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
  renderHearts();
}

function renderHearts() {
  if (!heartsEl) return;
  const full = Math.ceil(state.health / 2);
  heartsEl.textContent = '❤️'.repeat(Math.max(0, full)) +
    '🖤'.repeat(Math.max(0, 10 - full));
  heartsEl.style.display = state.dead ? 'none' : 'block';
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
  if (state.dead) return state.health;
  state.health = Math.min(MAX_HEALTH, state.health + n);
  renderHearts();
  return state.health;
}

export function damage(n, by = 'the world') {
  if (state.dead || !(n > 0)) return state.health;
  state.health = Math.max(0, state.health - n);
  renderHearts();
  state.hooks.onHurt?.(n, by);
  if (state.health <= 0) die(by);
  return state.health;
}

function die(by) {
  state.dead = true;
  state.score.deaths += 1;
  buildHud();
  renderHearts();
  const sub = deathEl.querySelector('#vox-death-sub');
  if (sub) sub.textContent = `Slain by ${by} · Score ${state.score.kills} kills / ${state.score.deaths} deaths`;
  deathEl.style.display = 'grid';
  killFeed(`☠️ You were slain by ${by}`);
  state.hooks.sendEvent?.('death', { by });
  for (const cb of state.deathCallbacks) {
    try { cb(by); } catch { /* listener errors must not break respawn */ }
  }
}

export function respawn() {
  state.dead = false;
  state.health = MAX_HEALTH;
  state.fallStartY = null;
  if (deathEl) deathEl.style.display = 'none';
  renderHearts();
  state.hooks.teleport?.(0, null, 6); // spawn; engine picks a safe Y if null
  state.hooks.sendEvent?.('respawn', {});
}

// Melee attack: engine hook raycasts players; fall back to a no-op swing.
export function attack() {
  if (state.dead) return false;
  const hit = state.hooks.raycastPlayer?.();
  state.hooks.onSwing?.(Boolean(hit));
  if (!hit) return false;
  const dmg = 2 + Math.floor(Math.random() * 3); // 1–2 hearts
  state.hooks.sendEvent?.('damage', {
    target: hit.id, amount: dmg, knockback: hit.direction || null
  });
  if (hit.health !== undefined && hit.health - dmg <= 0) {
    state.score.kills += 1;
    killFeed(`⚔️ You slew ${hit.username || 'a player'}`);
  }
  return true;
}

// Remote events arriving from the broadcast channel.
export function handleRemoteEvent(event, payload = {}) {
  if (event === 'damage' && payload.target === state.hooks.myId?.()) {
    damage(payload.amount || 2, payload.by || 'a player');
    if (payload.knockback) state.hooks.applyKnockback?.(payload.knockback);
  } else if (event === 'death') {
    killFeed(`☠️ ${payload.username || 'A player'} was slain by ${payload.by || 'the world'}`);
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
export function runCommand(raw) {
  const text = String(raw || '').trim();
  if (!text.startsWith('/')) return false;
  const [cmd, ...args] = text.slice(1).split(/\s+/);
  const say = (msg) => state.hooks.chat?.(msg);
  const world = window.VoxWorld;

  switch (cmd.toLowerCase()) {
    case 'help':
      say('Commands: /tp x y z · /spawn · /heal · /kill · /give <block> [n] · ' +
          '/time set day|night · /clear · /list · /seed · /me <action> · ' +
          '/emote <name> · /version');
      return true;
    case 'tp':
    case 'teleport': {
      const [x, y, z] = args.map(Number);
      if ([x, y, z].some(Number.isNaN)) { say('Usage: /tp x y z'); return true; }
      state.hooks.teleport?.(x, y, z);
      say(`Teleported to ${x}, ${y}, ${z}`);
      return true;
    }
    case 'spawn':
      state.hooks.teleport?.(0, null, 6);
      say('Teleported to spawn');
      return true;
    case 'heal':
      heal();
      say('Healed ❤️');
      return true;
    case 'kill':
      damage(MAX_HEALTH, 'the /kill command');
      return true;
    case 'give': {
      const block = (args[0] || '').toLowerCase();
      const count = Math.max(1, Math.min(64, parseInt(args[1], 10) || 1));
      if (!block) { say('Usage: /give <block> [count]'); return true; }
      if (state.hooks.give?.(block, count)) say(`Gave ${count} × ${block}`);
      else say(`Unknown block: ${block}`);
      return true;
    }
    case 'time': {
      const when = (args[1] || args[0] || '').toLowerCase();
      if (when !== 'day' && when !== 'night') {
        say('Usage: /time set day|night');
        return true;
      }
      state.hooks.setTime?.(when);
      say(`Time set to ${when}`);
      return true;
    }
    case 'clear':
      state.hooks.clearInventory?.();
      say('Inventory cleared');
      return true;
    case 'list': {
      const names = state.hooks.onlineNames?.() || [];
      say(names.length ? `Online: ${names.join(', ')}` : 'Just you online');
      return true;
    }
    case 'seed':
      say(`World seed: ${world?.seed ?? state.hooks.seed?.() ?? 'fixed'}`);
      return true;
    case 'me':
      say(`* ${args.join(' ')}`);
      return true;
    case 'emote':
      if (!emote((args[0] || 'wave').toLowerCase())) {
        say(`Emotes: ${EMOTES.join(', ')}`);
      }
      return true;
    case 'version':
      say('Voxemere 0.0.0.0');
      return true;
    default:
      say(`Unknown command: /${cmd} — try /help`);
      return true;
  }
}

// --- Init ------------------------------------------------------------------
export function initVoxGame(hooks = {}) {
  state.hooks = hooks;
  buildHud();
  setInterval(tickFall, 100);
  window.VoxGame = {
    health, damage, heal, onDeath, respawn, attack, emote,
    runCommand, handleRemoteEvent, killFeed, score, EMOTES
  };
  return window.VoxGame;
}

export default initVoxGame;
