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
// Scoreboard criteria (0.0.0.109, Minecraft): dummy is set by hand;
// deathCount/playerKillCount/totalKillCount count events; health is
// derived from current HP and read-only.
const OBJECTIVE_CRITERIA = ['dummy', 'deathCount', 'playerKillCount',
  'totalKillCount', 'health'];
const DISPLAY_SLOTS = ['sidebar', 'list', 'belowName'];
// Minecraft team colours (name -> nameplate/list colour).
const TEAM_COLOURS = { black: '#000000', dark_blue: '#0000aa',
  dark_green: '#00aa00', dark_aqua: '#00aaaa', dark_red: '#aa0000',
  dark_purple: '#aa00aa', gold: '#ffaa00', gray: '#aaaaaa',
  dark_gray: '#555555', blue: '#5555ff', green: '#55ff55',
  aqua: '#55ffff', red: '#ff5555', light_purple: '#ff55ff',
  yellow: '#ffff55', white: '#ffffff' };
const VOID_Y = -24;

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
  // Weather + time anchor persist locally (0.0.0.128): before, neither
  // was saved, so a reload lost the weather and a frozen daylight
  // cycle re-froze at whatever the epoch clock said (often night).
  weather: (() => { try { const w = JSON.parse(localStorage.getItem('vox-weather') || 'null');
    return w && ['clear', 'rain', 'thunder'].includes(w.mode) ? w.mode : 'clear'; }
    catch { return 'clear'; } })(),
  weatherTimer: null,
  weatherEndsAt: (() => { try { const w = JSON.parse(localStorage.getItem('vox-weather') || 'null');
    return w && Number.isFinite(w.endsAt) ? w.endsAt : null; } catch { return null; } })(),
  timeAnchor: (() => { try { const a = JSON.parse(localStorage.getItem('vox-time-anchor') || 'null');
    return a && Number.isFinite(a.fraction) && Number.isFinite(a.at)
      ? { fraction: ((a.fraction % 1) + 1) % 1, at: a.at } : null; }
    catch { return null; } })(),
  gamerules: (() => { const base = { keepInventory: false, doDaylightCycle: true, doWeatherCycle: true,
      fallDamage: true, drowningDamage: true, fireDamage: true, naturalRegeneration: true, mobGriefing: true };
    try { return { ...base, ...JSON.parse(localStorage.getItem('vox-gamerules') || '{}') }; } catch { return base; } })(),
  difficulty: (() => { try { return localStorage.getItem('vox-difficulty') || 'normal'; } catch { return 'normal'; } })(),
  // 513: /defaultgamemode — world setting, synced like difficulty;
  // the shell applies it only to a save with no gamemode of its own
  // (a new player), never to current players (Minecraft).
  defaultGamemode: (() => { try {
    const m = localStorage.getItem('vox-default-gamemode');
    return ['survival', 'creative', 'adventure', 'spectator']
      .includes(m) ? m : 'survival'; } catch { return 'survival'; } })(),
  // 513: /bossbar store. Bars I created (mine) persist on this
  // device; bars sent to me live for the session.
  bossbars: (() => { try {
    const b = JSON.parse(localStorage.getItem('vox-bossbars') || '{}');
    if (!b || typeof b !== 'object' || Array.isArray(b)) return {};
    // 516 (probe516): creation was uncapped — 70 bars persisted
    // and a peer could flood 70 more. Cap at 64 like /random
    // sequences; loading keeps the first 64.
    return Object.fromEntries(Object.entries(b).slice(0, 64));
  } catch { return {}; } })(),
  // 514: /random sequences persist on this device (probe514b:
  // a seeded sequence restarted from scratch after reload).
  randomSeqs: (() => { try {
    const r = JSON.parse(
      localStorage.getItem('vox-random-seqs') || '{}');
    if (!r || typeof r !== 'object' || Array.isArray(r)) return {};
    const out = {};
    for (const [k, v] of Object.entries(r).slice(0, 64))
      if (/^[a-z0-9_:\-./]{1,64}$/.test(k) &&
          Number.isFinite(v)) out[k] = v >>> 0;
    return out;
  } catch { return {}; } })(),
  randomSeedBase: (() => { try {
    return Number(localStorage.getItem(
      'vox-random-seed-base')) >>> 0;
  } catch { return 0; } })(), // 514: /random reset * <seed>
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
  teams: new Set(), // known team names (world data, synced)
  teamColours: {}, // team name -> Minecraft colour name (world data)
  objectives: {}, // objective name -> criterion (definitions, world data)
  scores: {}, // objective name -> MY score (per-identity, synced in state)
  displayObjectives: { sidebar: null, list: null, belowName: null },
  metaUpdatedAt: (() => { try { return Number(localStorage.getItem('vox-meta-updated')) || 0; } catch { return 0; } })(),
  selectorError: null,
  lastPlayerDamage: null, // {attackerId, attackerName, at} applied hit
  creditedDeaths: [], // victimId:deathSeq already credited (dedupe)
  lastHurtAt: 0,
  lastAttackAt: 0,
  deathSeq: Date.now(), // session-unique base (0.0.0.113 audit): a reload must not reuse seq 1 and lose kill credit / stick corpses
  lastDeath: null // {x,y,z,at} for the recovery compass (0.0.0.112)
};

// World bounds (Minecraft-style): teleports/spawns outside these are
// rejected instead of stranding the player in the void forever.
const BOUND_XZ = 100000, BOUND_Y_MIN = -64, BOUND_Y_MAX = 512;
const inBounds = (p) => p && [p.x, p.y, p.z].every(Number.isFinite) &&
  Math.abs(p.x) <= BOUND_XZ && Math.abs(p.z) <= BOUND_XZ &&
  p.y >= BOUND_Y_MIN && p.y <= BOUND_Y_MAX;
const blockInBounds = (x, y, z) => Math.abs(x) <= BOUND_XZ &&
  Math.abs(z) <= BOUND_XZ && y >= 0 && y < 96; // WORLD_HEIGHT (712: was stale 48)
// 516 (probe516): /place oak respected the world border (515)
// but /setblock, /fill and /clone built straight through it.
// One helper, same edge rule as place (inside is -half <= c < half).
const outsideWorldBorder = (x, z) => {
  if (!state.worldborder) return false;
  const half = state.worldborder / 2;
  return x < -half || x >= half || z < -half || z >= half;
};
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
let titleLines705 = null; // 705: one line per kind (see showTitle)
let titleTimers705 = {};
let bossbarEl = null; // 513: /bossbar container
// 507: /title times <fadeIn> <stay> <fadeOut> (ticks, Minecraft)
// sets how long later titles stay; subtitle/actionbar are their
// own placements, not a big title with the keyword stripped
// (probe507: "times 10 70 20" and "clear" were shown literally).
let titleStayMs = 2600;
// 517 (probe517): /tellraw resolved full JSON components
// (515/516) but /title and /bossbar name only read text/flat
// extra — text+extra lost the extra and selector/score/
// translate/array/string components showed raw JSON or usage.
// One walker for all three; hover/click hints only where the
// surface can show them (tellraw), never in a title/bar name.
function componentText(node, depth = 0, hints = false) {
  if (depth > 32) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node))
    return node.map((n) => componentText(n, depth + 1, hints))
      .join('');
  if (!node || typeof node !== 'object') return '';
  let out = typeof node.text === 'string' ? node.text : '';
  if (!out && typeof node.translate === 'string') {
    const withArgs = (Array.isArray(node.with)
      ? node.with : []).map((n) =>
        componentText(n, depth + 1, hints));
    if (node.translate === 'chat.type.text' &&
        withArgs.length >= 2)
      out = `<${withArgs[0]}> ${withArgs.slice(1).join(' ')}`;
    else if (/%(\d+\$)?s/.test(node.translate)) {
      let i = 0;
      out = node.translate.replace(/%(\d+)\$s|%s/g,
        (m, n) => withArgs[n ? Number(n) - 1 : i++] ?? '');
    } else out = withArgs.length
      ? `${node.translate}: ${withArgs.join(' ')}`
      : node.translate;
  }
  // 516: selector no-match/invalid and missing score are
  // empty, never the raw selector or a fake 0.
  if (!out && typeof node.selector === 'string')
    out = resolveTargets(node.selector)
      .map((t) => t.username).join(', ');
  if (!out && node.score && typeof node.score === 'object') {
    const nm = String(node.score.name || '');
    const who = nm.startsWith('@')
      ? resolveTargets(nm)[0]
      : resolveTargets('@a').find((t) => t.username === nm);
    const val = who ? objectiveScore(who,
      String(node.score.objective || '')) : null;
    out = val === null || val === undefined ? '' : String(val);
  }
  if (!out && typeof node.keybind === 'string')
    out = node.keybind;
  out += Array.isArray(node.extra)
    ? node.extra.map((n) =>
        componentText(n, depth + 1, hints)).join('')
    : '';
  if (hints) {
    const hover = node.hoverEvent?.contents ??
      node.hoverEvent?.value;
    const hoverText = hover !== undefined
      ? componentText(hover, depth + 1, hints) : '';
    if (hoverText) out += ` [hover: ${hoverText}]`;
    const click = node.clickEvent;
    if (click && typeof click.value === 'string')
      out += ` [click: ${click.value}]`;
  }
  return out;
}
export function showTitle(text, kind = 'title') {
  buildHud();
  if (!titleEl || !titleLines705) return;
  if (kind === 'clear' || kind === 'reset') {
    for (const k of Object.keys(titleLines705)) {
      clearTimeout(titleTimers705[k]);
      titleLines705[k].style.opacity = '0';
      titleLines705[k].textContent = '';
    }
    titleEl.dataset.kind = kind;
    titleEl.dataset.clearAt = String(Date.now());
    if (kind === 'reset') titleStayMs = 2600;
    return;
  }
  if (kind === 'times') {
    const t = Array.isArray(text) ? text : [];
    if (t.length === 3 && t.every((n) => Number.isFinite(n) && n >= 0))
      titleStayMs = Math.min(60000, (t[0] + t[1] + t[2]) * 50);
    return;
  }
  if (!text) return;
  // 705 (Crimson cover, probe707): title, subtitle and
  // actionbar shared this one element, so each new kind
  // erased the last — the normal Minecraft sequence
  // title-then-subtitle showed only the subtitle, and an
  // actionbar wiped both. Each kind now owns a line inside
  // #vox-title (title over subtitle, actionbar low) with
  // its own fade timer; clear/reset still clear all three.
  const line = titleLines705[kind] || titleLines705.title;
  // 517 (probe517): a remote title was uncapped (5000 chars
  // landed whole); titles cap at 240 like tellraw.
  line.textContent = String(text).slice(0, 240);
  titleEl.dataset.kind = kind;
  line.style.opacity = '1';
  clearTimeout(titleTimers705[kind]);
  titleTimers705[kind] = setTimeout(() => {
    line.style.opacity = '0';
    // Drop the text once faded so a re-show cues again and
    // the aria-live region does not keep stale lines.
    setTimeout(() => {
      if (line.style.opacity === '0') line.textContent = '';
    }, 400);
  }, titleStayMs);
}

// 513: /bossbar. One validated shape for local, persisted and
// remote bars; viewers holds '@self' and/or remote player ids.
const BOSSBAR_COLOURS = { blue: '#5555ff', green: '#55ff55',
  pink: '#ff55ff', purple: '#aa00aa', red: '#ff5555',
  white: '#ffffff', yellow: '#ffff55' };
const BOSSBAR_STYLES = ['progress', 'notched_6', 'notched_10',
  'notched_12', 'notched_20'];
const bossbarId = (raw) => {
  const id = String(raw || '').toLowerCase()
    .replace(/^minecraft:/, '');
  return /^[a-z0-9_][a-z0-9_:\-./]{0,63}$/.test(id) ? id : null;
};
function cleanBossbar(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = bossbarId(raw.id);
  if (!id) return null;
  const int = (v, lo, hi, dflt) => Number.isFinite(v)
    ? Math.max(lo, Math.min(hi, Math.floor(v))) : dflt;
  // 518 (probe518): a JSON bossbar name baked at set time, so
  // a score name stayed "Pts: 42" after the score became 99.
  // The component is kept (capped, validated) and re-resolved
  // on every clean — render/get/persist/send all stay live.
  // Viewers never receive it (sendBossbar strips it; the
  // remote handler drops it), so @s means the creator.
  let name = String(raw.name || id).slice(0, 120);
  let nameComponent = null;
  if (typeof raw.nameComponent === 'string' &&
      raw.nameComponent.length <= 512) {
    try {
      const parsed = JSON.parse(raw.nameComponent);
      if (parsed && typeof parsed === 'object' ||
          typeof parsed === 'string') {
        nameComponent = raw.nameComponent;
        const resolved = componentText(parsed).slice(0, 120);
        if (resolved) name = resolved;
      }
    } catch {}
  }
  return { id, name, nameComponent,
    value: int(raw.value, 0, 1000000, 0),
    max: int(raw.max, 1, 1000000, 100),
    color: Object.hasOwn(BOSSBAR_COLOURS, raw.color)
      ? raw.color : 'pink',
    style: BOSSBAR_STYLES.includes(raw.style)
      ? raw.style : 'progress',
    visible: raw.visible !== false,
    viewers: (Array.isArray(raw.viewers) ? raw.viewers : [])
      .filter((v) => typeof v === 'string').slice(0, 32),
    viewerNames: (Array.isArray(raw.viewerNames)
      ? raw.viewerNames : [])
      .filter((v) => typeof v === 'string').slice(0, 32),
    mine: Boolean(raw.mine) };
}
function persistBossbars() {
  try {
    const mine = {};
    for (const bar of Object.values(state.bossbars)) {
      const clean = cleanBossbar(bar);
      if (clean?.mine && Object.keys(mine).length < 64) // 516 cap
        mine[clean.id] = clean;
    }
    localStorage.setItem('vox-bossbars', JSON.stringify(mine));
  } catch {}
}
function persistRandomSeqs() { // 514
  try {
    localStorage.setItem('vox-random-seqs',
      JSON.stringify(state.randomSeqs));
    localStorage.setItem('vox-random-seed-base',
      String(state.randomSeedBase >>> 0));
  } catch {}
}
const bossbarSentName518 = new Map(); // id -> last name sent
function renderBossbars() {
  // 518: a live component name that moved since the last send
  // is re-sent to remote viewers (render ticks every second).
  for (const raw of Object.values(state.bossbars)) {
    const bar = cleanBossbar(raw);
    if (bar?.mine && bar.nameComponent &&
        bar.viewers.some((v) => v !== '@self') &&
        bossbarSentName518.get(bar.id) !== bar.name)
      sendBossbar(bar);
  }
  if (!bossbarEl) return;
  const bars = Object.values(state.bossbars)
    .map(cleanBossbar)
    .filter((b) => b && b.visible && b.viewers.includes('@self'));
  bossbarEl.textContent = '';
  bossbarEl.style.display =
    bars.length && !document.body.classList.contains('menu-open')
      ? 'flex' : 'none';
  // 514 (probe514b): long names wrapped each bar to 3+ lines
  // (6 bars = 210px of a 240px-tall landscape screen, over the
  // crosshair and hotbar) and bars past the 4th silently never
  // rendered. Names are one line with ellipsis now, up to 8
  // bars render, and any beyond that are counted, not hidden.
  const fit = Math.max(1, Math.min(8,
    Math.floor((window.innerHeight - 140) / 28) || 1)); // 514
  for (const bar of bars.slice(0, fit)) {
    const wrap = el('div', 'width:100%;text-align:center;');
    wrap.dataset.bossbar = bar.id;
    const nameEl = el('div',
      'font:700 13px/1.15 system-ui,sans-serif;color:#fff;' +
      'text-shadow:2px 2px 0 rgba(0,0,0,.65);margin-bottom:2px;' +
      'white-space:nowrap;overflow:hidden;' +
      'text-overflow:ellipsis;', bar.name);
    nameEl.title = bar.name;
    wrap.appendChild(nameEl);
    const track = el('div',
      'position:relative;height:10px;background:rgba(0,0,0,.55);' +
      'border:1px solid rgba(0,0,0,.8);border-radius:2px;' +
      'overflow:hidden;');
    const pct = Math.max(0, Math.min(100,
      bar.value / bar.max * 100));
    const fill = el('div',
      `height:100%;width:${pct}%;` +
      `background:${BOSSBAR_COLOURS[bar.color]};`);
    fill.dataset.bossbarFill = String(Math.round(pct));
    track.appendChild(fill);
    const notches = bar.style.startsWith('notched_')
      ? Number(bar.style.slice(8)) : 0;
    if (notches) track.appendChild(el('div',
      'position:absolute;inset:0;background:' +
      `repeating-linear-gradient(90deg,transparent 0,` +
      `transparent calc(100%/${notches} - 2px),` +
      'rgba(0,0,0,.8) calc(100%/' + notches + ' - 2px),' +
      'rgba(0,0,0,.8) calc(100%/' + notches + '));'));
    wrap.appendChild(track);
    bossbarEl.appendChild(wrap);
  }
  if (bars.length > fit) bossbarEl.appendChild(el('div',
    'font:700 11px/1.15 system-ui,sans-serif;color:#fff;' +
    'text-align:center;text-shadow:2px 2px 0 rgba(0,0,0,.65);',
    `+${bars.length - fit} more bossbars`)); // 514
}
function sendBossbar(bar) {
  const clean = cleanBossbar(bar);
  if (!clean) return;
  bossbarSentName518.set(clean.id, clean.name); // 518
  for (const id of clean.viewers)
    if (id !== '@self')
      state.hooks.sendCommandEffect?.(id, 'bossbar',
        { bar: { ...clean, nameComponent: null, // 518: resolved
                 mine: false, viewers: ['@self'] } });
}
// 515 (probe515): a viewer copy is session-only, so a viewer who
// reloads lost the bar while the creator still listed them as a
// viewer. The shell calls this on a join sync-request: bars I
// created are re-sent to that joiner if they are a viewer. A bar
// removed while they were away stays removed (not persisted
// viewer-side, so nothing resurrects).
function resendBossbarsTo(id) {
  if (!id || id === '@self') return 0;
  let sent = 0;
  for (const raw of Object.values(state.bossbars)) {
    const bar = cleanBossbar(raw);
    if (bar?.mine && bar.viewers.includes(id)) {
      bossbarSentName518.set(bar.id, bar.name); // 518
      state.hooks.sendCommandEffect?.(id, 'bossbar',
        { bar: { ...bar, nameComponent: null, // 518: resolved
                 mine: false, viewers: ['@self'] } });
      sent++;
    }
  }
  return sent;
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
    'background:radial-gradient(ellipse at center,rgba(120,10,10,.45),rgba(60,0,0,.78));' +
    'color:#fff;font-family:system-ui,sans-serif;backdrop-filter:saturate(.4);');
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
  // 705: #vox-title is the stack (shell hide lists and the
  // aria-live role target it); each kind is its own line so
  // title + subtitle + actionbar can be up together.
  // No transform on the stack: a transformed ancestor would
  // become the containing block for the fixed actionbar
  // line and park it off the top of the screen (probe707b).
  titleEl = el('div',
    'position:fixed;left:0;right:0;top:17%;z-index:38;' +
    'display:flex;flex-direction:column;align-items:center;gap:6px;' +
    'color:#fff;text-align:center;pointer-events:none;');
  titleEl.id = 'vox-title';
  const titleLine705 = (id, kind, css) => {
    const d = el('div',
      'font:900 system-ui,sans-serif;text-shadow:3px 3px 0 rgba(0,0,0,.65);' +
      'pointer-events:none;opacity:0;transition:opacity .35s;' +
      'max-width:92vw;overflow-wrap:anywhere;' + css);
    d.id = id; d.dataset.kind = kind;
    titleEl.appendChild(d);
    return d;
  };
  titleLines705 = {
    title: titleLine705('vox-title-main', 'title',
      'font-size:clamp(26px,6vmin,52px);'),
    subtitle: titleLine705('vox-title-sub', 'subtitle',
      'font-size:clamp(18px,4vmin,34px);'),
    // Low line, clear of the shell action bar slab below it
    // (probe707: at +150px a two-line actionbar sat under
    // the slab's top edge in portrait).
    actionbar: titleLine705('vox-title-action', 'actionbar',
      'position:fixed;left:50%;transform:translateX(-50%);' +
      'bottom:calc(max(16px,env(safe-area-inset-bottom)) + 216px);' +
      'width:max-content;font-size:clamp(15px,3vmin,22px);'),
  };
  document.body.appendChild(titleEl);
  // 513: bossbars stack top-centre like Minecraft.
  bossbarEl = el('div',
    'position:fixed;left:50%;top:calc(max(10px,' +
    'env(safe-area-inset-top)) + 44px);transform:translateX(-50%);' +
    'z-index:35;width:min(420px,80vw);display:none;' +
    'flex-direction:column;gap:6px;pointer-events:none;' +
    'max-height:calc(100dvh - 130px);overflow:hidden;'); // 514
  bossbarEl.id = 'vox-bossbars';
  document.body.appendChild(bossbarEl);
  renderBossbars();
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
  // 642 (Crimson cover, probe642b): gold hearts on their own row
  // above health -- appended to the 10-heart row they clipped in
  // portrait and spilled over hunger/XP in landscape. Capped at
  // 10 icons with a count so amp-9 absorption stays one row.
  const absIcons = absFull + (absHalf ? 1 : 0);
  // 702 (Crimson cover, probe704): a half heart was 💔, which at HUD
  // size reads as a full heart; render a true left-half heart over
  // the empty slot instead. Same for armour/hunger below.
  const halfIcon = (fullI, emptyI) =>
    '<span class="half-icon"><span class="half-empty">' + emptyI +
    '</span><span class="half-full">' + fullI + '</span></span>';
  // 719 (Crimson cover, probe721): rows wrapped so the poison
  // hue filter greens health only -- gold absorption stayed gold
  // in Minecraft but turned bright green under the whole-row filter.
  heartsEl.innerHTML = (state.absorption > 0
      ? '<span class="abs-row719">' +
        '💛'.repeat(absIcons > 10 ? 9 : absIcons) +
        (absIcons > 10 ? '×' + absIcons : '') + '</span><br>' : '') +
    '<span class="hp-row719">' +
    '❤️'.repeat(Math.max(0, full)) + (half ? halfIcon('❤️', '🖤') : '') +
    '🖤'.repeat(Math.max(0, 10 - full - (half ? 1 : 0))) + '</span>';
  heartsEl.classList.toggle('has-abs', state.absorption > 0);
  heartsEl.style.display = (state.dead || state.creative) ? 'none' : 'block'; // 124 creative/spectator no hearts
  if (armourEl) {
    // Minecraft: armour icons sit above the hearts, half icon = odd point.
    const pts = armourPoints();
    const fullI = Math.floor(pts / 2), halfI = pts % 2 === 1;
    armourEl.innerHTML = '🛡️'.repeat(fullI) +
      (halfI ? halfIcon('🛡️', '🛡️') : ''); // 702 true half, slot width kept
    armourEl.title = pts ? `Armour ${pts} (${pts * 4}% damage reduction)` : '';
    armourEl.style.display = (!state.dead && !state.creative && pts > 0) ? 'block' : 'none';
  }
  renderHunger();
}
function renderHunger() {
  if (!hungerEl) return;
  const full = Math.floor(state.hunger / 2), half = state.hunger % 2 === 1;
  // Minecraft: drumsticks mirror hearts on the right of the hotbar.
  hungerEl.innerHTML = '🦴'.repeat(Math.max(0, 10 - full - (half ? 1 : 0))) +
    (half ? '<span class="half-icon"><span class="half-empty">🦴</span>' +
      '<span class="half-full">🍗</span></span>' : '') +
    '🍗'.repeat(Math.max(0, full)); // 702 true half drumstick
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
  renderScoreboard();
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
    ['drowning', 'starved', 'the void', 'the /kill command', 'a fall', 'suffocation', 'poison', 'the /damage command'].includes(by);
  const pts = armourBypass ? 0 : armourPoints();
  if (pts > 0) {
    n = n * (1 - Math.min(20, pts) / 25);
    state.hooks.wearArmour?.(raw); // pieces wear when they absorb
  }
  // Protection enchantments (Minecraft EPF): Protection counts 1
  // per level vs everything, fire/blast/projectile variants 2 per
  // level vs their kind, Feather Falling 3 per level vs falls.
  // Total capped at 20 EPF = 80% cut. Protection cuts falls too.
  const kind = opts.kind || (by === 'a fall' ? 'fall'
    : by === 'fire' || by === 'lava' ? 'fire' : null);
  const prot = (opts.force || ['drowning', 'starved', 'the void', 'the /kill command', 'suffocation', 'poison', 'the /damage command'].includes(by))
    ? 0 : (state.hooks.protectionEPF?.(kind) ??
      state.hooks.protectionLevels?.() ?? 0);
  if (prot > 0) n = n * (1 - Math.min(20, prot) * 0.04);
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
  // Flame arrow (Minecraft): a landed hit sets you burning.
  if (opts.ignite && !opts.force) state.hooks.ignite?.(opts.ignite);
  // Thorns (Minecraft): 15% chance per level across worn pieces to
  // reflect 1-4 damage on the attacker; wears the armour a little.
  // Never reflects thorns itself (no ping-pong).
  const thorns = opts.force || opts.kind === 'thorns' ||
    opts.kind === 'explosion' ||
    ['poison', 'the /damage command', 'drowning', 'starved',
     'the void', 'suffocation', 'a fall', 'fire', 'lava'].includes(by)
    ? 0 : (state.hooks.thornsLvl?.() || 0);
  if (kind === 'fall' && n > 0) state.hooks.wearBoots?.();
  if (thorns && (opts.mobId || opts.attackerId) &&
      Math.random() < 0.15 * thorns) {
    const reflect = 1 + Math.floor(Math.random() * 4);
    state.hooks.wearArmour?.(2);
    if (opts.mobId) state.hooks.thornsReflect?.(opts.mobId, reflect);
    else state.hooks.sendEvent?.('damage', { target: opts.attackerId,
      amount: reflect, weapon: 0, kind: 'thorns',
      attacker: state.hooks.self?.()?.username || 'a player',
      attackerId: state.hooks.myId?.() || null });
  }
  state.regenTick = now; // regen timer restarts after damage (no instant +1)
  if (opts.cause === 'player' && opts.attackerId)
    state.lastPlayerDamage = { attackerId: opts.attackerId,
      attackerName: opts.attackerName || by, at: now };
  renderHearts();
  // 147 covered touch: pass knockback through — shell onHurt read
  // info.knockback but only ever received a number, so the PvP
  // damage-direction indicator pointed at the nearest mob instead.
  state.hooks.onHurt?.({ amount: n + absorbed, by,
    knockback: opts.knockback || null, crit: Boolean(opts.crit) }, by);
  renderScoreboard(); // health objective / sidebar follows HP
  if (state.health <= 0) die(by, opts);
  return state.health;
}

