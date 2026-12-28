// Voxemere audio — js/audio.js
// ============================
// Everything is synthesized live with WebAudio (oscillators + filtered
// noise). No audio files, no imports, no copyrighted melodies: the music
// is original generative piano-ish music in the calm block-game
// tradition: sparse pentatonic phrases over soft pads, long silence
// gaps between pieces, day/night moods, generated-impulse reverb.
//
// Usage (ES module):
//   import { createAudio } from './audio.js';
//   const audio = createAudio();
//   // On the first user gesture (click / keypress / pointerdown):
//   audio.unlock();
//   audio.play('break');        // or 'blockBreak' — aliases below
//   audio.setMusic(false);      // stop the ambient music
//   audio.setMuted(true);       // mute everything
//
// A ready-made singleton is also exported as `VoxAudio` (and as the
// default export), and assigned to `window.VoxAudio` in browsers, so
// non-module code can just call `window.VoxAudio.play('click')` after
// `window.VoxAudio.unlock()`.
//
// API:
//   unlock()            Create/resume the AudioContext. Call from a user
//                       gesture. Starts the music if enabled (default on,
//                       quiet). Returns a Promise<boolean> (true if audio
//                       is running). Safe to call repeatedly.
//   play(name)          Play a sound effect by name (see list). Returns
//                       true if it played. No-ops before unlock / when
//                       muted is NOT required — mute is handled by gain.
//   setMusic(on)        Enable/disable the ambient music loop.
//   isMusicOn()         Whether music is enabled (may not be audible
//                       until unlock()).
//   setMuted(m)         Mute/unmute everything (music + effects).
//   isMuted()           Current mute state.
//   setVolume(v)        Master volume, 0..1 (default 1).
//   setSfxVolume(v)     Effects volume, 0..1 (default 0.25).
//   setMusicVolume(v)   Music volume, 0..1 (default 0.5 of a quiet bus).
//   setDayNight(t)      0 dawn, .25 noon, .5 dusk, .75 midnight —
//                       picks day/night mood for the next piece.
//   isUnlocked()        Whether the AudioContext exists and is running.
//
// Sounds: break, place, step, jump, land, hurt, death, respawn, chat,
//         click, craft, error, pickup, levelup, bowDraw, bowShoot, arrowHit,
//         baa, shear.
// Aliases: blockBreak -> break, blockPlace -> place, pop -> respawn.
//
// Guarantees: never throws. On browsers without AudioContext every
// method is a harmless no-op. Repeated sounds are throttled per name so
// e.g. holding break or sprinting can't stack up into noise.

const SOUND_ALIASES = {
  blockbreak: 'break',
  blockplace: 'place',
  pop: 'respawn',
};

// Minimum milliseconds between two plays of the same sound.
const THROTTLE_MS = {
  break: 45,
  place: 45,
  step: 170,
  jump: 120,
  land: 120,
  hurt: 150,
  death: 400,
  respawn: 250,
  chat: 90,
  click: 35,
  craft: 150,
  enchant: 700,
  eat: 250,
  gate: 180,
  smelt: 500,
  anvil: 300,
  grind: 350,
  carto: 300,
  chest: 250,
  sleep: 500,
  gearbreak: 250,
  equip: 200,
  shield: 200,
  error: 200,
  pickup: 70,
  levelup: 400,
  bowdraw: 300,
  bowshoot: 120,
  arrowhit: 90,
  splash: 120,
  baa: 250,
  oink: 250,
  moo: 400,
  cluck: 220,
  groan: 500,
  rattle: 300,
  hiss: 400,
  creeper: 350,
  creeperfuse: 1600,
  tntfuse: 4000,
  ignite: 200,
  explosion: 900,
  shear: 150,
  effect: 300, // 656 potion/effect sparkle
  effectend: 300,
  fishbite: 200,
  eggcrack: 150,
  bonemeal: 220, // 657 crop/sapling fertilise sparkle
  grow: 500, // 657 sapling -> oak whoosh
  rustle: 240, // 657 harvest / leaf decay / grass spread
  fallland: 160, // 658 sand/gravel landing thud
  sizzle: 350, // 658 water+lava rock formation steam
  snowcrunch: 200, // 658 mining snow
  enderman: 600,
  enderscream: 900,
  villager: 350,
  teleport: 350,
  swing: 90,
  sweep: 200, // 663
  strip: 220, // 664 axe strips log bark
  till: 220, // 664 hoe tills farmland
  path: 220, // 664 shovel flattens dirt path
  lead: 220, // 665 lead clip / rope creak
  saddle: 220, // 665 saddle leather thump + buckle
  hit: 90,
  crit: 150,
  thunder: 1200,
  strike: 900,
  firecrackle: 320,
  digstone: 160,
  digwood: 160,
  digdirt: 160,
  digsand: 160,
  digglass: 160,
};

const clamp01 = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
};

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (lo, hi) => lo + Math.random() * (hi - lo);

// --- generative music data (all original) ------------------------------
// Pieces, not loops: a short phrase-based piece plays, then silence for
// a while, like the calm block games this is inspired by. Day pieces
// sit in major pentatonic over add9/maj7 colours; night pieces drop to
// minor pentatonic, slower and sparser, an octave of mood lower.
const MUSIC = {
  day: {
    tempo: [52, 60],           // bpm range, picked per piece
    bars: [8, 12],
    gap: [10, 26],             // seconds of silence between pieces
    density: 0.62,             // chance a melody slot sounds
    melodyBase: 72,            // C5-ish register
    scale: [0, 2, 4, 7, 9],    // major pentatonic
    // root, chord tones (semitone offsets), pad voicing offsets
    progressions: [
      [[0,[0,4,7,11]],[9,[0,3,7,10]],[5,[0,4,7,11]],[7,[0,4,7,9]]],   // I vi IV V-ish
      [[0,[0,4,7,14]],[7,[0,4,7,11]],[9,[0,3,7,14]],[5,[0,4,7,11]]],
      [[5,[0,4,7,11]],[0,[0,4,7,14]],[9,[0,3,7,10]],[7,[0,4,7,11]]],
    ],
    keyRoots: [48, 50, 53],    // C3 D3 F3
  },
  night: {
    tempo: [42, 50],
    bars: [6, 10],
    gap: [16, 38],
    density: 0.42,
    melodyBase: 69,            // A4-ish register
    scale: [0, 3, 5, 7, 10],   // minor pentatonic
    progressions: [
      [[0,[0,3,7,10]],[8,[0,4,7,11]],[3,[0,4,7,11]],[10,[0,4,7,10]]], // i VI III VII
      [[0,[0,3,7,14]],[5,[0,3,7,10]],[8,[0,4,7,11]],[7,[0,4,7,10]]],
    ],
    keyRoots: [45, 43, 41],    // A2 G2 F2
  },
};

