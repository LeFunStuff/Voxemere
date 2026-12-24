// Voxemere audio — js/audio.js
// ============================
// Everything is synthesized live with WebAudio (oscillators + filtered
// noise). No audio files, no imports, no copyrighted melodies: the music
// is an original generative ambient loop (slow Cmaj7–Am7–Fmaj7–G6 pad
// with occasional soft pentatonic plucks).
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
//   setMusicVolume(v)   Music volume, 0..1 (default 0.05 — keep quiet).
//   isUnlocked()        Whether the AudioContext exists and is running.
//
// Sounds: break, place, step, jump, land, hurt, death, respawn, chat,
//         click, craft, error, pickup, levelup.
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
  error: 200,
  pickup: 70,
  levelup: 400,
};

const clamp01 = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
};

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (lo, hi) => lo + Math.random() * (hi - lo);

// Original ambient progression (MIDI note numbers), one chord per bar.
// Cmaj7 – Am7 – Fmaj7 – G6, voiced low and close so it sits under play.
const CHORDS = [
  [48, 52, 55, 59], // Cmaj7: C3 E3 G3 B3
  [45, 52, 55, 60], // Am7:   A2 E3 G3 C4
  [41, 53, 57, 60], // Fmaj7: F2 F3 A3 C4
  [43, 50, 55, 59], // G6:    G2 D3 G3 B3 (E implied by melody)
];
const CHORD_SECONDS = 8;
// C-major pentatonic pluck notes, two octaves above the pad.
const PLUCK_NOTES = [72, 74, 76, 79, 81, 84, 86, 88];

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
  let musicVolume = 0.05;

  const lastPlayed = Object.create(null);

  // Music scheduler state.
  let musicTimer = null;
  let nextChordTime = 0;
  let chordIndex = 0;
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
      destination = sfxGain,
    } = opts;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let head = osc;
    if (filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq;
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
    } = opts;
    const t0 = ctx.currentTime + start;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer();
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(env);
    env.connect(sfxGain);
    // Random offset so repeated crunches don't sound identical.
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
    return src;
  }

  // --- sound effects ---------------------------------------------------

  const SOUNDS = {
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
      tone({ freq: 1250, freqEnd: 900, type: 'triangle', dur: 0.04, gain: 0.16 });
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
    levelup() {
      [523, 659, 784, 1046].forEach((f, i) => {
        tone({ freq: f, type: 'triangle', start: i * 0.1, dur: 0.3, gain: 0.26 });
      });
    },
  };

  // --- ambient music -----------------------------------------------------

  function schedulePadChord(notes, t0) {
    for (const note of notes) {
      const freq = midi(note);
      // Two slightly detuned oscillators per note = soft chorus pad.
      for (const detune of [-4, 4]) {
        const osc = ctx.createOscillator();
        osc.type = note < 50 ? 'sine' : 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 750;
        const env = ctx.createGain();
        const peak = note < 50 ? 0.32 : 0.16;
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.exponentialRampToValueAtTime(peak, t0 + 2.6); // slow attack
        env.gain.setValueAtTime(peak, t0 + CHORD_SECONDS - 1.8);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + CHORD_SECONDS + 1.2);
        osc.connect(filter);
        filter.connect(env);
        env.connect(musicGain);
        osc.start(t0);
        osc.stop(t0 + CHORD_SECONDS + 1.4);
        activeMusicNodes.add(osc);
        osc.onended = () => activeMusicNodes.delete(osc);
      }
    }
  }

  function schedulePluck(t0) {
    const note = PLUCK_NOTES[Math.floor(Math.random() * PLUCK_NOTES.length)];
    const freq = midi(note);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(0.22, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.9);
    osc.connect(env);
    env.connect(musicGain);
    osc.start(t0);
    osc.stop(t0 + 2.0);
    activeMusicNodes.add(osc);
    osc.onended = () => activeMusicNodes.delete(osc);
  }

  function scheduleMusic() {
    if (!ctx || !musicOn) return;
    // Lookahead scheduler: keep the next chord queued ~1s ahead.
    while (nextChordTime < ctx.currentTime + 1.0) {
      const t0 = Math.max(nextChordTime, ctx.currentTime + 0.05);
      schedulePadChord(CHORDS[chordIndex % CHORDS.length], t0);
      // Occasional plucks — sparse on purpose, never a busy melody.
      for (const offset of [1.6, 3.8, 5.9]) {
        if (Math.random() < 0.45) {
          schedulePluck(t0 + offset + rand(-0.25, 0.25));
        }
      }
      chordIndex += 1;
      nextChordTime = t0 + CHORD_SECONDS;
    }
  }

  function startMusic() {
    if (!ctx || musicTimer !== null) return;
    try {
      const now = ctx.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setTargetAtTime(musicVolume, now, 0.4);
      nextChordTime = now + 0.1;
      scheduleMusic();
      musicTimer = setInterval(scheduleMusic, 400);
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
        try {
          osc.stop(now + 0.6);
        } catch (_) {
          /* already stopped */
        }
      }
      activeMusicNodes.clear();
    } catch (_) {
      /* never throw */
    }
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

    play(name) {
      try {
        const key = String(name == null ? '' : name).toLowerCase();
        const canonical = SOUND_ALIASES[key] || key;
        const fn = SOUNDS[canonical];
        if (!fn) return false;
        // Lazily create the context: if play() is called from a click,
        // that gesture is enough for the browser to let it run.
        if (!ensureContext()) return false;
        if (ctx.state === 'suspended') {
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
        fn();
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