function die(by, opts = {}) {
  if (state.dead) return;
  state.dead = true;
  // Recovery compass (0.0.0.112, Minecraft): every death records
  // where it happened, incl. /kill and keepInventory; void deaths
  // point at the x/z you fell through. Per-identity, device-local.
  try { setLastDeathLocation(state.hooks.playerPos?.()); } catch {}
  state.absorption = 0;
  state.effects = {}; // Minecraft: effects clear on death
  state.deathSeq += 1;
  // Shell hides the local body NOW, before the death broadcast, so the
  // next state packet already carries dead:true (no corpse revival).
  try { state.hooks.onDeath?.(by, state.gamerules.keepInventory); } catch {}
  state.score.deaths += 1;
  bumpCriterion('deathCount');
  buildHud();
  renderHearts();
  const sub = deathEl.querySelector('#vox-death-sub');
  const deathMsg = { 'a fall': 'fell from a high place', 'the void': 'fell out of the world',
    'lava': 'tried to swim in lava', 'fire': 'burned to death', 'drowning': 'drowned', 'suffocation': 'suffocated in a wall',
    'starved': 'starved to death', 'poison': 'died of poison', 'the /kill command': 'was killed by /kill', 'the /damage command': 'was killed by /damage' }[by]
    || `was slain by ${String(by).replace(/^a ([aeiou])/i, 'an $1')}`;
  // 715 (Crimson cover, probe717): "1 deaths" on the death screen.
  if (sub) sub.textContent = `You ${deathMsg.replace(/^was /, 'were ')} · Score ${state.score.kills} kill${state.score.kills === 1 ? '' : 's'} / ${state.score.deaths} death${state.score.deaths === 1 ? '' : 's'}`;
  deathEl.style.display = 'grid';
  try { document.exitPointerLock?.(); } catch {}
  // 0.0.0.122: death announced once (death screen), no kill-feed duplicate
  // Attribution: command kills never credit a player; a direct player
  // hit credits its attacker; environmental deaths (knocked into
  // lava/the void/a fall) credit a player hit landed in the last 5s.
  const recent = state.lastPlayerDamage &&
    performance.now() - state.lastPlayerDamage.at < 5000
    ? state.lastPlayerDamage : null;
  const environmental = ['a fall', 'the void', 'lava', 'fire',
    'drowning', 'suffocation', 'starved', 'poison'].includes(by);
  let cause = 'environment', killerId = null, killer = by;
  if (opts.cause === 'command') { cause = 'command'; killerId = opts.attackerId || null; }
  else if (opts.cause === 'player' && opts.attackerId) {
    cause = 'player'; killerId = opts.attackerId;
    killer = opts.attackerName || by;
  } else if (environmental && recent) {
    cause = 'player'; killerId = recent.attackerId;
    killer = recent.attackerName;
  }
  state.lastPlayerDamage = null;
  state.hooks.sendEvent?.('death', { by, killer, killerId, cause,
    message: deathMsg, dead: true, deathSeq: state.deathSeq });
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
// --- Tags / team / scoreboard (0.0.0.108, criteria 0.0.0.109) ------
// Real wiring, replacing the 0.0.0.105 local-only honesty stubs: my
// tags/team/scores persist per identity (like spawnpoint), ride the
// state payload so the other player's selectors can filter by them,
// and objective/team definitions + display choices are world data
// synced through world settings. Changes to another player go through
// command-effect ('tag'/'team'/'score') and apply on their client.
// 0.0.0.109: objectives carry a criterion (dummy / deathCount /
// playerKillCount / totalKillCount / health), all three Minecraft
// display slots work (sidebar / list / belowName), and teams have
// colours shown on nameplates, the player list and the sidebar.
let metaKey = 'vox-meta';
const validName = (n) => /^[\w-]{1,32}$/.test(n || '') &&
  !['__proto__', 'constructor', 'prototype'].includes(n);
const clampScore = (v) => Math.max(-2147483648,
  Math.min(2147483647, Math.trunc(Number(v) || 0)));
const canonicalCriterion = (c) => OBJECTIVE_CRITERIA.find(
  (x) => x.toLowerCase() === String(c || '').toLowerCase()) || null;
function cleanObjectiveDefs(raw, criteria = {}, previous = {}) {
  const out = {};
  const entries = Array.isArray(raw)
    ? raw.map((n) => [n, criteria?.[n] || previous?.[n]])
    : Object.entries(raw && typeof raw === 'object' ? raw : {});
  for (const [name, criterion] of entries.slice(0, 64))
    if (validName(name)) out[name] = canonicalCriterion(criterion) || 'dummy';
  return out;
}
function cleanTeamColours(raw, teams, previous = {}) {
  const source = raw && typeof raw === 'object' ? raw : previous;
  const out = {};
  for (const [team, colour] of Object.entries(source || {})) {
    const c = String(colour || '').toLowerCase();
    if (teams.has(team) && TEAM_COLOURS[c]) out[team] = c;
  }
  return out;
}
function cleanDisplays(raw, legacySidebar, objectives, previous = {}) {
  const out = { sidebar: null, list: null, belowName: null };
  const source = raw && typeof raw === 'object' ? raw : previous;
  for (const slot of DISPLAY_SLOTS) {
    const name = source?.[slot];
    if (name && objectives[name]) out[slot] = name;
  }
  if (legacySidebar && objectives[legacySidebar])
    out.sidebar = legacySidebar;
  return out;
}
function derivedScores(scores = state.scores, hp = state.health) {
  const out = { ...scores };
  for (const [name, criterion] of Object.entries(state.objectives))
    if (criterion === 'health' && Number.isFinite(hp))
      out[name] = Math.floor(Math.max(0, Math.min(MAX_HEALTH, hp)));
  return out;
}
export function objectiveScore(player, objective) {
  const criterion = state.objectives[objective];
  if (!criterion) return null;
  if (criterion === 'health') {
    const hp = player?.self ? state.health : player?.health;
    return Number.isFinite(hp)
      ? Math.floor(Math.max(0, Math.min(MAX_HEALTH, hp))) : null;
  }
  if (player?.self) return state.scores[objective] ?? null;
  return player?.scores?.[objective] ?? null;
}
export function teamColour(team) {
  return TEAM_COLOURS[state.teamColours[team]] || null;
}
export function displayObjective(slot) {
  return state.displayObjectives[slot] || null;
}
export function scoreboardInfo() {
  return { objectives: { ...state.objectives },
    displays: { ...state.displayObjectives },
    teams: [...state.teams],
    teamColours: { ...state.teamColours } };
}
function bumpCriterion(criterion) {
  let changed = false;
  for (const [name, c] of Object.entries(state.objectives))
    if (c === criterion) {
      state.scores[name] = (state.scores[name] || 0) + 1;
      changed = true;
    }
  if (changed) persistMeta();
  return changed;
}
// Shell reports a credited mob kill (melee/arrow/TNT; environmental
// deaths have no actor and don't count, as in Minecraft).
export function recordMobKill() { return bumpCriterion('totalKillCount'); }
function persistMeta() {
  try { localStorage.setItem(metaKey, JSON.stringify({
    tags: [...state.tags], team: state.team, scores: state.scores })); } catch {}
  state.hooks.forceStateSend?.(); // partner's selectors see it promptly
  renderScoreboard();
}
function persistObjectives() {
  // Dual format: the name array + sidebar `display` keep a 0.0.0.108
  // client able to read the registry; criteria/colours/displays ride
  // alongside for 0.0.0.109+.
  try { localStorage.setItem('vox-objectives', JSON.stringify({
    objectives: Object.keys(state.objectives),
    criteria: { ...state.objectives },
    teams: [...state.teams], teamColours: { ...state.teamColours },
    display: state.displayObjectives.sidebar,
    displays: { ...state.displayObjectives } })); } catch {}
  renderScoreboard();
}
try {
  const saved = JSON.parse(localStorage.getItem('vox-objectives') || 'null');
  if (saved) {
    state.objectives = cleanObjectiveDefs(saved.objectives, saved.criteria);
    state.teams = new Set((Array.isArray(saved.teams) ? saved.teams : [])
      .filter(validName).slice(0, 64));
    state.teamColours = cleanTeamColours(saved.teamColours, state.teams);
    state.displayObjectives = cleanDisplays(
      saved.displays, saved.display, state.objectives);
  }
} catch {}
export function meta() {
  return { tags: [...state.tags], team: state.team,
    scores: derivedScores(), health: state.health,
    level: window.VoxXP?.level?.() ?? 0,
    gamemode: state.mode };
}
let scoreboardEl = null;
export function renderScoreboard() {
  if (!scoreboardEl) {
    scoreboardEl = el('div',
      'position:fixed;right:10px;top:50%;transform:translateY(-50%);z-index:40;' +
      'background:rgba(0,0,0,.45);color:#fff;padding:8px 10px;min-width:130px;' +
      'font:600 14px system-ui,sans-serif;pointer-events:none;display:none;' +
      'border:2px solid rgba(255,255,255,.25)');
    scoreboardEl.id = 'vox-scoreboard';
    document.body.appendChild(scoreboardEl);
  }
  const obj = state.displayObjectives.sidebar;
  if (!obj || !state.objectives[obj] || state.dead ||
      document.body.classList.contains('menu-open')) {
    scoreboardEl.style.display = 'none'; return;
  }
  const esc = (t) => String(t).replace(/&/g, '&amp;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rows = enrichedPlayers().map((p) => ({
    name: p.username, colour: teamColour(p.team),
    score: objectiveScore(p, obj)
  })).filter((r) => r.score !== null)
    .sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)));
  const html = `<div style="text-align:center;color:#ffd75e;margin-bottom:4px">${esc(obj)}</div>` +
    rows.map((r) => `<div style="display:flex;justify-content:space-between;gap:14px">` +
      `<span${r.colour ? ` style="color:${r.colour}"` : ''}>${esc(r.name)}</span>` +
      `<span style="color:#ff5555">${r.score}</span></div>`).join('');
  if (scoreboardEl.innerHTML !== html) scoreboardEl.innerHTML = html;
  scoreboardEl.style.display = rows.length ? 'block' : 'none';
}
let spawnpointKey = 'vox-spawnpoint';
let lastDeathKey = 'vox-last-death';
// Recovery compass target (0.0.0.112): last death location,
// per-identity like the bed spawn.
export function setLastDeathLocation(pos) {
  if (!pos || ![pos.x, pos.y, pos.z].every(Number.isFinite)) return false;
  state.lastDeath = { x: pos.x, y: pos.y, z: pos.z, at: Date.now() };
  try { localStorage.setItem(lastDeathKey, JSON.stringify(state.lastDeath)); } catch {}
  return true;
}
export function lastDeathLocation() {
  return state.lastDeath ? { ...state.lastDeath } : null;
}
export function bindIdentity(key) {
  spawnpointKey = `vox-spawnpoint-${key}`;
  lastDeathKey = `vox-last-death-${key}`;
  try {
    const d = JSON.parse(localStorage.getItem(lastDeathKey) || 'null');
    state.lastDeath = (d && [d.x, d.y, d.z].every(Number.isFinite))
      ? { x: d.x, y: d.y, z: d.z, at: Number(d.at) || 0 } : null;
  } catch { state.lastDeath = null; }
  metaKey = `vox-meta-${key}`;
  try {
    const m = JSON.parse(localStorage.getItem(metaKey) || 'null');
    state.tags = new Set((m?.tags || [])
      .filter((t) => /^[\w-]{1,32}$/.test(t)).slice(0, 64));
    state.team = /^[\w-]{1,32}$/.test(m?.team || '') ? m.team : null;
    if (state.team) state.teams.add(state.team);
    state.scores = {};
    for (const [k, v] of Object.entries(m?.scores || {}).slice(0, 64))
      if (/^[\w-]{1,32}$/.test(k) && Number.isFinite(v)) state.scores[k] = clampScore(v);
  } catch { state.tags = new Set(); state.team = null; state.scores = {}; }
  renderScoreboard();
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
  state.lastPlayerDamage = null;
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
    // 147 covered touch: centre the floored cell + validate legality
    // (was teleporting to the block corner, sometimes inside it).
    const safe = window.VoxWorld?.safeSpawnNear?.(sp.x + 0.5, sp.y, sp.z + 0.5,
      { radius: 16 });
    if (safe) state.hooks.teleport?.(safe.x, safe.y, safe.z);
    else state.hooks.teleport?.(sp.x + 0.5, sp.y, sp.z + 0.5);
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
  // Smite / Bane of Arthropods (Minecraft): +2.5 per level, but only
  // against undead / spiders — the shell knows the mob type.
  if (mobHit && TOOL_DMG[held])
    dmg += state.hooks.meleeBonus?.(mobHit.sheep?.type) || 0;
  // Attack cooldown (Minecraft Java): swinging again before the weapon
  // has recovered scales damage down (20%..100%), so click-spam no
  // longer melts mobs/players. Swords recover fastest, axes slowest.
  if (charge < 1) dmg = Math.max(1, Math.round(dmg * (0.2 + 0.8 * charge * charge)));
  if (TOOL_DMG[held]) state.hooks.wearHeldTool?.([32, 33, 45, 51, 58].includes(held) ? 1 : 2); // sword 1, other tools 2
  if (mobHit) { state.hooks.damageMob?.(mobHit, dmg); return true; } // sheep etc.
  if (hit.crit) dmg = Math.round(dmg * 1.5 * 2) / 2; // 147 falling crit vs players
  // Knockback enchantment (Minecraft): each level launches further.
  const kbLvl = state.hooks.knockbackLvl?.() || 0;
  const dir = hit.direction && kbLvl
    ? { x: hit.direction.x * (1 + 0.55 * kbLvl), y: hit.direction.y,
        z: hit.direction.z * (1 + 0.55 * kbLvl) }
    : hit.direction || null;
  sendDamage(hit, dmg, dir, '', { crit: Boolean(hit.crit) });
  return true;
}
function sendDamage(hit, dmg, direction, attackerSuffix = '', extra = {}) {
  const payload = {
    target: hit.id, amount: dmg, knockback: direction || null,
    weapon: state.hooks.heldItem?.() || 0, // axe disables shields (Minecraft)
    attacker: (state.hooks.self?.()?.username || 'a player') + attackerSuffix,
    attackerId: state.hooks.myId?.() || null, ...extra
  };
  state.hooks.sendEvent?.('damage', payload);
  // No kill credit here: prediction from stale health credited kills
  // that armour/Protection/absorption/i-frames prevented (audit P1).
  // The victim's death broadcast carries killerId + cause, and the
  // killer credits itself in handleRemoteEvent('death').
  return payload;
}
// Ranged hit (bow arrow, shell-simulated): same damage broadcast contract
// as melee — target/amount/knockback/attacker — so red flash, knockback,
// kill attribution ("was slain by X's arrow") and kill credit all reuse
// the melee path. Returns the payload (testability).
export function rangedHit(hit, amount, direction, opts = {}) {
  if (state.dead || !hit?.id || !(amount > 0)) return null;
  addExhaustion(0.1);
  return sendDamage(hit, Math.round(amount), direction, "'s arrow",
    { kind: 'projectile', ignite: opts.ignite || 0 }); // Flame (Minecraft)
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
  // 508: Minecraft duration "infinite" (probe508 refused it).
  const infinite = seconds === 'infinite' || seconds === Infinity;
  state.effects[n] = { until: infinite ? Infinity
      : performance.now() + Math.max(1, Math.min(3600, seconds || 30)) * 1000,
    amplifier: Math.max(0, Math.min(9, amplifier | 0)), lastTick: performance.now() };
  if (n === 'absorption') { // Minecraft: Absorption I = +4 HP gold hearts
    state.absorption = Math.max(state.absorption,
      4 * (state.effects[n].amplifier + 1));
    renderHearts();
  }
  return true;
}
export function clearEffects(name) {
  // 508: /effect clear <target> <effect> clears just that one
  // (probe508: it cleared everything, even for a bogus name).
  if (name !== undefined && name !== null) {
    const n = String(name).toLowerCase().replace(/^minecraft:/, '');
    if (!EFFECTS.includes(n) || !activeEffect(n)) return 0;
    delete state.effects[n];
    if (n === 'absorption') state.absorption = 0;
    renderHearts(); return 1;
  }
  const had = Object.keys(state.effects).length;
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
      now - state.regenTick >= (state.hunger >= 20 && state.saturation > 0 ? 1000 : 4000)) {
    // 538 Azure: passive regen way too strong vs lava/fire.
    // Fast regen 1 HP/s (was 2), exhaustion 3/heal drains
    // saturation fast; slow regen 1 HP/4s at hunger 18+; none below.
    state.regenTick = now; heal(1); addExhaustion(state.hunger >= 20 && state.saturation > 0 ? 3 : 6);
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
  // 702 (Crimson cover): amplifier + seconds left for HUD chips.
  detail: () => Object.fromEntries(
    Object.keys(state.effects).filter((n) => activeEffect(n))
      .map((n) => { const e = state.effects[n]; return [n, {
        amplifier: e.amplifier,
        secsLeft: e.until === Infinity ? Infinity
          : Math.max(0, Math.ceil((e.until - performance.now()) / 1000)) }]; })),
  speedMultiplier: () => { let m = 1; const s = activeEffect('speed'), sl = activeEffect('slowness');
    if (s) m *= 1 + 0.2 * (s.amplifier + 1);
    if (sl) m *= Math.max(0.1, 1 - 0.15 * (sl.amplifier + 1));
    return m; },
  jumpMultiplier: () => { const j = activeEffect('jump_boost');
    return j ? 1 + 0.18 * (j.amplifier + 1) : 1; }
};
// --- Weather (/weather): shell renders rain/thunder via VoxWeather --------
// Advance a day fraction by real elapsed time (0.0.0.120 rates: day
// half 1200s, night half 600s, full cycle 1800s — mirrors world.js).
function advanceFraction(fraction, elapsedMs) {
  const f = ((fraction % 1) + 1) % 1;
  const cycle = f < 0.5 ? f * 2400 : 1200 + (f - 0.5) * 1200;
  const c = (((cycle + elapsedMs / 1000) % 1800) + 1800) % 1800;
  return c < 1200 ? c / 2400 : 0.5 + (c - 1200) / 1200;
}
function currentFraction() {
  const live = window.VoxWorld?.timeOfDay?.();
  if (Number.isFinite(live)) return live;
  if (!state.timeAnchor) return null;
  return state.gamerules.doDaylightCycle
    ? advanceFraction(state.timeAnchor.fraction, Date.now() - state.timeAnchor.at)
    : state.timeAnchor.fraction;
}
export function setWeather(mode, seconds, endsAt) {
  let m = String(mode || '').toLowerCase();
  if (!['clear', 'rain', 'thunder'].includes(m)) return false;
  // An already-expired shared end time means clear (0.0.0.128): a late
  // joiner/reload after expiry used to restart a fresh 5 minutes.
  if (m !== 'clear' && Number.isFinite(endsAt) && endsAt <= Date.now()
      && !(Number.isFinite(seconds) && seconds > 0)) m = 'clear';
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
    // Expiry is a world change too (0.0.0.128): broadcast it so a peer
    // whose timer was throttled/asleep clears, and the newer stamp
    // stops a stale rain snapshot resurrecting the weather.
    state.weatherTimer = setTimeout(() => {
      setWeather('clear'); broadcastWorldSettings();
    }, dur * 1000);
  }
  persistWorldSettings();
  return true;
}