export function createAudio() {
  let ctx = null;
  let masterGain = null;
  let sfxGain = null;
  let musicGain = null;
  let noiseBuffer = null;

  let muted = false;
  let musicOn = true; // default ON after unlock, but very quiet
  let masterVolume = 1;
  let sfxVolume = 0.25;
  let musicVolume = 0.5; // of an internally quiet music bus

  const lastPlayed = Object.create(null);
  let rainNodes = null; // 138 looping rain noise {src, gain, filter}

  // Music scheduler state.
  let musicTimer = null;
  let nextPieceTime = 0;
  let dayNightT = 0.25; // noon until the shell says otherwise
  let musicBus = null;  // dry + reverb send, built once
  const activeMusicNodes = new Set();

  function audioContextCtor() {
    try {
      if (typeof window !== 'undefined') {
        return window.AudioContext || window.webkitAudioContext || null;
      }
      if (typeof globalThis !== 'undefined') {
        return globalThis.AudioContext || globalThis.webkitAudioContext || null;
      }
    } catch (_) {
      /* fall through */
    }
    return null;
  }

  function ensureContext() {
    if (ctx) return ctx;
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : masterVolume;
      masterGain.connect(ctx.destination);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = sfxVolume;
      sfxGain.connect(masterGain);

      musicGain = ctx.createGain();
      musicGain.gain.value = musicVolume;
      musicGain.connect(masterGain);
    } catch (_) {
      ctx = null;
      masterGain = sfxGain = musicGain = null;
    }
    return ctx;
  }

  function getNoiseBuffer() {
    if (noiseBuffer) return noiseBuffer;
    const length = Math.max(1, Math.floor(ctx.sampleRate));
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return noiseBuffer;
  }

  // --- small synthesis helpers (all assume ctx exists) ----------------
  // 507: per-play pitch factor — only piston/leverclick/xporb used
  // to honour opts.pitch, every other sound ignored it (probe507
  // /playsound pitch). tone/noise scale by it; those three now
  // rely on it instead of multiplying again.
  let _pitch = 1;

  function tone(opts) {
    const {
      freq,
      freqEnd = null,
      type = 'sine',
      start = 0,
      dur = 0.15,
      gain = 0.3,
      attack = 0.005,
      filterFreq = null,
      destination = _dest || sfxGain,
    } = opts;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq * _pitch), t0);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd * _pitch), t0 + dur);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let head = osc;
    if (filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq * _pitch;
      osc.connect(filter);
      head = filter;
    }
    head.connect(env);
    env.connect(destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
    return osc;
  }

  function noise(opts) {
    const {
      start = 0,
      dur = 0.15,
      gain = 0.3,
      filterType = 'lowpass',
      freq = 800,
      freqEnd = null,
      q = 0.8,
      attack = 0.004,
      destination = _dest || sfxGain,
    } = opts;
    const t0 = ctx.currentTime + start;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer();
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq * _pitch, t0); // 507
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(freqEnd * _pitch, t0 + dur);
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(env);
    env.connect(destination);
    // Random offset so repeated crunches don't sound identical.
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
    return src;
  }

  // --- sound effects ---------------------------------------------------

  let _dest = null; // 138 per-play destination (vol/pan chain)
  const SOUNDS = {
    baa() { // sheep: wobbly sawtooth bleat, original synth
      const p = rand(0.9, 1.15);
      tone({ freq: 620 * p, freqEnd: 480 * p, type: 'sawtooth', dur: 0.32, gain: 0.16 });
      tone({ freq: 930 * p, freqEnd: 720 * p, type: 'triangle', dur: 0.3, gain: 0.1 });
    },
    oink() { // pig: short nasal grunt, original synth
      const p = rand(0.9, 1.15);
      tone({ freq: 320 * p, freqEnd: 210 * p, type: 'square', dur: 0.14, gain: 0.12 });
      tone({ freq: 640 * p, freqEnd: 430 * p, type: 'sawtooth', dur: 0.12, gain: 0.05 });
    },
    moo() { // cow: low two-part lowing, original synth
      const p = rand(0.92, 1.08);
      tone({ freq: 196 * p, freqEnd: 165 * p, type: 'sawtooth', dur: 0.55, gain: 0.13 });
      tone({ freq: 294 * p, freqEnd: 247 * p, type: 'triangle', dur: 0.5, gain: 0.08 });
    },
    cluck() { // chicken: short two-note cluck, original synth
      const p = rand(0.9, 1.2);
      tone({ freq: 900 * p, freqEnd: 620 * p, type: 'square', dur: 0.07, gain: 0.07 });
      tone({ freq: 1150 * p, freqEnd: 760 * p, type: 'square', dur: 0.09, gain: 0.06, start: 0.09 });
    },
    groan() { // zombie: low wavering groan, original synth
      const p = rand(0.85, 1.1);
      tone({ freq: 140 * p, freqEnd: 95 * p, type: 'sawtooth', dur: 0.7, gain: 0.14 });
      tone({ freq: 210 * p, freqEnd: 150 * p, type: 'triangle', dur: 0.65, gain: 0.09, start: 0.05 });
    },
    rattle() { // skeleton: dry bone clicks, original synth
      for (let i = 0; i < 3; i++)
        noise({ dur: 0.04, gain: 0.32, filterType: 'bandpass',
          freq: rand(1400, 2400), q: 6, start: i * rand(0.05, 0.09) });
      tone({ freq: rand(700, 900), freqEnd: 500, type: 'square', dur: 0.08, gain: 0.05 });
    },
    hiss() { // spider: dry hiss, original synth
      const p = rand(0.9, 1.15);
      noise({ dur: 0.45, gain: 0.22, filterType: 'highpass', freq: 3200 * p });
      tone({ freq: 1400 * p, freqEnd: 700 * p, type: 'sawtooth', dur: 0.35, gain: 0.03 });
    },
    creeper() { // creeper: short dry hiss, original synth
      noise({ dur: 0.32, gain: 0.16, filterType: 'highpass', freq: 2600 });
    },
    creeperfuse() { // fuse: swelling hiss before the boom
      noise({ dur: 1.45, gain: 0.34, filterType: 'highpass', freq: 3400 });
      tone({ freq: 2400, freqEnd: 3800, type: 'sawtooth', dur: 1.4, gain: 0.035 });
    },
    tntfuse() { // lit TNT: long quiet hiss over the 4s fuse
      noise({ dur: 3.9, gain: 0.20, filterType: 'highpass', freq: 3600 });
    },
    strip() { // 664 axe strips bark: woody scrape + bark chips
      noise({ dur: 0.22, gain: 0.34, filterType: 'bandpass',
        freq: 900, freqEnd: 380, q: 0.8 });
      noise({ dur: 0.12, gain: 0.20, filterType: 'highpass',
        freq: 2600, start: 0.03 });
      tone({ freq: 240, freqEnd: 150, type: 'triangle', dur: 0.16,
        gain: 0.16 });
    },
    till() { // 664 hoe tills: soft earth scrape + crumb patter
      noise({ dur: 0.26, gain: 0.30, filterType: 'lowpass',
        freq: 700, freqEnd: 260 });
      noise({ dur: 0.16, gain: 0.14, filterType: 'bandpass',
        freq: 1500, freqEnd: 800, q: 0.7, start: 0.05 });
    },
    path() { // 664 shovel flattens a path: flat scrape + pat down
      noise({ dur: 0.20, gain: 0.30, filterType: 'bandpass',
        freq: 1100, freqEnd: 500, q: 0.7 });
      tone({ freq: 130, freqEnd: 80, type: 'sine', dur: 0.13,
        gain: 0.26, start: 0.08 });
    },
    lead() { // 665 lead clip: rope creak + metal clip click
      noise({ dur: 0.18, gain: 0.26, filterType: 'bandpass',
        freq: 620, freqEnd: 340, q: 1.6 });
      tone({ freq: 1900, freqEnd: 1250, type: 'square', dur: 0.05,
        gain: 0.10, start: 0.04 });
    },
    saddle() { // 665 saddle on: leather thump + buckle jingle
      tone({ freq: 150, freqEnd: 85, type: 'sine', dur: 0.16,
        gain: 0.34 });
      noise({ dur: 0.14, gain: 0.18, filterType: 'lowpass',
        freq: 900, freqEnd: 380 });
      tone({ freq: 2300, freqEnd: 1750, type: 'triangle', dur: 0.07,
        gain: 0.08, start: 0.07 });
    },
    ignite() { // flint & steel strike: metallic click + spark
      tone({ freq: 2600, freqEnd: 1500, type: 'square', dur: 0.07, gain: 0.16 });
      noise({ dur: 0.12, gain: 0.30, filterType: 'highpass', freq: 4200 });
    },
    explosion() { // deep boom: noise burst + sub thump, original synth
      noise({ dur: 0.85, gain: 0.95, filterType: 'lowpass', freq: 900, freqEnd: 90 });
      noise({ dur: 0.35, gain: 0.6, filterType: 'bandpass', freq: 300, freqEnd: 120, q: 0.7 });
      tone({ freq: 110, freqEnd: 34, type: 'sine', dur: 0.8, gain: 0.85 });
    },
    enderman() { // enderman idle: low warbling murmur, original synth
      const p = rand(0.9, 1.1);
      tone({ freq: 220 * p, freqEnd: 160 * p, type: 'sawtooth', dur: 0.55, gain: 0.05 });
      tone({ freq: 330 * p, freqEnd: 240 * p, type: 'triangle', dur: 0.5, gain: 0.04, start: 0.06 });
    },
    enderscream() { // looked at it: rising shriek, original synth
      tone({ freq: 600, freqEnd: 1900, type: 'sawtooth', dur: 0.8, gain: 0.12 });
      tone({ freq: 900, freqEnd: 2400, type: 'square', dur: 0.7, gain: 0.05, start: 0.05 });
      noise({ dur: 0.8, gain: 0.10, filterType: 'highpass', freq: 2800 });
    },
    villager() { // villager: nasal two-note "hmm", original synth
      const p = rand(0.9, 1.1);
      tone({ freq: 240 * p, freqEnd: 300 * p, type: 'square', dur: 0.14, gain: 0.05 });
      tone({ freq: 480 * p, freqEnd: 600 * p, type: 'sawtooth', dur: 0.13, gain: 0.025 });
      tone({ freq: 300 * p, freqEnd: 230 * p, type: 'square', dur: 0.2, gain: 0.05, start: 0.16 });
      tone({ freq: 600 * p, freqEnd: 460 * p, type: 'sawtooth', dur: 0.18, gain: 0.025, start: 0.16 });
    },
    teleport() { // pearl/enderman blink: soft whoosh + blip
      noise({ dur: 0.3, gain: 0.22, filterType: 'bandpass', freq: 1600, freqEnd: 500, q: 2 });
      tone({ freq: 880, freqEnd: 440, type: 'sine', dur: 0.25, gain: 0.10 });
    },
    effect() { // 656 potion/effect sparkle: rising glassy arpeggio
      [880, 1174, 1568].forEach((f, i) =>
        tone({ freq: f, freqEnd: f * 1.12, type: 'sine', dur: 0.16,
          gain: 0.10, start: i * 0.07 }));
      noise({ dur: 0.22, gain: 0.05, filterType: 'highpass', freq: 5200 });
    },
    effectend() { // 656 effect wore off: soft descending sigh
      [1174, 880, 659].forEach((f, i) =>
        tone({ freq: f, freqEnd: f * 0.92, type: 'sine', dur: 0.16,
          gain: 0.07, start: i * 0.08 }));
    },
    fishbite() { // 656 fishing bite: double plip + bubble spray
      tone({ freq: 520, freqEnd: 190, type: 'sine', dur: 0.11, gain: 0.30 });
      tone({ freq: 760, freqEnd: 260, type: 'sine', dur: 0.10, gain: 0.22,
        start: 0.09 });
      noise({ dur: 0.24, gain: 0.20, filterType: 'bandpass', freq: 2100,
        freqEnd: 800, q: 0.8 });
    },
    eggcrack() { // 656 egg splat: soft shell crack, not a block break
      noise({ dur: 0.09, gain: 0.42, filterType: 'highpass', freq: 3400 });
      noise({ dur: 0.16, gain: 0.30, filterType: 'lowpass', freq: 620,
        freqEnd: 240, start: 0.03 });
      tone({ freq: 420, freqEnd: 190, type: 'sine', dur: 0.10, gain: 0.10 });
    },
    bonemeal() { // 657 fertilise: powder shaker + rising sparkle
      noise({ dur: 0.28, gain: 0.16, filterType: 'highpass', freq: 4200 });
      [988, 1318, 1760].forEach((f, i) =>
        tone({ freq: f, freqEnd: f * 1.1, type: 'sine', dur: 0.15,
          gain: 0.08, start: i * 0.06 }));
    },
    grow() { // 657 sapling grows: leafy whoosh sweeping up + soft creak
      noise({ dur: 0.7, gain: 0.24, filterType: 'bandpass',
        freq: 500, freqEnd: 1800, q: 0.7 });
      tone({ freq: 220, freqEnd: 440, type: 'triangle', dur: 0.55,
        gain: 0.10 });
      [0.1, 0.28, 0.46].forEach((start) =>
        noise({ dur: 0.12, gain: 0.10, filterType: 'highpass',
          freq: rand(2800, 3800), start }));
    },
    rustle() { // 657 crop harvest / leaves / grass: dry leaf rustle
      [0, 0.07, 0.15].forEach((start, i) =>
        noise({ dur: 0.13, gain: 0.20 - i * 0.04, filterType: 'bandpass',
          freq: rand(1400, 2200), q: 0.9, start }));
      tone({ freq: 520, freqEnd: 300, type: 'sine', dur: 0.09,
        gain: 0.05 });
    },
    fallland() { // 658 falling sand/gravel lands: soft thud + grain hiss
      noise({ dur: 0.16, gain: 0.42, filterType: 'lowpass',
        freq: 520, freqEnd: 150 });
      noise({ dur: 0.22, gain: 0.18, filterType: 'highpass',
        freq: 2400, start: 0.02 });
      tone({ freq: 110, freqEnd: 55, type: 'sine', dur: 0.14,
        gain: 0.32 });
    },
    sizzle() { // 658 water meets lava: steam hiss cooling to rock
      noise({ dur: 0.65, gain: 0.30, filterType: 'highpass',
        freq: 5200, freqEnd: 2600 });
      noise({ dur: 0.45, gain: 0.16, filterType: 'bandpass',
        freq: 1800, freqEnd: 900, q: 0.8, start: 0.05 });
      [0.08, 0.22, 0.38].forEach((start) =>
        noise({ dur: 0.05, gain: 0.14, filterType: 'highpass',
          freq: rand(3200, 4600), start }));
    },
    snowcrunch() { // 658 snow block mined: packed-snow crunch
      [0, 0.06, 0.13].forEach((start, i) =>
        noise({ dur: 0.11, gain: 0.30 - i * 0.06, filterType: 'bandpass',
          freq: rand(900, 1400), q: 0.7, start }));
      noise({ dur: 0.18, gain: 0.12, filterType: 'highpass',
        freq: 3600 });
    },
    shear() { // shears snip
      noise({ dur: 0.07, gain: 0.5, filterType: 'highpass', freq: 2400 });
      tone({ freq: 1800, freqEnd: 900, type: 'square', dur: 0.06, gain: 0.12 });
    },
    break() {
      const p = rand(0.85, 1.2); // pitch varies per break
      noise({ dur: 0.18, gain: 0.85, filterType: 'bandpass', freq: 950 * p, freqEnd: 280 * p, q: 0.9 });
      noise({ dur: 0.1, gain: 0.4, filterType: 'lowpass', freq: 500 * p });
      tone({ freq: 150 * p, freqEnd: 70 * p, type: 'sine', dur: 0.12, gain: 0.35 });
    },
    place() {
      const p = rand(0.92, 1.1);
      tone({ freq: 230 * p, freqEnd: 135 * p, type: 'triangle', dur: 0.1, gain: 0.6 });
      noise({ dur: 0.05, gain: 0.18, filterType: 'lowpass', freq: 650 * p });
    },
    step() {
      // Very quiet tick; throttled so walking stays subtle.
      noise({ dur: 0.045, gain: 0.1, filterType: 'lowpass', freq: rand(450, 700) });
    },
    jump() {
      tone({ freq: 300, freqEnd: 540, type: 'sine', dur: 0.15, gain: 0.22 });
    },
    land() {
      noise({ dur: 0.12, gain: 0.45, filterType: 'lowpass', freq: 420, freqEnd: 160 });
      tone({ freq: 125, freqEnd: 58, type: 'sine', dur: 0.13, gain: 0.4 });
    },
    hurt() {
      tone({ freq: 240, freqEnd: 155, type: 'sawtooth', dur: 0.16, gain: 0.28, filterFreq: 950 });
    },
    death() {
      [392, 330, 262, 196].forEach((f, i) => {
        tone({ freq: f, freqEnd: f * 0.94, type: 'triangle', start: i * 0.17, dur: 0.24, gain: 0.32 });
      });
      noise({ start: 0.55, dur: 0.5, gain: 0.12, filterType: 'lowpass', freq: 500, freqEnd: 120 });
    },
    respawn() {
      tone({ freq: 480, freqEnd: 920, type: 'sine', dur: 0.14, gain: 0.28 });
      tone({ freq: 1318, type: 'triangle', start: 0.1, dur: 0.22, gain: 0.18 });
    },
    chat() {
      tone({ freq: 880, type: 'sine', dur: 0.08, gain: 0.16 });
      tone({ freq: 1174, type: 'sine', start: 0.065, dur: 0.1, gain: 0.12 });
    },
    click() {
      tone({ freq: 1250, freqEnd: 900, type: 'triangle', dur: 0.04, gain: 0.055 }); // UI click: quiet, no clipping
    },
    craft() {
      // Happy two-note chime.
      tone({ freq: 659, type: 'triangle', dur: 0.16, gain: 0.3 });
      tone({ freq: 988, type: 'triangle', start: 0.09, dur: 0.26, gain: 0.3 });
    },
    error() {
      tone({ freq: 175, type: 'square', dur: 0.1, gain: 0.14, filterFreq: 700 });
      tone({ freq: 147, type: 'square', start: 0.12, dur: 0.14, gain: 0.14, filterFreq: 700 });
    },
    pickup() {
      tone({ freq: 740, freqEnd: 1180, type: 'sine', dur: 0.1, gain: 0.2 });
    },
    enchant() { // 651 enchanting table: rising glyph chime, original synth
      [880, 1174, 1568, 2093].forEach((freq, i) =>
        tone({ freq, type: 'sine', dur: 0.34, gain: 0.16, start: i * 0.09 }));
      tone({ freq: 440, freqEnd: 660, type: 'triangle', dur: 0.5, gain: 0.08 });
    },
    brew() { // 145 brewing stand: rising bubbles + soft fizz
      [0, 0.09, 0.18, 0.3].forEach((start, i) =>
        tone({ freq: 420 + i * 160, freqEnd: 760 + i * 220, type: 'sine',
          dur: 0.14, gain: 0.14, start }));
      noise({ dur: 0.5, gain: 0.05, filterType: 'bandpass', freq: 2400 });
    },
    eat() { // 652 food crunch + gulp, original synth
      [0, 0.14, 0.28].forEach((start) =>
        noise({ dur: 0.09, gain: 0.30, filterType: 'bandpass',
          freq: rand(650, 1050), q: 1.4, start }));
      tone({ freq: 420, freqEnd: 240, type: 'sine', dur: 0.16,
        gain: 0.12, start: 0.42 });
    },
    gate() { // 652 fence-gate / trapdoor wooden clack, original synth
      tone({ freq: 150, freqEnd: 230, type: 'sawtooth', dur: 0.16,
        gain: 0.05, filterFreq: 650 });
      noise({ dur: 0.07, gain: 0.28, filterType: 'bandpass', freq: 900, q: 1.2 });
      tone({ freq: 260, freqEnd: 150, type: 'triangle', dur: 0.08,
        gain: 0.20, start: 0.13 });
    },
    smelt() { // 652 furnace fire whoosh + crackle, original synth
      noise({ dur: 0.55, gain: 0.20, filterType: 'bandpass',
        freq: 480, freqEnd: 1100, q: 0.8 });
      [0.05, 0.18, 0.33].forEach((start) =>
        noise({ dur: 0.05, gain: 0.16, filterType: 'highpass',
          freq: rand(2600, 3800), start }));
      tone({ freq: 180, freqEnd: 95, type: 'triangle', dur: 0.4, gain: 0.10 });
    },
    anvil() { // 653 anvil clang: struck metal partials, original synth
      [1244, 1866, 2489, 3322].forEach((freq, i) =>
        tone({ freq, type: 'triangle', dur: 0.55 - i * 0.09,
          gain: 0.20 - i * 0.035 }));
      noise({ dur: 0.05, gain: 0.30, filterType: 'highpass', freq: 3200 });
      tone({ freq: 622, type: 'sine', start: 0.16, dur: 0.3, gain: 0.08 });
    },
    grind() { // 653 grindstone: stone scrape + rumble, original synth
      noise({ dur: 0.55, gain: 0.26, filterType: 'bandpass',
        freq: 1100, freqEnd: 420, q: 1.6 });
      noise({ dur: 0.4, gain: 0.14, filterType: 'lowpass', freq: 300 });
      [0.08, 0.24, 0.4].forEach((start) =>
        noise({ dur: 0.05, gain: 0.12, filterType: 'highpass',
          freq: rand(2000, 3000), start }));
    },
    carto() { // 653 cartography: paper rustle, original synth
      [0, 0.12, 0.26].forEach((start, i) =>
        noise({ dur: 0.16, gain: 0.16 - i * 0.03, filterType: 'highpass',
          freq: 2600 + i * 500, start }));
      tone({ freq: 740, freqEnd: 990, type: 'sine', start: 0.3,
        dur: 0.14, gain: 0.05 });
    },
    chest() { // 653 chest/barrel/ender lid creak + latch, original synth
      tone({ freq: 140, freqEnd: 260, type: 'sawtooth', dur: 0.3,
        gain: 0.055, filterFreq: 620 });
      noise({ dur: 0.28, gain: 0.09, filterType: 'bandpass',
        freq: 560, freqEnd: 980, q: 2 });
      tone({ freq: 330, freqEnd: 190, type: 'triangle', start: 0.26,
        dur: 0.1, gain: 0.22 });
      noise({ start: 0.26, dur: 0.05, gain: 0.2,
        filterType: 'bandpass', freq: 1500, q: 1.2 });
    },
    sleep() { // 653 bed: soft descending settle (pitch up = waking)
      [523, 440, 349].forEach((freq, i) =>
        tone({ freq, freqEnd: freq * 0.94, type: 'sine',
          start: i * 0.22, dur: 0.42, gain: 0.13 }));
      noise({ dur: 0.5, gain: 0.035, filterType: 'lowpass', freq: 500 });
    },
    gearbreak() { // 654 tool/armour/shield snap, original synth
      noise({ dur: 0.09, gain: 0.42, filterType: 'bandpass',
        freq: 1900, freqEnd: 700, q: 1.3 });
      tone({ freq: 880, freqEnd: 330, type: 'triangle', dur: 0.22,
        gain: 0.22 });
      [0.05, 0.12, 0.2].forEach((start) =>
        noise({ dur: 0.04, gain: 0.16, filterType: 'highpass',
          freq: rand(2600, 3800), start }));
      tone({ freq: 220, freqEnd: 110, type: 'sine', start: 0.03,
        dur: 0.18, gain: 0.2 });
    },
    equip() { // 654 armour on/off: strap rustle + material clink
      noise({ dur: 0.2, gain: 0.14, filterType: 'bandpass',
        freq: 900, freqEnd: 1600, q: 1.1 });
      tone({ freq: 1180, freqEnd: 940, type: 'triangle', start: 0.1,
        dur: 0.16, gain: 0.14 });
      tone({ freq: 1760, type: 'sine', start: 0.16, dur: 0.12,
        gain: 0.07 });
    },
    shield() { // 654 shield raise/lower/axe-disable, original synth
      noise({ dur: 0.16, gain: 0.2, filterType: 'bandpass',
        freq: 620, freqEnd: 980, q: 1.2 });
      tone({ freq: 240, freqEnd: 150, type: 'triangle', dur: 0.14,
        gain: 0.24 });
      tone({ freq: 1320, freqEnd: 1040, type: 'triangle', start: 0.05,
        dur: 0.12, gain: 0.08 });
    },
    drink() { // 145 potion gulp: three descending blips
      [0, 0.16, 0.32].forEach((start, i) =>
        tone({ freq: 640 - i * 90, freqEnd: 380 - i * 60, type: 'sine',
          dur: 0.13, gain: 0.2, start }));
    },
    piston() { // 143 piston extend (1) / retract (0.78) thunk; 507 pitch via _pitch
      const p = 1;
      noise({ dur: 0.16, gain: 0.20, filterType: 'bandpass', freq: 900 * p });
      tone({ freq: 150 * p, freqEnd: 70 * p, type: 'triangle', dur: 0.14, gain: 0.30 });
      tone({ freq: 420 * p, freqEnd: 260 * p, type: 'square', dur: 0.05, gain: 0.10, start: 0.02 });
    },
    door() { // 610 wooden door creak + latch (was generic 'place')
      const p = 1;
      tone({ freq: 180 * p, freqEnd: 320 * p, type: 'sawtooth', dur: 0.28,
        gain: 0.07, filterFreq: 700 });
      noise({ dur: 0.3, gain: 0.08, filterType: 'bandpass', freq: 650,
        freqEnd: 1100, q: 2 });
      tone({ freq: 240 * p, freqEnd: 130 * p, type: 'triangle', dur: 0.09,
        gain: 0.2, start: 0.24 });
    },
    leverclick() { // 142 lever/button/plate mechanical clack; 507 pitch via _pitch
      const p = 1;
      tone({ freq: 520 * p, freqEnd: 300 * p, type: 'square', dur: 0.05, gain: 0.14 });
      noise({ dur: 0.04, gain: 0.22, filterType: 'bandpass', freq: 1800 * p });
      tone({ freq: 210 * p, freqEnd: 140 * p, type: 'triangle', dur: 0.07, gain: 0.18, start: 0.03 });
    },
    xporb() { // 141 orb pop; shell raises pitch per orb (MC); 507 pitch via _pitch
      const p = 1;
      tone({ freq: 1320 * p, freqEnd: 1980 * p, type: 'sine', dur: 0.09, gain: 0.16 });
      tone({ freq: 2640 * p, type: 'triangle', dur: 0.05, gain: 0.05 });
    },
    levelup() {
      [523, 659, 784, 1046].forEach((f, i) => {
        tone({ freq: f, type: 'triangle', start: i * 0.1, dur: 0.3, gain: 0.26 });
      });
    },
    bowdraw() {
      // Creaking limb/string under tension.
      tone({ freq: 85, freqEnd: 165, type: 'sawtooth', dur: 0.38, gain: 0.10, filterFreq: 520 });
      noise({ dur: 0.34, gain: 0.10, filterType: 'bandpass', freq: 700, freqEnd: 1500, q: 2.5 });
    },
    bowshoot() {
      // String twang + arrow whoosh.
      tone({ freq: 190, freqEnd: 85, type: 'triangle', dur: 0.16, gain: 0.34 });
      noise({ dur: 0.22, gain: 0.22, filterType: 'bandpass', freq: 2600, freqEnd: 700, q: 1.1 });
    },
    shieldblock() {
      // Wooden thunk + iron boss ring.
      tone({ freq: 180, freqEnd: 90, type: 'sine', dur: 0.14, gain: 0.42 });
      noise({ dur: 0.07, gain: 0.3, filterType: 'bandpass', freq: 900, q: 1.2 });
      tone({ freq: 1560, freqEnd: 1180, type: 'triangle', dur: 0.16, gain: 0.1 });
    },
    arrowhit() {
      // Solid thunk.
      tone({ freq: 230, freqEnd: 105, type: 'sine', dur: 0.13, gain: 0.4 });
      noise({ dur: 0.06, gain: 0.22, filterType: 'lowpass', freq: 900 });
    },
    splash() {
      // Water plip + spray (fishing bobber / bite).
      tone({ freq: 620, freqEnd: 240, type: 'sine', dur: 0.12, gain: 0.22 });
      noise({ dur: 0.18, gain: 0.16, filterType: 'bandpass', freq: 1800, freqEnd: 700, q: 0.8 });
    },
    swing() { // 138 melee whoosh (was the UI click!)
      noise({ dur: 0.14, gain: 0.20, filterType: 'bandpass',
        freq: 500, freqEnd: 1600, q: 1.4 });
    },
    sweep() { // 663 sword sweep: broader, lower arc whoosh + edge ring
      noise({ dur: 0.26, gain: 0.3, filterType: 'bandpass',
        freq: 380, freqEnd: 1900, q: 1.1 });
      tone({ freq: 2350, freqEnd: 1650, type: 'triangle', start: 0.06,
        dur: 0.16, gain: 0.06 });
    },
    hit() { // 138 melee connect thud
      noise({ dur: 0.09, gain: 0.5, filterType: 'lowpass', freq: 700, freqEnd: 200 });
      tone({ freq: 160, freqEnd: 80, type: 'sine', dur: 0.11, gain: 0.4 });
    },
    crit() { // 138 falling crit: thud + sparkle
      noise({ dur: 0.1, gain: 0.55, filterType: 'lowpass', freq: 800, freqEnd: 220 });
      tone({ freq: 1568, type: 'triangle', dur: 0.18, gain: 0.14 });
      tone({ freq: 2093, type: 'triangle', start: 0.05, dur: 0.22, gain: 0.11 });
    },
    digstone() { // 139 mining tick: stone/brick/ore clink
      const p = rand(0.85, 1.15);
      noise({ dur: 0.07, gain: 0.42, filterType: 'bandpass',
        freq: 1400 * p, freqEnd: 700 * p, q: 1.6 });
      tone({ freq: 320 * p, freqEnd: 180 * p, type: 'triangle', dur: 0.05, gain: 0.12 });
    },
    digwood() { // 139 mining tick: wood thunk
      const p = rand(0.85, 1.1);
      tone({ freq: 210 * p, freqEnd: 120 * p, type: 'triangle', dur: 0.08, gain: 0.4 });
      noise({ dur: 0.05, gain: 0.2, filterType: 'lowpass', freq: 800 * p });
    },
    digdirt() { // 139 mining tick: dirt/grass soft scrape
      noise({ dur: 0.09, gain: 0.34, filterType: 'lowpass',
        freq: rand(500, 750), freqEnd: 220 });
    },
    digsand() { // 139 mining tick: sand/gravel hiss
      noise({ dur: 0.1, gain: 0.3, filterType: 'highpass', freq: 1800 });
      noise({ dur: 0.08, gain: 0.16, filterType: 'bandpass', freq: 3200, q: 0.7 });
    },
    digglass() { // 139 mining tick: glass/glow crystalline tap
      const p = rand(0.9, 1.2);
      tone({ freq: 2400 * p, freqEnd: 1900 * p, type: 'sine', dur: 0.09, gain: 0.16 });
      noise({ dur: 0.04, gain: 0.14, filterType: 'highpass', freq: 4000 });
    },
    strike() { // 140 close lightning crack (before the rumble)
      noise({ dur: 0.12, gain: 0.9, filterType: 'highpass', freq: 1600 });
      noise({ dur: 0.4, gain: 0.55, filterType: 'bandpass', freq: 900, freqEnd: 220, q: 0.8 });
      tone({ freq: 140, freqEnd: 48, type: 'sine', dur: 0.5, gain: 0.5 });
    },
    firecrackle() { // 140 burning block: random pops over a low hiss
      noise({ dur: 0.3, gain: 0.10, filterType: 'bandpass', freq: 700, q: 0.6 });
      for (let i = 0; i < 4; i++)
        noise({ dur: 0.03, gain: 0.22, filterType: 'highpass',
          freq: rand(1800, 3600), start: rand(0, 0.26) });
    },
    thunder() { // 138 real thunder (was the UI error beep!)
      noise({ dur: 0.25, gain: 0.5, filterType: 'highpass', freq: 900 }); // crack
      noise({ dur: 2.6, gain: 0.85, filterType: 'lowpass', freq: 320, freqEnd: 55 });
      noise({ start: 0.35, dur: 2.2, gain: 0.45, filterType: 'lowpass', freq: 180, freqEnd: 45 });
      tone({ freq: 58, freqEnd: 32, type: 'sine', dur: 2.0, gain: 0.5 });
    },
  };

  // --- generative music --------------------------------------------------
  // Signal chain: notes -> musicBus -> musicGain (dry)
  //                          \-> convolver (generated impulse) -> musicGain
  //                          \-> feedback delay -> musicGain (a little)
  // One convolver + one delay total, however many notes: cheap on phone.

  function ensureMusicBus() {
    if (musicBus || !ctx) return musicBus;
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.16; // internally quiet; slider scales from here
    musicBus.connect(musicGain);
    try {
      const verb = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 2.8);
      const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = impulse.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
        }
      }
      verb.buffer = impulse;
      const verbGain = ctx.createGain();
      verbGain.gain.value = 0.55;
      musicBus.connect(verb);
      verb.connect(verbGain);
      verbGain.connect(musicGain);
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.42;
      const fb = ctx.createGain(); fb.gain.value = 0.32;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass'; damp.frequency.value = 1600;
      const delayGain = ctx.createGain(); delayGain.gain.value = 0.16;
      musicBus.connect(delay);
      delay.connect(damp); damp.connect(fb); fb.connect(delay);
      delay.connect(delayGain); delayGain.connect(musicGain);
    } catch (_) { /* dry only is fine */ }
    return musicBus;
  }

  // Piano-ish voice: triangle fundamental + sine octave partial, fast
  // hammer attack, long exponential decay, brightness follows velocity.
  function pianoNote(note, t0, velocity, decay) {
    const freq = midi(note);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900 + velocity * 2600;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, velocity), t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
    filter.connect(env);
    env.connect(ensureMusicBus());
    for (const [type, mult, level] of [['triangle', 1, 1], ['sine', 2, 0.35], ['sine', 3, 0.1]]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(g); g.connect(filter);
      osc.start(t0);
      osc.stop(t0 + decay + 0.1);
      activeMusicNodes.add(osc);
      osc.onended = () => activeMusicNodes.delete(osc);
    }
  }

  // Very soft detuned pad under some bars — felt more than heard.
  function padChord(notes, t0, dur) {
    for (const note of notes) {
      for (const detune of [-5, 5]) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = midi(note);
        osc.detune.value = detune;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass'; filter.frequency.value = 620;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.exponentialRampToValueAtTime(0.045, t0 + dur * 0.35);
        env.gain.setValueAtTime(0.045, t0 + dur * 0.7);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 1.5);
        osc.connect(filter); filter.connect(env); env.connect(ensureMusicBus());
        osc.start(t0); osc.stop(t0 + dur + 1.7);
        activeMusicNodes.add(osc);
        osc.onended = () => activeMusicNodes.delete(osc);
      }
    }
  }

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

  // Compose one piece starting at t0; returns when it ends. Melody is a
  // motif (4-6 scale steps) stated, varied, answered, then resolved —
  // phrasing with rests, not a random pluck every few seconds.
  function schedulePiece(t0) {
    const night = dayNightT > 0.52 && dayNightT < 0.98;
    const M = night ? MUSIC.night : MUSIC.day;
    const bpm = rand(M.tempo[0], M.tempo[1]);
    const beat = 60 / bpm;
    const barDur = beat * 4;
    const bars = randInt(M.bars[0], M.bars[1]);
    const keyRoot = pick(M.keyRoots);
    const progression = pick(M.progressions);
    const scaleNote = (degree) => {
      const oct = Math.floor(degree / M.scale.length);
      const step = M.scale[((degree % M.scale.length) + M.scale.length) % M.scale.length];
      const pcShift = ((keyRoot - M.melodyBase + 6) % 12 + 12) % 12 - 6;
      return M.melodyBase + pcShift + step + oct * 12;
    };
    // Motif: stepwise-ish random walk in scale degrees.
    const motif = [];
    let deg = randInt(2, 5);
    for (let i = 0; i < randInt(4, 6); i++) {
      motif.push(deg);
      deg += pick([-2, -1, -1, 0, 1, 1, 2]);
      deg = Math.max(0, Math.min(9, deg));
    }
    for (let bar = 0; bar < bars; bar++) {
      const barT = t0 + bar * barDur;
      const [rootOff, tones] = progression[bar % progression.length];
      const root = keyRoot + rootOff;
      const lastBar = bar === bars - 1;
      // Bass root on beat 1 (soft piano), fifth/octave sometimes on 3.
      pianoNote(root, barT, 0.5, barDur * 1.1);
      if (!lastBar && Math.random() < 0.45) {
        pianoNote(root + pick([7, 12]), barT + beat * 2, 0.26, barDur * 0.8);
      }
      // Pad on alternate bars only, so harmony breathes.
      if (bar % 2 === 0 && Math.random() < 0.8) {
        padChord(tones.map((o) => root + 12 + o), barT, barDur);
      }
      // Melody phrase: motif in first half, variation/answer in second.
      const phrase = bar % 4;
      if (lastBar) {
        // Resolve: one high tonic-ish note, let it ring into silence.
        pianoNote(scaleNote(motif[0] + 5), barT + beat * 0.5, 0.34, barDur * 1.6);
        pianoNote(root + 12, barT + beat * 0.5, 0.2, barDur * 1.4);
        continue;
      }
      if (phrase === 3 && Math.random() < 0.5) continue; // a bar of rest
      const shift = phrase === 1 ? pick([-1, 0, 1]) : phrase === 2 ? pick([0, 2]) : 0;
      let slot = pick([0, 0.5, 1]);
      for (let i = 0; i < motif.length && slot < 4; i++) {
        if (Math.random() < M.density + (i === 0 ? 0.25 : 0)) {
          const human = rand(-0.02, 0.02);
          const vel = rand(0.22, 0.42) * (i === 0 ? 1.15 : 1);
          pianoNote(scaleNote(motif[i] + shift), barT + slot * beat + human, vel, rand(2.2, 3.6));
          // Occasional soft harmony third below, quieter.
          if (Math.random() < 0.18) {
            pianoNote(scaleNote(motif[i] + shift - 2), barT + slot * beat + human, vel * 0.45, 2.4);
          }
        }
        slot += pick([0.5, 1, 1, 1.5, 2]);
      }
    }
    return t0 + bars * barDur;
  }

  function scheduleMusic() {
    if (!ctx || !musicOn) return;
    // Keep one piece queued; after it ends, silence for a gap, then next.
    while (nextPieceTime < ctx.currentTime + 1.5) {
      const t0 = Math.max(nextPieceTime, ctx.currentTime + 0.1);
      const end = schedulePiece(t0);
      const night = dayNightT > 0.52 && dayNightT < 0.98;
      const M = night ? MUSIC.night : MUSIC.day;
      nextPieceTime = end + rand(M.gap[0], M.gap[1]);
    }
  }

  function startMusic() {
    if (!ctx || musicTimer !== null) return;
    try {
      ensureMusicBus();
      const now = ctx.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setTargetAtTime(musicVolume, now, 0.4);
      nextPieceTime = now + 0.6; // first piece soon after joining
      scheduleMusic();
      musicTimer = setInterval(scheduleMusic, 500);
    } catch (_) {
      musicTimer = null;
    }
  }

  function stopMusic() {
    if (musicTimer !== null) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setTargetAtTime(0.0001, now, 0.15);
      for (const osc of activeMusicNodes) {
        try { osc.stop(now + 0.6); } catch (_) { /* already stopped */ }
      }
      activeMusicNodes.clear();
    } catch (_) { /* never throw */ }
  }

  // --- public API --------------------------------------------------------

  const api = {
    unlock() {
      try {
        if (!ensureContext()) return Promise.resolve(false);
        const resumed =
          ctx.state === 'suspended' && typeof ctx.resume === 'function'
            ? ctx.resume()
            : Promise.resolve();
        return Promise.resolve(resumed)
          .then(() => {
            if (musicOn && ctx && ctx.state === 'running') startMusic();
            return !!(ctx && ctx.state === 'running');
          })
          .catch(() => false);
      } catch (_) {
        return Promise.resolve(false);
      }
    },

    has(name) {
      const key = String(name == null ? '' : name).toLowerCase();
      return Boolean(SOUNDS[SOUND_ALIASES[key] || key]);
    },

    sounds() { return Object.keys(SOUNDS); },

    // 138 rain loop: level 0..1 (0 = stop). Filtered looping noise;
    // the shell lowers it under a roof instead of cutting it dead.
    setRain(level) {
      try {
        const lv = clamp01(level);
        if (!ensureContext()) return false;
        if (lv <= 0.01) {
          if (rainNodes) { const rn = rainNodes; rainNodes = null;
            rn.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.4);
            setTimeout(() => { try { rn.src.stop(); } catch (_) {} }, 1600); }
          return true;
        }
        if (!rainNodes) {
          const src = ctx.createBufferSource();
          src.buffer = getNoiseBuffer(); src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass'; filter.frequency.value = 1400;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass'; hp.frequency.value = 350;
          const gain = ctx.createGain(); gain.gain.value = 0.0001;
          src.connect(filter); filter.connect(hp); hp.connect(gain);
          gain.connect(sfxGain); src.start();
          rainNodes = { src, gain, filter };
        }
        rainNodes.gain.gain.setTargetAtTime(lv * 0.5, ctx.currentTime, 0.5);
        rainNodes.filter.frequency.setTargetAtTime(700 + lv * 1300, ctx.currentTime, 0.5);
        return true;
      } catch (_) { return false; }
    },
    rainLevel() { return rainNodes ? rainNodes.gain.gain.value / 0.5 : 0; },

    play(name, opts = {}) {
      try {
        const key = String(name == null ? '' : name).toLowerCase();
        const canonical = SOUND_ALIASES[key] || key;
        const fn = SOUNDS[canonical];
        if (!fn) return false;
        // Lazily create the context: if play() is called from a click,
        // that gesture is enough for the browser to let it run.
        if (!ensureContext()) return false;
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') { // 138 iOS
          // Not unlocked yet (no gesture) — don't queue sounds that
          // would all fire at once when the context later resumes.
          if (typeof ctx.resume === 'function') ctx.resume().catch(() => {});
          return false;
        }
        const nowMs =
          typeof performance !== 'undefined' && performance.now
            ? performance.now()
            : Date.now();
        const minInterval = THROTTLE_MS[canonical] || 60;
        if (lastPlayed[canonical] && nowMs - lastPlayed[canonical] < minInterval) {
          return false;
        }
        lastPlayed[canonical] = nowMs;
        // 138 positional: opts.vol 0..1, opts.pan -1..1 (mob voices,
        // explosions, fuses used to play full-volume at any distance).
        const vol = opts && Number.isFinite(opts.vol) ? clamp01(opts.vol) : 1;
        const pan = opts && Number.isFinite(opts.pan)
          ? Math.max(-1, Math.min(1, opts.pan)) : 0;
        if (vol <= 0.01) return false;
        _pitch = Number.isFinite(opts?.pitch)
          ? Math.max(0.5, Math.min(2, opts.pitch)) : 1;
        try {
          if (vol < 0.999 || pan !== 0) {
            const g = ctx.createGain(); g.gain.value = vol;
            let head = g;
            if (pan !== 0 && ctx.createStereoPanner) {
              const p = ctx.createStereoPanner(); p.pan.value = pan;
              g.connect(p); head = p;
            }
            head.connect(sfxGain);
            _dest = g;
            try { fn(); } finally { _dest = null; }
          } else fn();
        } finally { _pitch = 1; }
        return true;
      } catch (_) {
        return false;
      }
    },

    setMusic(on) {
      try {
        musicOn = !!on;
        if (musicOn) {
          if (ctx && ctx.state === 'running') startMusic();
          // Otherwise it starts on unlock().
        } else {
          stopMusic();
        }
      } catch (_) {
        /* never throw */
      }
    },

    isMusicOn() {
      return musicOn;
    },

    // 0 dawn, .25 noon, .5 dusk, .75 midnight (world.timeOfDay()).
    // Only affects the next piece; never cuts the current one off.
    setDayNight(t) {
      const n = Number(t);
      if (Number.isFinite(n)) dayNightT = ((n % 1) + 1) % 1;
    },

    setMuted(m) {
      try {
        muted = !!m;
        if (ctx && masterGain) {
          masterGain.gain.setTargetAtTime(
            muted ? 0 : masterVolume,
            ctx.currentTime,
            0.03
          );
        }
      } catch (_) {
        /* never throw */
      }
    },

    isMuted() {
      return muted;
    },

    setVolume(v) {
      try {
        masterVolume = clamp01(v);
        if (ctx && masterGain && !muted) {
          masterGain.gain.setTargetAtTime(masterVolume, ctx.currentTime, 0.03);
        }
      } catch (_) {
        /* never throw */
      }
    },

    setSfxVolume(v) {
      try {
        sfxVolume = clamp01(v);
        if (ctx && sfxGain) {
          sfxGain.gain.setTargetAtTime(sfxVolume, ctx.currentTime, 0.03);
        }
      } catch (_) {
        /* never throw */
      }
    },

    setMusicVolume(v) {
      try {
        musicVolume = clamp01(v);
        if (ctx && musicGain && musicTimer !== null) {
          musicGain.gain.setTargetAtTime(musicVolume, ctx.currentTime, 0.1);
        }
      } catch (_) {
        /* never throw */
      }
    },

    duck(on) { // menus: music drops under UI, never cuts out
      try { if (ctx && musicGain && musicTimer !== null)
        musicGain.gain.setTargetAtTime(on ? musicVolume * 0.3 : musicVolume, ctx.currentTime, 0.25);
      } catch (_) {}
    },

    isUnlocked() {
      return !!(ctx && ctx.state === 'running');
    },
  };

  return api;
}

// Ready-made singleton for simple integrations.
export const VoxAudio = createAudio();
export default VoxAudio;

try {
  if (typeof window !== 'undefined') {
    window.VoxAudio = VoxAudio;
  }
} catch (_) {
  /* never throw on import */
}