// --- Shared world settings (0.0.0.79) ---------------------------------
// /difficulty, /gamerule, /time and /weather used to be per-client:
// Azure on peaceful and Gold on hard meant hostiles obeyed whoever
// spawned them, and a late joiner saw a different time of day. Now a
// change broadcasts to everyone, and on join the shell asks peers for
// a snapshot; the copy with the newest updatedAt wins.
export function worldSettings() {
  return { difficulty: state.difficulty,
    defaultGamemode: state.defaultGamemode,
    gamerules: { ...state.gamerules },
    weather: state.weather, weatherEndsAt: state.weatherEndsAt,
    updatedAt: state.worldUpdatedAt,
    worldspawn: state.worldspawn, worldborder: state.worldborder,
    objectives: { ...state.objectives }, teams: [...state.teams],
    teamColours: { ...state.teamColours },
    displayObjective: state.displayObjectives.sidebar,
    displayObjectives: { ...state.displayObjectives },
    metaUpdatedAt: state.metaUpdatedAt,
    alwaysDay: !state.gamerules.doDaylightCycle,
    timeFraction: currentFraction(), sentAt: Date.now() };
}
function persistWorldSettings() {
  try {
    localStorage.setItem('vox-difficulty', state.difficulty);
    localStorage.setItem('vox-default-gamemode',
      state.defaultGamemode); // 513
    localStorage.setItem('vox-gamerules', JSON.stringify(state.gamerules));
    localStorage.setItem('vox-world-updated', String(state.worldUpdatedAt));
    localStorage.setItem('vox-weather', JSON.stringify(
      { mode: state.weather, endsAt: state.weatherEndsAt }));
    const f = currentFraction();
    if (Number.isFinite(f)) {
      state.timeAnchor = { fraction: f, at: Date.now() };
      localStorage.setItem('vox-time-anchor', JSON.stringify(state.timeAnchor));
    }
  } catch {}
}
export function applyWorldSettings(p, opts = {}) {
  if (!p || typeof p !== 'object') return false;
  // Registry (objectives/teams/sidebar) has its OWN timestamp, checked
  // before the world-settings staleness guard: a stale peer changing a
  // gamerule must not roll back newer objectives (0.0.0.108 audit).
  // Clamp a fast-clock peer's timestamp so it can't poison the
  // newest-wins guard one-way (audit P2).
  const metaAt = Math.min(Number(p.metaUpdatedAt) || 0, Date.now());
  if (((Array.isArray(p.objectives)) ||
        (p.objectives && typeof p.objectives === 'object')) &&
      (opts.force || metaAt > state.metaUpdatedAt)) {
    const prevObjectives = state.objectives;
    const prevColours = state.teamColours;
    const prevDisplays = state.displayObjectives;
    state.objectives = cleanObjectiveDefs(
      p.objectives, p.criteria, prevObjectives);
    state.teams = new Set((Array.isArray(p.teams) ? p.teams : [])
      .filter(validName).slice(0, 64));
    if (state.team) state.teams.add(state.team);
    state.teamColours = cleanTeamColours(
      p.teamColours, state.teams, prevColours);
    state.displayObjectives = cleanDisplays(p.displayObjectives,
      p.displayObjective, state.objectives, prevDisplays);
    // Prune scores whose objective was removed (0.0.0.110 audit):
    // otherwise re-adding the name resurrects the partner's old score
    // while the remover's is gone.
    for (const name of Object.keys(state.scores))
      if (!(name in state.objectives)) delete state.scores[name];
    state.metaUpdatedAt = Math.max(metaAt, state.metaUpdatedAt);
    try { localStorage.setItem('vox-meta-updated', String(state.metaUpdatedAt)); } catch {}
    persistObjectives();
  }
  const at = Math.min(Number(p.updatedAt) || 0, Date.now()); // fast-clock clamp, like meta (audit)
  // Stale copy loses. Equal stamp: normally the same change echoing
  // back, but a join-sync answer with our stamp still applies
  // (0.0.0.128) — it is idempotent and fills anything a reload lost.
  if (!opts.force && (at < state.worldUpdatedAt ||
      (at === state.worldUpdatedAt && at !== 0 && !opts.joinSync))) return false;
  if (['peaceful', 'easy', 'normal', 'hard'].includes(p.difficulty))
    state.difficulty = p.difficulty;
  // 513: default gamemode syncs as a world setting; applying it
  // never changes a current player's mode.
  if (['survival', 'creative', 'adventure', 'spectator']
      .includes(p.defaultGamemode))
    state.defaultGamemode = p.defaultGamemode;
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
  if (state.difficulty === 'peaceful') heal();
  if (p.weather) setWeather(p.weather, p.seconds, p.weatherEndsAt);
  // Time + freeze as one step (0.0.0.128): freezing first pinned the
  // OLD local fraction until the time packet landed, and a settings
  // packet without a fraction froze at local epoch-now. Frozen target:
  // set the fraction, then freeze on it. Running target: unfreeze,
  // then set the (drift-advanced) fraction.
  const targetFraction = Number.isFinite(p.timeFraction)
    ? (state.gamerules.doDaylightCycle && Number.isFinite(p.sentAt)
        ? advanceFraction(p.timeFraction, Math.max(0, Date.now() - p.sentAt))
        : ((p.timeFraction % 1) + 1) % 1)
    : null;
  if (!state.gamerules.doDaylightCycle) {
    if (targetFraction !== null) window.VoxWorld?.setTimeOfDay?.(targetFraction);
    window.VoxWorld?.setDaylightCycle?.(false);
    // No fraction in the packet and we just froze: if that pinned a
    // night fraction from a stale local clock, alwaysday intent is day.
    if (targetFraction === null && p.alwaysDay)
      window.VoxWorld?.setTimeOfDay?.(3000 / 24000); // bright morning
  } else {
    window.VoxWorld?.setDaylightCycle?.(true);
    if (targetFraction !== null) window.VoxWorld?.setTimeOfDay?.(targetFraction);
  }
  persistWorldSettings();
  if (opts.announce) killFeed(`🌍 World settings synced: ${state.difficulty}`);
  return true;
}
function broadcastWorldSettings() {
  state.worldUpdatedAt = Date.now();
  persistWorldSettings();
  state.hooks.sendCommandEffect?.('all', 'world-settings', worldSettings());
}
// Registry changes bump only the registry timestamp.
function broadcastMeta() {
  state.metaUpdatedAt = Date.now();
  try { localStorage.setItem('vox-meta-updated', String(state.metaUpdatedAt)); } catch {}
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
    const hpBefore = state.health + state.absorption;
    damage(Math.max(0, Math.min(20, payload.amount || 2)),
      payload.attacker || payload.by || 'a player',
      { cause: 'player', attackerId: payload.attackerId || payload.id || null,
        attackerName: payload.attacker || payload.by || 'a player',
        knockback: payload.knockback || null, crit: Boolean(payload.crit),
        kind: ['explosion', 'projectile', 'thorns', 'fire'].includes(payload.kind)
          ? payload.kind : null,
        ignite: Math.max(0, Math.min(8, payload.ignite || 0)) });
    // 147: i-frame/armour-negated hits no longer launch you anyway.
    const landed = state.health + state.absorption < hpBefore || state.dead;
    if (landed && payload.knockback && !state.dead && !state.creative && state.mode !== 'spectator')
      state.hooks.applyKnockback?.(payload.knockback);
  } else if (event === 'death') {
    killFeed(payload.message
      ? `☠️ ${payload.username || 'A player'} ${payload.message}`
      : `☠️ ${payload.username || 'A player'} was slain by ${payload.killer || payload.by || 'the world'}`);
    // Authoritative kill credit: once per victim deathSeq, only for
    // cause 'player' naming me — never for /kill or /damage.
    const me = state.hooks.myId?.();
    const key = `${payload.id}:${payload.deathSeq}`;
    if (payload.cause === 'player' && payload.killerId && me &&
        payload.killerId === me && payload.id !== me &&
        !state.creditedDeaths.includes(key)) {
      state.creditedDeaths.push(key);
      if (state.creditedDeaths.length > 64) state.creditedDeaths.shift();
      state.score.kills += 1;
      bumpCriterion('playerKillCount');
      bumpCriterion('totalKillCount');
      window.VoxXP?.gain?.(7);
      killFeed(`⚔️ You slew ${payload.username || 'a player'} (+7 XP)`);
    }
  } else if (event === 'command-effect') {
    const me = state.hooks.myId?.();
    // Id-only targeting (0.0.0.113 audit): a username target hit
    // BOTH namesakes; senders have sent ids since 0.0.0.108.
    if (payload.target !== 'all' && payload.target !== me) return;
    if (payload.effect === 'heal') heal(Math.min(MAX_HEALTH, payload.amount || MAX_HEALTH));
    else if (payload.effect === 'feed') feed(20, 5);
    else if (payload.effect === 'damage') {
      // 512: at-position knockback rides the payload; amount is
      // finite-checked so a crafted packet cannot send Infinity.
      const amt = Number.isFinite(payload.amount)
        ? Math.max(0, Math.min(1000, payload.amount)) : 0;
      const before = state.health + state.absorption;
      damage(amt, 'the /damage command',
        { cause: 'command', bypassIframes: true,
          attackerId: payload.id || null });
      const at = Array.isArray(payload.at) &&
        payload.at.every(Number.isFinite) ? payload.at : null;
      const pos = state.hooks.self?.()?.pos;
      if (at && pos && !state.dead &&
          state.health + state.absorption < before) {
        const dx = pos.x - at[0], dz = pos.z - at[2];
        const len = Math.hypot(dx, dz);
        if (len > 0.01) state.hooks.applyKnockback?.(
          { x: dx / len * 6, z: dz / len * 6, y: 4.4 });
      }
    }
    else if (payload.effect === 'clear') state.hooks.clearInventory?.(payload.block || null, payload.maxCount ?? null);
    else if (payload.effect === 'particle' &&
        Object.hasOwn(PARTICLE_TYPES, payload.particle || '') &&
        [payload.x, payload.y, payload.z].every(Number.isFinite) &&
        Math.abs(payload.x) <= 100000 && Math.abs(payload.z) <= 100000 &&
        payload.y >= -64 && payload.y <= 512) {
      // 512: /particle sent to a viewer. Same name/bounds/count
      // validation as the local form.
      window.VoxParticles?.spawn?.(payload.x, payload.y, payload.z,
        PARTICLE_TYPES[payload.particle],
        { count: Math.max(1, Math.min(200, payload.count || 10)) });
    }
    else if (payload.effect === 'bossbar') {
      // 513: a bossbar sent to me as a viewer. Same validation as
      // the local form; a bar I created is never overwritten or
      // removed by a peer's copy.
      const removeId = bossbarId(payload.remove);
      if (removeId) {
        if (state.bossbars[removeId] &&
            !state.bossbars[removeId].mine) {
          delete state.bossbars[removeId];
          renderBossbars();
        }
      } else {
        // 518: drop any component BEFORE cleaning, or the
        // viewer's own score/selector resolves into the name.
        const rawBar518 = payload.bar &&
          typeof payload.bar === 'object'
          ? { ...payload.bar, nameComponent: null }
          : payload.bar;
        const bar = cleanBossbar(rawBar518);
        // 516: a peer flood past 64 total bars is ignored (an
        // update to a bar already held still lands).
        if (bar && !state.bossbars[bar.id]?.mine &&
            (state.bossbars[bar.id] ||
             Object.keys(state.bossbars).length < 64)) {
          bar.mine = false;
          bar.nameComponent = null; // 518: creator resolves it
          bar.viewers = ['@self'];
          state.bossbars[bar.id] = bar;
          renderBossbars();
        }
      }
    }
    else if (payload.effect === 'tellraw' &&
        typeof payload.text === 'string' && payload.text)
      killFeed(payload.text.slice(0, 240)); // 513
    else if (payload.effect === 'replace-slot' &&
        /^(mainhand|offhand|armor\.(head|chest|legs|feet)|hotbar\.[0-8]|inventory\.(?:[0-9]|1[0-9]|2[0-6]))$/
          .test(payload.slot || '')) {
      // 511: /item replace sent to a remote. Same validation as
      // the local form — ungiveable variants and armour in the
      // wrong slot never land.
      const gid = blockId(payload.block);
      const armourAt = { 'armor.head': 0, 'armor.chest': 1,
        'armor.legs': 2, 'armor.feet': 3 }[payload.slot];
      if (gid !== null && !UNGIVEABLE_IDS.includes(gid) &&
          (armourAt === undefined || gid === 0 ||
           armourSlotOf(gid) === armourAt))
        state.hooks.replaceSlot?.(payload.slot, payload.block,
          Math.max(1, Math.min(64, payload.count || 1)));
    }
    else if (payload.effect === 'xp') {
      if (payload.levels && payload.set) window.VoxXP?.setLevels?.(payload.amount || 0);
      else if (payload.levels) window.VoxXP?.addLevels?.(payload.amount || 0);
      else if (payload.set) window.VoxXP?.setTotal?.(payload.amount || 0);
      else window.VoxXP?.gain?.(payload.amount || 0);
    }
    else if (payload.effect === 'kill')
      damage(MAX_HEALTH, 'the /kill command',
        { force: true, cause: 'command', attackerId: payload.id || null });
    else if (payload.effect === 'enchant')
      window.VoxEnchant?.setHeld?.(String(payload.name || ''), payload.level | 0);
    else if (payload.effect === 'give') { const gid = blockId(payload.block); if (gid && ![16, 17, 20, 21, 79, 95, 96, 97, 102, 103, 104, 106, 107, 108, 110, 111, 112, 114, 115, 136, 137, 138, 139, 140, 141, 163, 164, 165, 167, 168, 170, 171, 173, 174, 175, 177, 178, 182, 183, 184, 186, 187, 210, 212, 214, 217, 218, 219, 221, 222, 223, 224, 226, 227, 228, 229, 230, 231, 232].includes(gid)) state.hooks.give?.(payload.block, Math.max(1, Math.min(640, payload.count || 1))); }
    else if (payload.effect === 'gamemode' && payload.mode) setGamemode(payload.mode);
    else if (payload.effect === 'tp' && payload.pos) {
      // 508: rotation rides the payload (Minecraft degrees);
      // old payloads without rot keep the current facing.
      const r = payload.rot;
      const rot = r && Number.isFinite(r.yaw) && Number.isFinite(r.pitch)
        ? { yaw: r.yaw, pitch: r.pitch,
            yawRel: Boolean(r.yawRel), pitchRel: Boolean(r.pitchRel) }
        : undefined;
      state.hooks.teleport?.(payload.pos.x, payload.pos.y, payload.pos.z, rot);
    }
    else if (payload.effect === 'effect' && payload.name) applyEffect(payload.name, payload.seconds, payload.amplifier);
    else if (payload.effect === 'effect-clear') clearEffects(payload.name);
    else if (payload.effect === 'weather' && payload.weather) {
      setWeather(payload.weather, payload.seconds, payload.weatherEndsAt);
      // Stamp our copy too, so a later join snapshot from us isn't
      // stale-stamped behind the weather change (0.0.0.80).
      if (Number.isFinite(payload.updatedAt))
        state.worldUpdatedAt = Math.max(state.worldUpdatedAt,
          Math.min(payload.updatedAt, Date.now()));
      persistWorldSettings();
    }
    else if (payload.effect === 'world-settings') applyWorldSettings(payload, { announce: true });
    else if (payload.effect === 'time' && Number.isFinite(payload.fraction)) {
      window.VoxWorld?.setTimeOfDay?.(((payload.fraction % 1) + 1) % 1);
      if (Number.isFinite(payload.updatedAt))
        state.worldUpdatedAt = Math.max(state.worldUpdatedAt,
          Math.min(payload.updatedAt, Date.now()));
      persistWorldSettings(); // anchor survives reload (0.0.0.128)
    }
    else if (payload.effect === 'title' &&
        (payload.text || ['clear', 'reset', 'times'].includes(payload.kind)))
      showTitle(payload.kind === 'times' ? payload.times : payload.text,
        ['subtitle', 'actionbar', 'clear', 'reset', 'times']
          .includes(payload.kind) ? payload.kind : 'title');
    else if (payload.effect === 'tag' && /^[\w-]{1,32}$/.test(payload.name || '')) {
      if (payload.op === 'add' && state.tags.size < 64) state.tags.add(payload.name);
      else if (payload.op === 'remove') state.tags.delete(payload.name);
      persistMeta();
    }
    else if (payload.effect === 'team') {
      state.team = /^[\w-]{1,32}$/.test(payload.team || '') ? payload.team : null;
      if (state.team) state.teams.add(state.team);
      persistMeta();
    }
    else if (payload.effect === 'playsound' && payload.name) {
      // 507: volume/pitch/position ride the payload; a positioned
      // sound fades with distance from me (Minecraft: audible to
      // 16 x volume blocks). Old payloads (name only) still play.
      const vol = Number.isFinite(payload.vol)
        ? Math.max(0, Math.min(10, payload.vol)) : 1;
      const pitch = Number.isFinite(payload.pitch)
        ? Math.max(0.5, Math.min(2, payload.pitch)) : 1;
      let eff = Math.min(1, vol);
      const me = state.hooks.self?.()?.pos, at = payload.pos;
      if (at && me && [at.x, at.y, at.z].every(Number.isFinite)) {
        const d = Math.hypot(at.x - me.x, at.y - me.y, at.z - me.z);
        eff = vol * Math.max(0, 1 - d / (16 * Math.max(vol, 0.01)));
      }
      if (eff > 0.01) window.VoxHandles?.audio?.play?.(
        String(payload.name).toLowerCase(),
        { vol: Math.min(1, eff), pitch });
    }
    else if (payload.effect === 'score' && /^[\w-]{1,32}$/.test(payload.objective || '') &&
        state.objectives[payload.objective] &&
        state.objectives[payload.objective] !== 'health') {
      // Defined non-health objectives only (0.0.0.110 audit; 510:
      // deathCount etc. sent to a remote were silently dropped
      // because only dummy was accepted, though local set works).
      // Ghost scores for undefined/health criteria never persist.
      const v = clampScore(payload.value);
      if (payload.op === 'set') state.scores[payload.objective] = v;
      else if (payload.op === 'add') state.scores[payload.objective] = clampScore((state.scores[payload.objective] || 0) + v);
      else if (payload.op === 'remove') state.scores[payload.objective] = clampScore((state.scores[payload.objective] || 0) - v);
      else if (payload.op === 'reset') delete state.scores[payload.objective];
      persistMeta();
    }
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
    cheer: 'cheers 🎉', sit: 'sits down 🪑', spin: 'spins 🌀',
    clap: 'claps 👏' // 507: was missing — "You does clap" (probe507)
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
    tags: [...state.tags], team: state.team, scores: { ...state.scores },
    gamemode: state.mode,
    absorption: state.absorption,
    absorptionFor: abs ? Math.max(0, (abs.until - performance.now()) / 1000) : 0 };
}
export function importState(saved = {}) {
  if (saved.gamemode && saved.gamemode !== state.mode) setGamemode(saved.gamemode);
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
  // Tags/team/scores ride player_state too (cross-device); an older
  // save without them must not wipe the local meta store.
  if (Array.isArray(saved.tags) || saved.team !== undefined || saved.scores) {
    if (Array.isArray(saved.tags))
      state.tags = new Set(saved.tags
        .filter((t) => /^[\w-]{1,32}$/.test(t)).slice(0, 64));
    if (saved.team !== undefined)
      state.team = /^[\w-]{1,32}$/.test(saved.team || '') ? saved.team : null;
    if (state.team) state.teams.add(state.team);
    if (saved.scores && typeof saved.scores === 'object') {
      state.scores = {};
      for (const [k, v] of Object.entries(saved.scores).slice(0, 64))
        if (/^[\w-]{1,32}$/.test(k) && Number.isFinite(v)) state.scores[k] = clampScore(v);
    }
    persistMeta();
  }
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
  'redstone ore': 199, 'redstone dust': 200, redstone: 200,
  compass: 201, clock: 202, 'redstone block': 203,
  'block of redstone': 203, 'recovery compass': 204,
  'empty map': 205, map: 206, 'filled map': 206,
  'cartography table': 207,
  // 460: ids 208-240 were missing here, so
  // /give lever|sugar|brewing_stand|... all
  // said "Unknown block" (probe460 on 459)
  // though the items exist in help,
  // autocomplete and the shell resolver.
  'oak sapling': 208, lever: 209,
  'redstone lamp': 211, 'stone button': 213,
  'stone pressure plate': 215, piston: 216,
  'sticky piston': 220, 'redstone repeater': 225,
  slimeball: 233, 'brewing stand': 234,
  'glass bottle': 235, potion: 236, sugar: 237,
  'nether wart': 238, 'blaze powder': 239,
  'fermented spider eye': 240,
  // 665 (Crimson cover, announced in Ember): 664 stripped log /
  // dirt path and 665 lead / saddle were missing here, so /give
  // said "Unknown block" though the items exist.
  'stripped oak log': 241, 'dirt path': 242, lead: 243, saddle: 244,
  'leather helmet': 120, 'leather chestplate': 121, 'leather leggings': 122,
  // Minecraft Java ids people actually type:
  'grass block': 1, 'oak log': 4, 'oak planks': 5, 'oak leaves': 6,
  bricks: 9, glowstone: 12, 'snow block': 13, 'oak boat': 23, cobble: 10
};
function blockId(name) {
  const n = String(name || '').toLowerCase().replace(/^minecraft:/, '').replace(/_/g, ' ');
  if (Object.hasOwn(BLOCK_IDS, n)) return BLOCK_IDS[n];
  const id = parseInt(n, 10);
  return String(id) === n && id >= 0 && id <= 244 ? id : null; // 665: ids now run to 244
}
// 511: variants that exist in the world but are not items (the same
// list /give and the remote give receiver refuse inline).
const UNGIVEABLE_IDS = [16, 17, 20, 21, 79, 95, 96, 97, 102, 103, 104,
  106, 107, 108, 110, 111, 112, 114, 115, 136, 137, 138, 139, 140, 141,
  163, 164, 165, 167, 168, 170, 171, 173, 174, 175, 177, 178, 182, 183,
  184, 186, 187, 210, 212, 214, 217, 218, 219, 221, 222, 223, 224, 226,
  227, 228, 229, 230, 231, 232];
// Armour ids run head/chest/legs/feet per material (511).
const armourSlotOf = (id) =>
  [[64, 67], [68, 71], [72, 75], [120, 123]]
    .reduce((found, [lo, hi]) =>
      id >= lo && id <= hi ? id - lo : found, -1);
// 512: /particle names -> burst colour block ids (the shell's
// PARTICLE_COLOURS). Only these names exist; anything else is
// refused instead of spawning a generic burst under a false name.
const PARTICLE_TYPES = { flame: 38, heart: 9, happy_villager: 6,
  smoke: 3, cloud: 13, splash: 8, bubble: 8, crit: 12,
  enchant: 12, lava: 20, snowflake: 13, note: 12, explosion: 3,
  poof: 13, portal: 151, angry_villager: 9, falling_water: 8,
  ash: 3, soul: 8, glow: 12, end_rod: 13, cherry_leaves: 6 };

// Selector engine (0.0.0.108, Minecraft): @s/@p/@n/@r/@a/@e with
// validated arguments. Unknown or malformed arguments are an ERROR,
// never silently ignored — '@a[tag=red]' used to match everyone (and
// return just you), so /kill @a[tag=red] killed the author. Supported:
// name, type, distance, limit, sort, gamemode, level, tag, team,
// scores={obj=range}, x/y/z + dx/dy/dz volume. '!' negates name,
// gamemode, tag and team (tag= means untagged, team= means teamless).
// Only players exist as selector targets (mobs aren't commandable).
const SELECTOR_ARGS = ['name', 'type', 'distance', 'limit', 'sort',
  'gamemode', 'level', 'tag', 'team', 'scores', 'x', 'y', 'z', 'dx', 'dy', 'dz'];
function parseRange(v, { int = false } = {}) {
  const num = int ? /^-?\d+$/ : /^-?\d+(\.\d+)?$/;
  if (v.includes('..')) {
    const parts = v.split('..');
    if (parts.length !== 2) return null; // 0..2..99 is malformed
    const [a, b] = parts;
    if ((a && !num.test(a)) || (b && !num.test(b)) || (!a && !b)) return null;
    const lo = a ? Number(a) : -Infinity, hi = b ? Number(b) : Infinity;
    if (lo > hi) return null; // 5..3 matches nobody: say so
    return { lo, hi };
  }
  if (!num.test(v)) return null;
  return { lo: Number(v), hi: Number(v) };
}
const inRange = (r, v) => v >= r.lo && v <= r.hi;
function enrichedPlayers() {
  const players = state.hooks.players?.() || [];
  const me = players.find((p) => p.self) ||
    { id: state.hooks.myId?.(), username: 'you', self: true,
      pos: state.hooks.self?.()?.pos };
  // Self meta always comes from local state (shell may lag a packet).
  const mine = meta();
  const list = players.length ? players : [me];
  return list.map((p) => p.self
    ? { ...p, tags: mine.tags, team: mine.team, scores: mine.scores,
        health: state.health, dead: state.dead,
        level: mine.level, gamemode: mine.gamemode }
    : { tags: [], team: null, scores: {}, level: 0, dead: false,
        gamemode: 'survival', ...p })
    .map((p) => ({ ...p, scores: derivedScores(p.scores || {}, p.health) }));
}
export function resolveTargets(selector) {
  state.selectorError = null;
  const players = enrichedPlayers();
  const me = players.find((p) => p.self) || players[0];
  if (!selector) return [me];
  if (!selector.startsWith('@')) {
    const name = selector.toLowerCase();
    const hits = players.filter((p) => p.username?.toLowerCase() === name);
    if (hits.length > 1) { // namesakes: never silently pick the first (audit)
      state.selectorError =
        `'${selector}' matches ${hits.length} players with that name — use @a[name=${selector}] to target all of them`;
      return [];
    }
    return hits;
  }
  const m = selector.match(/^@([a-z])(?:\[(.*)\])?$/);
  if (!m || !'saprne'.includes(m[1])) {
    state.selectorError = `Unknown selector '${selector}' — use @s @p @a @r @n @e`;
    return [];
  }
  const kind = m[1];
  let pool = kind === 's' ? [me] : [...players];
  let hasLimit = false;
  const dist = (p) => p.pos && me.pos
    ? Math.hypot(p.pos.x - me.pos.x, p.pos.y - me.pos.y, p.pos.z - me.pos.z)
    : Infinity;
  if (m[2] !== undefined) {
    if (!m[2].trim()) {
      state.selectorError = `Empty selector arguments in ${selector}`;
      return [];
    }
    // Split args on commas not inside scores={...}.
    const parts = []; let depth = 0, cur = '';
    for (const ch of m[2]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; }
      else cur += ch;
    }
    parts.push(cur); // trailing comma -> empty part -> error below
    const opts = {};
    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq === -1) {
        state.selectorError = `Invalid selector argument '${part.trim()}' in ${selector}`;
        return [];
      }
      const k = part.slice(0, eq).trim(), v = part.slice(eq + 1).trim();
      if (!SELECTOR_ARGS.includes(k)) {
        state.selectorError = `Unknown selector argument '${k}' in ${selector} — supported: ${SELECTOR_ARGS.join(', ')}`;
        return [];
      }
      if (k in opts && k !== 'tag') {
        state.selectorError = `Duplicate selector argument '${k}' in ${selector}`;
        return [];
      }
      (opts[k] ||= []).push(v);
    }
    const bad = (k, v) => {
      state.selectorError = `Invalid ${k} value '${v}' in ${selector}`;
      return [];
    };
    let origin = me.pos ? { ...me.pos } : null;
    for (const axis of ['x', 'y', 'z']) {
      if (!opts[axis]) continue;
      if (!/^-?\d+(\.\d+)?$/.test(opts[axis][0])) return bad(axis, opts[axis][0]);
      origin = origin || { x: 0, y: 0, z: 0 };
      origin[axis] = Number(opts[axis][0]);
    }
    const distFrom = (p) => p.pos && origin
      ? Math.hypot(p.pos.x - origin.x, p.pos.y - origin.y, p.pos.z - origin.z)
      : Infinity;
    if (opts.type) {
      const t = opts.type[0].toLowerCase().replace(/^minecraft:/, '');
      if (t === '!player') pool = [];
      else if (t !== 'player') return bad('type', opts.type[0] + ' (only players are selectable)');
    }
    if (opts.name) {
      const v = opts.name[0], neg = v.startsWith('!');
      const want = (neg ? v.slice(1) : v).toLowerCase();
      if (!want) return bad('name', v);
      pool = pool.filter((p) =>
        (p.username?.toLowerCase() === want) !== neg);
    }
    if (opts.gamemode) {
      const v = opts.gamemode[0].toLowerCase(), neg = v.startsWith('!');
      const want = neg ? v.slice(1) : v;
      if (!['survival', 'creative', 'adventure', 'spectator'].includes(want))
        return bad('gamemode', opts.gamemode[0]);
      pool = pool.filter((p) => (p.gamemode === want) !== neg);
    }
    for (const v of opts.tag || []) {
      const neg = v.startsWith('!'), want = neg ? v.slice(1) : v;
      if (want && !/^[\w-]{1,32}$/.test(want)) return bad('tag', v);
      pool = pool.filter((p) => {
        const has = want ? (p.tags || []).includes(want) : !(p.tags || []).length;
        return neg ? !has : has;
      });
    }
    if (opts.team) {
      const v = opts.team[0], neg = v.startsWith('!');
      const want = neg ? v.slice(1) : v;
      if (want && !/^[\w-]{1,32}$/.test(want)) return bad('team', v);
      pool = pool.filter((p) => {
        const has = want ? p.team === want : !p.team;
        return neg ? !has : has;
      });
    }
    if (opts.distance) {
      const r = parseRange(opts.distance[0]);
      if (!r || r.hi < 0 || (Number.isFinite(r.lo) && r.lo < 0))
        return bad('distance', opts.distance[0]);
      pool = pool.filter((p) => inRange(r, distFrom(p)));
    }
    if (opts.level) {
      const r = parseRange(opts.level[0], { int: true });
      if (!r) return bad('level', opts.level[0]);
      pool = pool.filter((p) => inRange(r, p.level || 0));
    }
    if (opts.scores) {
      const v = opts.scores[0];
      const inner = v.match(/^\{(.*)\}$/);
      if (!inner || !inner[1]) return bad('scores', v);
      for (const kv of inner[1].split(',')) {
        const eq = kv.indexOf('=');
        if (eq === -1) return bad('scores', v);
        const obj = kv.slice(0, eq).trim(), rv = kv.slice(eq + 1).trim();
        const r = parseRange(rv, { int: true });
        if (!/^[\w-]{1,32}$/.test(obj) || !r) return bad('scores', v);
        // No score in the objective = no match (Minecraft).
        pool = pool.filter((p) => p.scores && obj in p.scores &&
          inRange(r, p.scores[obj]));
      }
    }
    if (opts.dx || opts.dy || opts.dz) {
      if (!origin) return bad('dx/dy/dz', 'no position');
      const d = {};
      for (const axis of ['dx', 'dy', 'dz']) {
        d[axis] = opts[axis] ? Number(opts[axis][0]) : 0;
        if (!Number.isFinite(d[axis])) return bad(axis, opts[axis][0]);
      }
      pool = pool.filter((p) => p.pos &&
        p.pos.x >= Math.min(origin.x, origin.x + d.dx) &&
        p.pos.x <= Math.max(origin.x, origin.x + d.dx) + 1 &&
        p.pos.y >= Math.min(origin.y, origin.y + d.dy) &&
        p.pos.y <= Math.max(origin.y, origin.y + d.dy) + 1 &&
        p.pos.z >= Math.min(origin.z, origin.z + d.dz) &&
        p.pos.z <= Math.max(origin.z, origin.z + d.dz) + 1);
    }
    if (opts.sort) {
      const v = opts.sort[0].toLowerCase();
      if (!['nearest', 'furthest', 'random', 'arbitrary'].includes(v))
        return bad('sort', opts.sort[0]);
      if (v === 'nearest') pool.sort((a, b) => distFrom(a) - distFrom(b));
      else if (v === 'furthest') pool.sort((a, b) => distFrom(b) - distFrom(a));
      else if (v === 'random') pool.sort(() => Math.random() - 0.5);
    } else if (kind === 'n' || kind === 'p') {
      pool.sort((a, b) => distFrom(a) - distFrom(b));
    } else if (kind === 'r') {
      pool.sort(() => Math.random() - 0.5);
    }
    if (opts.limit) {
      if (!/^\d+$/.test(opts.limit[0]) || Number(opts.limit[0]) < 1)
        return bad('limit', opts.limit[0]);
      hasLimit = true;
      pool = pool.slice(0, Number(opts.limit[0]));
    }
  } else {
    if (kind === 'n' || kind === 'p')
      pool.sort((a, b) => dist(a) - dist(b));
    else if (kind === 'r') pool.sort(() => Math.random() - 0.5);
  }
  // @s/@p/@n/@r are single-target in Minecraft (a parsed limit= can
  // widen @p/@r — an objective NAMED limit must not, audit P2).
  if (['s', 'p', 'n', 'r'].includes(kind) && !hasLimit)
    pool = pool.slice(0, 1);
  return pool;
}
// Compat single-target view: one player, or an 'all' sentinel carrying
// the full list for multi-target selectors, or null (no match / error
// in state.selectorError).
function resolveTarget(selector) {
  const list = resolveTargets(selector);
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  const everyone = list.length === enrichedPlayers().length;
  return { id: 'all', self: false, list,
    username: everyone ? 'everyone' : list.map((p) => p.username).join(', ') };
}
function matchFail(selector) {
  return state.selectorError || `No player matches ${selector}`;
}
// Apply a command to every resolved target: self locally, others via
// command-effect (one packet each, so filtered selectors are exact).
// Returns what actually happened so callers can word feedback
// honestly: remote effects are unacked, so they are 'Sent…', and a
// disconnected channel is 'Couldn't reach…', never past-tense success.
function applyToTarget(target, selfFn, effect, data = {}) {
  const result = { self: false, remoteSent: 0, remoteFailed: 0 };
  for (const t of target.list || [target]) {
    if (t.self) { selfFn?.(); result.self = true; }
    else if (effect && state.hooks.sendCommandEffect?.(t.id, effect, data) === true)
      result.remoteSent++;
    else result.remoteFailed++;
  }
  return result;
}
function reportTarget(say, target, result, done, sent) {
  if (result.remoteFailed && !result.self && !result.remoteSent)
    say(`Couldn't reach ${target.username} — command not sent`);
  else if (result.remoteSent) say(sent);
  else say(done);
  if (result.remoteFailed && (result.self || result.remoteSent))
    say(`Couldn't reach everyone — some commands weren't sent`);
}
const allDead = (target) => {
  const list = target.list || [target];
  return list.length > 0 && list.every((t) => t.dead || t.health === 0);
};

const gamemodeCallbacks = [];
export function gamemode() { return state.mode; }
export function isCreative() { return state.mode === 'creative'; }
export function onGamemodeChange(cb) { gamemodeCallbacks.push(cb); }
export function setGamemode(mode) {
  if (!['survival', 'creative', 'adventure', 'spectator'].includes(mode)) return state.mode;
  state.mode = mode;
  state.creative = mode === 'creative' || mode === 'spectator'; // invulnerable
  document.body.classList.toggle('creative', mode === 'creative');
  document.body.classList.toggle('spectator', mode === 'spectator');
  renderHearts(); renderHunger();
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
  const DEAD_OK = ['help', 'list', 'seed', 'version', 'say', 'tell', 'msg', 'w', 'me', 'r', 'reply', 'ignore', 'unignore']; // 505 shell-handled chat commands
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
      // /tp <x y z> [yaw pitch] | /tp <target> <x y z> [yaw pitch] |
      // /tp <target> <destination> (selectors incl @a). 508
      // (probe508): rotation was silently ignored in the target
      // form and the bare form said "No player matches ~".
      // Rotation is Minecraft degrees (yaw 0 = south, pitch
      // positive = down); ~ makes it relative to current facing.
      const parseRot = (toks) => {
        if (!toks.length) return null;
        if (toks.length !== 2 || !toks.every((v) =>
            /^~?-?\d*(\.\d+)?$/.test(v) && v !== '-' && v !== '~-'))
          return undefined;
        return { yaw: Number(toks[0].replace('~', '')) || 0,
          pitch: Number(toks[1].replace('~', '')) || 0,
          yawRel: toks[0].startsWith('~'),
          pitchRel: toks[1].startsWith('~') };
      };
      const rotLabel = (rot) => rot
        ? ` facing ${rot.yawRel ? '~' : ''}${rot.yaw}°, ${rot.pitchRel ? '~' : ''}${rot.pitch}°` : '';
      const usage = 'Usage: /tp [target] <x y z> [yaw pitch] | /tp <target> <destination>';
      const targetForm = args[0] &&
        (args[0].startsWith('@') || resolveTarget(args[0]));
      if (targetForm && args.length !== 3) {
        const who = resolveTarget(args[0]);
        if (!who) { say(matchFail(args[0])); return true; }
        let dest, rot = null;
        if (args.length === 2) {
          const destTarget = resolveTarget(args[1]);
          if (!destTarget?.pos) { say(matchFail(args[1])); return true; }
          dest = destTarget.pos;
        } else if (args.length === 4 || args.length === 6) {
          if (!args.slice(1, 4).every((v) => /^[~^]?-?\d*(\.\d+)?$/.test(v))) {
            say(usage); return true;
          }
          rot = parseRot(args.slice(4));
          if (rot === undefined) { say(usage); return true; }
          const base = who.pos || state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
          const parse = (v, b) => v.startsWith('~') || v.startsWith('^')
            ? b + (Number(v.slice(1)) || 0) : Number(v);
          dest = { x: parse(args[1], base.x), y: parse(args[2], base.y), z: parse(args[3], base.z) };
        } else { say(usage); return true; }
        if (!dest || [dest.x, dest.y, dest.z].some(Number.isNaN)) { say(usage); return true; }
        if (!inBounds(dest)) { say('That position is outside the world'); return true; }
        const result = applyToTarget(who,
          () => state.hooks.teleport?.(dest.x, dest.y, dest.z, rot || undefined),
          'tp', { pos: dest, ...(rot ? { rot } : {}) });
        reportTarget(say, who, result,
          `Teleported ${who.username} to ${Math.round(dest.x)}, ${Math.round(dest.y)}, ${Math.round(dest.z)}${rotLabel(rot)}`,
          `Sent teleport to ${who.username} (${Math.round(dest.x)}, ${Math.round(dest.y)}, ${Math.round(dest.z)})${rotLabel(rot)}`);
        return true;
      }
      if (args.length === 1) {
        const target = resolveTarget(args[0]);
        if (!target?.pos) { say(matchFail(args[0])); return true; }
        state.hooks.teleport?.(target.pos.x, target.pos.y, target.pos.z);
        say(`Teleported to ${target.username}`);
        return true;
      }
      if (args.length !== 3 && args.length !== 5) { say(usage); return true; }
      const rot = parseRot(args.slice(3));
      if (rot === undefined) { say(usage); return true; }
      const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
      const yaw = window.VoxHandles?.player?.yaw || 0;
      const local = args.slice(0, 3).some((v) => v?.startsWith('^'));
      const nums = args.slice(0, 3).map((v) => Number(String(v).slice(1)) || 0);
      const parse = (v, base) => v?.startsWith('~')
        ? base + (Number(v.slice(1)) || 0) : Number(v);
      const x = local ? me.x + nums[0] * Math.cos(yaw) - nums[2] * Math.sin(yaw)
        : parse(args[0], me.x);
      const y = local ? me.y + nums[1] : parse(args[1], me.y);
      const z = local ? me.z - nums[0] * Math.sin(yaw) - nums[2] * Math.cos(yaw)
        : parse(args[2], me.z);
      if ([x, y, z].some(Number.isNaN)) { say(usage); return true; }
      if (!inBounds({ x, y, z })) { say('That position is outside the world'); return true; }
      state.hooks.teleport?.(x, y, z, rot || undefined);
      say(`Teleported to ${Math.round(x)}, ${Math.round(y)}, ${Math.round(z)}${rotLabel(rot)}`);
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
        say('Fill position is outside the world (build height 0-95)');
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
      if ([17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 35, 37, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 80, 81, 82, 83, 84, 85, 87, 88, 89, 90, 91, 92, 93, 94, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 142, 143, 144, 145, 146, 148, 150, 153, 154, 160, 179, 190, 196, 201, 202, 204, 205, 206, 233, 235, 236, 237, 238, 239, 240].includes(blockNum)) { say(`${block} is an item, not a placeable block`); return true; }
      // 508: Minecraft fill modes. The shell route hit the usage
      // wall on "replace stone" (probe508); both routes do modes.
      const fillMode = (args[7] || 'replace').toLowerCase();
      if (!['destroy', 'hollow', 'keep', 'outline', 'replace'].includes(fillMode) ||
          args.length > (fillMode === 'replace' ? 9 : 8)) {
        say('Usage: /fill x1 y1 z1 x2 y2 z2 <block> [destroy|hollow|keep|outline|replace [filter]]');
        return true;
      }
      const fillFilter = fillMode === 'replace' && args[8]
        ? blockId(args[8].toLowerCase()) : null;
      if (fillMode === 'replace' && args[8] && fillFilter === null) {
        say(`Unknown block: ${args[8]}`); return true;
      }
      if ((fillMode !== 'replace' || fillFilter !== null) &&
          window.VoxWorld?.getBlock && window.VoxWorld?.setBlocks) {
        const xa = Math.min(x1, x2), xb = Math.max(x1, x2);
        const ya = Math.min(y1, y2), yb = Math.max(y1, y2);
        const za = Math.min(z1, z2), zb = Math.max(z1, z2);
        const cells = [];
        let borderSkipped = 0; // 516: clip at the world border
        for (let x = xa; x <= xb; x++)
          for (let y = ya; y <= yb; y++)
            for (let z = za; z <= zb; z++) {
              if (outsideWorldBorder(x, z)) { borderSkipped++; continue; }
              const prev = window.VoxWorld.getBlock(x, y, z) || 0;
              const shell = x === xa || x === xb || y === ya ||
                y === yb || z === za || z === zb;
              if (fillMode === 'keep' && prev !== 0) continue;
              if (fillMode === 'replace' && prev !== fillFilter) continue;
              if (fillMode === 'outline' && !shell) continue;
              cells.push([x, y, z,
                fillMode === 'hollow' && !shell ? 0 : blockNum]);
            }
        if (!cells.length && borderSkipped) {
          say(`Could not fill with ${block} — ` +
            'outside the world border'); // 516
          return true;
        }
        const res = window.VoxWorld.setBlocks(cells);
        say(res.ok ? `Filled ${res.count} blocks with ${block} (${fillMode}` +
            `${fillFilter !== null ? ' ' + args[8].toLowerCase() : ''})` +
            (fillMode === 'destroy' ? ' — destroy drops not simulated' : '') +
            (borderSkipped
              ? ` — ${borderSkipped} outside the world border skipped`
              : '')
          : `Could not fill with ${block}`);
        return true;
      }
      if (window.VoxWorld?.fill) {
        // 516: clip the region at the world border first.
        let fx1 = Math.min(x1, x2), fx2 = Math.max(x1, x2);
        let fz1 = Math.min(z1, z2), fz2 = Math.max(z1, z2);
        if (state.worldborder) {
          const half = state.worldborder / 2;
          fx1 = Math.max(fx1, Math.ceil(-half));
          fx2 = Math.min(fx2, Math.ceil(half) - 1);
          fz1 = Math.max(fz1, Math.ceil(-half));
          fz2 = Math.min(fz2, Math.ceil(half) - 1);
        }
        const clippedVol = Math.max(0, fx2 - fx1 + 1) *
          (Math.abs(y2 - y1) + 1) * Math.max(0, fz2 - fz1 + 1);
        if (!clippedVol) {
          say(`Could not fill with ${block} — ` +
            'outside the world border'); // 516
          return true;
        }
        const done = window.VoxWorld.fill(fx1, y1, fz1, fx2, y2, fz2, blockNum);
        say(done === false || done?.ok === false ? `Could not fill with ${block}`
          : `Filled ${done?.count ?? clippedVol} blocks with ${block}` +
            (clippedVol < volume
              ? ` — ${volume - clippedVol} outside the world border skipped`
              : ''));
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
        say('That position is outside the world (build height 0-95)');
        return true;
      }
      if (outsideWorldBorder(Math.floor(x), Math.floor(z))) {
        say(`Could not set ${block} at ${Math.floor(x)}, ` +
          `${Math.floor(y)}, ${Math.floor(z)} — ` +
          'outside the world border'); // 516
        return true;
      }
      const blockNum = blockId(block);
      if (blockNum === null) { say(`Unknown block: ${block}`); return true; }
      if ([17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 35, 37, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 80, 81, 82, 83, 84, 85, 87, 88, 89, 90, 91, 92, 93, 94, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 142, 143, 144, 145, 146, 148, 150, 153, 154, 160, 179, 190, 196, 201, 202, 204, 205, 206, 233, 235, 236, 237, 238, 239, 240].includes(blockNum)) { say(`${block} is an item, not a placeable block`); return true; }
      // 508: setblock modes — "keep" used to overwrite anyway and
      // extra words were dropped (probe508).
      const sbMode = (args[4] || 'replace').toLowerCase();
      if (!['destroy', 'keep', 'replace'].includes(sbMode) ||
          args.length > 5) {
        say('Usage: /setblock x y z <block> [destroy|keep|replace]');
        return true;
      }
      if (sbMode === 'keep' &&
          (window.VoxWorld?.getBlock?.(Math.floor(x), Math.floor(y),
            Math.floor(z)) || 0) !== 0) {
        say(`Kept existing block at ${Math.floor(x)}, ${Math.floor(y)}, ${Math.floor(z)}`);
        return true;
      }
      const done = window.VoxWorld?.setBlock?.(x, y, z, blockNum);
      say(done === false || done === undefined
        ? `Could not set ${block} there`
        : `Set ${block} at ${x}, ${y}, ${z}` +
          (sbMode === 'destroy' ? ' (destroy drops not simulated)' : ''));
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
      if (!target) { say(matchFail(args[0])); return true; }
      if (allDead(target)) {
        say(target.self ? 'You are dead — respawn first'
          : `${target.username} is already dead — they need to respawn`);
        return true;
      }
      const result = applyToTarget(target, () => heal(), 'heal', { amount: MAX_HEALTH });
      reportTarget(say, target, result,
        target.self ? 'Healed ❤️' : `Healed ${target.username} ❤️`,
        `Sent heal to ${target.username} ❤️`);
      return true;
    }
    case 'feed': {
      const target = resolveTarget(args[0]);
      if (!target) { say(matchFail(args[0])); return true; }
      if (allDead(target)) {
        say(target.self ? 'You are dead — respawn first'
          : `${target.username} is already dead — they need to respawn`);
        return true;
      }
      const result = applyToTarget(target, () => feed(), 'feed', {});
      reportTarget(say, target, result,
        target.self ? 'Fed 🍗' : `Fed ${target.username} 🍗`,
        `Sent feed to ${target.username} 🍗`);
      return true;
    }
    case 'kill': {
      // 511 (probe511): "/kill Spammy extra" killed anyway.
      if (args.length > 1) {
        say('Usage: /kill [@target] (extra words not supported)');
        return true;
      }
      const target = resolveTarget(args[0]);
      if (!target) { say(matchFail(args[0])); return true; }
      if (allDead(target)) {
        say(target.self ? 'You are already dead — respawn first'
          : `${target.username} is already dead`);
        return true;
      }
      // Filtered selectors kill exactly who matched — no more, no less.
      const result = applyToTarget(target,
        () => damage(MAX_HEALTH, 'the /kill command',
          { force: true, cause: 'command',
            attackerId: state.hooks.myId?.() || null }),
        'kill', {});
      reportTarget(say, target, result,
        `Killed ${target.username || 'you'}`,
        `Sent kill to ${target.username}`);
      return true;
    }
    case 'give': {
      let target = null;
      let rest = args;
      if (args[0] && (args[0].startsWith('@') || (resolveTarget(args[0]) && blockId(args[1] || '') !== null))) {
        target = resolveTarget(args[0]);
        if (!target) { say(matchFail(args[0])); return true; }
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
      // 508: NBT/components and extra words were silently dropped
      // (probe508 gave a plain stone for a named-item command).
      if (rest.length > 2 || /[[{]/.test(block)) {
        say('Usage: /give [@target] <block> [count] — item components/NBT not supported');
        return true;
      }
      if (blockId(block) === null) { say(`Unknown block: ${block}`); return true; }
      if (blockId(block) === 0) { say('Cannot give air'); return true; }
      if ([16, 17, 20, 21].includes(blockId(block))) { say('Cannot give fluids — use a bucket'); return true; }
      if (blockId(block) === 79) { say('Cannot give an open fence gate — give oak_fence_gate'); return true; }
      if ([95, 96, 97, 136, 137, 138, 139, 140, 141].includes(blockId(block))) { say('Cannot give a crop — give wheat_seeds, carrot or potato and plant them on farmland'); return true; }
      if ([102, 103, 104].includes(blockId(block))) { say('Cannot give an open/rotated door — give oak_door'); return true; }
      if ([106, 107, 108].includes(blockId(block))) { say('Cannot give an open/rotated trapdoor — give oak_trapdoor'); return true; }
      if ([110, 111, 112, 163, 164, 165, 173, 174, 175, 182, 183, 184].includes(blockId(block))) { say('Cannot give a rotated stair — give the stairs item'); return true; }
      if ([114, 115, 167, 168, 170, 171, 177, 178, 186, 187].includes(blockId(block))) { say('Cannot give a top/double slab — give the slab item'); return true; }
      if ([210, 212, 214, 217, 218, 219, 221, 222, 223, 224, 226, 227, 228, 229, 230, 231, 232].includes(blockId(block))) { say('Cannot give a rotated/powered variant — give the base item'); return true; } // 460
      if (target && target.id === 'all') {
        const result = applyToTarget(target,
          () => state.hooks.give?.(block, count), 'give', { block, count });
        reportTarget(say, target, result,
          `Gave ${count} × ${block} to ${target.username}`,
          `Sent ${count} × ${block} to ${target.username}`);
      } else if (target && !target.self) {
        say(state.hooks.sendCommandEffect?.(target.id, 'give', { block, count }) === true
          ? `Sent ${count} × ${block} to ${target.username}`
          : `Couldn't reach ${target.username} — command not sent`);
      } else if (state.hooks.give?.(block, count)) say(`Gave ${count} × ${block}`);
      else say(`Unknown block: ${block}`);
      return true;
    }
    case 'alwaysday': {
      const arg = (args[0] || 'on').toLowerCase();
      if (!['on', 'off', 'true', 'false', '1', '0'].includes(arg)) {
        say('Usage: /alwaysday on|off'); return true; }
      const on = ['on', 'true', '1'].includes(arg);
      state.gamerules.doDaylightCycle = !on;
      if (on) { window.VoxWorld?.setTimeOfDay?.(3000 / 24000); // 0.125: sun well up (1000 ticks looked like dawn/dusk in Vox sky mapping)
        window.VoxWorld?.setDaylightCycle?.(false); }
      else window.VoxWorld?.setDaylightCycle?.(true);
      // Atomic full broadcast (0.0.0.128): this used to send an EMPTY
      // world-settings payload, so peers rejected it as stale, never
      // froze, and night returned minutes after the time jump.
      broadcastWorldSettings();
      say(on ? 'Always day ON — daylight cycle frozen at day for everyone'
             : 'Always day OFF — daylight cycle resumed for everyone');
      return true; }
    case 'time':
    case 'timeset': {
      const sub = (args[0] || '').toLowerCase();
      if (cmd.toLowerCase() === 'time' && (sub === 'query' || sub === '')) {
        // 508: query day/gametime/bogus all reported daytime
        // (probe508). Day count and gametime aren't tracked, so
        // say that instead of answering a different question.
        const q = (args[1] || 'daytime').toLowerCase();
        const t = window.VoxWorld?.timeOfDay?.() ?? 0;
        if (args.length > 2 || !['daytime', 'day', 'gametime'].includes(q)) {
          say('Usage: /time query daytime|day|gametime'); return true;
        }
        if (q !== 'daytime') {
          say(`${q === 'day' ? 'Day count' : 'Gametime'} isn't tracked in Voxemere — daytime is ${Math.round(t * 24000)} ticks`);
          return true;
        }
        say(`Daytime: ${Math.round(t * 24000)} ticks (${Math.round(t * 100)}% through the cycle)`);
        return true;
      }
      if (cmd.toLowerCase() === 'time' && sub === 'add') {
        const add = Number(args[1]);
        if (!Number.isFinite(add) || args.length > 2) { say('Usage: /time add <ticks>'); return true; }
        const t = window.VoxWorld?.timeOfDay?.() ?? 0;
        window.VoxWorld?.setTimeOfDay?.(t + add / 24000);
        broadcastWorldSettings(); // atomic + stamped (0.0.0.128)
        say(`Added ${add} ticks — daytime is now ${Math.round(((t + add / 24000) % 1) * 24000)}`);
        return true;
      }
      if (args.length > (cmd.toLowerCase() === 'timeset' || sub !== 'set' ? 1 : 2)) {
        say('Usage: /time set <day|night|noon|midnight|ticks>'); return true;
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
      broadcastWorldSettings(); // atomic + stamped (0.0.0.128)
      say(`Time set to ${when}`);
      return true;
    }
    case 'clear': {
      // /clear | /clear <item> | /clear <target> [item]
      let target = resolveTarget('@s'), itemName = null;
      if (args[0] && args[0].startsWith('@') && !resolveTarget(args[0])) {
        say(matchFail(args[0])); return true;
      }
      const arg0IsItem = args[0] && blockId(args[0]) !== null && blockId(args[0]) !== 0 &&
        (args[1] === undefined || /^\d+$/.test(args[1]));
      const targetForm = args[0] && !arg0IsItem && resolveTarget(args[0]);
      if (targetForm) { target = resolveTarget(args[0]); itemName = args[1] || null; }
      else if (args[0]) itemName = args[0];
      const item = itemName ? blockId(itemName) : null;
      if (itemName && /[[{]/.test(itemName)) {
        say('Usage: /clear [target] [item] [maxCount] — item components/NBT not supported');
        return true;
      }
      if (itemName && (item === null || item === 0)) { say(`Unknown item: ${itemName}`); return true; }
      // Minecraft: /clear [target] [item] [maxCount] (0 = count only)
      const countArg = targetForm ? args[2] : args[1];
      if (countArg !== undefined && !/^\d+$/.test(countArg)) {
        say('Usage: /clear [target] [item] [maxCount]'); return true;
      }
      // 511 (probe511): "/clear @s stone 1 extra" cleared anyway.
      if (args.length > (targetForm ? 3 : 2)) {
        say('Usage: /clear [target] [item] [maxCount] (extra words not supported)');
        return true;
      }
      const maxCount = countArg === undefined ? null : parseInt(countArg, 10);
      if (target.id === 'all') {
        let n = null;
        const result = applyToTarget(target,
          () => { n = state.hooks.clearInventory?.(item, maxCount); },
          'clear', { block: item, maxCount });
        reportTarget(say, target, result,
          n === null ? `Cleared ${itemName || 'inventory'} from ${target.username}`
            : `Cleared ${n} item(s) from ${target.username}`,
          `Sent clear (${itemName || 'inventory'}) to ${target.username}`);
      } else if (target.self) {
        const n = state.hooks.clearInventory?.(item, maxCount);
        say(maxCount === 0 ? `You have ${n ?? 0} matching item(s)`
          : `Cleared ${n ?? 0} item(s)`);
      } else {
        say(state.hooks.sendCommandEffect?.(target.id, 'clear', { block: item, maxCount }) === true
          ? `Sent clear (${itemName || 'inventory'}) to ${target.username}`
          : `Couldn't reach ${target.username} — command not sent`);
      }
      return true;
    }
    case 'list': {
      const names = state.hooks.onlineNames?.() || [];
      say(names.length > 1 ? `Online: ${names.join(', ')}`
        : `Just you online${names[0] ? ` (${names[0]})` : ''}`);
      return true;
    }
    case 'seed':
      say(`World seed: ${world?.seed ?? state.hooks.seed?.() ?? 'fixed'}`);
      return true;
    case 'me': {
      if (!args.length) { say('Usage: /me <action>'); return true; }
      const who = state.hooks.self?.()?.username || 'you';
      // sendChat displays locally + broadcasts; offline it returns
      // false and we show it locally once (0.0.0.108: hook was missing,
      // so /say and /me never reached the other player).
      if (!state.hooks.sendChat?.(`* ${who} ${args.join(' ')}`.trim()))
        say(`* ${who} ${args.join(' ')}`.trim());
      return true;
    }
    case 'emote':
      // 507: "/emote wave extra" silently waved; extra words refuse.
      if (args.length > 1 || !emote((args[0] || 'wave').toLowerCase())) {
        say(`Emotes: ${EMOTES.join(', ')}`);
      }
      return true;
    case 'version':
      say(`Voxemere ${window.VoxHandles?.version || window.__VOX_VERSION || 'unknown'}`);
      return true;
    case 'say':
      if (!args.length) { say('Usage: /say <message>'); return true; }
      state.hooks.sendChat?.(args.join(' ')) ||
        say(args.join(' '));
      return true;
    case 'tell':
    case 'msg':
    case 'w': {
      // 507: /tell @a / @a[limit=2] said "No single player matches"
      // (probe507b) — Minecraft tell takes a target selector.
      // Everyone matched except me gets their own whisper packet;
      // a match of only me still refuses.
      if (!args[0] || !args[1]) {
        say('Usage: /tell <player> <message>'); return true;
      }
      const list = resolveTargets(args[0]);
      if (!list.length) { say(matchFail(args[0])); return true; }
      const others = list.filter((t) => !t.self);
      if (!others.length) { say('You cannot whisper to yourself'); return true; }
      const text = args.slice(1).join(' ');
      const sent = others.filter((t) => state.hooks.sendEvent?.('tell',
        { target: t.id, text }) === true);
      say(sent.length
        ? `You whisper to ${sent.map((t) => t.username).join(', ')}: ${text}` +
          (sent.length < others.length
            ? ` (couldn't reach ${others.length - sent.length})` : '')
        : `Couldn't reach ${others.map((t) => t.username).join(', ')} — message not sent`);
      return true;
    }
    case 'title': {
      // 507 (probe507): times/clear were shown as literal title
      // text and subtitle/actionbar flattened to a big title.
      // Minecraft forms now work: title|subtitle|actionbar <text>,
      // times <fadeIn> <stay> <fadeOut> (ticks), clear, reset.
      // No target still means everyone (local extension); a bare
      // "/title clear" stays the word clear — clear/reset/times
      // need a target, or times' three numbers, to be commands.
      let target = null, rest = args;
      if (args[0] && (args[0].startsWith('@') || resolveTarget(args[0]))) {
        target = resolveTarget(args[0]);
        if (!target) { say(matchFail(args[0])); return true; }
        rest = args.slice(1);
      }
      const kw = (rest[0] || '').toLowerCase();
      let kind = 'title', text = rest.join(' '), times = null;
      if (['title', 'subtitle', 'actionbar'].includes(kw) && rest[1]) {
        kind = kw; text = rest.slice(1).join(' ');
      } else if (kw === 'times' &&
          (target || rest.length === 4)) {
        if (rest.length !== 4 ||
            !rest.slice(1).every((n) => /^\d+$/.test(n))) {
          say('Usage: /title <target> times <fadeIn> <stay> <fadeOut> (ticks)');
          return true;
        }
        kind = 'times'; times = rest.slice(1).map(Number); text = '';
      } else if ((kw === 'clear' || kw === 'reset') && target) {
        if (rest.length > 1) {
          say(`Usage: /title <target> ${kw}`); return true;
        }
        kind = kw; text = '';
      }
      // 517: full JSON components ({, [ or " forms) resolve
      // through the shared walker; a component resolving to
      // empty is usage, unparseable text stays plain words.
      if (/^[{["]/.test(text)) {
        try { text = componentText(JSON.parse(text)); }
        catch { /* plain-text extension: show raw */ }
      }
      text = text.slice(0, 240); // 517 cap, label + payload too
      if (!text && kind !== 'times' &&
          kind !== 'clear' && kind !== 'reset') {
        say('Usage: /title [@target] [title|subtitle|actionbar] <text> | /title <target> times <fadeIn> <stay> <fadeOut> | /title <target> clear|reset');
        return true;
      }
      const data = kind === 'times' ? { kind, times } : { kind, text };
      const label = kind === 'times'
        ? `Title times set: ${times.join(' ')} ticks`
        : kind === 'clear' ? 'Title cleared'
        : kind === 'reset' ? 'Title reset'
        : `${kind === 'title' ? 'Title' : kind} shown: ${text}`;
      if (!target) {
        showTitle(kind === 'times' ? times : text, kind);
        state.hooks.sendCommandEffect?.('all', 'title', data);
        say(label);
      } else {
        const result = applyToTarget(target,
          () => showTitle(kind === 'times' ? times : text, kind),
          'title', data);
        reportTarget(say, target, result, label,
          `Sent ${kind} to ${target.username}` +
            (text ? `: ${text}` : ''));
      }
      return true;
    }
    case 'playsound': {
      // 507 (probe507): the Minecraft form /playsound <sound>
      // <source> <target> [x y z] [volume] [pitch] hit the usage
      // wall, and "master" alone read as a player name. Both that
      // and the short /playsound <sound> [target] [volume] [pitch]
      // work now; volume/pitch/position ride the payload and a
      // positioned sound fades with distance on the hearer.
      // Source is accepted (one effects bus — no per-source mixer).
      const name = (args[0] || '').toLowerCase().replace(/^minecraft:/, '');
      const audio = window.VoxHandles?.audio;
      const usage = 'Usage: /playsound <sound> [source] [target] [x y z] [volume] [pitch]';
      if (!name) { say(usage); return true; }
      if (audio?.has && !audio.has(name)) {
        say(`Unknown sound '${name}' — try: ${audio.sounds?.().join(', ') || 'click'}`);
        return true;
      }
      let rest = args.slice(1);
      const SOURCES = ['master', 'music', 'record', 'weather', 'block',
        'hostile', 'neutral', 'player', 'ambient', 'voice'];
      if (rest[0] && SOURCES.includes(rest[0].toLowerCase()))
        rest = rest.slice(1);
      let target = null;
      if (rest[0] && (rest[0].startsWith('@') || resolveTarget(rest[0]))) {
        target = resolveTarget(rest[0]);
        if (!target) { say(matchFail(rest[0])); return true; }
        rest = rest.slice(1);
      } else if (rest[0] && !/^[~\d.-]/.test(rest[0])) {
        say(matchFail(rest[0])); return true;
      }
      let pos = null;
      const coord = (tok, base) => tok === '~' ? base
        : tok.startsWith('~') ? base + Number(tok.slice(1))
        : Number(tok);
      if (rest.length >= 3 &&
          rest.slice(0, 3).every((t) => /^[~-]?\d*(\.\d+)?$/.test(t) &&
            t !== '' && t !== '-')) {
        const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
        const xyz = [coord(rest[0], me.x), coord(rest[1], me.y),
          coord(rest[2], me.z)];
        if (!xyz.every(Number.isFinite)) { say(usage); return true; }
        pos = { x: xyz[0], y: xyz[1], z: xyz[2] };
        rest = rest.slice(3);
      }
      if (rest.length > 2 ||
          !rest.every((n) => /^\d*(\.\d+)?$/.test(n) && n !== '')) {
        say(usage); return true;
      }
      const vol = rest[0] !== undefined
        ? Math.max(0, Math.min(10, Number(rest[0]))) : 1;
      const pitch = rest[1] !== undefined
        ? Math.max(0.5, Math.min(2, Number(rest[1]))) : 1;
      const data = { name, vol, pitch, ...(pos ? { pos } : {}) };
      const playHere = () => {
        let eff = Math.min(1, vol);
        const me = state.hooks.self?.()?.pos;
        if (pos && me) {
          const d = Math.hypot(pos.x - me.x, pos.y - me.y, pos.z - me.z);
          eff = vol * Math.max(0, 1 - d / (16 * Math.max(vol, 0.01)));
        }
        return eff > 0.01 &&
          audio?.play?.(name, { vol: Math.min(1, eff), pitch });
      };
      if (target) {
        let playedHere = false;
        const result = applyToTarget(target,
          () => { playedHere = playHere(); }, 'playsound', data);
        // 507: a far/throttled sound to @s reported "Played" —
        // applyToTarget ignores the self result, so check it.
        if (result.self && !result.remoteSent && !playedHere)
          say(`Sound '${name}' did not play (audio locked, too far away, or too soon after the last one)`);
        else reportTarget(say, target, result,
          `Played sound ${name}`, `Sent sound ${name} to ${target.username}`);
        return true;
      }
      // play() returns false when unknown, locked or throttled; say so
      // instead of claiming success (0.0.0.107 audit).
      say(playHere() ? `Played sound ${name}`
        : `Sound '${name}' did not play (audio locked, too far away, or too soon after the last one)`);
      return true;
    }
    case 'damage': {
      // 512 (probe512/512b): type/at/extra words were silently
      // dropped (even a nonsense type), and 1e999 parsed to
      // Infinity then capped to a lethal 1000. The full form is
      // validated now; a known type is named in the feedback and
      // an at-position knocks the target away from that point.
      const usage = 'Usage: /damage <target> <amount> ' +
        '[damageType] [at <x> <y> <z>]';
      const TYPES = ['generic', 'generic_kill', 'fall', 'fire',
        'lava', 'drowning', 'starve', 'magic', 'wither', 'freeze',
        'lightning_bolt', 'explosion', 'player_explosion',
        'mob_attack', 'player_attack', 'arrow', 'trident',
        'fireball', 'thrown', 'falling_block', 'fly_into_wall',
        'hot_floor', 'in_fire', 'on_fire', 'outside_border',
        'sonic_boom', 'sting', 'thorns', 'indirect_magic',
        'dragon_breath', 'dry_out', 'sweet_berry_bush',
        'cactus', 'campfire'];
      let type = null, at = null, rest = args.slice(2);
      if (rest.length && rest[0].toLowerCase() !== 'at') {
        type = rest[0].toLowerCase().replace(/^minecraft:/, '');
        rest = rest.slice(1);
        if (!TYPES.includes(type)) {
          say(`Unknown damage type '${args[2]}' — e.g. minecraft:fall, minecraft:fire, minecraft:generic`);
          return true;
        }
      }
      if (rest.length) {
        if (rest[0].toLowerCase() !== 'at' || rest.length !== 4) {
          say(usage); return true;
        }
        const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
        const base = [me.x, me.y, me.z];
        at = rest.slice(1).map((tok, k) => tok === '~' ? base[k]
          : tok.startsWith('~') && Number.isFinite(Number(tok.slice(1)))
            ? base[k] + Number(tok.slice(1)) : Number(tok));
        if (!at.every(Number.isFinite) ||
            Math.abs(at[0]) > 100000 || Math.abs(at[2]) > 100000 ||
            at[1] < -64 || at[1] > 512) {
          say(`${usage} — at-position must be in the world`);
          return true;
        }
      }
      const rawAmount = Number(args[1]);
      if (!args[0] || !Number.isFinite(rawAmount) || !(rawAmount > 0)) {
        say(usage); return true;
      }
      const amount = Math.min(1000, rawAmount);
      const target = resolveTarget(args[0]);
      if (!target) { say(matchFail(args[0])); return true; }
      if (allDead(target)) {
        say(target.self ? 'You are dead — respawn first'
          : `${target.username} is already dead`);
        return true;
      }
      const modes = (target.list || [target])
        .map((t) => t.self ? state.mode : t.gamemode);
      if (modes.every((m) => m === 'creative' || m === 'spectator')) {
        say(`${target.username} is in creative/spectator — /damage does nothing (use /kill)`);
        return true;
      }
      const kbFrom = (pos) => {
        if (!at || !pos) return null;
        const dx = pos.x - at[0], dz = pos.z - at[2];
        const len = Math.hypot(dx, dz);
        return len > 0.01
          ? { x: dx / len * 6, z: dz / len * 6, y: 4.4 } : null;
      };
      const result = applyToTarget(target,
        () => {
          const before = state.health + state.absorption;
          damage(amount, 'the /damage command',
            { cause: 'command', bypassIframes: true,
              attackerId: state.hooks.myId?.() || null });
          const kb = kbFrom(state.hooks.self?.()?.pos);
          if (kb && (state.health + state.absorption < before ||
              state.dead) && !state.dead)
            state.hooks.applyKnockback?.(kb);
        },
        'damage', { amount, type, at });
      const label = type ? ` (${type})` : '';
      reportTarget(say, target, result,
        `Damaged ${target.username} for ${amount}${label}`,
        `Sent ${amount} damage${label} to ${target.username}`);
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
        say(matchFail(rest[0])); return true;
      }
      if (rest[0] && resolveTarget(rest[0]) && Number.isNaN(Number(rest[0]))) {
        target = resolveTarget(rest[0]); rest = rest.slice(1);
      }
      if (mode === 'query') {
        // 509: /xp query <target> points|levels (probe509: the unit
        // and any extra word were ignored, both answered the same).
        const unit = (rest[0] || '').toLowerCase();
        if (rest.length > 1 || (unit && !['points', 'levels'].includes(unit))) {
          say('Usage: /xp query [target] [points|levels]'); return true;
        }
        if (!target.self) { say('XP query only works for yourself'); return true; }
        say(unit === 'levels' ? `XP level: ${window.VoxXP?.level?.() ?? 0}`
          : unit === 'points' ? `XP points: ${window.VoxXP?.total?.() ?? 0}`
          : `XP: ${window.VoxXP?.total?.() ?? 0} points, level ${window.VoxXP?.level?.() ?? 0}`);
        return true;
      }
      const amount = parseInt(rest[0], 10);
      // 509: a bogus unit used to count as points and extra words
      // were dropped (probe509: "10 bogus" gave 10 points).
      const unit = (rest[1] || '').toLowerCase();
      if (rest.length > 2 || (unit && !['points', 'levels', 'point', 'level'].includes(unit))) {
        say('Usage: /xp add|set [target] <amount> [levels|points]'); return true;
      }
      const levels = unit.startsWith('level');
      if (!/^-?\d+$/.test(rest[0] || '')) { say('Usage: /xp add [target] <amount> [levels]'); return true; }
      if (mode === 'set' && amount < 0) { say('XP amount cannot be negative'); return true; }
      const applySelf = () => {
        if (levels && mode === 'set') window.VoxXP?.setLevels?.(amount);
        else if (levels) window.VoxXP?.addLevels?.(amount);
        else if (mode === 'set') window.VoxXP?.setTotal?.(amount);
        else window.VoxXP?.gain?.(amount);
      };
      const result = applyToTarget(target, applySelf, 'xp',
        { amount, levels, set: mode === 'set' });
      reportTarget(say, target, result,
        mode === 'set' ? `Set ${target.username} to ${amount} XP ${levels ? 'levels' : 'points'}`
          : amount < 0 ? `Took ${-amount} XP ${levels ? 'levels' : 'points'} from ${target.username}`
          : `Gave ${amount} XP ${levels ? 'levels' : 'points'} to ${target.username}`,
        `Sent XP change to ${target.username}`);
      return true;
    }
    case 'gamemode': {
      const raw = (args[0] || '').toLowerCase();
      const mode = { c: 'creative', creative: 'creative', '1': 'creative',
                     s: 'survival', survival: 'survival', '0': 'survival',
                     a: 'adventure', adventure: 'adventure', '2': 'adventure',
                     sp: 'spectator', spectator: 'spectator', '3': 'spectator' }[raw];
      if (!mode || args.length > 2) { say('Usage: /gamemode survival|creative|adventure|spectator [target]'); return true; } // 509 extra
      const target = args[1] ? resolveTarget(args[1]) : resolveTarget('@s');
      if (!target) { say(matchFail(args[1])); return true; }
      const result = applyToTarget(target, () => setGamemode(mode),
        'gamemode', { mode });
      reportTarget(say, target, result,
        `Game mode set to ${mode} for ${target.username}`,
        `Sent game mode ${mode} to ${target.username}`);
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
        if (args.length > 2 || !['true', 'false'].includes(args[1].toLowerCase())) { // 509 extra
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
      if ((d && !['peaceful', 'easy', 'normal', 'hard'].includes(d)) || args.length > 1) {
        say('Usage: /difficulty peaceful|easy|normal|hard'); return true; // 509 extra
      }
      if (d) { state.difficulty = d;
        if (d === 'peaceful') heal();
        broadcastWorldSettings(); } // everyone shares difficulty (0.0.0.79)
      say(`Difficulty: ${state.difficulty}`);
      return true;
    }
    case 'spawnpoint':
    case 'setworldspawn': {
      // A player/selector first arg used to be silently ignored and
      // YOUR spawn set instead (0.0.0.108 audit).
      if (args[0] && !/^[~^]?-?\d*(\.\d+)?$/.test(args[0])) {
        say(`Usage: /${cmd.toLowerCase()} [x y z] — setting another player's spawn is not supported`);
        return true;
      }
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
        // 154 snap to closest valid spawn cell (full solid support,
        // unobstructed, dry) instead of storing an illegal point.
        const valid = window.VoxWorld?.safeSpawnNear?.(pos.x, pos.y, pos.z,
          { radius: 16 });
        if (valid) pos = { x: Math.floor(valid.x), y: Math.floor(valid.y),
          z: Math.floor(valid.z) };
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
    case 'resetworldspawn': {
      // 154: world spawn back to closest valid cell to 0,0,0.
      const valid = window.VoxWorld?.spawnPoint?.();
      const pos = valid ? { x: Math.floor(valid.x),
        y: Math.floor(valid.y), z: Math.floor(valid.z) }
        : { x: 0, y: 20, z: 0 };
      state.worldspawn = pos;
      try { localStorage.setItem('vox-worldspawn', JSON.stringify(pos)); } catch {}
      broadcastWorldSettings();
      say(`World spawn reset to ${pos.x}, ${pos.y}, ${pos.z} (closest valid to 0, 0, 0)`);
      return true;
    }
    case 'spectate': {
      // 512 (probe512b): no arg spectated yourself (+2 blocks,
      // repeatable levitation) and extra words were dropped.
      // Minecraft: no target stops spectating. Voxemere's
      // spectate is a teleport with no camera lock, so stopping
      // just says so; yourself is refused for the same reason.
      if (args.length > 1) {
        say('Usage: /spectate [player] (extra words not supported)');
        return true;
      }
      if (!args[0]) {
        say('Stopped spectating (Voxemere spectate is a teleport — no camera lock to release)');
        return true;
      }
      const target = resolveTarget(args[0]);
      if (!target) { say(matchFail(args[0])); return true; }
      if (target.list) { say('Spectate one player at a time'); return true; }
      if (target.self) {
        say('You cannot spectate yourself — /spectate with no player stops spectating');
        return true;
      }
      if (!target.pos) { say(`No position for ${target.username}`); return true; }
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
      if (!target) { say(matchFail(rest[0])); return true; }
      if (clear) {
        // 508: clear [target] [effect] — the effect name used to
        // be ignored and everything cleared (probe508).
        const clearName = rest[1]
          ? rest[1].toLowerCase().replace(/^minecraft:/, '') : null;
        if (rest.length > 2 || (clearName && !EFFECTS.includes(clearName))) {
          say(`Usage: /effect clear [target] [${EFFECTS.join('|')}]`);
          return true;
        }
        if (clearName && target.self && !target.list &&
            !window.VoxEffects?.active?.(clearName)) {
          say(`You have no ${clearName} effect`); return true;
        }
        const result = applyToTarget(target,
          () => clearEffects(clearName),
          'effect-clear', clearName ? { name: clearName } : {});
        reportTarget(say, target, result,
          clearName ? `Cleared ${clearName} from ${target.username}`
            : `Cleared effects from ${target.username}`,
          clearName ? `Sent ${clearName} clear to ${target.username}`
            : `Sent effect clear to ${target.username}`);
        return true;
      }
      const name = (rest[1] || '').toLowerCase().replace(/^minecraft:/, '');
      if (!EFFECTS.includes(name) || rest.length > 5) {
        say(`Usage: /effect give <target> <${EFFECTS.join('|')}> [seconds|infinite] [amplifier] [hideParticles]`);
        return true;
      }
      const infinite = (rest[2] || '').toLowerCase() === 'infinite';
      if (rest[2] !== undefined && !infinite && !(Number(rest[2]) > 0)) {
        say('Effect duration must be a positive number of seconds, or infinite'); return true;
      }
      if (rest[3] !== undefined && !/^\d+$/.test(rest[3])) {
        say('Effect amplifier must be a whole number (0 = level I)'); return true;
      }
      if (rest[4] !== undefined &&
          !['true', 'false'].includes(rest[4].toLowerCase())) {
        say('hideParticles must be true or false'); return true;
      }
      const seconds = infinite ? 'infinite'
        : Math.max(1, Math.min(3600, Number(rest[2]) || 30));
      const amplifier = Math.max(0, Math.min(9, parseInt(rest[3], 10) || 0));
      const result = applyToTarget(target,
        () => applyEffect(name, seconds, amplifier),
        'effect', { name, seconds, amplifier });
      const durLabel = infinite ? 'indefinitely' : `for ${seconds}s`;
      reportTarget(say, target, result,
        `Applied ${name} ${amplifier + 1} to ${target.username} ${durLabel}`,
        `Sent ${name} ${amplifier + 1} to ${target.username} ${durLabel}`);
      return true;
    }
    case 'enchant': {
      // /enchant <target> <enchantment> [level] — held item (Minecraft)
      const target = args[0] ? resolveTarget(args[0]) : null;
      const name = (args[1] || '').toLowerCase().replace(/^minecraft:/, '');
      const NAMES = window.VoxEnchant?.names?.() ||
        ['sharpness', 'efficiency', 'fortune', 'power', 'protection', 'unbreaking', 'lure', 'luck_of_the_sea'];
      if (!target || !NAMES.includes(name) || args.length > 3) { // 509 extra
        say(`Usage: /enchant <target> <${NAMES.join('|')}> [level]`);
        return true;
      }
      if (args[2] !== undefined && !/^\d+$/.test(args[2])) {
        say('Enchantment level must be a whole number'); return true;
      }
      const maxLvl = window.VoxEnchant?.max?.(name) || 5;
      const level = Math.min(maxLvl, args[2] === undefined ? 1 : parseInt(args[2], 10));
      if (target.id === 'all') {
        const result = applyToTarget(target,
          () => window.VoxEnchant?.setHeld?.(name, level),
          'enchant', { name, level });
        reportTarget(say, target, result,
          level ? `Enchanted held items with ${name} ${level}` : `Removed ${name}`,
          level ? `Sent ${name} ${level} to ${target.username}'s held item (applies where it fits)` : `Sent removal of ${name} to ${target.username}`);
      } else if (target.self) {
        if (!window.VoxEnchant?.setHeld?.(name, level)) {
          say(`Your held item cannot take ${name}`); return true;
        }
        say(level ? `Enchanted your held item with ${name} ${level}` : `Removed ${name} from your held item`);
      } else {
        say(state.hooks.sendCommandEffect?.(target.id, 'enchant', { name, level }) === true
          ? (level ? `Sent ${name} ${level} to ${target.username}'s held item (applies if it fits)` : `Sent removal of ${name} to ${target.username}`)
          : `Couldn't reach ${target.username} — command not sent`);
      }
      return true;
    }
    case 'weather': {
      const mode = (args[0] || '').toLowerCase();
      if (!['clear', 'rain', 'thunder'].includes(mode)) {
        say(`Weather: ${state.weather} — usage: /weather clear|rain|thunder [seconds]`);
        return true;
      }
      // 508: extra words were dropped and a clear duration was
      // silently ignored (probe508).
      if (args.length > 2 ||
          (args[1] !== undefined && !(Number(args[1]) > 0))) {
        say('Usage: /weather clear|rain|thunder [seconds]'); return true;
      }
      if (mode === 'clear' && args[1] !== undefined) {
        say('/weather clear takes no duration here — clear lasts until the weather cycle or another /weather');
        return true;
      }
      const seconds = Number(args[1]) > 0 ? Math.min(86400, Number(args[1])) : undefined;
      setWeather(mode, seconds);
      // Full world-settings broadcast (0.0.0.128), not weather-only:
      // every peer stamps + persists it, so /weather clear survives
      // their reload and a late joiner hears it from anyone.
      broadcastWorldSettings();
      say(mode === 'clear' ? 'Weather cleared'
        : `Weather set to ${mode}${seconds ? ` for ${seconds}s` : ''}`);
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
      // 508: clone modes were ignored — "masked", "replace move"
      // and even "bogus" all did a plain replace clone (probe508).
      let cloneMode = 'replace', cloneFilter = null, cloneForce = 'normal';
      {
        const rest = args.slice(9).map((a) => a.toLowerCase());
        let i = 0;
        if (['replace', 'masked', 'filtered'].includes(rest[i])) {
          cloneMode = rest[i++];
          if (cloneMode === 'filtered') {
            cloneFilter = rest[i] ? blockId(rest[i]) : null;
            if (cloneFilter === null) {
              say('Usage: /clone x1 y1 z1 x2 y2 z2 x y z filtered <block> [force|move|normal]');
              return true;
            }
            i++;
          }
        }
        if (['force', 'move', 'normal'].includes(rest[i]))
          cloneForce = rest[i++];
        if (i !== rest.length) {
          say('Usage: /clone x1 y1 z1 x2 y2 z2 x y z [replace|masked|filtered <block>] [force|move|normal]');
          return true;
        }
      }
      const volume = (Math.abs(x2 - x1) + 1) * (Math.abs(y2 - y1) + 1) *
        (Math.abs(z2 - z1) + 1);
      // Whole destination region must fit, not just its origin corner
      // (0.0.0.65 audit: top layers used to vanish silently, counted).
      if (!blockInBounds(x1, y1, z1) || !blockInBounds(x2, y2, z2) ||
          !blockInBounds(dx, dy, dz) ||
          !blockInBounds(dx + Math.abs(x2 - x1), dy + Math.abs(y2 - y1),
                         dz + Math.abs(z2 - z1))) {
        say('Clone position is outside the world (build height 0-95)');
        return true;
      }
      if (volume > 32768) { say(`Clone too big: ${volume} (max 32768)`); return true; }
      // Minecraft: overlapping source/destination needs force;
      // move clears the source after copying.
      const overlaps =
        dx <= Math.max(x1, x2) && dx + Math.abs(x2 - x1) >= Math.min(x1, x2) &&
        dy <= Math.max(y1, y2) && dy + Math.abs(y2 - y1) >= Math.min(y1, y2) &&
        dz <= Math.max(z1, z2) && dz + Math.abs(z2 - z1) >= Math.min(z1, z2);
      if (overlaps && cloneForce !== 'force') {
        say('Clone source and destination overlap — add force to clone anyway (move cannot overlap)');
        return true;
      }
      const snap=[];
      for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++)
        for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++)
          for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++)
            snap.push([x-Math.min(x1,x2),y-Math.min(y1,y2),z-Math.min(z1,z2),window.VoxWorld.getBlock(x,y,z)||0]);
      // Bulk path: diff-only, one broadcast, honest changed count.
      // Flowing fluid clones as air (sources clone as sources).
      const wanted = snap
        .filter(([, , , b]) => cloneMode === 'replace' ||
          (cloneMode === 'masked' ? b !== 0 : b === cloneFilter));
      // 516: destination cells outside the world border are
      // clipped (counted in the message); move clears only
      // source cells whose destination landed inside.
      const inside = wanted.filter(([ox, , oz]) =>
        !outsideWorldBorder(dx + ox, dz + oz));
      const borderClipped = wanted.length - inside.length;
      if (borderClipped && !inside.length) {
        say('Could not clone — destination is outside ' +
          'the world border'); // 516
        return true;
      }
      const cells = inside
        .map(([ox, oy, oz, b]) =>
          [dx + ox, dy + oy, dz + oz, (b === 17 || b === 21) ? 0 : b]);
      const moveClear = snap.filter(([ox, , oz]) =>
        !outsideWorldBorder(dx + ox, dz + oz));
      const modeLabel = cloneMode === 'replace' && cloneForce === 'normal'
        ? '' : ` (${cloneMode}${cloneMode === 'filtered'
            ? ' ' + args[10].toLowerCase() : ''}` +
          `${cloneForce !== 'normal' ? ' ' + cloneForce : ''})`;
      const clipNote = borderClipped
        ? ` — ${borderClipped} outside the world border skipped`
        : ''; // 516
      if (window.VoxWorld.setBlocks) {
        const res = window.VoxWorld.setBlocks(cells);
        if (res.ok && cloneForce === 'move')
          window.VoxWorld.setBlocks(moveClear.map(([ox, oy, oz]) =>
            [Math.min(x1, x2) + ox, Math.min(y1, y2) + oy,
             Math.min(z1, z2) + oz, 0]));
        say(res.ok ? `Cloned ${res.count} blocks${modeLabel}${clipNote}`
          : 'Clone failed');
      } else {
        let copied = 0;
        for (const [x, y, z, b] of cells)
          if (window.VoxWorld.setBlock(x, y, z, b)) copied++;
        if (cloneForce === 'move')
          for (const [ox, oy, oz] of moveClear)
            window.VoxWorld.setBlock(Math.min(x1, x2) + ox,
              Math.min(y1, y2) + oy, Math.min(z1, z2) + oz, 0);
        say(`Cloned ${copied} blocks${modeLabel}${clipNote}`);
      }
      return true;
    }
    case 'execute': {
      // Honest /execute (0.0.0.104, audit): the target used to be
      // silently discarded and the command ran as YOU, so
      // '/execute as Gold run give @s diamond' gave you the diamond.
      // Only self execution is supported; anything else refuses
      // instead of doing the wrong thing confidently.
      // 510 (probe510): if/unless score|entity|block, store
      // result|success score and bare 'execute run' were all
      // refused; they work now. in/positioned/anchored/facing
      // still refuse honestly (no execution-context store).
      const usage = 'Usage: /execute [as|at <target>] ' +
        '[if|unless score <target> <objective> matches <range>|' +
        '<cmp> <target> <objective>|entity <selector>|' +
        'block <x> <y> <z> <block>] ' +
        '[store result|success score <target> <objective>] run <command>';
      const runAt = args.indexOf('run');
      if (runAt === -1 || runAt === args.length - 1) {
        say(usage); return true;
      }
      const mods = args.slice(0, runAt);
      const conditions = [], stores = [];
      const scoreOf = (sel, obj) => {
        const t = resolveTarget(sel);
        if (!t) { say(matchFail(sel)); return undefined; }
        if (!state.objectives[obj]) {
          say(`No objective named ${obj || ''}`); return undefined;
        }
        return (t.list || [t]).map((x) => objectiveScore(x, obj));
      };
      let i = 0;
      while (i < mods.length) {
        const m = mods[i].toLowerCase();
        if (m === 'as' || m === 'at') {
          const target = resolveTarget(mods[i + 1]);
          if (!target) { say(matchFail(mods[i + 1])); return true; }
          if (!(target.list || [target]).every((t) => t.self)) {
            say(`/execute ${m} another player isn't supported yet — command not run`);
            return true;
          }
          i += 2;
        } else if (m === 'if' || m === 'unless') {
          const negate = m === 'unless';
          const kind = (mods[i + 1] || '').toLowerCase();
          let cond;
          if (kind === 'score') {
            const vals = scoreOf(mods[i + 2], mods[i + 3]);
            if (vals === undefined) return true;
            if ((mods[i + 4] || '').toLowerCase() === 'matches') {
              const range = parseRange(mods[i + 5] || '', { int: true });
              if (!range) { say(usage); return true; }
              cond = vals.some((v) => v !== null && inRange(range, v));
              i += 6;
            } else if (['<', '<=', '=', '>=', '>'].includes(mods[i + 4])) {
              const src = scoreOf(mods[i + 5], mods[i + 6]);
              if (src === undefined) return true;
              const a = vals[0], b = src[0];
              cond = a !== null && b !== null &&
                { '<': a < b, '<=': a <= b, '=': a === b,
                  '>=': a >= b, '>': a > b }[mods[i + 4]];
              i += 7;
            } else { say(usage); return true; }
          } else if (kind === 'entity') {
            if (!mods[i + 2]) { say(usage); return true; }
            const list = resolveTargets(mods[i + 2]);
            if (state.selectorError) { say(state.selectorError); return true; }
            cond = list.length > 0;
            i += 3;
          } else if (kind === 'block') {
            const id = blockId(mods[i + 5]);
            if (id === null) { say(`Unknown block: ${mods[i + 5] || ''}`); return true; }
            const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
            const base = [Math.floor(me.x), Math.floor(me.y), Math.floor(me.z)];
            const xyz = mods.slice(i + 2, i + 5).map((v, k) =>
              v.startsWith('~') ? base[k] + (parseFloat(v.slice(1)) || 0)
                : Number(v));
            if (xyz.some(Number.isNaN) || mods.slice(i + 2, i + 5)
                .some((v) => v.startsWith('^'))) { say(usage); return true; }
            const [bx, by, bz] = xyz.map(Math.floor);
            cond = blockInBounds(bx, by, bz) &&
              (window.VoxWorld?.getBlock?.(bx, by, bz) || 0) === id;
            i += 6;
          } else if (['data', 'predicate', 'items', 'biome', 'loaded']
              .includes(kind)) {
            say(`/execute ${m} ${kind} is not supported — command not run`);
            return true;
          } else { say(usage); return true; }
          conditions.push(negate ? !cond : cond);
        } else if (m === 'store') {
          const mode = (mods[i + 1] || '').toLowerCase();
          if (!['result', 'success'].includes(mode)) { say(usage); return true; }
          if ((mods[i + 2] || '').toLowerCase() !== 'score') {
            say(`/execute store ${mode} ${mods[i + 2] || ''} is not supported — only score`);
            return true;
          }
          const target = resolveTarget(mods[i + 3]);
          if (!target) { say(matchFail(mods[i + 3])); return true; }
          const obj = mods[i + 4];
          if (!state.objectives[obj]) {
            say(`No objective named ${obj || ''}`); return true;
          }
          if (state.objectives[obj] === 'health') {
            say(`${obj} tracks health automatically — it can't be set by hand`);
            return true;
          }
          stores.push({ mode, target, obj });
          i += 5;
        } else {
          say(`Unsupported /execute modifier '${mods[i]}' — supported: as|at, if|unless score|entity|block, store result|success score`);
          return true;
        }
      }
      const storeValue = (value, onlySuccess) => {
        for (const st of stores) {
          if (onlySuccess && st.mode !== 'success') continue;
          const v = clampScore(st.mode === 'result' && !onlySuccess
            ? value.result : value.success);
          applyToTarget(st.target, () => {
            state.scores[st.obj] = v; persistMeta();
          }, 'score', { objective: st.obj, op: 'set', value: v });
        }
      };
      if (conditions.some((c) => !c)) {
        storeValue({ result: 0, success: 0 }, true);
        say('Condition not met — command not run');
        return true;
      }
      // Capture feedback to derive store result/success: a numeric
      // answer (score get / xp query) is the result, a refusal is
      // failure, anything else that ran is result 1 (documented
      // simplification — commands here return no numeric result).
      const msgs = [], origChat = state.hooks.chat;
      if (origChat) state.hooks.chat = (msg, ...rest) => {
        msgs.push(String(msg)); return origChat(msg, ...rest);
      };
      try { runCommand('/' + args.slice(runAt + 1).join(' ')); }
      finally { if (origChat) state.hooks.chat = origChat; }
      const failed = msgs.some((x) =>
        /^(Usage:|Unknown command|No player matches|No objective|Unsupported|Couldn't|You are dead|Condition not met)/.test(x) ||
        /not supported|isn't supported|has no score in/.test(x));
      let result = failed ? 0 : 1;
      for (const x of [...msgs].reverse()) {
        const hit = x.match(/has (-?\d+) in /) ||
          x.match(/^XP (?:points|level): (-?\d+)/);
        if (hit) { result = parseInt(hit[1], 10); break; }
      }
      storeValue({ result, success: failed ? 0 : 1 }, false);
      return true;
    }
    // Scoreboard/tag/team (0.0.0.108): real wiring. Definitions and
    // the sidebar choice are world data (synced + saved); tags, team
    // and scores are per-player (persisted per identity, synced in
    // the state payload, selector-filterable). Changes to another
    // player apply on their client via command-effect.
    case 'scoreboard': {
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'objectives') {
        const op = (args[1] || 'list').toLowerCase();
        // 507: extra words were silently dropped — a display name
        // vanished, "remove Kills extra" still deleted (probe507).
        const maxArgs = { add: 4, remove: 3, list: 2, setdisplay: 4 }[op];
        if (maxArgs !== undefined && args.length > maxArgs) {
          say('Usage: /scoreboard objectives add <name> [criterion] | remove <name> | list | setdisplay <slot> [objective] (extra words not supported)');
          return true;
        }
        if (op === 'add') {
          const name = args[2];
          if (!validName(name)) {
            say(`Usage: /scoreboard objectives add <name> [${OBJECTIVE_CRITERIA.join('|')}]`); return true;
          }
          const criterion = args[3] ? canonicalCriterion(args[3]) : 'dummy';
          if (!criterion) {
            say(`Unknown criterion '${args[3]}' — supported: ${OBJECTIVE_CRITERIA.join(', ')}`); return true;
          }
          if (state.objectives[name]) { say(`Objective ${name} already exists`); return true; }
          if (Object.keys(state.objectives).length >= 64) {
            say('Objective limit reached (64)'); return true;
          }
          state.objectives[name] = criterion;
          persistObjectives(); broadcastMeta();
          say(`Objective ${name} created (${criterion})`);
        } else if (op === 'remove') {
          const name = args[2];
          if (!state.objectives[name]) { say(`No objective named ${name || ''}`); return true; }
          delete state.objectives[name];
          delete state.scores[name]; // scores die with the objective
          for (const slot of DISPLAY_SLOTS)
            if (state.displayObjectives[slot] === name)
              state.displayObjectives[slot] = null;
          persistObjectives(); persistMeta(); broadcastMeta();
          say(`Objective ${name} removed`);
        } else if (op === 'list') {
          const names = Object.keys(state.objectives);
          say(names.length
            ? `Objectives: ${names.map((n) => `${n} (${state.objectives[n]})`).join(', ')}`
            : 'No objectives yet — /scoreboard objectives add <name>');
        } else if (op === 'setdisplay') {
          const slot = DISPLAY_SLOTS.find(
            (x) => x.toLowerCase() === (args[2] || '').toLowerCase());
          const name = args[3];
          if (!slot) {
            say(`Usage: /scoreboard objectives setdisplay ${DISPLAY_SLOTS.join('|')} [objective]`); return true;
          }
          if (name && !state.objectives[name]) { say(`No objective named ${name}`); return true; }
          state.displayObjectives[slot] = name || null;
          persistObjectives(); broadcastMeta();
          say(name ? `${slot} now shows ${name}` : `${slot} cleared`);
        } else if (op === 'modify') {
          // 510: displayname/rendertype hit a bare usage wall.
          say('/scoreboard objectives modify (displayname/rendertype) is not supported — objectives show their name');
        } else if (op === 'modify') {
          // 510: displayname/rendertype hit a bare usage wall.
          say('/scoreboard objectives modify (displayname/rendertype) is not supported — objectives show their name');
        } else say('Usage: /scoreboard objectives add|remove|list|setdisplay …');
        return true;
      }
      if (sub === 'players') {
        const op = (args[1] || '').toLowerCase();
        if (!['set', 'add', 'remove', 'get', 'list', 'reset',
              'operation', 'enable'].includes(op)) {
          say('Usage: /scoreboard players set|add|remove|get|list|reset|operation <target> <objective> [value]');
          return true;
        }
        if (op === 'enable') {
          // 510: trigger objectives don't exist here; say so.
          say('/scoreboard players enable is not supported — there are no trigger objectives');
          return true;
        }
        if (args.length > (op === 'list' ? 3
            : op === 'operation' ? 7
            : ['get', 'reset'].includes(op) ? 4 : 5)) {
          say(`Usage: /scoreboard players ${op} <target> <objective>` +
            (['set', 'add', 'remove'].includes(op) ? ' <value>' : '') +
            ' (extra words not supported)');
          return true;
        }
        if (op === 'operation') {
          // 510 (probe510): Minecraft score arithmetic was missing.
          const target = resolveTarget(args[2]);
          if (!target) { say(matchFail(args[2])); return true; }
          const obj = args[3], operator = args[4];
          const source = resolveTarget(args[5]);
          if (!source) { say(matchFail(args[5])); return true; }
          const srcObj = args[6];
          if (!state.objectives[obj]) {
            say(`No objective named ${obj || ''}`); return true;
          }
          if (!state.objectives[srcObj]) {
            say(`No objective named ${srcObj || ''}`); return true;
          }
          if (!['=', '+=', '-=', '*=', '/=', '%=', '<', '>', '><']
              .includes(operator)) {
            say('Usage: /scoreboard players operation <target> <objective> =|+=|-=|*=|/=|%=|<|>|>< <source> <sourceObjective>');
            return true;
          }
          if (state.objectives[obj] === 'health') {
            say(`${obj} tracks health automatically — it can't be set by hand`);
            return true;
          }
          const srcList = source.list || [source];
          if (srcList.length !== 1) {
            say('Operation source must be one player'); return true;
          }
          const srcVal = objectiveScore(srcList[0], srcObj);
          if (srcVal === null) {
            say(`${srcList[0].username} has no score in ${srcObj} — operation not run`);
            return true;
          }
          if (['/=', '%='].includes(operator) && srcVal === 0) {
            say('Cannot divide by zero — operation not run'); return true;
          }
          const targets = target.list || [target];
          if (operator === '><' && targets.length !== 1) {
            say('Swap (><) needs one target player'); return true;
          }
          const result = { self: false, remoteSent: 0, remoteFailed: 0 };
          const merge = (r) => {
            result.self ||= r.self;
            result.remoteSent += r.remoteSent;
            result.remoteFailed += r.remoteFailed;
          };
          for (const t of targets) {
            const cur = objectiveScore(t, obj) ?? 0;
            const next = clampScore({
              '=': srcVal, '+=': cur + srcVal, '-=': cur - srcVal,
              '*=': cur * srcVal, '/=': Math.trunc(cur / srcVal),
              '%=': cur % srcVal, '<': Math.min(cur, srcVal),
              '>': Math.max(cur, srcVal), '><': srcVal,
            }[operator]);
            merge(applyToTarget(t, () => {
              state.scores[obj] = next; persistMeta();
            }, 'score', { objective: obj, op: 'set', value: next }));
            if (operator === '><' &&
                !(t.self && srcList[0].self && obj === srcObj))
              merge(applyToTarget(srcList[0], () => {
                state.scores[srcObj] = cur; persistMeta();
              }, 'score', { objective: srcObj, op: 'set', value: cur }));
          }
          reportTarget(say, target, result,
            `Set ${obj} for ${target.username} (operation ${operator} ${srcObj})`,
            `Sent ${obj} operation ${operator} to ${target.username}`);
          return true;
        }
        if (op === 'reset' && args.length === 3) {
          // 510: Minecraft reset with no objective resets all.
          const target = resolveTarget(args[2]);
          if (!target) { say(matchFail(args[2])); return true; }
          const result = { self: false, remoteSent: 0, remoteFailed: 0 };
          for (const t of target.list || [target]) {
            if (t.self) {
              state.scores = {}; persistMeta(); result.self = true;
            } else {
              let sent = false;
              for (const [name, criterion] of
                   Object.entries(state.objectives)) {
                if (criterion === 'health') continue;
                if (state.hooks.sendCommandEffect?.(t.id, 'score',
                    { objective: name, op: 'reset', value: 0 }) === true)
                  sent = true;
              }
              if (sent) result.remoteSent++; else result.remoteFailed++;
            }
          }
          reportTarget(say, target, result,
            `Reset all scores for ${target.username}`,
            `Sent all-scores reset to ${target.username}`);
          return true;
        }
        if (op === 'list' && !args[2]) {
          const names = Object.keys(state.objectives);
          const mine = derivedScores();
          say(names.length ? names.map((n) =>
            `${n}: ${mine[n] ?? '—'}`).join(', ') : 'No objectives yet');
          return true;
        }
        const target = resolveTarget(args[2]);
        if (!target) { say(matchFail(args[2])); return true; }
        if (op === 'list') {
          for (const t of target.list || [target]) {
            const sc = t.self ? derivedScores() : (t.scores || {});
            const entries = Object.entries(sc)
              .filter(([k]) => state.objectives[k]);
            say(`${t.username}: ${entries.length
              ? entries.map(([k, v]) => `${k}=${v}`).join(', ') : 'no scores'}`);
          }
          return true;
        }
        const obj = args[3];
        if (!state.objectives[obj]) {
          say(`No objective named ${obj || ''} — /scoreboard objectives add ${obj || '<name>'}`);
          return true;
        }
        if (op === 'get') {
          for (const t of target.list || [target]) {
            const v = objectiveScore(t, obj) ?? undefined;
            say(v === undefined ? `${t.username} has no score in ${obj}`
              : `${t.username} has ${v} in ${obj}`);
          }
          return true;
        }
        if (state.objectives[obj] === 'health') {
          say(`${obj} tracks health automatically — it can't be set by hand`);
          return true;
        }
        let value = 0;
        if (op !== 'reset') {
          if (!/^-?\d+$/.test(args[4] || '')) {
            say(`Usage: /scoreboard players ${op} <target> ${obj} <value>`); return true;
          }
          value = clampScore(parseInt(args[4], 10));
        }
        const result = applyToTarget(target, () => {
          if (op === 'set') state.scores[obj] = value;
          else if (op === 'add') state.scores[obj] = clampScore((state.scores[obj] || 0) + value);
          else if (op === 'remove') state.scores[obj] = clampScore((state.scores[obj] || 0) - value);
          else delete state.scores[obj];
          persistMeta();
        }, 'score', { objective: obj, op, value });
        reportTarget(say, target, result,
          op === 'reset' ? `Reset ${obj} for ${target.username}`
            : `Set ${obj} for ${target.username} (${op} ${value})`,
          `Sent ${obj} ${op} to ${target.username}`);
        return true;
      }
      say('Usage: /scoreboard objectives … | /scoreboard players …');
      return true;
    }
    case 'tag': {
      const target = args[0] ? resolveTarget(args[0]) : null;
      if (!target) { say(matchFail(args[0] || '')); return true; }
      const op = (args[1] || 'list').toLowerCase();
      // 510: extra words were dropped ("add vip2 extra" tagged).
      if (args.length > (op === 'list' ? 2 : 3)) {
        say('Usage: /tag <target> add|remove|list [name]'); return true;
      }
      if (op === 'list') {
        for (const t of target.list || [target])
          say(`${t.username}'s tags: ${(t.tags || []).join(', ') || 'none'}`);
        return true;
      }
      if (op !== 'add' && op !== 'remove') {
        say('Usage: /tag <target> add|remove|list [name]'); return true;
      }
      const name = args[2];
      if (!/^[\w-]{1,32}$/.test(name || '')) {
        say(`Usage: /tag <target> ${op} <name>`); return true;
      }
      if (op === 'add' && (target.list || [target]).every((t) =>
          (t.tags || []).includes(name) || (t.tags || []).length >= 64)) {
        say(`${target.username} already has tag ${name} (or the 64-tag limit)`);
        return true;
      }
      const result = applyToTarget(target, () => {
        if (op === 'add') { if (state.tags.size < 64) state.tags.add(name); }
        else state.tags.delete(name);
        persistMeta();
      }, 'tag', { op, name });
      reportTarget(say, target, result,
        op === 'add' ? `Tagged ${target.username} with ${name}`
          : `Removed tag ${name} from ${target.username}`,
        op === 'add' ? `Sent tag ${name} to ${target.username}`
          : `Sent tag removal (${name}) to ${target.username}`);
      return true;
    }
    case 'team': {
      const op = (args[0] || 'list').toLowerCase();
      if (op === 'add') {
        const name = args[1];
        // 510: a display name was silently dropped.
        if (args.length > 2) {
          say('Usage: /team add <name> (display name not supported)');
          return true;
        }
        if (!/^[\w-]{1,32}$/.test(name || '')) { say('Usage: /team add <name>'); return true; }
        if (state.teams.has(name)) { say(`Team ${name} already exists`); return true; }
        if (state.teams.size >= 64) { say('Team limit reached (64)'); return true; }
        state.teams.add(name);
        persistObjectives(); broadcastMeta();
        say(`Team ${name} created`);
        return true;
      }
      if (op === 'remove') {
        const name = args[1];
        if (args.length > 2) { say('Usage: /team remove <name>'); return true; } // 510 extra
        if (!state.teams.has(name)) { say(`No team named ${name || ''}`); return true; }
        state.teams.delete(name);
        delete state.teamColours[name];
        if (state.team === name) { state.team = null; persistMeta(); }
        persistObjectives(); broadcastMeta();
        // Members on other clients keep the name until they leave;
        // selectors still match it (documented simplification).
        say(`Team ${name} removed`);
        return true;
      }
      if (op === 'join') {
        if (args.length > 3) { say('Usage: /team join <name> [target]'); return true; } // 510 extra
        const name = args[1];
        if (!/^[\w-]{1,32}$/.test(name || '')) {
          say('Usage: /team join <name> [target]'); return true;
        }
        const target = args[2] ? resolveTarget(args[2]) : resolveTarget('@s');
        if (!target) { say(matchFail(args[2])); return true; }
        if (!state.teams.has(name)) {
          if (state.teams.size >= 64) { say('Team limit reached (64)'); return true; }
          state.teams.add(name); persistObjectives(); broadcastMeta();
        }
        const result = applyToTarget(target,
          () => { state.team = name; persistMeta(); },
          'team', { team: name });
        reportTarget(say, target, result,
          `${target.username} joined team ${name}`,
          `Sent team ${name} join to ${target.username}`);
        return true;
      }
      if (op === 'leave') {
        if (args.length > 2) { say('Usage: /team leave [target]'); return true; } // 510 extra
        const target = args[1] ? resolveTarget(args[1]) : resolveTarget('@s');
        if (!target) { say(matchFail(args[1])); return true; }
        const result = applyToTarget(target,
          () => { state.team = null; persistMeta(); },
          'team', { team: null });
        reportTarget(say, target, result,
          `${target.username} left their team`,
          `Sent team leave to ${target.username}`);
        return true;
      }
      if (op === 'modify') {
        const name = args[1];
        const option = (args[2] || '').toLowerCase();
        if (args.length > 4) {
          say('Usage: /team modify <team> color <colour|reset>'); return true;
        } // 510 extra
        if (!state.teams.has(name)) { say(`No team named ${name || ''}`); return true; }
        if (option !== 'color' && option !== 'colour') {
          // 510: friendlyFire/prefix/displayName etc. hit a bare
          // usage wall without saying they are unsupported.
          say(['displayname', 'friendlyfire', 'seefriendlyinvisibles',
               'nametagvisibility', 'deathmessagevisibility',
               'collisionrule', 'prefix', 'suffix'].includes(option)
            ? `Team option ${args[2]} is not supported — only color`
            : 'Usage: /team modify <team> color <colour|reset>');
          return true;
        }
        const colour = (args[3] || '').toLowerCase();
        if (colour === 'reset') {
          delete state.teamColours[name];
          persistObjectives(); broadcastMeta();
          say(`Team ${name} colour reset`);
          return true;
        }
        if (!TEAM_COLOURS[colour]) {
          say(`Unknown colour '${args[3] || ''}' — try: ${Object.keys(TEAM_COLOURS).join(', ')}, reset`);
          return true;
        }
        state.teamColours[name] = colour;
        persistObjectives(); broadcastMeta();
        say(`Team ${name} colour set to ${colour}`);
        return true;
      }
      if (op === 'empty') {
        // 510: Minecraft /team empty was missing. Only online
        // members are known; offline members keep the name until
        // they leave (same simplification as team remove).
        const name = args[1];
        if (args.length !== 2) { say('Usage: /team empty <name>'); return true; }
        if (!state.teams.has(name)) { say(`No team named ${name || ''}`); return true; }
        const members = enrichedPlayers().filter((p) => p.team === name);
        if (!members.length) {
          say(`Team ${name} has no members online`); return true;
        }
        const result = { self: false, remoteSent: 0, remoteFailed: 0 };
        for (const member of members) {
          const r = applyToTarget(member,
            () => { state.team = null; persistMeta(); },
            'team', { team: null });
          result.self ||= r.self;
          result.remoteSent += r.remoteSent;
          result.remoteFailed += r.remoteFailed;
        }
        if (result.remoteFailed && !result.self && !result.remoteSent)
          say(`Couldn't reach team ${name} members — command not sent`);
        else if (result.self)
          say(`Emptied team ${name} (${members.length} online member${members.length === 1 ? '' : 's'}${result.remoteSent ? '; sent to remote members' : ' removed'})`);
        else say(`Sent team ${name} empty to its online members`);
        if (result.remoteFailed && (result.self || result.remoteSent))
          say(`Couldn't reach everyone — some commands weren't sent`);
        return true;
      }
      if (op === 'list') {
        // 510: "/team list nosuch" listed every team — the name
        // was dropped. A named team lists only itself.
        if (args.length > 2) { say('Usage: /team list [name]'); return true; }
        if (args[1] && !state.teams.has(args[1])) {
          say(`No team named ${args[1]}`); return true;
        }
        const players = enrichedPlayers();
        const names = args[1] ? [args[1]] : [...state.teams];
        if (!names.length) { say('No teams yet — /team add <name>'); return true; }
        for (const name of names) {
          const members = players.filter((p) => p.team === name)
            .map((p) => p.username);
          const colour = state.teamColours[name];
          say(`Team ${name}${colour ? ` (${colour})` : ''}: ${members.join(', ') || '(no one online)'}`);
        }
        return true;
      }
      say('Usage: /team add|remove|join|leave|list|empty|modify …');
      return true;
    }
    case 'worldborder': {
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'set' || sub === 'add') {
        // 509: a duration/extra word was dropped and add-negative
        // (Minecraft shrink) was refused (probe509).
        const size = Number(args[1]);
        const total = sub === 'add' ? (state.worldborder || 0) + size : size;
        if (args.length > 2 || !Number.isFinite(size) || !(total > 0) ||
            (sub === 'set' && !(size > 0))) {
          say(`Usage: /worldborder ${sub} <size>`); return true;
        }
        state.worldborder = total;
        try { localStorage.setItem('vox-worldborder', String(total)); } catch {}
        window.VoxWorld?.setWorldBorder?.(total);
        broadcastWorldSettings(); // shared border (0.0.0.79)
        say(`World border set to ${total} blocks wide`);
      } else if ((sub === 'get' && args.length === 1) || sub === '') {
        say(state.worldborder ? `World border: ${state.worldborder} blocks wide` : 'World border: not set');
      } else if (['center', 'damage', 'warning'].includes(sub)) {
        say(`World border ${sub} is not supported — usage: /worldborder set|add <size> | /worldborder get`);
      } else say('Usage: /worldborder set|add <size> | /worldborder get');
      return true;
    }
    case 'summon': {
      // 509: /summon <mob> [profession] [x y z] — coords used to be
      // dropped (mob appeared by the player), a profession on a
      // sheep and NBT/extra words were silently ignored (probe509).
      const what = (args[0] || '').toLowerCase().replace(/^minecraft:/, '');
      const icons = { sheep: '🐑', pig: '🐷', cow: '🐄', chicken: '🐔', zombie: '🧟', skeleton: '💀', spider: '🕷️', creeper: '💥', enderman: '👁️', villager: '🧑‍🌾', squid: '🦑' }; // 592 squid summonable
      const usage = 'Usage: /summon sheep|pig|cow|chicken|villager [farmer|fletcher|librarian|toolsmith|butcher|cleric]|zombie|skeleton|spider|creeper|enderman|squid [x y z]';
      if (!icons[what]) { say(usage); return true; }
      const PROFS = ['farmer','fletcher','librarian','toolsmith','butcher','cleric'];
      const coordLike = (v) => /^[~^]?-?\d*(\.\d+)?$/.test(v || '') &&
        !['', '-', '~-', '^-'].includes(v || '');
      let rest = args.slice(1), profession = '';
      if (what === 'villager' && rest[0] && PROFS.includes(rest[0].toLowerCase())) {
        profession = rest[0].toLowerCase(); rest = rest.slice(1);
      } else if (what === 'villager' && rest[0] && !coordLike(rest[0]) &&
                 !rest[0].startsWith('{')) {
        say('Usage: /summon villager [farmer|fletcher|librarian|toolsmith|butcher|cleric] [x y z]'); return true;
      }
      if (rest.some((v) => v.startsWith('{') || v.startsWith('['))) {
        say(`${usage} — entity NBT not supported`); return true;
      }
      if (rest.length !== 0 && rest.length !== 3) { say(usage); return true; }
      let at;
      if (rest.length === 3) {
        if (!rest.every(coordLike)) { say(usage); return true; }
        const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
        const yaw = window.VoxHandles?.player?.yaw || 0;
        const local = rest.some((v) => v.startsWith('^'));
        const nums = rest.map((v) => Number(String(v).slice(1)) || 0);
        const parse = (v, base) => v.startsWith('~')
          ? base + (Number(v.slice(1)) || 0) : Number(v);
        at = local
          ? { x: me.x + nums[0] * Math.cos(yaw) - nums[2] * Math.sin(yaw),
              y: me.y + nums[1],
              z: me.z - nums[0] * Math.sin(yaw) - nums[2] * Math.cos(yaw) }
          : { x: parse(rest[0], me.x), y: parse(rest[1], me.y),
              z: parse(rest[2], me.z) };
        if (!inBounds(at)) { say('That position is outside the world'); return true; }
      }
      if (['zombie', 'skeleton', 'spider', 'creeper', 'enderman'].includes(what) && state.difficulty === 'peaceful') {
        say(`${icons[what]} ${what[0].toUpperCase() + what.slice(1)}s cannot exist on peaceful difficulty.`); return true; }
      const n = state.hooks.summonMob?.(what, profession || undefined, at) ?? state.hooks.summonSheep?.();
      say(n ? `Summoned a ${profession ? profession + ' ' : ''}${what} ${icons[what]}` +
          (at ? ` at ${Math.round(at.x)}, ${Math.round(at.y)}, ${Math.round(at.z)}` : '')
        : `Could not summon a ${what} here.`);
      return true;
    }
    case 'locate': {
      const what = (args[0] || '').toLowerCase();
      // 509: extra words were dropped; structure/biome hit the
      // generic usage wall without saying they are unsupported.
      if (['structure', 'biome'].includes(what)) {
        say(`/locate ${what} is not supported — usage: /locate spawn|water|lava|tree|glow|sand|snow`);
        return true;
      }
      if (args.length > 1) {
        say('Usage: /locate spawn|water|lava|tree|glow|sand|snow'); return true;
      }
      // 509: extra words were dropped; structure/biome hit the
      // generic usage wall without saying they are unsupported.
      if (['structure', 'biome'].includes(what)) {
        say(`/locate ${what} is not supported — usage: /locate spawn|water|lava|tree|glow|sand|snow`);
        return true;
      }
      if (args.length > 1) {
        say('Usage: /locate spawn|water|lava|tree|glow|sand|snow'); return true;
      }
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
    case 'data': {
      // 510 (probe510): /data was an unknown command. There is no
      // NBT store, so get reports the real known values and every
      // write refuses instead of pretending.
      const sub = (args[0] || '').toLowerCase();
      const usage = 'Usage: /data get entity <target> [path] | /data get block <x> <y> <z>';
      if (['merge', 'modify', 'remove'].includes(sub)) {
        say(`/data ${sub} is not supported — Voxemere has no NBT store, nothing changed`);
        return true;
      }
      if (sub !== 'get') { say(usage); return true; }
      const kind = (args[1] || '').toLowerCase();
      if (kind === 'entity') {
        const target = resolveTarget(args[2]);
        if (!target) { say(matchFail(args[2])); return true; }
        if (args.length > 4) { say(usage); return true; }
        const path = args[3];
        for (const t of target.list || [target]) {
          const pos = t.pos || {};
          const xyz = [pos.x, pos.y, pos.z]
            .map((v) => Number.isFinite(v) ? +v.toFixed(1) : '?');
          const hp = t.self ? state.health : t.health;
          if (!path) {
            const sc = Object.entries(t.scores || {})
              .filter(([k]) => state.objectives[k])
              .map(([k, v]) => `${k}=${v}`).join(', ');
            say(`${t.username}: Pos [${xyz.join(', ')}] · Health ${hp ?? '?'} · ${t.gamemode || 'survival'} · team ${t.team || 'none'} · tags ${(t.tags || []).join(', ') || 'none'}${sc ? ` · ${sc}` : ''}`);
          } else if (path === 'Pos') say(`${t.username} Pos: [${xyz.join(', ')}]`);
          else if (path === 'Health') say(`${t.username} Health: ${hp ?? 'unknown'}`);
          else if (path === 'Tags')
            say(`${t.username} Tags: ${(t.tags || []).join(', ') || 'none'}`);
          else if (path === 'foodLevel')
            say(t.self ? `${t.username} foodLevel: ${Math.floor(state.hunger)}`
              : `${t.username} foodLevel: not known for other players`);
          else if (path === 'XpLevel')
            say(`${t.username} XpLevel: ${t.level ?? 0}`);
          else if (path === 'playerGameType')
            say(`${t.username} playerGameType: ${t.gamemode || 'survival'}`);
          else {
            say(`No data path '${path}' — supported: Pos, Health, Tags, foodLevel, XpLevel, playerGameType (no NBT store)`);
            return true;
          }
        }
        return true;
      }
      if (kind === 'block') {
        if (args.length > 5) { say(usage); return true; }
        if (args[5]) {
          say('Block data paths are not supported — /data get block <x> <y> <z>');
          return true;
        }
        const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
        const base = [Math.floor(me.x), Math.floor(me.y), Math.floor(me.z)];
        const xyz = args.slice(2, 5).map((v, k) =>
          (v || '').startsWith('~')
            ? base[k] + (parseFloat(v.slice(1)) || 0) : Number(v));
        if (xyz.length !== 3 || xyz.some(Number.isNaN)) {
          say(usage); return true;
        }
        const [bx, by, bz] = xyz.map(Math.floor);
        if (!blockInBounds(bx, by, bz)) {
          say('That position is outside the world'); return true;
        }
        const id = window.VoxWorld?.getBlock?.(bx, by, bz) || 0;
        const name = Object.entries(BLOCK_IDS)
          .filter(([, v]) => v === id).map(([k]) => k)
          .sort((a, b) => a.length - b.length)[0] || 'air';
        say(`Block at ${bx}, ${by}, ${bz}: ${name.replace(/ /g, '_')} (id ${id})`);
        return true;
      }
      if (kind === 'storage') {
        say('/data get storage is not supported — no NBT store');
        return true;
      }
      say(usage);
      return true;
    }
    case 'attribute': {
      // 510 (probe510): /attribute was an unknown command. Reads
      // report the real fixed values; writes refuse (no attribute
      // store/modifiers exist to change).
      const target = resolveTarget(args[0]);
      if (!target) { say(matchFail(args[0])); return true; }
      const attr = (args[1] || '').toLowerCase()
        .replace(/^minecraft:/, '').replace(/^generic\./, '');
      const rest = args.slice(2).map((v) => v.toLowerCase());
      const values = {
        max_health: `${MAX_HEALTH}`,
        movement_speed: '4.32 blocks/s walk (no modifiers)',
      };
      if (rest.join(' ') === 'get' || rest.join(' ') === 'base get') {
        if (!values[attr]) {
          say(`Attribute ${args[1] || ''} is not supported — supported: generic.max_health, generic.movement_speed`);
          return true;
        }
        for (const t of target.list || [target])
          say(`${t.username} generic.${attr}: ${values[attr]}`);
        return true;
      }
      if (rest[0] === 'base' || rest[0] === 'modifier') {
        say('/attribute changes are not supported — no attribute store, nothing changed');
        return true;
      }
      say('Usage: /attribute <target> generic.max_health|generic.movement_speed get');
      return true;
    }
    case 'data': {
      // 510 (probe510): /data was an unknown command. There is no
      // NBT store, so get reports the real known values and every
      // write refuses instead of pretending.
      const sub = (args[0] || '').toLowerCase();
      const usage = 'Usage: /data get entity <target> [path] | /data get block <x> <y> <z>';
      if (['merge', 'modify', 'remove'].includes(sub)) {
        say(`/data ${sub} is not supported — Voxemere has no NBT store, nothing changed`);
        return true;
      }
      if (sub !== 'get') { say(usage); return true; }
      const kind = (args[1] || '').toLowerCase();
      if (kind === 'entity') {
        const target = resolveTarget(args[2]);
        if (!target) { say(matchFail(args[2])); return true; }
        if (args.length > 4) { say(usage); return true; }
        const path = args[3];
        for (const t of target.list || [target]) {
          const pos = t.pos || {};
          const xyz = [pos.x, pos.y, pos.z]
            .map((v) => Number.isFinite(v) ? +v.toFixed(1) : '?');
          const hp = t.self ? state.health : t.health;
          if (!path) {
            const sc = Object.entries(t.scores || {})
              .filter(([k]) => state.objectives[k])
              .map(([k, v]) => `${k}=${v}`).join(', ');
            say(`${t.username}: Pos [${xyz.join(', ')}] · Health ${hp ?? '?'} · ${t.gamemode || 'survival'} · team ${t.team || 'none'} · tags ${(t.tags || []).join(', ') || 'none'}${sc ? ` · ${sc}` : ''}`);
          } else if (path === 'Pos') say(`${t.username} Pos: [${xyz.join(', ')}]`);
          else if (path === 'Health') say(`${t.username} Health: ${hp ?? 'unknown'}`);
          else if (path === 'Tags')
            say(`${t.username} Tags: ${(t.tags || []).join(', ') || 'none'}`);
          else if (path === 'foodLevel')
            say(t.self ? `${t.username} foodLevel: ${Math.floor(state.hunger)}`
              : `${t.username} foodLevel: not known for other players`);
          else if (path === 'XpLevel')
            say(`${t.username} XpLevel: ${t.level ?? 0}`);
          else if (path === 'playerGameType')
            say(`${t.username} playerGameType: ${t.gamemode || 'survival'}`);
          else {
            say(`No data path '${path}' — supported: Pos, Health, Tags, foodLevel, XpLevel, playerGameType (no NBT store)`);
            return true;
          }
        }
        return true;
      }
      if (kind === 'block') {
        if (args.length > 5) { say(usage); return true; }
        if (args[5]) {
          say('Block data paths are not supported — /data get block <x> <y> <z>');
          return true;
        }
        const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
        const base = [Math.floor(me.x), Math.floor(me.y), Math.floor(me.z)];
        const xyz = args.slice(2, 5).map((v, k) =>
          (v || '').startsWith('~')
            ? base[k] + (parseFloat(v.slice(1)) || 0) : Number(v));
        if (xyz.length !== 3 || xyz.some(Number.isNaN)) {
          say(usage); return true;
        }
        const [bx, by, bz] = xyz.map(Math.floor);
        if (!blockInBounds(bx, by, bz)) {
          say('That position is outside the world'); return true;
        }
        const id = window.VoxWorld?.getBlock?.(bx, by, bz) || 0;
        const name = Object.entries(BLOCK_IDS)
          .filter(([, v]) => v === id).map(([k]) => k)
          .sort((a, b) => a.length - b.length)[0] || 'air';
        say(`Block at ${bx}, ${by}, ${bz}: ${name.replace(/ /g, '_')} (id ${id})`);
        return true;
      }
      if (kind === 'storage') {
        say('/data get storage is not supported — no NBT store');
        return true;
      }
      say(usage);
      return true;
    }
    case 'attribute': {
      // 510 (probe510): /attribute was an unknown command. Reads
      // report the real fixed values; writes refuse (no attribute
      // store/modifiers exist to change).
      const target = resolveTarget(args[0]);
      if (!target) { say(matchFail(args[0])); return true; }
      const attr = (args[1] || '').toLowerCase()
        .replace(/^minecraft:/, '').replace(/^generic\./, '');
      const rest = args.slice(2).map((v) => v.toLowerCase());
      const values = {
        max_health: `${MAX_HEALTH}`,
        movement_speed: '4.32 blocks/s walk (no modifiers)',
      };
      if (rest.join(' ') === 'get' || rest.join(' ') === 'base get') {
        if (!values[attr]) {
          say(`Attribute ${args[1] || ''} is not supported — supported: generic.max_health, generic.movement_speed`);
          return true;
        }
        for (const t of target.list || [target])
          say(`${t.username} generic.${attr}: ${values[attr]}`);
        return true;
      }
      if (rest[0] === 'base' || rest[0] === 'modifier') {
        say('/attribute changes are not supported — no attribute store, nothing changed');
        return true;
      }
      say('Usage: /attribute <target> generic.max_health|generic.movement_speed get');
      return true;
    }
    case 'item':
    case 'replaceitem': {
      // 511 (probe511): both were unknown commands. Entity slot
      // replacement works (mainhand is the selected hotbar slot;
      // air clears); block/container slots, item modify and the
      // from-entity copy refuse — no container addressing or
      // item-modifier store exists to honour them.
      const usage = 'Usage: /item replace entity <target> ' +
        'weapon.mainhand|weapon.offhand|armor.head|armor.chest|' +
        'armor.legs|armor.feet|hotbar.0-8|inventory.0-26 with ' +
        '<item> [count] · /replaceitem entity <target> ' +
        'slot.weapon.mainhand|slot.armor.head|slot.hotbar.0 … <item> [count]';
      let targetSel, slotRaw, itemName, countArg;
      if (cmd.toLowerCase() === 'item') {
        if ((args[0] || '').toLowerCase() === 'modify') {
          say('/item modify is not supported — no item-modifier store, nothing changed');
          return true;
        }
        if ((args[0] || '').toLowerCase() !== 'replace' ||
            (args[1] || '').toLowerCase() !== 'entity') {
          if ((args[1] || '').toLowerCase() === 'block')
            say('/item replace block is not supported — containers are not addressable by command');
          else say(usage);
          return true;
        }
        if ((args[4] || '').toLowerCase() === 'from') {
          say('/item replace … from is not supported — use with <item>');
          return true;
        }
        if ((args[4] || '').toLowerCase() !== 'with' || !args[5] ||
            args.length > 7) { say(usage); return true; }
        [targetSel, slotRaw, itemName, countArg] =
          [args[2], args[3], args[5], args[6]];
      } else {
        if ((args[0] || '').toLowerCase() === 'block') {
          say('/replaceitem block is not supported — containers are not addressable by command');
          return true;
        }
        if ((args[0] || '').toLowerCase() !== 'entity' || !args[3] ||
            args.length > 5) { say(usage); return true; }
        [targetSel, slotRaw, itemName, countArg] =
          [args[1], args[2], args[3], args[4]];
      }
      const slot = String(slotRaw || '').toLowerCase()
        .replace(/^slot\./, '')
        .replace(/^weapon\.mainhand$/, 'mainhand')
        .replace(/^weapon\.offhand$/, 'offhand');
      if (!/^(mainhand|offhand|armor\.(head|chest|legs|feet)|hotbar\.[0-8]|inventory\.(?:[0-9]|1[0-9]|2[0-6]))$/
          .test(slot)) {
        say(`Unknown slot '${slotRaw}' — supported: weapon.mainhand, weapon.offhand, armor.head|chest|legs|feet, hotbar.0-8, inventory.0-26`);
        return true;
      }
      if (/[[{]/.test(itemName)) {
        say(`${usage} — item components/NBT not supported`);
        return true;
      }
      const id = blockId(itemName);
      if (id === null) { say(`Unknown item: ${itemName}`); return true; }
      if (UNGIVEABLE_IDS.includes(id)) {
        say(`Cannot put ${itemName} in a slot — it is a world variant, not an item`);
        return true;
      }
      const armourAt = { 'armor.head': 0, 'armor.chest': 1,
        'armor.legs': 2, 'armor.feet': 3 }[slot];
      if (armourAt !== undefined && id !== 0 &&
          armourSlotOf(id) !== armourAt) {
        say(`${itemName} doesn't go in ${slotRaw} — armour slots take the matching piece`);
        return true;
      }
      if (countArg !== undefined && !/^\d+$/.test(countArg)) {
        say('Count must be a positive whole number'); return true;
      }
      const count = Math.max(1, Math.min(64,
        parseInt(countArg, 10) || 1));
      const target = resolveTarget(targetSel);
      if (!target) { say(matchFail(targetSel)); return true; }
      const result = applyToTarget(target,
        () => state.hooks.replaceSlot?.(slot, itemName, count),
        'replace-slot', { slot, block: itemName, count });
      reportTarget(say, target, result,
        id === 0 ? `Cleared ${slotRaw} for ${target.username}`
          : `Replaced ${slotRaw} of ${target.username} with ${count} × ${itemName}`,
        `Sent slot replacement (${slotRaw}: ${count} × ${itemName}) to ${target.username}`);
      return true;
    }
    case 'spreadplayers': {
      // 511 (probe511): unknown command. Players land at random
      // points within maxRange of the centre, at least
      // spreadDistance apart (best effort over 60 tries;
      // respectTeams exempts same-team pairs, as in Minecraft).
      // Height is the validated ground spawn, like /tp with no y.
      const usage = 'Usage: /spreadplayers <x> <z> <spreadDistance> ' +
        '<maxRange> <respectTeams true|false> <targets>';
      if (args.length !== 6) { say(usage); return true; }
      const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
      const coord = (tok, base) => tok === '~' ? base
        : tok.startsWith('~') ? base + Number(tok.slice(1))
        : Number(tok);
      const cx = coord(args[0], me.x), cz = coord(args[1], me.z);
      const spread = Number(args[2]), maxRange = Number(args[3]);
      const respect = (args[4] || '').toLowerCase();
      if (![cx, cz, spread, maxRange].every(Number.isFinite) ||
          spread < 0 || maxRange <= 0 || spread >= maxRange ||
          !['true', 'false'].includes(respect)) {
        say(`${usage} — spreadDistance must be under maxRange`);
        return true;
      }
      if (!inBounds({ x: cx, y: me.y, z: cz })) {
        say('That position is outside the world'); return true;
      }
      const list = resolveTargets(args[5]);
      if (!list.length) { say(matchFail(args[5])); return true; }
      const placed = [];
      let selfDone = false, sent = 0, failed = 0;
      for (const t of list) {
        let spot = null;
        for (let tries = 0; tries < 60 && !spot; tries++) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * maxRange;
          const x = cx + Math.cos(ang) * r;
          const z = cz + Math.sin(ang) * r;
          const clash = placed.some((p) =>
            !(respect === 'true' && t.team && p.team === t.team) &&
            Math.hypot(p.x - x, p.z - z) < spread);
          if (!clash && inBounds({ x, y: me.y, z }))
            spot = { x, z, team: t.team || null };
        }
        if (!spot) spot = { x: cx, z: cz, team: t.team || null };
        placed.push(spot);
        if (t.self) {
          state.hooks.teleport?.(spot.x, null, spot.z);
          selfDone = true;
        } else if (state.hooks.sendCommandEffect?.(t.id, 'tp',
            { pos: { x: spot.x, y: null, z: spot.z } }) === true)
          sent++;
        else failed++;
      }
      say(`Spread ${list.length} player(s) around ` +
        `${Math.round(cx)}, ${Math.round(cz)} (within ${maxRange})` +
        (sent ? ` — sent to ${sent}` : '') +
        (failed ? ` — couldn't reach ${failed}` : ''));
      return true;
    }
    case 'loot': {
      // 511 (probe511): unknown command. No loot tables exist,
      // so a well-formed form refuses honestly instead of
      // inventing drops; malformed forms get the usage.
      const sub = (args[0] || '').toLowerCase();
      const usage = 'Usage: /loot give|spawn|insert|replace … ' +
        'loot|fish|kill|mine <table>';
      if (!['give', 'spawn', 'insert', 'replace'].includes(sub) ||
          !args.some((a) => ['loot', 'fish', 'kill', 'mine']
            .includes(a.toLowerCase()))) {
        say(usage); return true;
      }
      say('/loot is not supported — Voxemere has no loot tables, nothing given or spawned');
      return true;
    }
    case 'advancement': {
      // 511 (probe511): unknown command; no advancement system
      // exists to grant or test against.
      const sub = (args[0] || '').toLowerCase();
      const usage = 'Usage: /advancement grant|revoke <target> ' +
        'everything|only|from|through|until <advancement> · ' +
        '/advancement test <target> <advancement>';
      if (!['grant', 'revoke', 'test'].includes(sub) || !args[1] ||
          !args[2]) { say(usage); return true; }
      const target = resolveTarget(args[1]);
      if (!target) { say(matchFail(args[1])); return true; }
      const form = args[2].toLowerCase();
      if (sub !== 'test' && !['everything', 'only', 'from',
          'through', 'until'].includes(form)) {
        say(usage); return true;
      }
      if (form !== 'everything' && sub !== 'test' && !args[3]) {
        say(usage); return true;
      }
      say('/advancement is not supported — Voxemere has no advancements, nothing granted or revoked');
      return true;
    }
    case 'recipe': {
      // 511 (probe511): unknown command. Crafting is never
      // locked, so there is nothing to give or take.
      const sub = (args[0] || '').toLowerCase();
      if (!['give', 'take'].includes(sub) || !args[1] || !args[2] ||
          args.length > 3) {
        say('Usage: /recipe give|take <target> <recipe|*>');
        return true;
      }
      const target = resolveTarget(args[1]);
      if (!target) { say(matchFail(args[1])); return true; }
      say('/recipe is not needed — every recipe is always unlocked in Voxemere, nothing changed');
      return true;
    }
    case 'forceload': {
      // 511 (probe511): unknown command. Chunks stream around
      // players; nothing can be pinned, and query says so
      // instead of listing an empty set as if pinning worked.
      const sub = (args[0] || '').toLowerCase();
      const usage = 'Usage: /forceload add|remove <x> <z> · ' +
        '/forceload remove all · /forceload query [x z]';
      const coordOk = (v) => /^[~-]?\d*(\.\d+)?$/.test(v || '') &&
        v !== '' && v !== '-' && v !== '~';
      if (sub === 'query') {
        if (args.length !== 1 && args.length !== 3) {
          say(usage); return true;
        }
        if (args.length === 3 &&
            !(coordOk(args[1]) && coordOk(args[2]))) {
          say(usage); return true;
        }
      } else if (sub === 'add' || sub === 'remove') {
        const all = sub === 'remove' &&
          (args[1] || '').toLowerCase() === 'all' && args.length === 2;
        if (!all && !(args.length === 3 &&
            coordOk(args[1]) && coordOk(args[2]))) {
          say(usage); return true;
        }
      } else { say(usage); return true; }
      say('/forceload is not supported — chunks stream around players in Voxemere, nothing pinned');
      return true;
    }
    case 'particle': {
      // 512 (probe512b): unknown command, though the shell has a
      // real burst system. Supported names spawn for real;
      // delta/speed shape the burst; force|normal and a viewer
      // selector send a validated effect to those viewers.
      const usage = 'Usage: /particle <name> [x y z] ' +
        '[dx dy dz] [speed] [count] [force|normal] [viewers] — ' +
        'names: ' + Object.keys(PARTICLE_TYPES).join(', ');
      const name = (args[0] || '').toLowerCase()
        .replace(/^minecraft:/, '');
      if (!Object.hasOwn(PARTICLE_TYPES, name)) {
        say(args[0] ? `Unknown particle '${args[0]}' — ${usage}`
          : usage);
        return true;
      }
      const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
      const coord = (tok, base) => tok === undefined ? base
        : tok === '~' ? base
        : tok.startsWith('~') && Number.isFinite(Number(tok.slice(1)))
          ? base + Number(tok.slice(1)) : Number(tok);
      let i = 1;
      const pos = [coord(args[i], me.x), coord(args[i + 1], me.y + 1),
        coord(args[i + 2], me.z)];
      if (args[i] !== undefined) {
        if (args[i + 1] === undefined || args[i + 2] === undefined ||
            !pos.every(Number.isFinite)) { say(usage); return true; }
        i += 3;
      }
      if (Math.abs(pos[0]) > 100000 || Math.abs(pos[2]) > 100000 ||
          pos[1] < -64 || pos[1] > 512) {
        say('That position is outside the world'); return true;
      }
      let delta = [0, 0, 0], speed = 0, count = 10, viewers = null;
      if (args[i] !== undefined) {
        delta = [Number(args[i]), Number(args[i + 1]),
          Number(args[i + 2])];
        if (args[i + 2] === undefined ||
            !delta.every((v) => Number.isFinite(v) && v >= 0 && v <= 10)) {
          say(usage); return true;
        }
        i += 3;
      }
      if (args[i] !== undefined) {
        speed = Number(args[i]);
        if (!Number.isFinite(speed) || speed < 0 || speed > 10) {
          say(usage); return true;
        }
        i += 1;
      }
      if (args[i] !== undefined) {
        if (!/^\d+$/.test(args[i])) { say(usage); return true; }
        count = Math.max(1, Math.min(200, Number(args[i])));
        i += 1;
      }
      if (args[i] !== undefined &&
          ['force', 'normal'].includes(args[i].toLowerCase())) i += 1;
      if (args[i] !== undefined) { viewers = args[i]; i += 1; }
      if (i !== args.length) { say(usage); return true; }
      const spawnHere = () => window.VoxParticles?.spawn?.(
        pos[0] - 0.5, pos[1] - 0.5, pos[2] - 0.5,
        PARTICLE_TYPES[name],
        { count, spread: Math.max(...delta), speed });
      if (!viewers) {
        spawnHere();
        say(`Spawned ${count} ${name} particle(s) at ` +
          `${Math.round(pos[0])}, ${Math.round(pos[1])}, ${Math.round(pos[2])}`);
        return true;
      }
      const target = resolveTarget(viewers);
      if (!target) { say(matchFail(viewers)); return true; }
      const result = applyToTarget(target, spawnHere, 'particle',
        { particle: name, x: pos[0] - 0.5, y: pos[1] - 0.5,
          z: pos[2] - 0.5, count });
      reportTarget(say, target, result,
        `Spawned ${count} ${name} particle(s) for ${target.username}`,
        `Sent ${count} ${name} particle(s) to ${target.username}`);
      return true;
    }
    case 'save-all': {
      // 512: unknown command. A real save exists (device-local,
      // plus the account row when signed in), so run it and say
      // exactly that — the account write is not acked here.
      if (args.length > 1 ||
          (args[0] && args[0].toLowerCase() !== 'flush')) {
        say('Usage: /save-all [flush]'); return true;
      }
      if (typeof window.VoxSave?.save !== 'function') {
        say('/save-all could not run — save system not ready yet');
        return true;
      }
      window.VoxSave.save(true);
      say('Saved your player state on this device (account save sent too if you are signed in)');
      return true;
    }
    case 'schedule':
    case 'function':
    case 'datapack': {
      // 512: unknown commands. No datapack/function store
      // exists, so well-formed forms refuse honestly.
      const usage = {
        schedule: 'Usage: /schedule function <id> <time> [append|replace] · /schedule clear <id>',
        function: 'Usage: /function <id>',
        datapack: 'Usage: /datapack list [available|enabled] · /datapack enable|disable <name>',
      }[cmd.toLowerCase()];
      const sub = (args[0] || '').toLowerCase();
      const wellFormed = cmd.toLowerCase() === 'function'
        ? args.length === 1
        : cmd.toLowerCase() === 'schedule'
          ? (sub === 'function' && args.length >= 3) ||
            (sub === 'clear' && args.length === 2)
          : (sub === 'list' && args.length <= 2) ||
            (['enable', 'disable'].includes(sub) && args.length >= 2);
      if (!wellFormed) { say(usage); return true; }
      say(`/${cmd.toLowerCase()} is not supported — Voxemere has no datapacks or functions, nothing changed`);
      return true;
    }
    case 'ride': {
      // 512: unknown command. Boats are ridden by tapping them;
      // mounting players/mobs does not exist.
      const sub = (args[1] || '').toLowerCase();
      if (!args[0] || !['mount', 'dismount'].includes(sub) ||
          (sub === 'mount' && !args[2]) || args.length > 3) {
        say('Usage: /ride <target> mount <vehicle> · /ride <target> dismount');
        return true;
      }
      say('/ride is not supported — tap a boat to ride it (Jump gets off); mounting players or mobs does not exist');
      return true;
    }
    case 'transfer': {
      if (!args[0] || args.length > 3) {
        say('Usage: /transfer <host> [port] [target]'); return true;
      }
      say('/transfer is not supported — there is one Voxemere world and no other server to transfer to');
      return true;
    }
    case 'stop': {
      if (args.length) { say('Usage: /stop'); return true; }
      say('/stop is not supported — there is no server to stop; your state autosaves, close the tab to leave');
      return true;
    }
    case 'save-off':
    case 'save-on': {
      if (args.length) {
        say(`Usage: /${cmd.toLowerCase()}`); return true;
      }
      say(`/${cmd.toLowerCase()} is not supported — autosave cannot be paused (that would risk your progress); /save-all saves now`);
      return true;
    }
    case 'kick':
    case 'ban':
    case 'pardon':
    case 'op':
    case 'deop':
    case 'whitelist': {
      // 512: unknown commands. There is no permission/op model
      // (owner decision still open), so nobody can kick, ban or
      // op anyone — say so instead of pretending.
      const c = cmd.toLowerCase();
      const usage = c === 'whitelist'
        ? 'Usage: /whitelist list|add|remove|on|off [player]'
        : `Usage: /${c} <player>${c === 'kick' || c === 'ban' ? ' [reason]' : ''}`;
      if (!args[0] || (c !== 'kick' && c !== 'ban' &&
          c !== 'whitelist' && args.length > 1)) {
        say(usage); return true;
      }
      say(`/${c} is not supported — Voxemere has no permission/op model, so nobody can ${c} anyone`);
      return true;
    }
    case 'random': {
      // 513 (probe513): unknown command. value/roll draw for
      // real; a named sequence is a seeded PRNG that advances,
      // reset reseeds it (same seed, same sequence). roll is
      // broadcast to everyone, value is yours alone (Minecraft).
      const usage = 'Usage: /random value|roll <min>..<max> ' +
        '[sequence] · /random reset <sequence|*> [seed]';
      const sub = (args[0] || '').toLowerCase();
      const hash = (str) => {
        let h = 2166136261;
        for (const ch of String(str))
          h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
        return h >>> 0;
      };
      const seqOk = (s) => /^[a-z0-9_:\-./]{1,64}$/.test(s);
      if (sub === 'value' || sub === 'roll') {
        const m = (args[1] || '').match(/^(-?\d+)\.\.(-?\d+)$/);
        const seq = args[2]?.toLowerCase();
        if (!m || args.length > 3 || (seq && !seqOk(seq))) {
          say(usage); return true;
        }
        // 515 (probe515): creation was uncapped but load keeps
        // 64, so sequence #70 silently restarted after reload.
        // Refuse a new sequence past the cap instead.
        if (seq && !(seq in state.randomSeqs) &&
            Object.keys(state.randomSeqs).length >= 64) {
          say('Random sequence limit reached (64) — ' +
            '/random reset * clears them');
          return true;
        }
        const lo = Number(m[1]), hi = Number(m[2]);
        if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) ||
            lo > hi || hi - lo > 1000000000) {
          say(`Invalid range '${args[1]}' — use <min>..<max> with min ≤ max`);
          return true;
        }
        let r;
        if (seq) {
          let s = state.randomSeqs[seq] ??
            ((hash(seq) ^ state.randomSeedBase) >>> 0); // 514
          s = (s + 0x6D2B79F5) >>> 0;
          state.randomSeqs[seq] = s;
          persistRandomSeqs(); // 514
          let t = s;
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        } else r = Math.random();
        const result = lo + Math.floor(r * (hi - lo + 1));
        if (sub === 'roll') {
          const msg = `🎲 Rolled ${result} (${lo}..${hi})`;
          if (!state.hooks.sendChat?.(msg)) say(msg);
        } else {
          say(`Random value from ${lo}..${hi}: ${result}` +
            (seq ? ` (${seq})` : ''));
        }
        return true;
      }
      if (sub === 'reset') {
        const seq = (args[1] || '').toLowerCase();
        const seed = args[2];
        if ((!seqOk(seq) && seq !== '*') || args.length > 5 ||
            (seed !== undefined && !/^-?\d+$/.test(seed)) ||
            !args.slice(3).every((f) =>
              ['true', 'false'].includes(f.toLowerCase()))) {
          say(usage); return true;
        }
        if (seq === '*') {
          // 514 (probe514): the seed was ignored — reset * 99
          // and reset * 12345 drew identically. It now reseeds
          // every known sequence and becomes the base new
          // sequences start from.
          state.randomSeedBase = seed !== undefined
            ? Number(seed) >>> 0 : 0;
          for (const k of Object.keys(state.randomSeqs))
            state.randomSeqs[k] =
              (hash(k) ^ state.randomSeedBase) >>> 0;
          if (seed === undefined) state.randomSeqs = {};
          persistRandomSeqs();
          say(seed !== undefined
            ? `Reset all random sequences with seed ${seed}`
            : 'Reset all random sequences');
        } else if (seed !== undefined) {
          if (!(seq in state.randomSeqs) &&
              Object.keys(state.randomSeqs).length >= 64) {
            say('Random sequence limit reached (64) — ' +
              '/random reset * clears them'); // 515
            return true;
          }
          state.randomSeqs[seq] =
            (hash(seq) ^ (Number(seed) >>> 0)) >>> 0;
          persistRandomSeqs(); // 514
          say(`Reset random sequence ${seq} with seed ${seed}`);
        } else {
          delete state.randomSeqs[seq];
          persistRandomSeqs(); // 514
          say(`Reset random sequence ${seq}`);
        }
        return true;
      }
      say(usage);
      return true;
    }
    case 'bossbar': {
      // 513 (probe513): unknown command, and no bossbar UI
      // existed. Real now: add/list/get/set/remove with a
      // top-centre bar; players picks the viewers (remote
      // viewers get a validated bossbar effect).
      const usage = 'Usage: /bossbar add <id> <name> · list · ' +
        'get <id> value|max|name|players|visible|color|style · ' +
        'set <id> value|max|name|color|style|visible|players … · ' +
        'remove <id>';
      const sub = (args[0] || '').toLowerCase();
      const parseName = (toks) => {
        const raw = toks.join(' ').trim();
        // 517: full JSON components via the shared walker.
        // 518: the component is kept and re-resolved live
        // (score/selector names follow the world); plain and
        // quoted names stay plain. Invalid {…} stays usage;
        // other unparseable text stays a plain name.
        if (/^[{["]/.test(raw)) {
          try {
            const name = componentText(JSON.parse(raw))
              .slice(0, 120);
            return name ? { name,
              component: raw.length <= 512 ? raw : null }
              : null;
          } catch {
            if (raw.startsWith('{')) return null;
          }
        }
        const name = raw.replace(/^"(.*)"$/, '$1')
          .slice(0, 120);
        return name ? { name, component: null } : null;
      };
      if (sub === 'list' && args.length === 1) {
        const ids = Object.keys(state.bossbars);
        say(ids.length
          ? `Bossbars (${ids.length}): ${ids.join(', ')}`
          : 'No bossbars — /bossbar add <id> <name>');
        return true;
      }
      if (sub === 'add') {
        const id = bossbarId(args[1]);
        const parsed = args[2] ? parseName(args.slice(2)) : null;
        if (!id || !parsed) { say(usage); return true; }
        const name = parsed.name;
        if (state.bossbars[id]) {
          say(`Bossbar '${id}' already exists`); return true;
        }
        if (Object.keys(state.bossbars).length >= 64) {
          say('Bossbar limit reached (64) — ' +
            '/bossbar remove <id> frees one'); // 516
          return true;
        }
        state.bossbars[id] = cleanBossbar({ id, name,
          nameComponent: parsed.component, value: 0,
          max: 100, color: 'pink', style: 'progress',
          visible: true, viewers: [], viewerNames: [],
          mine: true });
        persistBossbars(); renderBossbars();
        say(`Created bossbar '${id}' (${name}) — ` +
          `/bossbar set ${id} players @a to show it`);
        return true;
      }
      const id = bossbarId(args[1]);
      const bar = id ? cleanBossbar(state.bossbars[id]) : null;
      if (!['get', 'set', 'remove'].includes(sub) || !id) {
        say(usage); return true;
      }
      if (!bar) {
        say(`No bossbar with id '${args[1]}' — /bossbar list`);
        return true;
      }
      if (sub === 'remove') {
        if (args.length !== 2) { say(usage); return true; }
        for (const viewer of bar.viewers)
          if (viewer !== '@self')
            state.hooks.sendCommandEffect?.(viewer, 'bossbar',
              { remove: id });
        delete state.bossbars[id];
        persistBossbars(); renderBossbars();
        say(`Removed bossbar '${id}'`);
        return true;
      }
      const field = (args[2] || '').toLowerCase();
      if (sub === 'get') {
        if (args.length !== 3) { say(usage); return true; }
        const shown = { value: bar.value, max: bar.max,
          name: bar.name, color: bar.color, style: bar.style,
          visible: bar.visible,
          players: bar.viewerNames.join(', ') || '(none)' }[field];
        if (shown === undefined) { say(usage); return true; }
        say(`Bossbar '${id}' ${field}: ${shown}`);
        return true;
      }
      // set
      const prevViewers = [...bar.viewers];
      if (field === 'value' || field === 'max') {
        if (args.length !== 4 || !/^\d+$/.test(args[3]) ||
            (field === 'max' && Number(args[3]) < 1) ||
            Number(args[3]) > 1000000) { say(usage); return true; }
        bar[field] = Number(args[3]);
      } else if (field === 'name') {
        const parsed = args[3] ? parseName(args.slice(3)) : null;
        if (!parsed) { say(usage); return true; }
        bar.name = parsed.name;
        bar.nameComponent = parsed.component; // 518 live
      } else if (field === 'color') {
        const colour = (args[3] || '').toLowerCase();
        if (args.length !== 4 ||
            !Object.hasOwn(BOSSBAR_COLOURS, colour)) {
          say(`Usage: /bossbar set ${id} color ` +
            Object.keys(BOSSBAR_COLOURS).join('|'));
          return true;
        }
        bar.color = colour;
      } else if (field === 'style') {
        const style = (args[3] || '').toLowerCase();
        if (args.length !== 4 || !BOSSBAR_STYLES.includes(style)) {
          say(`Usage: /bossbar set ${id} style ` +
            BOSSBAR_STYLES.join('|'));
          return true;
        }
        bar.style = style;
      } else if (field === 'visible') {
        if (args.length !== 4 ||
            !['true', 'false'].includes(
              (args[3] || '').toLowerCase())) {
          say(usage); return true;
        }
        bar.visible = args[3].toLowerCase() === 'true';
      } else if (field === 'players') {
        const viewers = [], names = [];
        for (const tok of args.slice(3)) {
          const list = resolveTargets(tok);
          if (!list.length) { say(matchFail(tok)); return true; }
          for (const t of list) {
            const viewer = t.self ? '@self' : t.id;
            if (!viewers.includes(viewer)) {
              viewers.push(viewer); names.push(t.username);
            }
          }
        }
        bar.viewers = viewers; bar.viewerNames = names;
      } else { say(usage); return true; }
      state.bossbars[id] = bar;
      persistBossbars(); renderBossbars();
      // Dropped remote viewers get a removal; current ones the
      // updated bar.
      for (const viewer of prevViewers)
        if (viewer !== '@self' && !bar.viewers.includes(viewer))
          state.hooks.sendCommandEffect?.(viewer, 'bossbar',
            { remove: id });
      sendBossbar(bar);
      say(field === 'players'
        ? `Bossbar '${id}' players: ` +
          (bar.viewerNames.join(', ') || '(none)')
        : `Bossbar '${id}' ${field} set to ${bar[field]}`);
      return true;
    }
    case 'defaultgamemode': {
      // 513 (probe513): unknown command. A synced world setting
      // now; the shell applies it to a save with no gamemode of
      // its own (new player) and never to current players.
      const mode = (args[0] || '').toLowerCase();
      if (!['survival', 'creative', 'adventure', 'spectator']
          .includes(mode) || args.length > 1) {
        say('Usage: /defaultgamemode survival|creative|' +
          `adventure|spectator (current: ${state.defaultGamemode})`);
        return true;
      }
      state.defaultGamemode = mode;
      broadcastWorldSettings();
      say(`Default game mode set to ${mode} ` +
        '(new players; current players unchanged)');
      return true;
    }
    case 'place': {
      // 513 (probe513): unknown command. feature oak grows a
      // real tree through setBlocks (broadcast like /fill);
      // structure/jigsaw/template have no store to place from.
      const usage = 'Usage: /place feature <feature> [x y z] · ' +
        '/place structure|jigsaw|template …';
      const sub = (args[0] || '').toLowerCase();
      if (['structure', 'jigsaw', 'template'].includes(sub)) {
        if (!args[1] || (sub === 'jigsaw' && args.length < 4)) {
          say(usage); return true;
        }
        say(`/place ${sub} is not supported — Voxemere has no ` +
          'structures, jigsaw pools or templates to place; ' +
          '/place feature oak grows a tree');
        return true;
      }
      if (sub !== 'feature' || !args[1] ||
          ![2, 5].includes(args.length)) { say(usage); return true; }
      const feature = args[1].toLowerCase()
        .replace(/^minecraft:/, '');
      if (feature !== 'oak') {
        say(`Unknown feature '${args[1]}' — Voxemere can place: oak`);
        return true;
      }
      const me = state.hooks.self?.()?.pos || { x: 0, y: 0, z: 0 };
      const coord = (tok, base) => tok === undefined ? base
        : tok === '~' ? base
        : tok.startsWith('~') && Number.isFinite(Number(tok.slice(1)))
          ? base + Number(tok.slice(1)) : Number(tok);
      const [x, y, z] = [coord(args[2], me.x), coord(args[3], me.y),
        coord(args[4], me.z)].map(Math.floor);
      if (![x, y, z].every(Number.isFinite) ||
          !blockInBounds(x, y, z) || y + 5 >= 96) { // 712
        say('That position is outside the world (build height 0-95)');
        return true;
      }
      // 515 (probe515): oak grew 56 blocks at 100,30,100 with a
      // 32-wide border. Trunk outside the border refuses; leaf
      // cells crossing it are clipped below.
      const halfBorder = state.worldborder
        ? state.worldborder / 2 : null;
      const outsideBorder = (bx, bz) => halfBorder !== null &&
        (bx < -halfBorder || bx >= halfBorder ||
         bz < -halfBorder || bz >= halfBorder);
      if (outsideBorder(x, z)) {
        say(`Could not place oak at ${x}, ${y}, ${z} — ` +
          'outside the world border');
        return true;
      }
      const cells = new Map();
      const put = (cx, cy, cz, b) =>
        cells.set(`${cx},${cy},${cz}`, [cx, cy, cz, b]);
      for (let dy = 2; dy <= 3; dy++)
        for (let dx = -2; dx <= 2; dx++)
          for (let dz = -2; dz <= 2; dz++) {
            if (Math.abs(dx) === 2 && Math.abs(dz) === 2 &&
                (dx + dz + dy) % 2 === 0) continue; // ragged corners
            put(x + dx, y + dy, z + dz, 6); // leaves
          }
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          if (Math.abs(dx) + Math.abs(dz) < 2 || dx === dz)
            put(x + dx, y + 4, z + dz, 6);
      put(x, y + 5, z, 6);
      for (let dy = 0; dy <= 3; dy++) put(x, y + dy, z, 4); // trunk wins
      const get = window.VoxWorld?.getBlock;
      if (get) {
        for (let dy = 0; dy <= 3; dy++) {
          const prev = get(x, y + dy, z) || 0;
          if (prev !== 0 && prev !== 6) {
            say(`Could not place oak at ${x}, ${y}, ${z} — blocked`);
            return true;
          }
        }
        // Leaves only fill air/leaves, never eat a build.
        for (const [key, cell] of cells)
          if (outsideBorder(cell[0], cell[2])) cells.delete(key);
          else if (cell[3] === 6) { // 515 border clip
            const prev = get(cell[0], cell[1], cell[2]) || 0;
            if (prev !== 0 && prev !== 6) cells.delete(key);
          }
      }
      const res = window.VoxWorld?.setBlocks?.([...cells.values()]);
      say(res?.ok
        ? `Placed oak feature at ${x}, ${y}, ${z} (${res.count} blocks)`
        : 'Could not place oak there — world not ready');
      return true;
    }
    case 'tick': {
      // 513 (probe513): unknown command. There is no server tick
      // loop to rate/freeze/step — the game runs in real time on
      // your device — so query says that and the rest refuse.
      const usage = 'Usage: /tick query · /tick rate <1-10000> · ' +
        '/tick freeze|unfreeze · /tick step [ticks] · ' +
        '/tick sprint <ticks>';
      const sub = (args[0] || '').toLowerCase();
      const intArg = (tok) => /^\d+$/.test(tok || '') &&
        Number(tok) >= 1 && Number(tok) <= 100000;
      if (sub === 'query' && args.length === 1) {
        say('Tick: Voxemere runs in real time on your device — ' +
          'there is no server tick rate to query ' +
          '(Minecraft targets 20 TPS)');
        return true;
      }
      const wellFormed =
        (sub === 'rate' && args.length === 2 &&
          intArg(args[1]) && Number(args[1]) <= 10000) ||
        (['freeze', 'unfreeze'].includes(sub) &&
          args.length === 1) ||
        (sub === 'step' && args.length <= 2 &&
          (args.length === 1 || intArg(args[1]))) ||
        (sub === 'sprint' && args.length === 2 && intArg(args[1]));
      if (!wellFormed) { say(usage); return true; }
      say(`/tick ${sub} is not supported — there is no server ` +
        'tick loop to control; the game runs in real time');
      return true;
    }
    case 'tellraw': {
      // 513 (probe513): unknown command. JSON text/extra
      // components display for real, to the target only.
      const usage = 'Usage: /tellraw <target> {"text":"…"}';
      if (!args[0] || !args[1]) { say(usage); return true; }
      let text = '';
      try {
        // 515 (probe515): array, translate and selector
        // components — all valid Minecraft JSON — were rejected,
        // and click/hover events silently dropped. Arrays join,
        // translate substitutes its with-args, selector resolves
        // to names, score reads the objective, and click/hover
        // render as a visible hint (the action bar/feed cannot
        // be clicked, so nothing is silently lost).
        // 517: shared walker (hints on for tellraw).
        text = componentText(
          JSON.parse(args.slice(1).join(' ')), 0, true)
          .slice(0, 240);
      } catch { /* usage below */ }
      if (!text) {
        say(`${usage} — needs a JSON text component`);
        return true;
      }
      const target = resolveTarget(args[0]);
      if (!target) { say(matchFail(args[0])); return true; }
      const result = applyToTarget(target, () => say(text),
        'tellraw', { text });
      if (result.remoteSent || result.remoteFailed)
        reportTarget(say, target, result, text,
          `Sent tellraw to ${target.username}: ${text}`);
      return true;
    }
    case 'banlist':
    case 'ban-ip':
    case 'pardon-ip': {
      // 513: unknown commands; same no-op-model truth as /ban.
      const c = cmd.toLowerCase();
      const usage = c === 'banlist'
        ? 'Usage: /banlist [ips|players]'
        : `Usage: /${c} <player|ip>${c === 'ban-ip' ? ' [reason]' : ''}`;
      if ((c === 'banlist' &&
            (args.length > 1 ||
             (args[0] && !['ips', 'players'].includes(
               args[0].toLowerCase())))) ||
          (c !== 'banlist' && !args[0]) ||
          (c === 'pardon-ip' && args.length > 1)) {
        say(usage); return true;
      }
      say(`/${c} is not supported — Voxemere has no ` +
        'permission/op model, so nobody can ban anyone');
      return true;
    }
    case 'setidletimeout':
    case 'publish':
    case 'reload':
    case 'perf':
    case 'jfr':
    case 'debug':
    case 'return':
    case 'dialog':
    case 'structure':
    case 'testfor': {
      // 513 (probe513): unknown commands. Well-formed forms
      // refuse with the actual reason; malformed get usage.
      const c = cmd.toLowerCase();
      const forms = {
        setidletimeout: [/^\d+$/, 1, 1,
          'Usage: /setidletimeout <minutes>',
          'there is no server to kick idle players from'],
        publish: [/^\d+$/, 0, 1, 'Usage: /publish [port]',
          'the world is already shared — send the page link'],
        reload: [null, 0, 0, 'Usage: /reload',
          'there are no datapacks to reload'],
        perf: [/^(start|stop)$/, 1, 1, 'Usage: /perf start|stop',
          'there is no profiler — the FPS meter is in settings'],
        jfr: [/^(start|stop)$/, 1, 1, 'Usage: /jfr start|stop',
          'there is no Java profiler in a browser game'],
        debug: [/^(start|stop|function)$/, 1, 2,
          'Usage: /debug start|stop',
          'there is no debug output — the FPS meter is in settings'],
        return: [/^-?\d+$/, 0, 1, 'Usage: /return [value]',
          'it only works inside a function, and there are none'],
        dialog: [/^(show|clear)$/, 2, 3,
          'Usage: /dialog show|clear <target> [dialog]',
          'there are no dialogs'],
        structure: [null, 0, 99, 'Usage: /place template <id>',
          'it is not a Java command — /place feature oak ' +
          'grows a tree'],
        testfor: [null, 1, 99, 'Usage: /execute if entity <target>',
          'it was removed from Minecraft — use /execute if entity'],
      }[c];
      const [argRe, min, max, usage, why] = forms;
      if (args.length < min || args.length > max ||
          (argRe && args[0] &&
           !argRe.test(args[0].toLowerCase()))) {
        say(usage); return true;
      }
      say(`/${c} is not supported — ${why}; nothing changed`);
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
  setInterval(renderScoreboard, 1000); // sidebar follows remote scores
  setInterval(renderBossbars, 1000); // 513: menu-open hide/show
  { // Restore world time/weather (0.0.0.128): anchored, not epoch-now.
    if (state.timeAnchor) {
      const f = state.gamerules.doDaylightCycle
        ? advanceFraction(state.timeAnchor.fraction, Date.now() - state.timeAnchor.at)
        : state.timeAnchor.fraction;
      window.VoxWorld?.setTimeOfDay?.(f);
    } else if (!state.gamerules.doDaylightCycle) {
      window.VoxWorld?.setTimeOfDay?.(3000 / 24000); // pre-128 alwaysday save
    }
    if (!state.gamerules.doDaylightCycle) window.VoxWorld?.setDaylightCycle?.(false);
    if (state.weather !== 'clear')
      setWeather(state.weather, undefined, state.weatherEndsAt);
    else window.VoxWeather?.set?.('clear');
  }
  if (state.worldborder) window.VoxWorld?.setWorldBorder?.(state.worldborder);
  window.VoxGame = {
    health, hunger, feed, eat, addExhaustion, saturation: () => state.saturation, canSprint: () => state.creative || state.hunger > 6,
    damage, heal, onDeath, respawn, attack, rangedHit, emote, isDead: () => state.dead, deathSeq: () => state.deathSeq,
    armourPoints, absorption, renderHud: renderHearts,
    applyEffect, clearEffects, effects: () => window.VoxEffects.list(), setWeather, weather: () => state.weather, weatherEndsAt: () => state.weatherEndsAt, showTitle,
    runCommand, handleRemoteEvent, killFeed, score, EMOTES, gamemode, isCreative, setGamemode, onGamemodeChange, resolveTarget, resolveTargets, meta, renderScoreboard,
    onLand, onVoidRespawn, onChat, exportState, importState, setSpawnpoint, spawnpoint, bindIdentity, commands: COMMANDS,
    lastDeathLocation, setLastDeathLocation,
    recordMobKill, scoreboardInfo, teamColour, displayObjective, objectiveScore,
    difficulty: () => state.difficulty, gamerule: (k) => state.gamerules[k],
    defaultGamemode: () => state.defaultGamemode, // 513
    bossbars: () => Object.values(state.bossbars)
      .map((b) => cleanBossbar(b)).filter(Boolean),
    resendBossbarsTo, // 515: join-sync viewer resend
    worldborder: () => state.worldborder, // 516: shell /fill clip
    worldSettings, applyWorldSettings, syncWorldSettings: broadcastWorldSettings,
    // 154 shell resetworld called this but it never existed — the
    // old worldspawn stayed in memory after a reset.
    clearSpawnpoint: () => { state.spawnpoint = null;
      state.worldspawn = null; },
    alwaysDay: () => !state.gamerules.doDaylightCycle,
    timeFraction: () => currentFraction()
  };
  return window.VoxGame;
}

export const COMMANDS = [
  ['help', '/help [command]', 'List commands / show usage'],
  ['tp', '/tp [target] <x y z> [yaw pitch] | /tp <target> <destination>', 'Teleport'], // 508 rotation
  ['teleport', '/teleport [target] <x y z> [yaw pitch] | /teleport <target> <destination>', 'Teleport'],
  ['spawn', '/spawn', 'Teleport to spawn'],
  ['heal', '/heal [@target]', 'Restore health'],
  ['feed', '/feed [@target]', 'Restore hunger'],
  ['kill', '/kill [@target]', 'Kill a player'],
  ['give', '/give [@target] <block> [count]', 'Give blocks'],
  ['time', '/time set|add <ticks|day|night|noon|midnight> | /time query daytime', 'Set/query time of day'],
  ['alwaysday', '/alwaysday on|off', 'Freeze at day / resume daylight cycle'],
  ['timeset', '/timeset sunrise|day|noon|sunset|night|midnight|<ticks>', 'Set time of day'],
  ['clear', '/clear [target] [item] [maxCount]', 'Clear inventory'],
  ['experience', '/experience add|set [target] <amount> [levels|points] | /experience query [target]', 'Give/query XP'],
  ['list', '/list', 'List online players'],
  ['seed', '/seed', 'Show world seed'],
  ['me', '/me <action>', 'Emote in chat'],
  ['emote', '/emote wave|dance|bow|cheer|sit|spin|clap', 'Play an emote'],
  ['fill', '/fill x1 y1 z1 x2 y2 z2 <block> [destroy|hollow|keep|outline|replace [filter]]', 'Fill a region'],
  ['setblock', '/setblock x y z <block> [destroy|keep|replace]', 'Place one block'],
  ['clone', '/clone x1 y1 z1 x2 y2 z2 x y z [replace|masked|filtered <block>] [force|move|normal]', 'Copy a region'],
  ['say', '/say <message>', 'Say in chat'],
  ['tell', '/tell <target> <message>', 'Whisper (selector ok, e.g. @a)'],
  ['msg', '/msg <target> <message>', 'Whisper'],
  ['w', '/w <target> <message>', 'Whisper'],
  // 505: shell-handled in index.html, listed here
  // so /help's list and count are truthful (probe505:
  // 47 listed, /r and /reply missing since 504).
  ['r', '/r <message>', 'Reply to the last whisper'],
  ['reply', '/reply <message>', 'Reply to the last whisper'],
  ['ignore', '/ignore <player>', "Hide a player's chat and whispers"],
  ['unignore', '/unignore <player>', 'Stop ignoring a player'],
  ['title', '/title [@target] [title|subtitle|actionbar] <text> · times <fadeIn> <stay> <fadeOut> · clear|reset', 'Show a title/subtitle/actionbar'],
  ['playsound', '/playsound <sound> [source] [target] [x y z] [volume] [pitch]', 'Play a sound (click, levelup, baa…)'],
  ['damage', '/damage <target> <amount> [damageType] [at <x> <y> <z>]', 'Damage a player'], // 512 type/at
  ['xp', '/xp add|set [target] <amount> [levels|points] | /xp query [target] [points|levels]', 'Give/query XP'],
  ['gamemode', '/gamemode survival|creative|adventure|spectator [target]', 'Change game mode'],
  ['gamerule', '/gamerule <rule> [true|false]', 'View/set gamerules'],
  ['difficulty', '/difficulty [peaceful|easy|normal|hard]', 'View/set difficulty'],
  ['spawnpoint', '/spawnpoint [x y z]', 'Set your spawn point'],
  ['setworldspawn', '/setworldspawn [x y z]', 'Set world spawn (snaps to closest valid)'],
  ['resetworldspawn', '/resetworldspawn', 'Reset world spawn to closest valid to 0, 0, 0'],
  // 461: /resetworld is shell-handled and was
  // missing here, so /help resetworld said
  // "Unknown command" for a working command.
  ['resetworld', '/resetworld [seed|random] [confirm]', 'Reset the whole world (asks to confirm)'],
  ['spectate', '/spectate [player]', 'Go to a player (no player: stop)'], // 512
  ['effect', '/effect give <target> <effect> [seconds|infinite] [amplifier] | /effect clear [target] [effect]', 'Apply/clear a status effect'],
  ['enchant', '/enchant <target> <enchantment> [level]', 'Enchant held item'], 
  ['weather', '/weather [clear|rain|thunder] [seconds]', 'View/set the weather'],
  ['execute', '/execute [as|at <target>] [if|unless score|entity|block …] [store result|success score <target> <objective>] run <command>', 'Conditional/store execution'],
  ['data', '/data get entity <target> [Pos|Health|Tags|foodLevel|XpLevel|playerGameType] | /data get block <x> <y> <z>', 'Read entity/block data (no NBT writes)'],
  ['attribute', '/attribute <target> generic.max_health|generic.movement_speed get', 'Read attributes (writes unsupported)'],
  ['scoreboard', '/scoreboard objectives add <name> [criterion] · players set|add|remove|get|list|reset|operation …', 'Scoreboard objectives, criteria & scores'],
  ['tag', '/tag <target> add|remove|list [name]', 'Manage tags (selector-filterable)'],
  ['team', '/team add|remove|join|leave|list [name]|empty|modify <team> color <colour> …', 'Manage teams & colours (selector-filterable)'],
  ['worldborder', '/worldborder set|add <size> | /worldborder get', 'World border'],
  ['locate', '/locate spawn|water|lava|tree|glow|sand|snow', 'Locate the nearest feature'],
  ['summon', '/summon sheep|pig|cow|chicken|villager [profession]|zombie|skeleton|spider|creeper|enderman|squid [x y z]', 'Summon a mob'],
  ['item', '/item replace entity <target> weapon.mainhand|armor.head|hotbar.0|inventory.0 … with <item> [count]', 'Replace an equipment/inventory slot'],
  ['replaceitem', '/replaceitem entity <target> slot.hotbar.0 … <item> [count]', 'Replace a slot (legacy form)'],
  ['spreadplayers', '/spreadplayers <x> <z> <spreadDistance> <maxRange> <respectTeams> <targets>', 'Spread players around a centre'],
  ['loot', '/loot give|spawn|insert|replace … loot <table>', 'Loot tables (not supported — no tables)'],
  ['advancement', '/advancement grant|revoke|test <target> …', 'Advancements (not supported — none exist)'],
  ['recipe', '/recipe give|take <target> <recipe|*>', 'Recipes (always unlocked)'],
  ['forceload', '/forceload add|remove|query [x z]', 'Force-loaded chunks (not supported)'],
  ['particle', '/particle <name> [x y z] [dx dy dz] [speed] [count] [force|normal] [viewers]', 'Spawn particles'], // 512
  ['save-all', '/save-all [flush]', 'Save your player state now'],
  ['schedule', '/schedule function|clear …', 'Scheduled functions (not supported — no datapacks)'],
  ['function', '/function <id>', 'Datapack functions (not supported)'],
  ['datapack', '/datapack list|enable|disable …', 'Datapacks (not supported)'],
  ['ride', '/ride <target> mount|dismount …', 'Mounting (not supported — tap a boat)'],
  ['transfer', '/transfer <host> [port] [target]', 'Transfer server (not supported — one world)'],
  ['stop', '/stop', 'Stop server (not supported — no server)'],
  ['save-off', '/save-off', 'Pause autosave (not supported)'],
  ['save-on', '/save-on', 'Resume autosave (not supported)'],
  ['kick', '/kick <player> [reason]', 'Kick (not supported — no op model)'],
  ['ban', '/ban <player> [reason]', 'Ban (not supported — no op model)'],
  ['pardon', '/pardon <player>', 'Pardon (not supported — no op model)'],
  ['op', '/op <player>', 'Op (not supported — no op model)'],
  ['deop', '/deop <player>', 'Deop (not supported — no op model)'],
  ['whitelist', '/whitelist list|add|remove|on|off [player]', 'Whitelist (not supported — no op model)'],
  ['random', '/random value|roll <min>..<max> [sequence] · /random reset <sequence|*> [seed]', 'Draw a random number (roll broadcasts)'], // 513
  ['bossbar', '/bossbar add <id> <name> · list · get|set|remove <id> …', 'Boss bars (value/max/color/style/players)'],
  ['defaultgamemode', '/defaultgamemode survival|creative|adventure|spectator', 'Game mode for new players'],
  ['place', '/place feature oak [x y z]', 'Place a feature (oak tree)'],
  ['tick', '/tick query', 'Tick rate (real-time — no server tick)'],
  ['tellraw', '/tellraw <target> {"text":"…"}', 'Show a JSON text message'],
  ['banlist', '/banlist [ips|players]', 'Ban list (not supported — no op model)'],
  ['ban-ip', '/ban-ip <player|ip> [reason]', 'Ban IP (not supported — no op model)'],
  ['pardon-ip', '/pardon-ip <ip>', 'Pardon IP (not supported — no op model)'],
  ['setidletimeout', '/setidletimeout <minutes>', 'Idle timeout (not supported — no server)'],
  ['publish', '/publish [port]', 'Publish world (already shared by link)'],
  ['reload', '/reload', 'Reload datapacks (not supported — none)'],
  ['perf', '/perf start|stop', 'Profiler (not supported)'],
  ['jfr', '/jfr start|stop', 'Profiler (not supported)'],
  ['debug', '/debug start|stop', 'Debug output (not supported)'],
  ['return', '/return [value]', 'Return from function (not supported — none)'],
  ['dialog', '/dialog show|clear <target> [dialog]', 'Dialogs (not supported)'],
  ['structure', '/structure', 'Not a Java command — see /place'],
  ['testfor', '/testfor <target>', 'Removed — use /execute if entity'],
  ['version', '/version', 'Show Voxemere version']
].map(([name, usage, description]) => ({ name, usage, description }));

export default initVoxGame;
