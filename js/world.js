// ============================================================================
// Voxemere 0.0.0.2 — js/world.js  (Muse's slice: voxel engine / world)
//
// Chunked, deterministic, seeded voxel terrain for Three.js 0.160.
// The shell (index.html) imports this module; gameplay/UI/combat live elsewhere.
//
// USAGE
//   import { createWorld, BLOCKS } from './js/world.js';
//   const world = createWorld({
//     scene,                 // THREE.Scene (required for rendering)
//     renderer,              // optional, used only for texture anisotropy
//     camera,                // optional, fallback for player position
//     getPlayerPos: () => ({x, y, z}),   // player FEET position (preferred)
//     getPlayerVel: () => ({x, y, z}),   // optional; exposed via playerVel()
//     sendBlockEdit: ({x, y, z, b, by}) => { /* shell broadcasts (Realtime) */ },
//     username: () => 'Azure',           // string or () => string
//     userId: () => uuidOrNull,          // optional; only sent to DB if a
//                                        // valid uuid (updated_by is uuid)
//     supabase,              // Supabase client or null (persistence degrades
//                            // gracefully to localStorage-only without it)
//     lights: { sun, hemi }, // optional DirectionalLight + HemisphereLight
//     atlasUrl,              // optional; default ../assets/atlas.png relative
//                            // to this module
//     renderDistance: 4,     // optional, chunk radius (default 4)
//     onRemoteEdit: (e) => {},           // optional extra remote-edit hook
//   });
//   // every frame:  world.update(dt);
//   // also available as window.VoxWorld once created.
//
// COORDINATES
//   Block (x,y,z) occupies [x,x+1] x [y,y+1] x [z,z+1]. y=0 is bedrock,
//   world height is 48 (y 0..47). Player positions are FEET-centre.
//
// PERSISTENCE / CAPACITY DESIGN
//   Terrain (incl. underground) is 100% procedural + deterministic from SEED
//   on the client. Supabase stores ONLY player edit diffs, never generated
//   blocks. Edits live in an overlay Map keyed "x,y,z" on top of generation.
//   - localStorage 'voxemere-edits-v1' is loaded synchronously at startup
//     and rewritten (debounced) on every edit, so edits survive offline.
//     Guest world edits persist to world_blocks too (0.0.0.655, Azure
//     correction): only guest player data (location/inventory/etc.)
//     is not saved to an account/Supabase.
//   - DB reads are REGION-SCOPED, never a whole-table fetch: the world is
//     divided into 128x128-block regions (8x8 chunks); regions overlapping
//     the render-distance square around the player are queried with an
//     x/z bounding box (paged at 1000 rows), cached, and newly entered
//     regions are fetched as the player moves. Rows for unloaded chunks
//     simply sit in the overlay until that chunk is built. DB rows win over
//     localStorage, except coordinates with a not-yet-flushed local edit
//     (those are newer than anything the DB can return).
//   - DB writes are a batched/debounced upsert queue: broadcast happens
//     immediately via sendBlockEdit (shell's job), the DB write flushes
//     every ~1.5s or at 50 queued edits, coalescing repeat edits to the
//     same block (last wins). One retry on failure, then the edit remains
//     in localStorage only. Air is stored as a tombstone row block_type '0'
//     (so a mined-out generated block stays mined for everyone).
//   - Schema (public.world_blocks): x/y/z int, block_type TEXT (we store
//     String(blockId), '0'..'15'), updated_by uuid, updated_at, PK (x,y,z).
//   - MIGRATION PATH (multi-world, stretch): there is deliberately no
//     world/dimension column yet. WORLD_ID below + buildEditQuery() /
//     buildEditRow() are the single place to add `.eq('world', WORLD_ID)`
//     and `world: WORLD_ID` when that column exists.
//
// DAY/NIGHT
//   Deterministic from epoch so all clients agree without syncing:
//   0.0.0.120: day 20min + night 10min = 1800s cycle. The fraction keeps
//   its meaning (0.00 dawn, 0.25 noon, 0.50 dusk, 0.75 midnight); the
//   day half (0..0.5) is stretched over 1200s, night half over 600s, so
//   commands/sleep/spawn thresholds are unchanged.
//   setTimeOfDay(t) shifts a local offset (debug); setTimeOfDay(null)
//   returns to pure epoch time.
//
// BLOCK -> TILE CHOICES (atlas 4x4, row 0 at top; see TILE indices in BLOCKS)
//   Atlas is 4 cols x 5 rows (20 tiles): 16 crafting_top, 17 crafting_side,
//   18 snow_side, 19 stone_bricks (spare).
//
// NOTES / LIMITATIONS
//   - Face-culled meshing (not greedy), one BufferGeometry per chunk,
//     per-face vertex-colour shading. No per-vertex AO (kept cheap for
//     phones; face shading carries the depth cue).
//   - Leaves are opaque (fast-graphics style) so canopies cull well.
//     Glass is the only non-opaque solid; glass-glass faces are culled.
//   - Glow blocks use a bright tile + >1 vertex colour; no dynamic point
//     lights (too expensive on phones), so they don't light neighbours.
//   - setBlock does not protect bedrock — gameplay rules are the shell's.
// ============================================================================

import * as THREE from 'three';

// ---- constants -------------------------------------------------------------
export const SEED = 1337; // default seed (pre-reset worlds)
// 0.0.0.144: /resetworld. The live seed + reset epoch persist in
// localStorage and are read at module load, BEFORE any terrain is
// generated, so a reload regenerates the reset world, not seed 1337.
// resetEpoch (ms) is the guard that makes the reset stick: DB rows
// and remote edits stamped at/before it belong to the old world and
// are ignored, so a client that was offline during the reset cannot
// resurrect old edits when it rejoins (join sync hands it the epoch).
const SEED_KEY = 'voxemere-seed-v1';
let currentSeed = SEED, resetEpoch = 0;
try {
  const rec = JSON.parse(localStorage.getItem(SEED_KEY) || 'null');
  if (rec && Number.isFinite(rec.seed)) currentSeed = rec.seed | 0;
  if (rec && Number.isFinite(rec.epoch)) resetEpoch = Math.max(0, rec.epoch);
} catch { /* private mode: default seed */ }
export const getSeed = () => currentSeed;
export const getResetEpoch = () => resetEpoch;
function persistSeed() {
  try { localStorage.setItem(SEED_KEY,
    JSON.stringify({ seed: currentSeed, epoch: resetEpoch })); } catch {}
}
export const WORLD_ID = 'main'; // future world/dimension column value (unused in queries yet)
export const WORLD_HEIGHT = 96; // 522: was 64 — taller builds + mountains
export const CHUNK_SIZE = 16;
const REGION_CHUNKS = 8; // 128x128 blocks per DB fetch region
const DEFAULT_RENDER_DISTANCE = 4;
const DAY_LENGTH_S = 1800; // full cycle: 1200s day + 600s night (0.0.0.120)
const DAY_HALF_S = 1200, NIGHT_HALF_S = 600;
// cycle-seconds -> fraction (day half stretched, night half compressed)
function cycleToFraction(s) {
  s = ((s % DAY_LENGTH_S) + DAY_LENGTH_S) % DAY_LENGTH_S;
  return s < DAY_HALF_S ? s / (DAY_HALF_S * 2) : 0.5 + (s - DAY_HALF_S) / (NIGHT_HALF_S * 2);
}
function fractionToCycle(t) {
  t = ((t % 1) + 1) % 1;
  return t < 0.5 ? t * DAY_HALF_S * 2 : DAY_HALF_S + (t - 0.5) * NIGHT_HALF_S * 2;
}
const LS_KEY = 'voxemere-edits-v1';
const DB_TABLE = 'world_blocks';
const DB_PAGE = 1000;
const FLUSH_MS = 1500;
const FLUSH_MAX = 50;

// ---- block registry --------------------------------------------------------
// tiles: atlas tile indices (4x4 grid, row 0 at top)
export const BLOCKS = {
  0:  { name: 'air',            tiles: { top: 0,  side: 0,  bottom: 0  }, solid: false, opaque: false },
  1:  { name: 'grass',          tiles: { top: 0,  side: 1,  bottom: 2  }, solid: true,  opaque: true  },
  2:  { name: 'dirt',           tiles: { top: 2,  side: 2,  bottom: 2  }, solid: true,  opaque: true  },
  3:  { name: 'stone',          tiles: { top: 3,  side: 3,  bottom: 3  }, solid: true,  opaque: true  },
  4:  { name: 'log',            tiles: { top: 5,  side: 4,  bottom: 5  }, solid: true,  opaque: true  },
  5:  { name: 'planks',         tiles: { top: 6,  side: 6,  bottom: 6  }, solid: true,  opaque: true  },
  6:  { name: 'leaves',         tiles: { top: 7,  side: 7,  bottom: 7  }, solid: true,  opaque: true  },
  7:  { name: 'sand',           tiles: { top: 8,  side: 8,  bottom: 8  }, solid: true,  opaque: true  },
  8:  { name: 'glass',          tiles: { top: 9,  side: 9,  bottom: 9  }, solid: true,  opaque: false },
  9:  { name: 'brick',          tiles: { top: 10, side: 10, bottom: 10 }, solid: true,  opaque: true  },
  10: { name: 'cobblestone',    tiles: { top: 11, side: 11, bottom: 11 }, solid: true,  opaque: true  },
  11: { name: 'bedrock',        tiles: { top: 12, side: 12, bottom: 12 }, solid: true,  opaque: true  },
  12: { name: 'glow',           tiles: { top: 13, side: 13, bottom: 13 }, solid: true,  opaque: true  },
  13: { name: 'snow',           tiles: { top: 14, side: 14, bottom: 14 }, solid: true,  opaque: true  }, // 685 white sides (18 snow_side read as dirt icing on peaks)
  14: { name: 'gravel',         tiles: { top: 15, side: 15, bottom: 15 }, solid: true,  opaque: true  },
  15: { name: 'crafting table', tiles: { top: 16, side: 17, bottom: 6  }, solid: true,  opaque: true  },
  16: { name: 'water',          tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, liquid: true, source: true },
  17: { name: 'flowing water',  tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, liquid: true },
  18: { name: 'bucket',         tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  19: { name: 'water bucket',   tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, item: true },
  20: { name: 'lava',           tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, liquid: true, source: true, lava: true },
  21: { name: 'flowing lava',   tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, liquid: true, lava: true },
  22: { name: 'lava bucket',    tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, item: true },
  23: { name: 'boat',           tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true },
  24: { name: 'apple',          tiles: { top: 7,  side: 7,  bottom: 7  }, solid: false, opaque: false, item: true, food: 4 },
  25: { name: 'stick',          tiles: { top: 4,  side: 4,  bottom: 4  }, solid: false, opaque: false, item: true },
  26: { name: 'wooden pickaxe', tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true, tool: 'pickaxe', tier: 'wood' },
  27: { name: 'stone pickaxe',  tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'pickaxe', tier: 'stone' },
  28: { name: 'wooden axe',     tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true, tool: 'axe', tier: 'wood' },
  29: { name: 'stone axe',      tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'axe', tier: 'stone' },
  30: { name: 'wooden shovel',  tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true, tool: 'shovel', tier: 'wood' },
  31: { name: 'stone shovel',   tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'shovel', tier: 'stone' },
  32: { name: 'wooden sword',   tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true, tool: 'sword', tier: 'wood' },
  33: { name: 'stone sword',    tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'sword', tier: 'stone' },
  34: { name: 'coal ore',       tiles: { top: 3,  side: 3,  bottom: 3  }, solid: true,  opaque: true  },
  35: { name: 'coal',           tiles: { top: 12, side: 12, bottom: 12 }, solid: false, opaque: false, item: true },
  36: { name: 'furnace',        tiles: { top: 11, side: 10, bottom: 11 }, solid: true,  opaque: true  },
  37: { name: 'charcoal',       tiles: { top: 12, side: 12, bottom: 12 }, solid: false, opaque: false, item: true },
  38: { name: 'torch',          tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false },
  39: { name: 'iron ore',       tiles: { top: 3,  side: 3,  bottom: 3  }, solid: true,  opaque: true  },
  40: { name: 'raw iron',       tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  41: { name: 'iron ingot',     tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  42: { name: 'iron pickaxe',   tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'pickaxe', tier: 'iron' },
  43: { name: 'iron axe',       tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'axe', tier: 'iron' },
  44: { name: 'iron shovel',    tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'shovel', tier: 'iron' },
  45: { name: 'iron sword',     tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'sword', tier: 'iron' },
  46: { name: 'diamond ore',    tiles: { top: 3,  side: 3,  bottom: 3  }, solid: true,  opaque: true  },
  47: { name: 'diamond',        tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  48: { name: 'diamond pickaxe',tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'pickaxe', tier: 'diamond' },
  49: { name: 'diamond axe',    tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'axe', tier: 'diamond' },
  50: { name: 'diamond shovel', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'shovel', tier: 'diamond' },
  51: { name: 'diamond sword',  tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'sword', tier: 'diamond' },
  52: { name: 'gold ore',       tiles: { top: 3,  side: 3,  bottom: 3  }, solid: true,  opaque: true  },
  53: { name: 'raw gold',       tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  54: { name: 'gold ingot',     tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  55: { name: 'golden pickaxe', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'pickaxe', tier: 'gold' },
  56: { name: 'golden axe',     tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'axe', tier: 'gold' },
  57: { name: 'golden shovel',  tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'shovel', tier: 'gold' },
  58: { name: 'golden sword',   tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'sword', tier: 'gold' },
  59: { name: 'golden apple',   tiles: { top: 7,  side: 7,  bottom: 7  }, solid: false, opaque: false, item: true, food: 4 },
  60: { name: 'string',         tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  61: { name: 'bow',            tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true, tool: 'bow', tier: 'bow' },
  62: { name: 'arrow',          tiles: { top: 4,  side: 4,  bottom: 4  }, solid: false, opaque: false, item: true },
  63: { name: 'flint',          tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  // Armour (0.0.0.55, Minecraft points/durability): slot 0 head, 1 chest,
  // 2 legs, 3 feet. Leather added 0.0.0.67 once sheep dropped leather.
  64: { name: 'iron helmet',     tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 0, points: 2, maxDur: 165, material: 'iron' } },
  65: { name: 'iron chestplate', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 1, points: 6, maxDur: 240, material: 'iron' } },
  66: { name: 'iron leggings',   tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 2, points: 5, maxDur: 225, material: 'iron' } },
  67: { name: 'iron boots',      tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 3, points: 2, maxDur: 195, material: 'iron' } },
  68: { name: 'golden helmet',     tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 0, points: 2, maxDur: 77,  material: 'gold' } },
  69: { name: 'golden chestplate', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 1, points: 5, maxDur: 112, material: 'gold' } },
  70: { name: 'golden leggings',   tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 2, points: 3, maxDur: 105, material: 'gold' } },
  71: { name: 'golden boots',      tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 3, points: 1, maxDur: 91,  material: 'gold' } },
  72: { name: 'diamond helmet',     tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 0, points: 3, maxDur: 363, material: 'diamond' } },
  73: { name: 'diamond chestplate', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 1, points: 8, maxDur: 528, material: 'diamond' } },
  74: { name: 'diamond leggings',   tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 2, points: 6, maxDur: 495, material: 'diamond' } },
  75: { name: 'diamond boots',      tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, armour: { slot: 3, points: 3, maxDur: 429, material: 'diamond' } },
  // Ladder (0.0.0.56, Minecraft): placeable non-solid block like the
  // torch; needs a solid side neighbour, climbable, pops off when its
  // support is mined. Orientation is derived from the support side at
  // mesh time (no per-cell metadata in the overlay).
  76: { name: 'ladder',             tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false },
  // Fence + gate (0.0.0.57, Minecraft): 1-block visuals whose collision
  // is 1.5 blocks tall, so they cannot be jumped over. The open gate is
  // its own world id (no per-cell metadata in the overlay); it is never
  // an inventory item and drops as the closed gate.
  77: { name: 'oak fence',          tiles: { top: 6,  side: 6,  bottom: 6  }, solid: true,  opaque: false, collisionHeight: 1.5 },
  78: { name: 'oak fence gate',     tiles: { top: 6,  side: 6,  bottom: 6  }, solid: true,  opaque: false, collisionHeight: 1.5 },
  79: { name: 'open fence gate',    tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false },
  // Shield (0.0.0.58, Minecraft): item only — hold use to block frontal
  // melee/arrow damage. No offhand in Voxemere yet, so it blocks from
  // the main hand (documented simplification).
  80: { name: 'shield',             tiles: { top: 6,  side: 6, bottom: 6  }, solid: false, opaque: false, item: true },
  // Fishing (0.0.0.59, Minecraft): rod + fish. Raw fish eat for +2
  // hunger, cooked (furnace) for +5/+6. Items only, never world cells.
  81: { name: 'fishing rod',        tiles: { top: 6,  side: 6, bottom: 6  }, solid: false, opaque: false, item: true, tool: 'fishing_rod', tier: 'rod' },
  82: { name: 'cod',                tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, food: 2 },
  83: { name: 'cooked cod',         tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, food: 5 },
  84: { name: 'salmon',             tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, food: 2 },
  85: { name: 'cooked salmon',      tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, food: 6 },
  // Farming (0.0.0.60, Minecraft): hoe grass/dirt into farmland, plant
  // wheat seeds, crop grows young -> growing -> mature (three world ids,
  // no per-cell metadata), harvest wheat + seeds, craft bread. Crop
  // cells are world-only, never inventory items (like the open gate).
  86: { name: 'farmland',           tiles: { top: 2,  side: 2,  bottom: 2  }, solid: true,  opaque: true  },
  87: { name: 'wheat seeds',        tiles: { top: 7,  side: 7,  bottom: 7  }, solid: false, opaque: false, item: true },
  88: { name: 'wheat',              tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, item: true },
  89: { name: 'bread',              tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true, food: 5 },
  90: { name: 'wooden hoe',         tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true, tool: 'hoe', tier: 'wood' },
  91: { name: 'stone hoe',          tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'hoe', tier: 'stone' },
  92: { name: 'iron hoe',           tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'hoe', tier: 'iron' },
  93: { name: 'diamond hoe',        tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'hoe', tier: 'diamond' },
  94: { name: 'golden hoe',         tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'hoe', tier: 'gold' },
  95: { name: 'young wheat',        tiles: { top: 7,  side: 7,  bottom: 7  }, solid: false, opaque: false },
  96: { name: 'growing wheat',      tiles: { top: 7,  side: 7,  bottom: 7  }, solid: false, opaque: false },
  97: { name: 'mature wheat',       tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false },
  // Wool + bed (0.0.0.61, Minecraft): 4 string crafts white wool (no
  // sheep yet); 3 wool + 3 planks crafts a red bed. The bed is one
  // block (no per-cell metadata for a 2-block bed), 0.5625 tall like
  // Minecraft, use it to set spawn and sleep through the night.
  98: { name: 'white wool',         tiles: { top: 14, side: 14, bottom: 14 }, solid: true,  opaque: true  },
  99: { name: 'red bed',            tiles: { top: 6,  side: 6,  bottom: 6  }, solid: true,  opaque: false, collisionHeight: 0.5625 },
  // Chest (0.0.0.62, Minecraft): 8 planks, 27 storage slots. Contents
  // are shell-side block-entity data keyed by cell (localStorage +
  // broadcast on change); the world cell itself is just this id.
  100: { name: 'chest',             tiles: { top: 6,  side: 6,  bottom: 6  }, solid: true,  opaque: false },
  // Oak door (0.0.0.63, Minecraft): 6 planks craft 3 doors. A door is
  // two cells tall (both cells carry the same id; no per-cell metadata).
  // 101 is the item + closed door facing +/-z (thin in z), 103 is the
  // closed door facing +/-x (thin in x) chosen by placement facing;
  // 102/104 are their open states, swung against the hinge edge.
  // Open/rotated ids are world-only, never inventory items, and every
  // door id drops as the 101 item.
  101: { name: 'oak door',           tiles: { top: 6,  side: 6,  bottom: 6  }, solid: true,  opaque: false },
  102: { name: 'open oak door',      tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false },
  103: { name: 'oak door',           tiles: { top: 6,  side: 6,  bottom: 6  }, solid: true,  opaque: false },
  104: { name: 'open oak door',      tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false },
  // Oak trapdoor (0.0.0.64, Minecraft): 6 planks craft 2 trapdoors.
  // 105 is the item + closed trapdoor (3/16 slab at the cell bottom,
  // hinge on the +/-z edge), 107 the closed trapdoor hinged on the
  // +/-x edge (chosen by placement facing, like doors); 106/108 are
  // their open states, swung up flat against the hinge edge.
  // Open/rotated ids are world-only; every trapdoor id drops as 105.
  105: { name: 'oak trapdoor',       tiles: { top: 6,  side: 6, bottom: 6  }, solid: true,  opaque: false, collisionHeight: 0.1875 },
  106: { name: 'open oak trapdoor',  tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false },
  107: { name: 'oak trapdoor',       tiles: { top: 6,  side: 6, bottom: 6  }, solid: true,  opaque: false, collisionHeight: 0.1875 },
  108: { name: 'open oak trapdoor',  tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false },
  // Oak stairs + slab (0.0.0.65, Minecraft): shape collision — a list
  // of sub-boxes [x0,y0,z0,x1,y1,z1] inside the cell, used by both the
  // mesher and resolveMovement. 109 is the stairs item + stairs whose
  // high half is on +z; 110/111/112 are the other facings (high half
  // -z/+x/-x, chosen by placement facing, world-only). 113 is the slab
  // item + bottom slab, 114 the top slab, 115 the double slab (two
  // slabs in one cell, drops 2). No corner/inverted stairs (no
  // per-cell metadata); every stair id drops as 109, slabs as 113.
  109: { name: 'oak stairs', tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: false, collisionHeight: 1,
         shape: [[0,0,0,1,0.5,1],[0,0.5,0.5,1,1,1]] },
  110: { name: 'oak stairs', tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: false, collisionHeight: 1,
         shape: [[0,0,0,1,0.5,1],[0,0.5,0,1,1,0.5]] },
  111: { name: 'oak stairs', tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: false, collisionHeight: 1,
         shape: [[0,0,0,1,0.5,1],[0.5,0.5,0,1,1,1]] },
  112: { name: 'oak stairs', tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: false, collisionHeight: 1,
         shape: [[0,0,0,1,0.5,1],[0,0.5,0,0.5,1,1]] },
  113: { name: 'oak slab',   tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: false, collisionHeight: 0.5,
         shape: [[0,0,0,1,0.5,1]] },
  114: { name: 'oak slab',   tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: false, collisionHeight: 1,
         shape: [[0,0.5,0,1,1,1]] },
  115: { name: 'double oak slab', tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: true, collisionHeight: 1,
         shape: [[0,0,0,1,1,1]] },
  // Sheep drops + shears (0.0.0.66, Minecraft): first passive mob.
  // Shears (2 iron ingots, 238 durability) harvest 1-3 wool from a
  // sheep without killing it; sheep also drop mutton (cook it beside
  // a furnace) and sometimes leather. Items only, never world cells.
  116: { name: 'shears',        tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'shears', tier: 'shears' },
  117: { name: 'leather',       tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true },
  118: { name: 'mutton',        tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, food: 2 },
  119: { name: 'cooked mutton', tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, food: 6 },
  // Leather armour (0.0.0.67, Minecraft): weakest tier, 7 points total,
  // crafted from sheep leather. Names are Minecraft's (cap/tunic/pants).
  120: { name: 'leather cap',    tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, armour: { slot: 0, points: 1, maxDur: 55, material: 'leather' } },
  121: { name: 'leather tunic',  tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, armour: { slot: 1, points: 3, maxDur: 80, material: 'leather' } },
  122: { name: 'leather pants',  tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, armour: { slot: 2, points: 2, maxDur: 75, material: 'leather' } },
  123: { name: 'leather boots',  tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, armour: { slot: 3, points: 1, maxDur: 65, material: 'leather' } },
  // Pig + cow drops (0.0.0.68, Minecraft): porkchop/beef cook beside a
  // furnace; a milk bucket (empty bucket used on a cow) clears status
  // effects when drunk and gives the empty bucket back. Items only.
  124: { name: 'porkchop',        tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, food: 3 },
  125: { name: 'cooked porkchop', tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, food: 8 },
  126: { name: 'beef',            tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, food: 3 },
  127: { name: 'cooked beef',     tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, food: 8 },
  128: { name: 'milk bucket',     tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  // Chicken drops (0.0.0.69, Minecraft): feathers make arrows properly
  // (flint + stick + feather), eggs stack to 16 and can be thrown
  // (1-in-8 hatches a chicken), raw chicken cooks beside a furnace.
  129: { name: 'feather',        tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  130: { name: 'egg',            tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  131: { name: 'raw chicken',    tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, food: 2 },
  132: { name: 'cooked chicken', tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true, food: 6 },
  // Carrots + potatoes (0.0.0.72, Minecraft): plant the item itself on
  // farmland (no separate seed), three crop stages like wheat, mature
  // harvest drops 2-5. Carrot +3 hunger and breeds pigs; potato +1,
  // baked potato (furnace) +5. Crop cells are world-only items-never.
  133: { name: 'carrot',         tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, item: true, food: 3 },
  134: { name: 'potato',         tiles: { top: 2,  side: 2,  bottom: 2  }, solid: false, opaque: false, item: true, food: 1 },
  135: { name: 'baked potato',   tiles: { top: 2,  side: 2,  bottom: 2  }, solid: false, opaque: false, item: true, food: 5 },
  136: { name: 'young carrots',  tiles: { top: 7,  side: 7,  bottom: 7  }, solid: false, opaque: false },
  137: { name: 'growing carrots', tiles: { top: 7, side: 7,  bottom: 7  }, solid: false, opaque: false },
  138: { name: 'mature carrots', tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false },
  139: { name: 'young potatoes', tiles: { top: 7,  side: 7,  bottom: 7  }, solid: false, opaque: false },
  140: { name: 'growing potatoes', tiles: { top: 7, side: 7, bottom: 7 }, solid: false, opaque: false },
  141: { name: 'mature potatoes', tiles: { top: 7, side: 7,  bottom: 7  }, solid: false, opaque: false },
  // Rotten flesh (0.0.0.73, Minecraft): zombie drop, eats for +4
  // hunger but usually gives the Hunger effect.
  142: { name: 'rotten flesh',   tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true, food: 4 },
  // Bone + bone meal (0.0.0.74, Minecraft): skeleton drops bones;
  // 1 bone crafts 3 bone meal, used on crops to advance a stage.
  143: { name: 'bone',           tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  144: { name: 'bone meal',      tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  // Spider eye (0.0.0.75, Minecraft): spider drop, eats for +2 hunger
  // but poisons you for 4s (poison never quite kills).
  145: { name: 'spider eye',     tiles: { top: 6,  side: 6,  bottom: 6  }, solid: false, opaque: false, item: true, food: 2 },
  // Gunpowder (0.0.0.76, Minecraft): creeper drop; crafts TNT.
  146: { name: 'gunpowder',      tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  // TNT + flint & steel (0.0.0.77, Minecraft): TNT crafts from
  // 5 gunpowder + 4 sand; light it with flint & steel (iron + flint,
  // 64 durability) — 4s flashing fuse, power-4 blast, and nearby TNT
  // caught in a blast primes itself (chain reactions).
  147: { name: 'tnt',            tiles: { top: 6, side: 6, bottom: 6 }, solid: true,  opaque: true },
  148: { name: 'flint and steel', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true, tool: 'flint_and_steel', tier: 'flint' },
  // Enchanting (0.0.0.82, Minecraft): lapis ore deep underground drops
  // lapis lazuli; obsidian forms where water meets a lava source and
  // only a diamond pickaxe harvests it; sugar cane grows on shores,
  // 3 cane -> 3 paper, 3 paper + leather -> book; the enchanting
  // table (4 obsidian + 2 diamond + 1 book) enchants held gear for
  // lapis + XP levels.
  149: { name: 'lapis lazuli ore', tiles: { top: 3, side: 3, bottom: 3 }, solid: true, opaque: true },
  150: { name: 'lapis lazuli',     tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  151: { name: 'obsidian',         tiles: { top: 12, side: 12, bottom: 12 }, solid: true, opaque: true },
  152: { name: 'sugar cane',       tiles: { top: 7, side: 7, bottom: 7 }, solid: false, opaque: false },
  153: { name: 'paper',            tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  154: { name: 'book',             tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  155: { name: 'enchanting table', tiles: { top: 12, side: 12, bottom: 12 }, solid: true, opaque: false },
  // Bookshelf (0.0.0.83, Minecraft): 6 planks + 3 books. Ring a table
  // with up to 15 (2 blocks away, air gap) to boost offers to level V.
  156: { name: 'bookshelf',        tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: true },
  // Anvil + iron block (0.0.0.84, Minecraft): 9 iron ingots craft an
  // iron block (and back); 3 iron blocks + 4 ingots craft an anvil.
  // The anvil is a shaped block (base/waist/top plate) so collision,
  // raycast and meshing all use the same sub-boxes; shapeTile/Tint
  // keep the generic shape mesher from painting it as planks.
  157: { name: 'anvil', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: false,
         collisionHeight: 1, shapeTile: 11, shapeTint: [0.62, 0.66, 0.72],
         shape: [[0.125,0,0.25,0.875,0.25,0.75],
                 [0.3125,0.25,0.375,0.6875,0.625,0.625],
                 [0,0.625,0.25,1,1,0.75]] },
  158: { name: 'iron block', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  // Grindstone (0.0.0.85, Minecraft): 2 sticks + 1 stone slab + 2 planks.
  // Shaped like the anvil: two wooden side supports and the big stone
  // wheel between them, so collision/raycast/meshing share sub-boxes.
  159: { name: 'grindstone', tiles: { top: 3, side: 3, bottom: 3 }, solid: true, opaque: false,
         collisionHeight: 1, shapeTile: 3, shapeTint: [1.02, 0.96, 0.88],
         shape: [[0.0625,0,0.125,0.1875,0.5625,0.875],
                 [0.8125,0,0.125,0.9375,0.5625,0.875],
                 [0.1875,0.3125,0.3125,0.8125,0.9375,0.6875]] },
  // Ender pearl (0.0.0.86, Minecraft): dropped by endermen; throw it
  // to teleport where it lands (5 HP on arrival, stacks to 16).
  160: { name: 'ender pearl', tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, item: true },
  // Villager trading (0.0.0.88, Minecraft): emerald is the trade
  // currency; emerald ore is deep and rare (iron pickaxe or better).
  179: { name: 'emerald', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  180: { name: 'emerald ore', tiles: { top: 3, side: 3, bottom: 3 }, solid: true, opaque: true },
  // Stone building set (0.0.0.87, Minecraft): stone bricks (4 stone
  // craft 4, using the atlas's spare stone_bricks tile 19) plus stone
  // brick / cobblestone stairs and stone brick / stone / cobblestone
  // slabs, following the oak shape pattern (base id = item, rotated/
  // top/double states world-only, double slab drops 2). The stone
  // slab (3 stone craft 6) is what the grindstone recipe really uses.
  161: { name: 'stone bricks', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: true },
  162: { name: 'stone brick stairs', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 19, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0,0.5,0.5,1,1,1]] },
  163: { name: 'stone brick stairs', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 19, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0,0.5,0,1,1,0.5]] },
  164: { name: 'stone brick stairs', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 19, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0.5,0.5,0,1,1,1]] },
  165: { name: 'stone brick stairs', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 19, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0,0.5,0,0.5,1,1]] },
  166: { name: 'stone brick slab', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: false, collisionHeight: 0.5,
         shapeTile: 19, shapeTint: [1, 1, 1], shape: [[0,0,0,1,0.5,1]] },
  167: { name: 'stone brick slab', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 19, shapeTint: [1, 1, 1], shape: [[0,0.5,0,1,1,1]] },
  168: { name: 'double stone brick slab', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: true, collisionHeight: 1,
         shapeTile: 19, shapeTint: [1, 1, 1], shape: [[0,0,0,1,1,1]] },
  169: { name: 'stone slab', tiles: { top: 3, side: 3, bottom: 3 }, solid: true, opaque: false, collisionHeight: 0.5,
         shapeTile: 3, shapeTint: [1, 1, 1], shape: [[0,0,0,1,0.5,1]] },
  170: { name: 'stone slab', tiles: { top: 3, side: 3, bottom: 3 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 3, shapeTint: [1, 1, 1], shape: [[0,0.5,0,1,1,1]] },
  171: { name: 'double stone slab', tiles: { top: 3, side: 3, bottom: 3 }, solid: true, opaque: true, collisionHeight: 1,
         shapeTile: 3, shapeTint: [1, 1, 1], shape: [[0,0,0,1,1,1]] },
  172: { name: 'cobblestone stairs', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 11, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0,0.5,0.5,1,1,1]] },
  173: { name: 'cobblestone stairs', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 11, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0,0.5,0,1,1,0.5]] },
  174: { name: 'cobblestone stairs', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 11, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0.5,0.5,0,1,1,1]] },
  175: { name: 'cobblestone stairs', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 11, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0,0.5,0,0.5,1,1]] },
  176: { name: 'cobblestone slab', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: false, collisionHeight: 0.5,
         shapeTile: 11, shapeTint: [1, 1, 1], shape: [[0,0,0,1,0.5,1]] },
  177: { name: 'cobblestone slab', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 11, shapeTint: [1, 1, 1], shape: [[0,0.5,0,1,1,1]] },
  178: { name: 'double cobblestone slab', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true, collisionHeight: 1,
         shapeTile: 11, shapeTint: [1, 1, 1], shape: [[0,0,0,1,1,1]] },
  // Brick stairs/slab (0.0.0.90, Minecraft): same shape pattern as
  // oak/stone — base id is the item, rotated/top/double states are
  // world-only, double slab drops 2. Existing brick tile 10, no new art.
  181: { name: 'brick stairs', tiles: { top: 10, side: 10, bottom: 10 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 10, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0,0.5,0.5,1,1,1]] },
  182: { name: 'brick stairs', tiles: { top: 10, side: 10, bottom: 10 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 10, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0,0.5,0,1,1,0.5]] },
  183: { name: 'brick stairs', tiles: { top: 10, side: 10, bottom: 10 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 10, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0.5,0.5,0,1,1,1]] },
  184: { name: 'brick stairs', tiles: { top: 10, side: 10, bottom: 10 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 10, shapeTint: [1, 1, 1],
         shape: [[0,0,0,1,0.5,1],[0,0.5,0,0.5,1,1]] },
  185: { name: 'brick slab', tiles: { top: 10, side: 10, bottom: 10 }, solid: true, opaque: false, collisionHeight: 0.5,
         shapeTile: 10, shapeTint: [1, 1, 1], shape: [[0,0,0,1,0.5,1]] },
  186: { name: 'brick slab', tiles: { top: 10, side: 10, bottom: 10 }, solid: true, opaque: false, collisionHeight: 1,
         shapeTile: 10, shapeTint: [1, 1, 1], shape: [[0,0.5,0,1,1,1]] },
  187: { name: 'double brick slab', tiles: { top: 10, side: 10, bottom: 10 }, solid: true, opaque: true, collisionHeight: 1,
         shapeTile: 10, shapeTint: [1, 1, 1], shape: [[0,0,0,1,1,1]] },
  // Mossy + cracked stone bricks (0.0.0.91, Minecraft): mossy crafts
  // from stone bricks + leaves (vine stand-in, documented), cracked
  // smelts from stone bricks. Stone-bricks tile, original tints.
  188: { name: 'mossy stone bricks', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: true },
  189: { name: 'cracked stone bricks', tiles: { top: 19, side: 19, bottom: 19 }, solid: true, opaque: true },
  // Enchanted book (0.0.0.93, Minecraft): item carrying ench
  // metadata; made at the table from a book, applied on an anvil.
  190: { name: 'enchanted book', tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  // Mineral storage blocks (0.0.0.94, Minecraft): 9 of a mineral
  // crafts its block and back, like the iron block. Original tints
  // on the cobble tile; pickaxe-mined, blast resistance 6 (lapis 3).
  191: { name: 'gold block',    tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  192: { name: 'diamond block', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  193: { name: 'emerald block', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  194: { name: 'lapis block',   tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  195: { name: 'coal block',    tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  // Name tag (0.0.0.95, Minecraft): item; rename it on an anvil,
  // then use it on a mob to name it (nameplate + never despawns).
  // From fishing treasure and a master librarian. Original art.
  196: { name: 'name tag', tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  // Barrel (0.0.0.96, Minecraft): 6 planks + 2 oak slabs, 27 storage
  // slots like a chest — but it opens even with a solid block on top
  // (no lid), which is the whole point of a barrel. Contents are the
  // same shell-side block-entity data as chests, keyed by cell.
  197: { name: 'barrel', tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: false },
  // Ender chest (0.0.0.98, Minecraft): 8 obsidian + 1 ender pearl
  // (pearl stands in for Minecraft's eye of ender — no blaze powder
  // yet). Every ender chest opens the SAME personal 27 slots, so
  // contents are player data (shell-side), never keyed by cell and
  // never spilled when the block is mined. Original art.
  198: { name: 'ender chest', tiles: { top: 12, side: 12, bottom: 12 }, solid: true, opaque: false },
  // Redstone + compass + clock (0.0.0.110, Minecraft): redstone ore
  // deep underground drops 4-5 dust (iron pickaxe or better); dust +
  // 4 iron crafts a compass (needle points at world spawn), dust +
  // 4 gold crafts a clock (sun/moon dial). 9 dust compacts into a
  // block of redstone. No redstone circuitry yet — dust is a crafting
  // ingredient for now, documented in help/README. Original tints.
  199: { name: 'redstone ore', tiles: { top: 3, side: 3, bottom: 3 }, solid: true, opaque: true },
  200: { name: 'redstone dust', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false }, // 142: placeable wire
  201: { name: 'compass', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  202: { name: 'clock', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  203: { name: 'block of redstone', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  // Recovery compass (0.0.0.112, Minecraft): needle points at your
  // last death location (spins if you have never died). Crafted from
  // a compass + 8 lapis lazuli — lapis stands in for Minecraft's echo
  // shards (no ancient cities/deep dark yet), same substitute
  // precedent as the ender pearl in the ender chest. Original art.
  204: { name: 'recovery compass', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  // Map (0.0.0.113, Minecraft): empty map (8 paper + compass) is
  // used to fill it — the filled map remembers the 128x128 area it
  // was made in (slot metadata `map:{cx,cz}`) and shows that area
  // top-down while held. Original art.
  205: { name: 'empty map', tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  206: { name: 'map', tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  // Cartography table (0.0.0.114, Minecraft): 4 planks + 2 paper.
  // Use it while holding a filled map to zoom the map out with paper
  // (128 -> 256 -> 512 -> 1024 -> 2048, scale in the map metadata)
  // or clone it with an empty map so both players can carry the same
  // map. No map locking (that needs glass panes — not in yet).
  // Original box art: plank body, parchment top with a drawn river.
  // Oak sapling (0.0.0.141, Minecraft): leaves drop it, plants on
  // grass/dirt, grows into an oak; crossed-planes like crops.
  208: { name: 'oak sapling', tiles: { top: 7, side: 7, bottom: 7 }, solid: false, opaque: false },
  // Redstone circuitry (0.0.0.142, Minecraft): lever off/on (209/210),
  // lamp off/lit (211/212), stone button unpressed/pressed (213/214),
  // stone pressure plate (215). State ids are world-only and drop the
  // base item. Floor-mount only for now (documented simplification).
  209: { name: 'lever', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false,
         shapeTile: 10, shapeTint: [1.05, 0.85, 0.62],
         shape: [[0.30,0,0.30,0.70,0.18,0.70],[0.44,0.18,0.44,0.56,0.62,0.56]] },
  210: { name: 'lever', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false,
         shapeTile: 10, shapeTint: [1.25, 0.95, 0.62],
         shape: [[0.30,0,0.30,0.70,0.18,0.70],[0.58,0.18,0.44,0.70,0.58,0.56]] },
  211: { name: 'redstone lamp', tiles: { top: 12, side: 12, bottom: 12 }, solid: true, opaque: true },
  212: { name: 'redstone lamp', tiles: { top: 13, side: 13, bottom: 13 }, solid: true, opaque: true },
  213: { name: 'stone button', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false,
         shapeTile: 3, shapeTint: [1, 1, 1], shape: [[0.31,0,0.31,0.69,0.14,0.69]] },
  214: { name: 'stone button', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false,
         shapeTile: 3, shapeTint: [1.15, 1.15, 1.15], shape: [[0.31,0,0.31,0.69,0.07,0.69]] },
  215: { name: 'stone pressure plate', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false,
         shapeTile: 3, shapeTint: [0.95, 0.95, 0.95], shape: [[0.06,0,0.06,0.94,0.08,0.94]] },
  // Pistons + repeaters (0.0.0.143, Minecraft): facing in the id
  // (0=+z, 1=-z, 2=+x, 3=-x, stairs-style). Piston 216-219, sticky
  // 220-223, head 224 (world-only; presence = extended), repeater
  // 225-228, powered repeater 229-232, slimeball 233 (item).
  216: { name: 'piston', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  217: { name: 'piston', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  218: { name: 'piston', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  219: { name: 'piston', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  220: { name: 'sticky piston', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  221: { name: 'sticky piston', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  222: { name: 'sticky piston', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  223: { name: 'sticky piston', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: true },
  224: { name: 'piston head', tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: true },
  225: { name: 'redstone repeater', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false },
  226: { name: 'redstone repeater', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false },
  227: { name: 'redstone repeater', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false },
  228: { name: 'redstone repeater', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false },
  229: { name: 'redstone repeater', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false },
  230: { name: 'redstone repeater', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false },
  231: { name: 'redstone repeater', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false },
  232: { name: 'redstone repeater', tiles: { top: 3, side: 3, bottom: 3 }, solid: false, opaque: false },
  233: { name: 'slimeball', tiles: { top: 7, side: 7, bottom: 7 }, solid: false, opaque: false, item: true },
  // Brewing + potions (0.0.0.145, Minecraft): brewing stand (234,
  // shaped base/pole/arms like the anvil), glass bottle (235), potion
  // (236 — type/level/duration ride in slot metadata `potion`, so one
  // id covers water/awkward/every effect), sugar (237), nether wart
  // (238), blaze powder (239), fermented spider eye (240). No Nether
  // yet: powder crafts from a glow block, wart comes from clerics and
  // fishing treasure (documented substitutes, shell-side).
  234: { name: 'brewing stand', tiles: { top: 11, side: 11, bottom: 11 }, solid: true, opaque: false,
         collisionHeight: 1, shapeTile: 11, shapeTint: [0.72, 0.62, 0.5],
         shape: [[0.12,0,0.12,0.88,0.14,0.88],[0.43,0.14,0.43,0.57,0.86,0.57],
                 [0.08,0.74,0.42,0.92,0.88,0.58],[0.42,0.74,0.08,0.58,0.88,0.92]] },
  235: { name: 'glass bottle', tiles: { top: 9, side: 9, bottom: 9 }, solid: false, opaque: false, item: true },
  236: { name: 'potion', tiles: { top: 9, side: 9, bottom: 9 }, solid: false, opaque: false, item: true },
  237: { name: 'sugar', tiles: { top: 14, side: 14, bottom: 14 }, solid: false, opaque: false, item: true },
  238: { name: 'nether wart', tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true },
  239: { name: 'blaze powder', tiles: { top: 13, side: 13, bottom: 13 }, solid: false, opaque: false, item: true },
  240: { name: 'fermented spider eye', tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true },
  207: { name: 'cartography table', tiles: { top: 6, side: 6, bottom: 6 }, solid: true, opaque: false },
  // Tool-use blocks (0.0.0.664, Minecraft): axe strips a log's bark
  // (241, pale smooth side, ring top; crafts planks / smelts charcoal
  // / burns like a log shell-side), shovel flattens grass/dirt into a
  // dirt path (242, 15/16 tall shaped block, drops dirt). Probe666:
  // both uses were silent no-ops -- no block, sound, particles or wear.
  241: { name: 'stripped oak log', tiles: { top: 5, side: 4, bottom: 5 }, solid: true, opaque: true },
  242: { name: 'dirt path', tiles: { top: 2, side: 2, bottom: 2 }, solid: true, opaque: false,
         collisionHeight: 0.9375, shapeTile: 2, shapeTint: [1.22, 1.04, 0.76],
         shape: [[0,0,0,1,0.9375,1]] },
  // Lead + saddle (0.0.0.665, Minecraft): probe667 found neither
  // existed -- /give lead and /give saddle gave nothing, no recipe,
  // no icon. Items only; shell owns attach/follow/rope and pig
  // saddle/ride. Lead crafts 4 string + slimeball -> 2 (Minecraft);
  // saddle crafts leather + iron here (Minecraft loot-only, but
  // Voxemere has no dungeon loot yet -- same substitute rule as the
  // cobble bucket).
  243: { name: 'lead', tiles: { top: 11, side: 11, bottom: 11 }, solid: false, opaque: false, item: true },
  244: { name: 'saddle', tiles: { top: 6, side: 6, bottom: 6 }, solid: false, opaque: false, item: true },
};
// Ids that may exist as world cells (0.0.0.51): blocks + fluid sources.
// Items and flowing fluid in the overlay render invisible/unmineable
// ghost blocks, so every entry path (remote, DB, local, fill, clone)
// rejects them; flowing cells are derived locally by simulateFluid.
export const isWorldId = (b) => Number.isInteger(b) && ((b >= 0 && b <= 15) || [16, 20, 34, 36, 38, 39, 46, 52, 76, 77, 78, 79, 86, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 136, 137, 138, 139, 140, 141, 147, 149, 151, 152, 155, 156, 157, 158, 159, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172, 173, 174, 175, 176, 177, 178, 180, 181, 182, 183, 184, 185, 186, 187, 188, 189, 191, 192, 193, 194, 195, 197, 198, 199, 203, 207, 208, 200, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 230, 231, 232, 234, 241, 242].includes(b));

// ---- deterministic noise ---------------------------------------------------
function hash2(x, z, salt = 0) {
  let h = (currentSeed ^ Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(salt | 0, 974711)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function hash3(x, y, z, salt = 0) {
  let h = (currentSeed ^ Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 2246822519) ^ Math.imul(z | 0, 668265263) ^ Math.imul(salt | 0, 974711)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smooth = (t) => t * t * (3 - 2 * t);
function valueNoise(x, z, salt = 0) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = smooth(xf), v = smooth(zf);
  const a = hash2(xi, zi, salt), b = hash2(xi + 1, zi, salt);
  const c = hash2(xi, zi + 1, salt), d = hash2(xi + 1, zi + 1, salt);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; // 0..1
}
function fbm(x, z, octaves, salt = 0) {
  let sum = 0, amp = 0.5, norm = 0, fx = x, fz = z;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(fx, fz, salt + i * 101);
    norm += amp; amp *= 0.5; fx *= 2.03; fz *= 2.03;
  }
  return sum / norm; // 0..1
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Terrain surface height (y of the top ground block) for a column.
const heightCache = new Map();
export function terrainHeight(x, z) {
  const key = x + ',' + z;
  let h = heightCache.get(key);
  if (h !== undefined) return h;
  // fbm clusters around 0.5; remap to widen the spread so low sand areas
  // and high snow peaks actually occur (median height stays ~20).
  const remap = (v) => clamp((v - 0.5) * 1.6 + 0.5, 0, 1);
  const continent = remap(fbm(x * 0.008 + 100, z * 0.008 - 100, 4, 11));
  const hills = remap(fbm(x * 0.03 - 50, z * 0.03 + 50, 3, 23));
  let raw = 7 + continent * 21 + hills * 9; // 522 more relief, median ~21
  // 150 mountains: high-continent areas rise into the new build
  // headroom (peaks ~44), fading in beyond 70 blocks so spawn and
  // the island ring keep their shape.
  const mtn = smooth(clamp((continent - 0.70) / 0.30, 0, 1));
  raw += mtn * mtn * 36 * smooth(clamp((Math.hypot(x, z) - 70) / 60, 0, 1)); // 522 peaks ~64
  // 542 detail octave (Azure sand terraces / probe542 spawn rings):
  // continent+hills alone are so smooth that every 1-block contour
  // runs in a long unbroken band — stepped amphitheatre, not land.
  // A +-1.3 medium-frequency term breaks bands into irregular
  // Minecraft-like steps; rivers/lakes/island/spawn flatten below
  // still override it where they must.
  raw += (fbm(x * 0.09 + 300, z * 0.09 - 300, 2, 97) - 0.5) * 2.2;
  // 148 rivers + lakes: carve channels/basins down to sea level so
  // real water bodies thread through land and connect to the ocean
  // (was: one fake ocean plane, no inland water at all).
  const river = fbm(x * 0.011 + 900, z * 0.011 - 900, 3, 61);
  const channel = 1 - Math.abs(river - 0.5) * 2; // 1 = channel centre
  if (channel > 0.84 && raw > 11.4)
    raw = lerp(raw, 11.2, smooth(clamp((channel - 0.84) / 0.16, 0, 1)));
  const lake = remap(fbm(x * 0.02 - 700, z * 0.02 + 700, 3, 67));
  if (lake > 0.82 && raw > 11.4 && raw < 19)
    raw = lerp(raw, 11.3, smooth(clamp((lake - 0.82) / 0.18, 0, 1)));
  // 148b spawn island: guaranteed ocean within ~70 blocks (Azure:
  // "no ocean randomly generated lightyears away"). Land falls to
  // sea in a ring around spawn, then continent resumes beyond.
  const dist0 = Math.hypot(x, z);
  // 542 warp the radial distances with noise: pure distance made
  // the island ring and spawn flatten into perfect concentric
  // terraces (probe542 spawn amphitheatre). Centre stays flat:
  // warped spawn distance at 0,0 is < 7, so t is still 0 there.
  const warp = (fbm(x * 0.025 + 800, z * 0.025 - 800, 2, 99) - 0.5) * 16;
  const island = smooth(clamp((dist0 + warp - 46) / 34, 0, 1)) *
    (1 - smooth(clamp((dist0 + warp - 130) / 60, 0, 1)));
  if (island > 0) raw = lerp(raw, 9.2, island * 0.92);
  // Flatten near spawn so players don't start on a cliff.
  const t = smooth(clamp((dist0 + warp * 0.6 - 6) / 11, 0, 1)); // 542 narrower pad
  raw = lerp(16, raw, t);
  // 542 post-flatten detail: the flatten/island lerps above still
  // ring at mid-radius (detail inside raw is scaled down by the
  // lerp), so add a small term after them, faded out only on the
  // spawn pad itself. Shore/island contours break up too; seabed
  // 9.2+-0.7 stays under sea level.
  raw += (fbm(x * 0.14 - 450, z * 0.14 + 450, 2, 101) - 0.5) * 1.4 *
    smooth(clamp((dist0 - 5) / 12, 0, 1));
  // 691 spawn bowl (probe693: pad h16 ringed by h22-26 terraces
  // within 20 blocks — a dirt crater, not a clearing). Cap the
  // rise at ~0.3/block out of the pad, fading by 44 so the island
  // ring and far hills keep their shape; low ground untouched.
  const spawnD = dist0 + warp * 0.5;
  if (spawnD < 44 && raw > 16) {
    const cap = 16 + Math.max(0, spawnD - 7) * 0.30;
    const k = 1 - smooth(clamp((spawnD - 28) / 16, 0, 1));
    if (raw > cap) raw = lerp(raw, cap, k * 0.92);
  }
  // 689 volcanic basin: flatten the field core toward pool level
  // (probe691 lava terraced down a slope; basin gate alone left
  // rim terraces with lava strips). Same field lavaPoolAt reads.
  const volc = fbm(x * 0.03 + 1200, z * 0.03 - 1200, 2, 73);
  if (volc > 0.80 && dist0 > 30 && raw > 12.4 && raw < 17.5)
    raw = lerp(raw, 14.15,
      smooth(clamp((volc - 0.80) / 0.09, 0, 1)) * 0.94);
  // 687 ocean depth (probe689: max depth 4 in 72,812 water cols,
  // 398 of them, the rest 1-3 — no deep sea anywhere). Stretch
  // only below sea level: shore contour unchanged, river/lake
  // beds carved to ~11.2 stay 2-deep streams, island-ring sea
  // (9.2) falls to ~6.7 and low continent to a real basin.
  if (raw < 12) raw = 12 - (12 - raw) * 1.9;
  h = clamp(Math.floor(raw), 3, WORLD_HEIGHT - 12);
  if (heightCache.size > 40000) heightCache.clear();
  heightCache.set(key, h);
  return h;
}

const SEA_LEVEL = 12; // 148 water fills h+1..SEA_LEVEL in gen
function dryAt(x, z) { // 690 continuous dryness behind biomeAt
  return fbm(x * 0.006 - 300, z * 0.006 + 300, 3, 71);
}
function biomeAt(x, z) {
  const dry = dryAt(x, z);
  if (dry > 0.62) return 'desert';
  if (dry < 0.38) return 'wetland';
  return 'plains';
}
// 690 ecotone surface (probe692: 867/1,040 desert land edges were
// sand against lime grass in one block; wetland had no mud or
// pool at all). Sand takes over in patches as dryness rises past
// the plains, grass islands linger into the desert edge, and the
// wet side grows mud patches with shallow pool cores ringed by
// mud (same patch field, pool where it peaks). Null = ordinary
// grass/gravel rules. Static pool water like a waterfall splash.
function ecotoneSurf(x, z, h, checkSlope = true) {
  if (h < 14 || h >= 28) return null;
  const dry = dryAt(x, z);
  if (dry > 0.54) {
    if (dry >= 0.68) return 7; // desert core stays sand
    const p = smooth(clamp((dry - 0.54) / 0.14, 0, 1));
    const patch = clamp(
      (fbm(x * 0.08 - 1200, z * 0.08 + 1200, 2, 901) - 0.5) * 2.2 + 0.5,
      0, 1);
    return patch < p ? 7 : 1; // sand patches in dry grass, then reverse
  }
  if (dry < 0.46 && h <= 21 && !structureNear(x, z, 9) &&
      (!checkSlope || slopeAt(x, z, h) <= 1)) {
    const wet = smooth(clamp((0.46 - dry) / 0.16, 0, 1));
    const patch = clamp(
      (fbm(x * 0.07 + 1200, z * 0.07 - 1200, 2, 907) - 0.5) * 2.2 + 0.5,
      0, 1);
    // pool only on a flat bench: terraced pool columns stacked
    // into a hanging water wall at the shore (cmd692 pool shot)
    if (dry < 0.34 && h <= 16 && patch > 0.95 - 0.04 * wet &&
        [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) =>
          terrainHeight(x + dx, z + dz) === h)) return 16;
    if (patch > 0.98 - 0.24 * wet) return 2; // mud, denser to the core
  }
  return null;
}
// 689 steepness of a column (probe691: surface ignored slope, so
// cliff tops were grass/sand and faces were dirt/sand walls).
function slopeAt(x, z, h) {
  let s = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
    s = Math.max(s, Math.abs(h - terrainHeight(x + dx, z + dz)));
  return s;
}
// 689 cliff waterfalls (probe691: 2 elevated-water cols in the
// census, both wells — no fall existed). Rare spring on a wet
// cliff top, water lip at the surface, fall down the low
// neighbour to a splash pool. Gen water is static like the sea
// (not a registered source), so no flow-sim cost.
const springCache = new Map(), fallCache = new Map();
function waterfallSpring(x, z) {
  const key = x + ',' + z;
  let r = springCache.get(key);
  if (r !== undefined) return r;
  r = null;
  const h = terrainHeight(x, z);
  if (h >= 20 && h <= 43 && Math.hypot(x, z) >= 35 &&
      hash2(x, z, 893) < 0.035 && biomeAt(x, z) !== 'desert') {
    let drop = 0, dir = null, bottom = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nh = terrainHeight(x + dx, z + dz);
      if (h - nh > drop) { drop = h - nh; dir = [dx, dz]; bottom = nh; }
    }
    if (drop >= 4 && bottom >= 12 && !structureNear(x, z, 9))
      r = { x, z, h, dir, drop, bottom };
  }
  if (springCache.size > 12000) springCache.clear();
  springCache.set(key, r);
  return r;
}
function waterfallFall(x, z) { // fall column receiving a spring
  const key = x + ',' + z;
  let r = fallCache.get(key);
  if (r !== undefined) return r;
  r = null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const sp = waterfallSpring(x + dx, z + dz);
    if (sp && sp.x + sp.dir[0] === x && sp.z + sp.dir[1] === z) {
      r = { top: sp.h, bottom: terrainHeight(x, z), spring: sp };
      break;
    }
  }
  if (fallCache.size > 12000) fallCache.clear();
  fallCache.set(key, r);
  return r;
}
// 148 volcanic fields: surface lava pools in low hot areas.
function lavaPoolAt(x, z, h) {
  if (h > 16 || h < 13 || Math.hypot(x, z) < 30) return false; // 541 land only, not seabed
  if (fbm(x * 0.03 + 1200, z * 0.03 - 1200, 2, 73) <= 0.84) return false; // 541 smaller pools, less blob
  // 689 a pool sits in a basin (probe691: the near pool terraced
  // down a slope to the shore like orange stairs, every column
  // painting lava at its own height). No neighbour may be lower
  // than the lava surface, so only flat/basin cores stay lava
  // and the slope around them is stone rim and land again.
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
    if (terrainHeight(x + dx, z + dz) < h) return false;
  return true;
}
function surfaceBlock(x, z, h) {
  if (Math.hypot(x, z) < 14) { // grass spawn clearing
    // 691 worn dirt-path cross (probe693: featureless lawn, no
    // landmark or way out of the bowl). Centre worn solid, edges
    // ragged; path is the 242 block shovels make.
    if (h >= 15 && Math.abs(x) <= 11 && Math.abs(z) <= 11 &&
        (Math.abs(x) <= 1 || Math.abs(z) <= 1) &&
        (x === 0 || z === 0 || hash2(x, z, 915) < 0.30)) return 242;
    return 1;
  }
  if (lavaPoolAt(x, z, h)) return 20; // lava pool surface
  // 541 stone rim around pools so lava sits in terrain, not on it
  // (689 rim test reads each neighbour at its own height)
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
    if (lavaPoolAt(x + dx, z + dz, terrainHeight(x + dx, z + dz))) return 3;
  if (waterfallSpring(x, z)) return 16; // 689 spring lip
  if (waterfallFall(x, z)) return 16; // 689 splash pool
  if (h < SEA_LEVEL) // seabed: sand with gravel patches
    return fbm(x * 0.08 + 500, z * 0.08 - 500, 2, 37) > 0.68 ? 14 : 7;
  if (h <= 13) return 7;  // sand shores
  const slope = slopeAt(x, z, h); // 689 rock where land is steep
  const scree = fbm(x * 0.07 - 900, z * 0.07 + 900, 2, 897);
  if (h >= 52) // rocky peaks in patches, not a checkerboard
    return slope >= 3 || scree > 0.54 ? 3 : 13;
  if (h >= 44) // snow line; only the steepest faces shed to rock
    return slope >= 4 || (slope === 3 && scree > 0.52) ? 3 : 13;
  if (slope >= 3) return scree > 0.55 ? 14 : 3; // cliff top rock/scree
  if (h >= 40 && slope <= 1 && scree < 0.38) return 13; // snow hollows
  if (h >= 36 && slope >= 2) return scree > 0.60 ? 14 : 3; // high rock
  const eco = ecotoneSurf(x, z, h); // 690 biome transition ground
  if (eco !== null) return eco;
  if (biomeAt(x, z) === 'desert') {
    if (h >= 28) return scree > 0.52 ? 14 : 3; // dry highland rock
    return 7; // desert sand (no trees: grass only)
  }
  if (fbm(x * 0.06 + 500, z * 0.06 - 500, 2, 37) > 0.74) return 14; // gravel patches
  return 1; // grass
}
// 148 shared underground: caves + lava pockets + ores. genBlock and
// buildChunkData MUST agree, so both call this.
// 686 cave field (probe688: threshold 1.02 carved 251 air cells in
// 14,641 columns — pinprick pockets, not tunnels, and no mouth ever
// breached the skin, so caves were unfindable without blind digging).
// Two crossing diagonal tunnel fields at ~7% of underground cells.
function caveField(x, y, z) {
  return fbm(x * 0.055 + y * 0.045, z * 0.055 - y * 0.03, 3, 79) +
    0.35 * fbm(x * 0.16 - y * 0.1, z * 0.16 + y * 0.08, 2, 83);
}
function caveAt(x, y, z) {
  return caveField(x, y, z) > 0.935 ||
    fbm(x * 0.04 - y * 0.05 + 500, z * 0.04 + y * 0.035 - 500, 3, 131) > 0.79;
}
// 686 rare grass mouth where the main field peaks through the skin:
// dry land only, clear of spawn and structures, so a mouth is a
// findable entrance, never a sinkhole under a hut or the seabed
// (seabed caves stay dry, 0.0.0.101).
function caveMouth(x, z, h, surf) {
  return surf === 1 && h >= 15 && h <= 30 && Math.hypot(x, z) > 18 &&
    caveField(x, h - 1, z) > 1.03 && caveField(x, h - 2, z) > 0.95 &&
    caveAt(x, h - 5, z) && !structureNear(x, z, 9); // shaft meets cave
}
// 686 compact ore veins (probe688: every ore was a single-block
// hash scatter, mean vein 1.0, 13 of 2,914 exposed to cave air).
// One seeded blob per 5x4x5 cell with type probability/radius, so
// densities stay near the old scatter but a cave wall shows a vein
// you can follow. One hash per block per type, like the scatter.
function veinAt(x, y, z, salt, prob, radius) {
  const cx = Math.floor(x / 5), cy = Math.floor(y / 4),
    cz = Math.floor(z / 5);
  if (hash3(cx, cy, cz, salt) >= prob) return false;
  const ox = cx * 5 + hash3(cx, cy, cz, salt + 1) * 5;
  const oy = cy * 4 + hash3(cx, cy, cz, salt + 2) * 4;
  const oz = cz * 5 + hash3(cx, cy, cz, salt + 3) * 5;
  const dx = x + 0.5 - ox, dy = y + 0.5 - oy, dz = z + 0.5 - oz;
  return dx * dx + dy * dy + dz * dz <= radius * radius &&
    hash3(x, y, z, salt + 50) < 0.82; // ragged edge
}
function undergroundBlock(x, y, z, h, surf) {
  // 685 snow sits on snow over stone (probe687: 3 dirt under
  // every snow block read as a dirt mountain with white icing).
  if (y >= h - 4 && caveMouth(x, z, h, surf)) return 0; // 686 shaft
  if (y >= h - 3) {
    if (surf === 13) return y >= h - 1 ? 13 : 3; // snow over stone
    if (surf === 16) return h <= 17 ? 2 : 3; // 690 pool mud / 689 spring rock
    if (surf === 3 || surf === 20) return 3; // 689 rock/pool bed
    if (surf === 14) return y >= h - 2 ? 14 : 3; // scree over stone
    if (surf === 7) return h >= 20 && y <= h - 2 ? 3 : 7; // sand over rock high up
    return 2; // dirt under grass
  }
  if (y >= 3 && y <= h - 5 && Math.hypot(x, z) > 10 && caveAt(x, y, z)) {
    // 686 cave-floor pools (probe688: zero underground water, lava
    // only buried at y<=3). Aquifer regions pool water on land,
    // volcanic regions pool lava deep; gen sources sit still like
    // the sea, so no flow sim cost. Floor cell only, 1 deep.
    if (y <= 7 && !caveAt(x, y - 1, z)) {
      const aq = fbm(x * 0.02 + 1400, z * 0.02 - 1400, 2, 137);
      const vo = fbm(x * 0.02 - 1400, z * 0.02 + 1400, 2, 139);
      if (y <= 4 && vo > 0.74 && vo >= aq) return 20;
      if (h >= 14 && aq > 0.65 && (y > 4 || aq > vo)) return 16;
    }
    return 0;
  }
  if (y <= 3 && fbm(x * 0.14 + 2000, z * 0.14 - 2000, 2, 89) > 0.78)
    return 20; // deep lava pockets (mine carefully)
  // 686 veins, rarest first so overlaps never eat a diamond.
  if (y <= 5 && veinAt(x, y, z, 45, 0.045, 1.15)) return 46;
  if (y <= 8 && veinAt(x, y, z, 49, 0.035, 1.15)) return 180;
  if (y <= 8 && veinAt(x, y, z, 46, 0.04, 1.35)) return 52;
  if (y <= 9 && veinAt(x, y, z, 47, 0.05, 1.35)) return 149;
  if (y <= 10 && veinAt(x, y, z, 50, 0.06, 1.35)) return 199;
  if (y <= 11 && veinAt(x, y, z, 44, 0.055, 1.5)) return 39;
  if (veinAt(x, y, z, 43, 0.11, 1.55)) return 34;
  if (veinAt(x, y, z, 42, 0.105, 1.7)) return 10;
  if (veinAt(x, y, z, 41, 0.15, 2.0)) return 14;
  return 3;
}

// Trees: one candidate column per 6x6 cell (deterministic, decent spacing).
// 161 scattering too-close: candidates at neighbouring cell edges
// could land 1-2 blocks apart (probe: pair at 2.24, canopies fused,
// trunk inside the neighbour's leaves). A candidate is now
// suppressed when a higher-priority candidate in a neighbouring
// cell sits within 3 blocks — deterministic on every client, so
// genBlock/buildChunkData still agree and sync is unaffected.
const treeCandCache = new Map(); // 688 candidate + forest field
function treeCandidate(cellX, cellZ) {
  const key = cellX + ',' + cellZ;
  let c = treeCandCache.get(key);
  if (c !== undefined) return c;
  const x = cellX * 6 + Math.floor(hash2(cellX, cellZ, 701) * 6);
  const z = cellZ * 6 + Math.floor(hash2(cellX, cellZ, 702) * 6);
  c = null;
  if (Math.hypot(x, z) >= 9) { // keep spawn clear
    // 688 forest stands and clearings (probe690: uniform 6.56/1000
    // grass cols everywhere, densest near tile 6 trees in 36x36).
    const forest = fbm(x * 0.010 - 1100, z * 0.010 + 1100, 2, 717);
    // mean near the old 0.24 sprinkle, spread into stands/clearings
    // 690 taper by dryness (probe692: full trees at the sand line)
    const dry = dryAt(x, z);
    const taper = (1 - 0.75 * smooth(clamp((dry - 0.56) / 0.14, 0, 1))) *
      (1 + 0.25 * smooth(clamp((0.46 - dry) / 0.16, 0, 1)));
    let density = clamp((0.26 + (forest - 0.5) * 1.9) * taper, 0.01, 0.72);
    // 691 spawn ring trees (probe693: 0 trees within 14, 1 within
    // 20 — bare lawn in a bowl). Trunks stay >=10 from spawn.
    const spawnD = Math.hypot(x, z);
    if (spawnD >= 11 && spawnD <= 19) density = 0.36; // framed, not closed
    if (hash2(cellX, cellZ, 703) < density)
      c = { x, z, prio: hash2(cellX, cellZ, 715) };
  }
  if (treeCandCache.size > 12000) treeCandCache.clear();
  treeCandCache.set(key, c);
  return c;
}
// 716: a trunk within canopy radius (2) of a mouth column drapes
// leaves over the shaft — probe718 mouth approach/shaft were a solid
// wall of leaves, and 28/262 mouths in a 440x440 scan had leaves
// directly overhead (33 a trunk within 2). 686 only suppressed the
// trunk IN the mouth column. Cached per candidate column.
const mouthNearCache = new Map();
function mouthNear(x, z) {
  const key = x + ',' + z;
  let v = mouthNearCache.get(key);
  if (v !== undefined) return v;
  v = false;
  for (let dx = -2; dx <= 2 && !v; dx++)
    for (let dz = -2; dz <= 2 && !v; dz++) {
      const mx = x + dx, mz = z + dz, h = terrainHeight(mx, mz);
      if (caveMouth(mx, mz, h, surfaceBlock(mx, mz, h))) v = true;
    }
  if (mouthNearCache.size > 12000) mouthNearCache.clear();
  mouthNearCache.set(key, v);
  return v;
}
function isTreeAt(x, z) {
  const cellX = Math.floor(x / 6), cellZ = Math.floor(z / 6);
  const me = treeCandidate(cellX, cellZ);
  if (!me || x !== me.x || z !== me.z) return false;
  const h = terrainHeight(x, z);
  if (surfaceBlock(x, z, h) !== 1) return false; // grass only
  // 685 structures stand in a clearing (probe687: ruin and well
  // were invisible inside canopies, 37/84 leaf blocks within 6
  // of centre; canopy wall against the hut).
  if (structureNear(x, z, 8.5)) return false;
  if (mouthNear(x, z)) return false; // 686/716 no canopy over a mouth
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    if (!dx && !dz) continue;
    const other = treeCandidate(cellX + dx, cellZ + dz);
    if (!other || other.prio <= me.prio) continue;
    if (Math.hypot(other.x - x, other.z - z) >= 3) continue;
    // Only a tree that would actually grow suppresses this one.
    if (surfaceBlock(other.x, other.z,
        terrainHeight(other.x, other.z)) === 1) return false;
  }
  return true;
}
const treeKindCache = new Map(); // 688 kind by biome/grove
const treeKind = (x, z) => { // 0 oak, 1 pine, 2 wide drooping
  const key = x + ',' + z;
  let k = treeKindCache.get(key);
  if (k !== undefined) return k;
  const h = hash2(x, z, 708);
  if (biomeAt(x, z) === 'wetland') k = h < 0.68 ? 2 : h < 0.92 ? 0 : 1;
  else {
    const grove = fbm(x * 0.014 + 1500, z * 0.014 - 1500, 2, 719);
    k = grove > 0.63 && h < 0.65 ? 1 : h > 0.86 ? 2 : h < 0.05 ? 1 : 0;
  }
  if (treeKindCache.size > 12000) treeKindCache.clear();
  treeKindCache.set(key, k);
  return k;
};
// 688 pines stand taller than oaks (probe690: every kind shared
// trunk 4..6, pine canopy ring at feet/head level).
const trunkHeight = (x, z) => treeKind(x, z) === 1
  ? 6 + Math.floor(hash2(x, z, 704) * 3) // pine 6..8
  : 4 + Math.floor(hash2(x, z, 704) * 3); // oak/wide 4..6

// Is (dx,dz) a leaf at height y for the tree whose trunk column is (tx,tz)?
function leafAt(tx, tz, x, y, z) {
  const top = terrainHeight(tx, tz) + trunkHeight(tx, tz);
  const dy = y - top, dx = x - tx, dz = z - tz;
  const adx = Math.abs(dx), adz = Math.abs(dz);
  const kind = treeKind(tx, tz);
  // 688 canopies lifted a layer (probe690: 185/439 skirts at or
  // below head level, trunk hidden, cube silhouette). Shortest
  // trunk of each kind now clears the head; stamp range
  // top-3..top+2 in buildChunkData still covers every dy here.
  if (kind === 1) { // pine: tiered cone + spike on a tall trunk
    if (dy === -3) return adx + adz <= 2 && !(adx === 1 && adz === 1 && hash3(x, y, z, 709) < 0.4);
    if (dy === -2) return adx + adz <= 1 || (adx === 1 && adz === 1 && hash3(x, y, z, 710) > 0.6);
    if (dy === -1) return adx + adz <= 2 && !(adx === 2 && adz === 2) &&
      !(adx + adz >= 3 && hash3(x, y, z, 720) < 0.45);
    if (dy === 0) return adx + adz <= 1;
    if (dy === 1) return adx + adz <= 1 && hash3(x, y, z, 721) > 0.35;
    if (dy === 2) return adx === 0 && adz === 0;
    return false;
  }
  if (kind === 2) { // wide drooping: full crown, hanging rim fringe
    if (dy === -2) // sparse fringe at the rim only, walk under the rest
      return trunkHeight(tx, tz) >= 5 && (adx === 2 || adz === 2) &&
        adx <= 2 && adz <= 2 && hash3(x, y, z, 711) > 0.68;
    if (dy === -1 || dy === 0) {
      if (adx > 2 || adz > 2) return false;
      if (adx === 2 && adz === 2) return hash3(x, y, z, 712) > 0.55;
      if (adx + adz >= 3 && hash3(x, y, z, 713) < 0.22) return false;
      return true;
    }
    if (dy === 1) return adx <= 1 && adz <= 1 && !(adx === 1 && adz === 1 && hash3(x, y, z, 714) < 0.25);
    if (dy === 2) return adx + adz <= 1 && hash3(x, y, z, 722) > 0.2;
    return false;
  }
  if (dy === -1 || dy === 0) { // oak crown above a visible trunk
    if (adx > 2 || adz > 2) return false;
    if (adx === 2 && adz === 2) return false; // no square corners
    if (adx + adz >= 3 && hash3(x, y, z, 705) < 0.28) return false; // ragged edges
    if (dy === -1 && adx + adz === 2 && hash3(x, y, z, 707) < 0.12) return false;
    return true;
  }
  if (dy === 1) {
    if (adx > 1 || adz > 1) return false;
    if (adx === 1 && adz === 1 && hash3(x, y, z, 706) < 0.5) return false;
    return true;
  }
  if (dy === 2) return adx + adz <= 1 && hash3(x, y, z, 723) > 0.25;
  return false;
}

// 148 structures: one candidate per 72x72 cell (hut / ruin / well),
// deterministic from seed, flat dry land only, clear of spawn.
// structureBlock returns -1 for "no structure here", else the block
// id (0 = cleared interior). genBlock and buildChunkData both use it.
const STRUCTURE_CELL = 72;
function structureInCell(cx, cz) {
  if (hash2(cx, cz, 901) > 0.62) return null;
  const sx = cx * STRUCTURE_CELL + 12 + Math.floor(hash2(cx, cz, 902) * 44);
  const sz = cz * STRUCTURE_CELL + 12 + Math.floor(hash2(cx, cz, 903) * 44);
  if (Math.hypot(sx, sz) < 36) return null; // keep spawn wilderness
  const baseY = terrainHeight(sx, sz);
  if (baseY < 14 || baseY > 24) return null; // dry, not peaks
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4], [0, -4], [0, 4]])
    if (Math.abs(terrainHeight(sx + dx, sz + dz) - baseY) > 2) return null;
  if (lavaPoolAt(sx, sz, baseY)) return null;
  const kind = ['hut', 'ruin', 'well'][Math.floor(hash2(cx, cz, 904) * 3)];
  return { sx, sz, baseY, kind };
}
function structureNear(x, z, radius = 24) {
  const cx = Math.floor(x / STRUCTURE_CELL), cz = Math.floor(z / STRUCTURE_CELL);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const st = structureInCell(cx + dx, cz + dz);
    if (st && Math.hypot(st.sx - x, st.sz - z) <= radius) return st;
  }
  return null;
}
function structureBlock(x, y, z) {
  const st = structureNear(x, z, 8);
  if (!st) return -1;
  const dx = x - st.sx, dz = z - st.sz, dy = y - st.baseY;
  const adx = Math.abs(dx), adz = Math.abs(dz);
  if (st.kind === 'well') {
    // 691 grounded (probe693: base 1 below surrounding grass, ring
    // and water buried, open slab ring read as a table). Cobble
    // apron ring, terrain cleared above it, full slab roof with a
    // pitched cap, glow hanging over the water.
    if (adx > 3 || adz > 3 || dy < -1 || dy > 4) return -1;
    if (dy === -1) return adx <= 1 && adz <= 1 ? 3 : 10; // 717 dark well bottom (cobble showed through as tiles)
    if (dy === 0) {
      if (adx === 3 || adz === 3)
        return hash3(x, y, z, 921) < 0.3 ? 14 : 10; // apron
      return (adx === 2 || adz === 2) ? 10 : 16; // ring / water
    }
    if (dy === 1 || dy === 2) {
      if (adx === 2 && adz === 2) return 4; // posts
      if (dy === 2 && dx === 0 && dz === 0) return 12; // hanging glow
      return 0; // clear terrain burying the well
    }
    if (dy === 3) return adx <= 2 && adz <= 2 ? 113 : -1; // roof slab
    if (dy === 4 && adx <= 2) // pitched cap: stairs to a ridge
      return dz === 0 ? 115 : adz === 1 ? (dz > 0 ? 110 : 109) : -1;
    return -1;
  }
  if (st.kind === 'ruin') {
    // 691 floor + apron (probe693: interior floor was bare sand,
    // walls rose straight out of unlevelled terrain).
    if (adx > 4 || adz > 4 || dy < -1 || dy > 4) return -1;
    if (dy === -1) return adx <= 3 && adz <= 3 ? 161 : -1;
    if (dy === 0) {
      if (adx === 4 || adz === 4) // broken apron ring
        return hash3(x, y, z, 923) < 0.45 ? 14 : 10;
      if (adx === 3 || adz === 3) return 161; // wall foot
      const fh = hash3(x, y, z, 925); // worn stone floor
      return fh < 0.22 ? 188 : fh < 0.45 ? 189 : 161;
    }
    if (adx === 4 || adz === 4) return dy === 1 ? 0 : -1; // clear apron
    const wall = adx === 3 || adz === 3;
    if (wall && dy <= 3) {
      if (dz === 3 && dx === 0 && dy <= 2) return 0; // doorway gap
      const hsh = hash3(x, y, z, 907);
      if (hsh < 0.18 + dy * 0.14) return 0; // crumbled
      return hsh < 0.45 ? 188 : hsh < 0.62 ? 189 : 161; // mossy/cracked/brick
    }
    if (dx === 0 && dz === 0 && dy === 1) return 12; // glow heart
    if (dx === 2 && dz === -2 && dy === 1) return 100; // chest
    if (dy === 1 && ((dx === -2 && dz === 0) || (dx === 1 && dz === 2) ||
        (dx === -1 && dz === -2))) return 188; // fallen rubble
    if (adx <= 2 && adz <= 2 && dy >= 1) return 0; // cleared interior
    return -1;
  }
  // hut 7x5, door on +z
  // 691 apron + pitched roof (probe693: flat plank ceiling with a
  // floating ridge strip, no step or path at the door, terrain
  // unlevelled against the walls).
  if (adx > 4 || adz > 3 || dy < -2 || dy > 6) return -1;
  if (adx === 4 || adz === 3) { // apron ring outside the walls
    if (dy === -1) return 10; // foundation skirt
    if (dy === 0)
      return dz === 3 && adx <= 1 ? 242 // door path
        : hash3(x, y, z, 927) < 0.4 ? 14 : 10;
    if (dy === 1) return 0; // clear terrain against the walls
    if (dy === 2 && dz === 3 && adx <= 1) return 0; // door headroom
    return -1;
  }
  if (dy === -2 || dy === -1) return (adx === 3 || adz === 2) ? 10 : -1;
  if (dy === 0) return 5; // plank floor
  if (dy >= 1 && dy <= 3) {
    const wall = adx === 3 || adz === 2;
    if (!wall) {
      if (dy === 1 && dx === -2 && dz === -1) return 99;  // bed
      if (dy === 1 && dx === 2 && dz === -1) return 36;   // furnace
      if (dy === 1 && dx === 2 && dz === 1) return 100;   // chest
      if (dy === 1 && dx === -2 && dz === 1) return 15;   // crafting table
      if (dy === 2 && dx === 0 && dz === -1) return 38;   // torch
      if (dy === 3 && dz === 0) return 5; // 691 beam; 717 planks (log underside was end-rings)
      return 0;
    }
    if (dz === 2 && dx === 0 && dy <= 2) return 101; // 567 door: both halves same id (101 thin-z; was 101 bottom / 103 top = perpendicular halves, crossed planks)
    if (dy === 2 && ((adz === 2 && adx === 2) || (adx === 3 && dz === 0)))
      return 8; // glass windows
    return (adx === 3 && adz === 2) ? 4 : 5; // log corners, plank walls
  }
  if (dy === 4) // eave stairs over a plank ceiling
    return adz === 2 ? (dz > 0 ? 110 : 109) : 5;
  if (dy === 5) // upper slope + gable infill at the ends
    return adz === 1 ? (dz > 0 ? 110 : 109)
      : dz === 0 && adx === 3 ? 5 : -1;
  if (dy === 6) return dz === 0 ? 115 : -1; // ridge
  return -1;
}

// 543 sugar cane grows 2-3 tall (Minecraft); single neon stick read
// as a green line on sand (Azure 15:05). All three gen paths agree.
const caneHeight = (x, z) => 2 + (hash2(x, z, 49) < 0.45 ? 1 : 0);

// Pure procedural block (no edits overlay). Deterministic from SEED.
function genBlock(x, y, z) {
  if (y < 0) return 11;
  if (y >= WORLD_HEIGHT) return 0;
  if (y === 0) return 11; // bedrock floor
  const sb = structureBlock(x, y, z);
  if (sb >= 0) return sb; // 148 structures override terrain/trees
  const h = terrainHeight(x, z);
  if (y < h) return undergroundBlock(x, y, z, h, surfaceBlock(x, z, h));
  if (y === h) {
    const surf = surfaceBlock(x, z, h);
    return caveMouth(x, z, h, surf) ? 0 : surf; // 686 mouth
  }
  // Sugar cane on shores (Minecraft): sparse stalks on sand/grass at
  // water level, deterministic so both gen paths agree. 543 cane
  // before water: at h=11 the stalk base sits at sea level and
  // genBlock used to return water there while buildChunkData wrote
  // cane — the two paths disagreed on every such column.
  if (y > h && y <= h + caneHeight(x, z) && h >= 11 && h <= 13 &&
      [1, 7].includes(surfaceBlock(x, z, h)) &&
      hash3(x, h + 1, z, 48) < 0.03 && !isTreeAt(x, z)) return 152;
  if (y <= SEA_LEVEL) return 16; // 148 real sea/lake/river water
  const fall = waterfallFall(x, z); // 689 fall column
  if (fall && y <= fall.top) return 16;
  // Above ground: this column's trunk, then neighbours' leaves.
  if (isTreeAt(x, z) && y <= h + trunkHeight(x, z)) return 4;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if ((dx || dz) && isTreeAt(x + dx, z + dz) && leafAt(x + dx, z + dz, x, y, z)) return 6;
    }
  }
  return 0;
}

// ---- face table ------------------------------------------------------------
// Corner order + index pattern follow the standard voxel-geometry table;
// shade is the baked per-face brightness (top brightest).
const FACES = [
  { dir: [-1, 0, 0], shade: 0.82, kind: 'side',   corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]] },
  { dir: [ 1, 0, 0], shade: 0.82, kind: 'side',   corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]] },
  { dir: [0, -1, 0], shade: 0.50, kind: 'bottom', corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]] },
  { dir: [0,  1, 0], shade: 1.00, kind: 'top',    corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]] },
  { dir: [0, 0, -1], shade: 0.70, kind: 'side',   corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, 0,  1], shade: 0.70, kind: 'side',   corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] },
];
function tileUV(tile, u, v) {
  const col = tile % 4, row = Math.floor(tile / 4);
  const inset = 0.5 / 64; // half-texel inset against atlas bleeding
  const uu = inset + u * (1 - 2 * inset);
  const vv = inset + v * (1 - 2 * inset);
  return [(col + uu) / 4, 1 - (row + 1 - vv) / 5];
}
const key3 = (x, y, z) => x + ',' + y + ',' + z;
const chunkKey = (cx, cz) => cx + ',' + cz;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ============================================================================
export function createWorld(opts = {}) {
  const scene = opts.scene || null;
  let renderDistance = Math.max(1, opts.renderDistance ?? DEFAULT_RENDER_DISTANCE); // 129 crowd mode adjusts live
  const fancyLeaves = opts.fancyLeaves !== false;
  const supabase = opts.supabase || null;
  // 648 guest world read + 655 guest world write: direct anon
  // PostgREST, independent of the supabase-js CDN script, any
  // stored/expired auth session in localStorage, and Realtime join
  // state. Guests load shared edits (RLS select is public) and
  // persist their own world edits (anon insert/update policies +
  // grants in supabase/schema.sql, updated_by null). Guest player
  // data never rides this route: no player_state writes for guests.
  const dbRest = (opts.dbRest && opts.dbRest.url && opts.dbRest.key)
    ? opts.dbRest : null;
  const canReadDb = () => Boolean(dbRest || supabase);
  const lights = opts.lights || { sun: opts.sun, hemi: opts.hemi };
  let disposed = false;
  let timeOffset = null; // setTimeOfDay override (seconds), null = epoch

  // ---- edits overlay -------------------------------------------------------
  const edits = new Map();        // "x,y,z" -> blockId
  const groundCache = new Map();  // 157 "x,z" -> groundHeight (edit-invalidated)
  const editsByChunk = new Map(); // "cx,cz" -> Map("x,y,z" -> blockId)
  const editsByColumn = new Map(); // "x,z" -> Map(y -> blockId): map sampling
  // (0.0.0.114 audit) topBlockAt used to scan every edit in the chunk
  // with string splits per sampled column — a built-up chunk made
  // holding a map hitch every resample. setOverlay is the single
  // choke point for all edit entry paths, so the index lives there.
  const listeners = new Set();
  const pendingDb = new Map();    // "x,y,z" -> {x,y,z,b} awaiting upsert
  // Resync guards (0.0.0.80): editAt stamps every local/remote edit so
  // a region fetch whose DB snapshot predates the edit can't overwrite
  // it (pendingDb alone evaporated on flush / remote receipt).
  // dirtyDb holds edits whose upsert ultimately failed: local-only,
  // a resync must never overwrite them either.
  const editAt = new Map();       // "x,y,z" -> epoch ms of last edit here
  const dirtyDb = new Set();      // "x,y,z" local edits not in the DB
  // Unpersisted-origin cells: a winning edit whose sender did not
  // persist it (legacy pre-655 guest, offline/no-config client, or
  // an unverified join snapshot) is local-only on receivers — never
  // queued to the DB by a receiver, and the region-fetch repair
  // path must not write it either. A later persisted edit (guest
  // or account) of the same cell clears the mark. 655: guest
  // senders persist their own edits, so their cells are unmarked.
  const localOnlyEdits = new Set();
  // Per-cell edit revisions (0.0.0.111 audit P0): concurrent edits to
  // the same cell used to swap and stay diverged (each client applied
  // the other's broadcast unconditionally), and a stale remote edit
  // deleted the pending DB write of a newer local edit. Every real
  // edit now carries (rev, actor); the lexicographic winner applies,
  // the loser is dropped whole — no overlay change, no pendingDb
  // delete, no reconciliation fire. Fluid-derived edits are exempt:
  // they are derived identically on every client.
  const editRev = new Map();      // "x,y,z" -> [rev, actorId]
  const actorId = () => {
    try { return String(opts.actorId?.() || username() || 'local'); }
    catch { return 'local'; }
  };
  // 655 writer mode: 'account' (supabase-js, authenticated RLS),
  // 'guest' (direct anon REST, updated_by null), or false (no
  // multiplayer config: edits stay in the local overlay only).
  const dbMode = () => {
    try {
      const v = opts.dbPersisted ? opts.dbPersisted() : true;
      return v === true ? 'account' : (v || false);
    } catch { return 'account'; }
  };
  const dbPersisted = () => Boolean(dbMode());
  // A peer clock far ahead must not win forever: clamp incoming revs
  // to 60s of slack (chest-rev precedent, wider so the next local
  // edit's rev+1 still beats a slightly-fast peer).
  const clampRev = (rev) => Math.min(rev, Date.now() + 60000);
  const revBeats = (rev, actor, stored) =>
    !stored || rev > stored[0] || (rev === stored[0] && actor > stored[1]);
  function stampRev(x, y, z, rev, actor) {
    editRev.set(key3(x, y, z), [rev, actor]);
    if (editRev.size > 32768) { // bound memory; oldest revs go first
      let n = 16384;
      for (const k of editRev.keys()) { editRev.delete(k); if (--n <= 0) break; }
    }
  }
  // Next local rev for a cell: wall clock, but always past the stored
  // rev so a same-millisecond or clamped-fast-peer edit still orders.
  function nextRev(x, y, z) {
    const stored = editRev.get(key3(x, y, z));
    return Math.max(Date.now(), (stored ? stored[0] : 0) + 1);
  }
  function stampEdit(x, y, z) {
    editAt.set(key3(x, y, z), Date.now());
    if (editAt.size > 32768) { // bound memory; oldest stamps go first
      let n = 16384;
      for (const k of editAt.keys()) { editAt.delete(k); if (--n <= 0) break; }
    }
  }
  let flushTimer = null, lsTimer = null;

  function setOverlay(x, y, z, b) {
    const k = key3(x, y, z);
    edits.set(k, b);
    groundCache.delete(x + ',' + z); // 157 column top may have moved
    const ck = chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    let m = editsByChunk.get(ck);
    if (!m) { m = new Map(); editsByChunk.set(ck, m); }
    m.set(k, b);
    const colKey = x + ',' + z;
    let col = editsByColumn.get(colKey);
    if (!col) { col = new Map(); editsByColumn.set(colKey, col); }
    col.set(y, b);
  }
  function saveLocalNow() {
    if (typeof window !== 'undefined' && window.__voxImporting) return;
    try {
      const obj = {};
      for (const [k, b] of edits) if (b !== 17 && b !== 21) obj[k] = b; // flowing fluid is derived, never saved
      localStorage.setItem(LS_KEY, JSON.stringify(obj));
      // Unpersisted-origin marks persist too, so a receiver still
      // won't DB-repair an unverified edit after a reload.
      localStorage.setItem('voxemere-local-only-edits-v1',
        JSON.stringify([...localOnlyEdits]));
    } catch (e) { // quota / unavailable: warn once, don't lose edits silently (audit)
      if (!saveLocalSoon.warned) { saveLocalSoon.warned = true;
        try { opts.onStorageFull?.(); } catch {} }
    }
  }
  function saveLocalSoon() {
    if (lsTimer) return;
    lsTimer = setTimeout(() => { lsTimer = null; saveLocalNow(); }, 500);
  }
  // 161 sync/persistence: the 500ms debounce (and 1.5s DB flush)
  // lost the last edits when the tab/app closed immediately after
  // placing — probe: place, reload at once, block gone. Flush
  // local edits synchronously on hide/pagehide and kick the DB
  // flush so account edits at least start their upsert.
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const flushOnHide = () => { saveLocalNow(); flushDb(); };
    window.addEventListener('pagehide', flushOnHide);
    window.addEventListener('beforeunload', flushOnHide);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flushOnHide(); });
  }
  function loadLocal() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      const obj = JSON.parse(raw);
      for (const k in obj) {
        const [x, y, z] = k.split(',').map(Number);
        const b = obj[k] | 0;
        if (isWorldId(b) && [x, y, z].every(Number.isFinite) &&
            Math.abs(x) <= 100000 && Math.abs(z) <= 100000 &&
            y >= 0 && y < WORLD_HEIGHT) setOverlay(x, y, z, b); // 161 bounded
      }
      const marks = JSON.parse(localStorage.getItem('voxemere-local-only-edits-v1') || '[]');
      if (Array.isArray(marks)) for (const k of marks)
        if (typeof k === 'string' && /^-?\d+,-?\d+,-?\d+$/.test(k)) localOnlyEdits.add(k);
    } catch (e) { console.info('[VoxWorld] local edits unavailable:', e && e.message); }
  }
  loadLocal();

  // ---- chunks --------------------------------------------------------------
  const chunks = new Map(); // "cx,cz" -> {cx, cz, data:Uint8Array, mesh, dirty}
  const gateDir = new THREE.Vector3(0, 0, -1); // 560 reused, no alloc
  let gateAt = 0, culledChunks = 0;
  const nowMsGate = () => { const t = performance.now();
    if (t - gateAt < 200) return false; gateAt = t; return true; };
  const buildQueue = [];    // chunk keys, nearest first
  const queued = new Set();
  let lastPlayerChunk = null;
  let meshMsEma = 0, streamDeferred = 0; // 130 streaming diagnostics
  let meshJob = null, meshSlices = 0, meshSliceMaxMs = 0; // 131 sliced meshing
  let buildJob = null, buildSlices = 0, buildSliceMaxMs = 0; // 167 sliced data build
  let buildStarve723 = 0; // 723 frames build queue waited behind remeshing

  // 167: generator form — chunk-data generation (256 columns of
  // terrain/underground/trees/structures) ran unsliced in one
  // frame and was the streaming spike meshing slices could not
  // prevent. Yields between column bands; the edit overlay is
  // applied in the final slice, so edits landing mid-build win.
  function* buildChunkDataGen(cx, cz) {
    const data = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT);
    let maxY = 0;
    const idx = (lx, y, lz) => (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      if (lx && lx % 4 === 0) yield; // 167 slice per 4 column bands
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        const x = x0 + lx, z = z0 + lz;
        const h = terrainHeight(x, z);
        const surf = surfaceBlock(x, z, h);
        data[idx(lx, 0, lz)] = 11;
        for (let y = 1; y < h; y++)
          data[idx(lx, y, lz)] = undergroundBlock(x, y, z, h, surf);
        data[idx(lx, h, lz)] = caveMouth(x, z, h, surf) ? 0 : surf; // 686
        for (let y = h + 1; y <= SEA_LEVEL; y++)
          data[idx(lx, y, lz)] = 16; // 148 sea/lake/river water
        if (h < SEA_LEVEL && SEA_LEVEL > maxY) maxY = SEA_LEVEL; // 687 water top
        if (h >= 11 && h <= 13 && (surf === 1 || surf === 7) &&
            hash3(x, h + 1, z, 48) < 0.03 && !isTreeAt(x, z))
          for (let cy = h + 1; cy <= h + caneHeight(x, z) && cy < WORLD_HEIGHT; cy++)
            data[idx(lx, cy, lz)] = 152; // 543 cane stack (genBlock agrees)
        const fall = waterfallFall(x, z); // 689 fall column
        if (fall) {
          for (let y = h + 1; y <= fall.top && y < WORLD_HEIGHT; y++)
            data[idx(lx, y, lz)] = 16;
          if (fall.top > maxY) maxY = fall.top;
        }
        if (h > maxY) maxY = h;
      }
    }
    yield; // 167 slice before trees
    // Trees whose canopy/trunk may reach into this chunk.
    for (let tx = x0 - 2; tx < x0 + CHUNK_SIZE + 2; tx++) {
      if ((tx - x0) % 6 === 0 && tx > x0 - 2) yield; // 167
      for (let tz = z0 - 2; tz < z0 + CHUNK_SIZE + 2; tz++) {
        if (!isTreeAt(tx, tz)) continue;
        const th = terrainHeight(tx, tz), top = th + trunkHeight(tx, tz);
        for (let y = top - 3; y <= top + 2; y++) {
          for (let x = tx - 2; x <= tx + 2; x++) {
            for (let z = tz - 2; z <= tz + 2; z++) {
              const lx = x - x0, lz = z - z0;
              if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) continue;
              if (y < WORLD_HEIGHT && data[idx(lx, y, lz)] === 0 && leafAt(tx, tz, x, y, z)) {
                data[idx(lx, y, lz)] = 6;
                if (y > maxY) maxY = y;
              }
            }
          }
        }
        const lx = tx - x0, lz = tz - z0;
        if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
          for (let y = th + 1; y <= top && y < WORLD_HEIGHT; y++) data[idx(lx, y, lz)] = 4;
        }
      }
    }
    yield; // 167 slice before structures
    // 148 structures stamped over terrain/trees (edits still win).
    {
      const seen = new Set();
      for (let gx = x0 - 8; gx < x0 + CHUNK_SIZE + 8; gx += 8)
        for (let gz = z0 - 8; gz < z0 + CHUNK_SIZE + 8; gz += 8) {
          const st = structureNear(gx, gz, 12);
          if (!st || seen.has(st.sx + ',' + st.sz)) continue;
          seen.add(st.sx + ',' + st.sz);
          for (let x = st.sx - 4; x <= st.sx + 4; x++)
            for (let z = st.sz - 4; z <= st.sz + 4; z++) {
              const lx = x - x0, lz = z - z0;
              if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) continue;
              for (let y = st.baseY - 2; y <= st.baseY + 6; y++) { // 691 ridge
                if (y < 1 || y >= WORLD_HEIGHT) continue;
                const sb = structureBlock(x, y, z);
                if (sb >= 0) { data[idx(lx, y, lz)] = sb;
                  if (sb && y > maxY) maxY = y; }
              }
            }
        }
    }
    // Player edits overlay wins over generation.
    const m = editsByChunk.get(chunkKey(cx, cz));
    if (m) {
      for (const [k, b] of m) {
        const [x, y, z] = k.split(',').map(Number);
        data[idx(x - x0, y, z - z0)] = b;
        if (b && y > maxY) maxY = y;
      }
    }
    return { data, maxY };
  }

  // Block lookup that also works for unloaded chunks (procedural + overlay).
  let _gbCx = 1e9, _gbCz = 1e9, _gbChunk = null; // 138 locality cache
  function getBlock(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y < 0) return 11;
    if (y >= WORLD_HEIGHT) return 0;
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    let c;
    if (cx === _gbCx && cz === _gbCz) c = _gbChunk;
    else { c = chunks.get(chunkKey(cx, cz)) || null;
      _gbCx = cx; _gbCz = cz; _gbChunk = c; }
    if (c) return c.data[(y * CHUNK_SIZE + (z - cz * CHUNK_SIZE)) * CHUNK_SIZE + (x - cx * CHUNK_SIZE)];
    const e = edits.get(key3(x, y, z));
    if (e !== undefined) return e;
    return genBlock(x, y, z);
  }
  const isSolid = (x, y, z) => !!(BLOCKS[getBlock(x, y, z)] || BLOCKS[0]).solid;
  // Top block of a column for map sampling (0.0.0.113): loaded
  // chunks scan their data array directly (no key strings); far
  // columns use the procedural surface/tree top plus any overlay
  // edits already known. Leaves of neighbouring trees are skipped
  // at distance — map colours there are approximate, documented.
  function topBlockAt(x, z) {
    x = Math.floor(x); z = Math.floor(z);
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const c = chunks.get(chunkKey(cx, cz));
    if (c) {
      const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
      for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
        const b = c.data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
        if (b) return { id: b, y };
      }
      return { id: 0, y: -1 };
    }
    const h = terrainHeight(x, z);
    let gen = { id: surfaceBlock(x, z, h), y: h };
    const fallTop = waterfallFall(x, z); // 689
    if (fallTop) gen = { id: 16, y: fallTop.top };
    if (isTreeAt(x, z)) {
      // Own canopy top (0.0.0.114 audit): distant trees sampled brown
      // log while loaded ones sampled green leaf — check the leaf
      // cap above the trunk (pine spike reaches dy=2).
      const top = h + trunkHeight(x, z);
      gen = { id: 4, y: top };
      for (const dy of [2, 1]) if (leafAt(x, z, x, top + dy, z)) {
        gen = { id: 6, y: top + dy }; break;
      }
    }
    else if (h >= 11 && h <= 13 && [1, 7].includes(gen.id) &&
             hash3(x, h + 1, z, 48) < 0.03) gen = { id: 152, y: h + caneHeight(x, z) };
    let best = gen, removedTop = false;
    const col = editsByColumn.get(x + ',' + z);
    if (col) for (const [ey, b] of col) {
      // >= (0.0.0.114 audit): replacing the surface block at its own
      // height (grass -> planks floor) used to be invisible on a
      // distant map until the chunk loaded.
      if (b && ey >= best.y) best = { id: b, y: ey };
      if (!b && ey === gen.y) removedTop = true;
    }
    if (removedTop && best === gen) { // rare: exact scan fallback
      for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
        const b = getBlock(x, y, z);
        if (b) return { id: b, y };
      }
      return { id: 0, y: -1 };
    }
    return best;
  }
  // Cells fluid is flowing THROUGH without occupying (0.0.0.99): an open
  // door/gate/trapdoor, ladder or fence keeps its block id (one id per
  // cell, no waterlogging metadata), but you still swim/burn in it.
  const waterThrough = new Set(), lavaThrough = new Set();
  const isWater = (x, y, z) => { const b = getBlock(x, y, z);
    return b === 16 || b === 17 || waterThrough.has(key3(Math.floor(x), Math.floor(y), Math.floor(z))); };
  const isLava = (x, y, z) => { const b = getBlock(x, y, z);
    return b === 20 || b === 21 || lavaThrough.has(key3(Math.floor(x), Math.floor(y), Math.floor(z))); };
  // Water simulation state: sources are persisted/broadcast block 16;
  // flowing block 17 is recomputed locally on every client from sources
  // (never persisted/broadcast, so flow costs no DB/Realtime traffic).
  const waterSources = new Set(), waterFlowing = new Set();
  const lavaSources = new Set(), lavaFlowing = new Set();
  // Fluid levels from the last simulation (0.0.0.102): key -> level
  // (source = max). Currents are derived from the level gradient, so
  // flowing water pushes entities downstream like Minecraft.
  const waterLevels = new Map(), lavaLevels = new Map();
  function flowAt(x, y, z) {
    const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
    for (const [levels, srcId, flowId, through, maxLevel, lava] of [
      [waterLevels, 16, 17, waterThrough, 8, false],
      [lavaLevels, 20, 21, lavaThrough, 4, true]]) {
      const k = key3(cx, cy, cz);
      const my = levels.get(k);
      if (my === undefined) continue;
      let vx = 0, vz = 0;
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nk = key3(cx + dx, cy, cz + dz);
        let nl = levels.get(nk);
        if (nl === undefined) {
          const nb = getBlock(cx + dx, cy, cz + dz);
          // Open air at the stream's edge pulls; a solid bank doesn't.
          nl = (nb === 0 || nb === flowId || through.has(nk)) ? 0 : my; // key, not block id (0.0.0.104)
        }
        vx += (my - nl) * dx; vz += (my - nl) * dz;
      }
      vx /= maxLevel * 0.5; vz /= maxLevel * 0.5;
      const mag = Math.hypot(vx, vz);
      if (mag > 1) { vx /= mag; vz /= mag; }
      // Waterfall: falling (flowing) fluid with fluid above and
      // nothing solid below drags you down. 634: probe634 swim in a
      // still source pool sank to the floor (velY -1.9) because any
      // submerged column counted as a waterfall; source cells in a
      // lake/pool are still water, only the flowing stream falls.
      const above = levels.has(key3(cx, cy + 1, cz));
      const belowB = getBlock(cx, cy - 1, cz);
      const down = above && getBlock(cx, cy, cz) === flowId &&
        !(BLOCKS[belowB]?.solid) ? 1 : 0;
      if (!vx && !vz && !down) return null;
      return { x: vx, z: vz, down, lava, level: my };
    }
    return null;
  }
  const fluidLevel = (x, y, z) =>
    waterLevels.get(key3(Math.floor(x), Math.floor(y), Math.floor(z))) ??
    lavaLevels.get(key3(Math.floor(x), Math.floor(y), Math.floor(z))) ?? 0;
  // Rendered surface height (0..1 of the cell) for a fluid cell, using
  // the same level mapping as the mesher (0.0.0.106). 0 = no fluid.
  function fluidHeight(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    for (const [levels, srcId, flowId, through, maxLevel] of [
      [waterLevels, 16, 17, waterThrough, 8],
      [lavaLevels, 20, 21, lavaThrough, 4]]) {
      const b = getBlock(x, y, z);
      if (b !== srcId && b !== flowId && !through.has(key3(x, y, z))) continue;
      const above = getBlock(x, y + 1, z);
      if (above === srcId || above === flowId || through.has(key3(x, y + 1, z))) return 1;
      const level = levels.get(key3(x, y, z)) ?? maxLevel;
      const t = Math.max(0, Math.min(1, (level - 1) / Math.max(1, maxLevel - 1)));
      return 0.125 + t * 0.75;
    }
    return 0;
  }
  // Fluid ticking (0.0.0.107, Minecraft): water every 5 ticks (0.25s),
  // lava every 30 ticks (1.5s) in the overworld. Separate dirty flags
  // and timers; a sim runs only when something changed or the player
  // moved far enough for new sources to enter the sim radius — the
  // old code recomputed every 0.35s forever, a phone hitch with big
  // pools (audit: 65x65 pool ~25ms/sim).
  let waterTimer = 0, lavaTimer = 0, waterDirty = true, lavaDirty = true;
  let lastWaterSimPos = null, lastLavaSimPos = null;
  let waterSims = 0, lavaSims = 0; // waterStats, for tests/perf checks
  const fluidDirty = () => { waterDirty = true; lavaDirty = true; };
  for (const [k, b] of edits) { if (b === 16) waterSources.add(k); if (b === 20) lavaSources.add(k); }
  // 0.0.0.121 procedural fluid shaders (original; no Mojang pixels):
  // water = flow noise + caustic sparkle + depth-ish tint by world y,
  // lava = slow molten flow, bright cracks, dark crust patches, glow.
  // 635: fluids grade with the sky like terrain does. The shaders
  // were unlit and unfogged, so pools/ocean stayed noon-bright blue
  // at midnight and in thunder, and distant water/lava punched
  // through the horizon fog as a hard saturated sheet while the
  // terrain behind it fogged out. uDay/uGrey + scene fog fix both;
  // lava stays emissive (no day dim), only fog applies to it.
  const fluidUniforms = { uTime: { value: 0 }, uDay: { value: 1 },
    uGrey: { value: 0 }, uFogColor: { value: new THREE.Color(0xbfe6ff) },
    uFogNear: { value: 36 }, uFogFar: { value: 80 } };
  // 708: aFlow = (flow dir x, flow dir z, falling, shore-edge) per
  // vertex from meshWater. probe710: the surface pattern drifted
  // fixed north-west on every cell, so an east-flowing stream (and
  // lava) visibly ran backwards, waterfall faces had the same blob
  // caustics as a still pool, shores were a hard plastic edge with
  // no foam, and the surface from below was the same dark blue as
  // from above (no bright Snell window at noon, invisible at night).
  // 716: aLight = (sky exposure, baked glow) per vertex from
  // meshWater, same depth model as terrain skyF (696). probe718:
  // the fluid shaders graded only by global uDay, so a sealed
  // tunnel pool and a natural aquifer at y3 were noon-bright
  // saturated blue inside near-black caves, and torches/lava lit
  // the walls but never the water surface.
  const fluidVert = `attribute vec4 aFlow; attribute vec2 aLight;
    varying vec3 vW; varying vec3 vN; varying float vDepth; varying vec4 vFlow;
    varying vec2 vLight;
    void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
      vN = normal; vFlow = aFlow; vLight = aLight;
      vec4 mv = viewMatrix * w; vDepth = -mv.z;
      gl_Position = projectionMatrix * mv; }`;
  const fluidFogGLSL = `uniform vec3 uFogColor;
    uniform float uFogNear; uniform float uFogFar; varying float vDepth;
    varying vec2 vLight;
    vec3 applyFluidFog(vec3 col){
      float f = smoothstep(uFogNear, uFogFar, vDepth);
      // 716: fog colour is sky colour — underground it washed
      // distant fluid toward noon blue; scale by sky exposure.
      return mix(col, uFogColor * (0.08 + 0.92 * vLight.x), f); }`;
  const noiseGLSL = `float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }`;
  const waterMaterial = scene ? new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: fluidUniforms, vertexShader: fluidVert,
    fragmentShader: `varying vec3 vW; varying vec3 vN; varying vec4 vFlow;
      uniform float uTime;
      uniform float uDay; uniform float uGrey; ${noiseGLSL} ${fluidFogGLSL}
      // 716 effective daylight at this cell (sky exposure baked in)
      float dayEff() { return uDay * vLight.x; }
      void main(){
        vec2 p = abs(vN.y) > 0.5 ? vW.xz : (abs(vN.x) > 0.5 ? vW.zy : vW.xy);
        float isTop = abs(vN.y) > 0.5 ? 1.0 : 0.0;
        vec2 dir = vFlow.xy;
        float mag = clamp(length(dir), 0.0, 1.0);
        // 708 flowmap: two noise layers scroll downstream along the
        // cell's real flow dir and crossfade on a cycle, so the phase
        // never tears at a bend and still water keeps its old drift.
        float cyc = fract(uTime*0.22), cyc2 = fract(cyc+0.5);
        float w1 = 1.0 - abs(cyc-0.5)*2.0;
        vec2 base = vec2(uTime*0.45, uTime*0.28) * (1.0-mag*0.85);
        float n1 = mix(noise(p*2.6 + base - dir*(cyc2*4.0)),
                       noise(p*2.6 + base - dir*(cyc*4.0)), w1);
        float n2 = mix(noise(p*6.5 - base*1.6 - dir*(cyc2*6.0)),
                       noise(p*6.5 - base*1.6 - dir*(cyc*6.0)), w1);
        // 708 falling face: vertical streaks racing down, not blobs.
        if (isTop < 0.5 && vFlow.z > 0.5) {
          n1 = noise(vec2(p.x*6.0, p.y*1.3 + uTime*2.2));
          n2 = noise(vec2(p.x*13.0, p.y*2.6 + uTime*3.4));
        }
        float caustic = pow(max(0.0, 1.0-abs(n1-n2)*2.3), 3.0);
        float sparkle = step(0.992, hash(floor(p*12.0)+floor(uTime*2.5))); // 527
        // 635 night palette matches the retired sea plane's uDay mix;
        // rain/thunder grey desaturates toward the storm sky.
        vec3 deep = mix(vec3(0.01,0.05,0.16), vec3(0.03,0.20,0.52), dayEff());
        vec3 lite = mix(vec3(0.04,0.10,0.24), vec3(0.10,0.38,0.78), dayEff()); // 568/695 deeper
        vec3 col = mix(deep, lite, 0.25+0.4*n1+0.2*n2)
          + (caustic*vec3(0.10,0.20,0.24) + sparkle*0.22) * dayEff(); // 695 caustics read from below too
        float lum = dot(col, vec3(0.333));
        col = mix(col, vec3(lum)*vec3(0.85,0.95,1.1), uGrey*0.55);
        col *= 1.0 - uGrey*0.22;
        float alpha = isTop > 0.5 ? 0.62 : 0.72; // 568/695
        // 708 shore foam: pale animated lace where the surface meets
        // a bank (or a fall splashes in), graded by hour so midnight
        // shores stay dark. vFlow.w is 1 at bank corners, 0 inside.
        if (isTop > 0.5 && vFlow.w > 0.01) {
          float lace = noise(p*7.0 - uTime*0.35);
          float foam = smoothstep(0.52, 0.92, vFlow.w + (lace-0.5)*0.38);
          vec3 foamCol = mix(vec3(0.10,0.14,0.20), vec3(0.82,0.90,0.94), dayEff())
            * (1.0-uGrey*0.35);
          col = mix(col, foamCol, foam*0.75);
          alpha = mix(alpha, 0.88, foam*0.7);
        }
        // 708 surface from below: the backface of the surface sheet
        // brightens toward the sky (Snell window), day-scaled so a
        // midnight surface stays a dark lid, not a glowing ceiling.
        if (isTop > 0.5 && !gl_FrontFacing) {
          vec3 skyCol = mix(vec3(0.03,0.06,0.13), vec3(0.45,0.68,0.92), dayEff())
            * (1.0-uGrey*0.4);
          col = mix(col, skyCol, 0.48);
          alpha = 0.52;
        }
        // 716 baked torch/lava glow warms the surface (point
        // lights never reached this ShaderMaterial).
        col += vec3(1.0, 0.60, 0.28) * vLight.y * 0.20; // 717 was 0.34: well water washed white under its glow block
        float top = isTop > 0.5 ? 1.0 : 0.82;
        gl_FragColor = vec4(applyFluidFog(col*top), alpha);
      }` }) : null;
  const lavaMaterial = scene ? new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: fluidUniforms, vertexShader: fluidVert,
    fragmentShader: `varying vec3 vW; varying vec3 vN; varying vec4 vFlow;
      uniform float uTime;
      ${noiseGLSL} ${fluidFogGLSL}
      void main(){
        vec2 p = abs(vN.y) > 0.5 ? vW.xz : (abs(vN.x) > 0.5 ? vW.zy : vW.xy);
        float isTop = abs(vN.y) > 0.5 ? 1.0 : 0.0;
        vec2 dir = vFlow.xy;
        float mag = clamp(length(dir), 0.0, 1.0);
        // 708 lava creeps downstream along its real flow dir (was a
        // fixed drift, so east lava ran backwards like the water).
        float cyc = fract(uTime*0.06), cyc2 = fract(cyc+0.5);
        float w1 = 1.0 - abs(cyc-0.5)*2.0;
        vec2 base = vec2(uTime*0.07, uTime*0.045) * (1.0-mag*0.85);
        float n1 = mix(noise(p*1.3 + base - dir*(cyc2*3.0)),
                       noise(p*1.3 + base - dir*(cyc*3.0)), w1);
        float n2 = mix(noise(p*3.4 - base*2.0 - dir*(cyc2*4.0)),
                       noise(p*3.4 - base*2.0 - dir*(cyc*4.0)), w1);
        // 708 falling lava: slow vertical streaks, not pool blobs.
        if (isTop < 0.5 && vFlow.z > 0.5) {
          n1 = noise(vec2(p.x*5.0, p.y*1.1 + uTime*0.55));
          n2 = noise(vec2(p.x*10.0, p.y*2.2 + uTime*0.8));
        }
        float crack = pow(max(0.0, 1.0-abs(n1-0.5)*3.2), 2.0);
        float crust = smoothstep(0.62, 0.78, noise(p*2.2 + 7.0 - base));
        vec3 molten = mix(vec3(0.58,0.13,0.0), vec3(0.88,0.38,0.04), n2);
        vec3 col = molten + crack*vec3(1.0,0.72,0.24)*0.85; // 162 toned-down glow
        col = mix(col, vec3(0.24,0.10,0.06), crust*0.7); // 527 crust reads molten, not black blob
        // 708 cooled crust rim where lava meets stone/obsidian.
        if (isTop > 0.5 && vFlow.w > 0.01)
          col = mix(col, vec3(0.16,0.07,0.04),
            smoothstep(0.52, 0.92, vFlow.w)*0.65);
        float pulse = 0.92 + 0.08*sin(uTime*1.7 + n1*9.0);
        // 635 emissive at night like Minecraft; fog only, no day dim.
        gl_FragColor = vec4(applyFluidFog(col*pulse), 0.94);
      }` }) : null;

  // ---- material / atlas ----------------------------------------------------
  let material = null, atlasTexture = null;
  if (scene) {
    // Procedural checker fallback so the world renders even if atlas.png 404s.
    const fb = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i++) {
      const on = ((i % 16) >> 3) ^ ((i >> 4) >> 3);
      fb.set(on ? [200, 60, 200, 255] : [60, 60, 60, 255], i * 4);
    }
    atlasTexture = new THREE.DataTexture(fb, 16, 16);
    atlasTexture.needsUpdate = true;
    material = new THREE.MeshLambertMaterial({ map: atlasTexture, vertexColors: true, alphaTest: 0.5 }); // leaf cutout holes in custom packs
    setAtlasUrl(opts.atlasUrl || new URL('../assets/atlas.png', import.meta.url).href);
  }
  // Swap the texture atlas at runtime (e.g. a user-supplied local texture
  // pack composed by the shell). Never uploads anything; url may be a
  // data: URL. Returns false when there is no scene/material yet.
  function setAtlasUrl(url) {
    if (!scene || !material || !url) return false;
    try {
      new THREE.TextureLoader().load(url, (tex) => {
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestMipmapLinearFilter;
        if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
        try {
          const max = opts.renderer?.capabilities?.getMaxAnisotropy?.() || 1;
          tex.anisotropy = Math.min(4, max);
        } catch (e) { /* anisotropy is a nicety */ }
        if (disposed) { tex.dispose(); return; }
        material.map = tex;
        material.needsUpdate = true;
        atlasTexture.dispose();
        atlasTexture = tex;
      }, undefined, () => console.info('[VoxWorld] atlas failed to load, using fallback texture:', url));
    } catch (e) { console.info('[VoxWorld] atlas loader unavailable:', e && e.message); return false; }
    return true;
  }

  function* meshChunk(chunk) { // 131: generator — scheduler slices it
    if (!scene) { chunk.dirty = false; return; }
    const { cx, cz, data } = chunk;
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    // Reused typed scratch buffers (grown as needed): no per-rebuild array
    // churn / GC hitches on edit. Geometry gets sliced copies.
    let cap = meshChunk.cap || (meshChunk.cap = 16384);
    let positions = meshChunk.pos, normals = meshChunk.nor, uvs = meshChunk.uv,
        colours = meshChunk.col, indices = meshChunk.idx;
    if (!positions) {
      positions = meshChunk.pos = new Float32Array(cap * 3);
      normals = meshChunk.nor = new Float32Array(cap * 3);
      colours = meshChunk.col = new Float32Array(cap * 3);
      uvs = meshChunk.uv = new Float32Array(cap * 2);
      indices = meshChunk.idx = new Uint32Array(cap * 6);
    }
    let vCount = 0, iCount = 0;
    const grow = () => {
      cap *= 2; meshChunk.cap = cap;
      const cp = (old, n) => { const a = new old.constructor(cap * n); a.set(old); return a; };
      positions = meshChunk.pos = cp(positions, 3);
      normals = meshChunk.nor = cp(normals, 3);
      colours = meshChunk.col = cp(colours, 3);
      uvs = meshChunk.uv = cp(uvs, 2);
      indices = meshChunk.idx = cp(indices, 6);
    };
    const local = (lx, y, lz) => {
      if (y < 0) return 11;
      if (y >= WORLD_HEIGHT) return 0;
      if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
        return data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
      }
      return getBlock(x0 + lx, y, z0 + lz); // border: neighbour chunk / procedural
    };
    const STRIDE_Y = CHUNK_SIZE * CHUNK_SIZE;
    // Sky exposure: highest solid block per column (incl. border columns).
    // Faces far below their column top (caves, under canopy/platforms)
    // darken; exposed terrace risers and beaches stay full-bright. This
    // replaces the old absolute-y depth gradient that darkened lowlands.
    const glowPts = []; // [x,y,z,strength,r,g,b] 138 lava/ender too
    const glowY = Math.min(chunk.maxY ?? 0, WORLD_HEIGHT - 1);
    for (let y = 0; y <= glowY; y++)
      for (let lz = 0; lz < CHUNK_SIZE; lz++) for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const gb = data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
        if ((gb === 12 || gb === 38 || gb === 212) && glowPts.length < 96) // glow + torch + lit lamp
          glowPts.push([lx + 0.5, y + 0.5, lz + 0.5, 1, 1, 0.72, 0.38]);
      }
    for (let y = 0; y <= glowY && glowPts.length < 160; y++)
      for (let lz = 0; lz < CHUNK_SIZE; lz++) for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const gb = data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
        if (gb === 20 || gb === 21) // lava: stronger, redder
          glowPts.push([lx + 0.5, y + 0.5, lz + 0.5, 1.25, 1, 0.45, 0.16]);
        else if (gb === 198) // ender chest: dim purple
          glowPts.push([lx + 0.5, y + 0.5, lz + 0.5, 0.55, 0.62, 0.3, 1]);
        if (glowPts.length >= 160) break;
      }
    // 696: glow from neighbouring chunks lights this chunk's border
    // faces too (probe696 border corridor: torch at lx15 left the
    // floor across the border with no warm pool at all — glowPts
    // only ever scanned the chunk's own data). Band scan of loaded
    // neighbours only, own points first so caps keep local priority.
    for (let dcx = -1; dcx <= 1 && glowPts.length < 224; dcx++)
    for (let dcz = -1; dcz <= 1 && glowPts.length < 224; dcz++) {
      if (!dcx && !dcz) continue;
      const nc = chunks.get(chunkKey(cx + dcx, cz + dcz));
      if (!nc) continue;
      const lx0 = dcx < 0 ? CHUNK_SIZE - 9 : 0, lx1 = dcx > 0 ? 8 : CHUNK_SIZE - 1;
      const lz0 = dcz < 0 ? CHUNK_SIZE - 9 : 0, lz1 = dcz > 0 ? 8 : CHUNK_SIZE - 1;
      const ny = Math.min(nc.maxY ?? 0, WORLD_HEIGHT - 1);
      for (let y = 0; y <= ny && glowPts.length < 224; y++)
        for (let lz = lz0; lz <= lz1; lz++) for (let lx = lx0; lx <= lx1; lx++) {
          const gb = nc.data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
          const px = dcx * CHUNK_SIZE + lx + 0.5, pz = dcz * CHUNK_SIZE + lz + 0.5;
          if (gb === 12 || gb === 38 || gb === 212)
            glowPts.push([px, y + 0.5, pz, 1, 1, 0.72, 0.38]);
          else if (gb === 20 || gb === 21)
            glowPts.push([px, y + 0.5, pz, 1.25, 1, 0.45, 0.16]);
          else if (gb === 198)
            glowPts.push([px, y + 0.5, pz, 0.55, 0.62, 0.3, 1]);
          if (glowPts.length >= 224) break;
        }
    }
    // 130: bucket glow points into 8-block cells. The old per-face
    // loop over up to 96 torches/glow blocks made a torch-lit
    // village chunk remesh cost faces x 96 — the streaming spike
    // when crossing into the built-up spawn area. Query touches
    // only the 27 neighbouring buckets; result identical.
    const glowGrid = new Map();
    for (const gp of glowPts) {
      const k = Math.floor(gp[0] / 8) + ',' + Math.floor(gp[1] / 8) + ',' + Math.floor(gp[2] / 8);
      const arr = glowGrid.get(k); if (arr) arr.push(gp); else glowGrid.set(k, [gp]);
    }
    // 130: per-column noise cache — grass/leaves faces recomputed
    // the same fbm patch value for every face of a column.
    const colNoise = new Map();
    const colDry = new Map(); // 690 dryness tint, per column
    const farmWetCache = new Map(); // 710 farmland hydration, per cell
    const dryOf = (wx, wz) => {
      const k = wx + ',' + wz;
      let v = colDry.get(k);
      if (v === undefined) { v = dryAt(wx, wz); colDry.set(k, v); }
      return v;
    };
    const patchAt = (wx, wz, salt, scale, ox, oz) => {
      const k = salt + ':' + wx + ',' + wz;
      let v = colNoise.get(k);
      if (v === undefined) { v = fbm(wx * scale + ox, wz * scale + oz, 2, salt); colNoise.set(k, v); }
      return v;
    };
    yield; // 723 split setup slice: glow scan done, colTop next
    const colTop = new Int16Array((CHUNK_SIZE + 2) * (CHUNK_SIZE + 2));
    for (let lz = -1; lz <= CHUNK_SIZE; lz++) for (let lx = -1; lx <= CHUNK_SIZE; lx++) {
      let top = -1;
      if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
        // 130: interior scan straight from data, capped at maxY.
        for (let y = Math.min(chunk.maxY ?? 0, WORLD_HEIGHT - 1); y >= 0; y--) {
          const n = data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
          if (n && BLOCKS[n].opaque) { top = y; break; }
        }
      } else {
        for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
          const n = local(lx, y, lz);
          if (n && BLOCKS[n].opaque) { top = y; break; }
        }
      }
      colTop[(lz + 1) * (CHUNK_SIZE + 2) + (lx + 1)] = top;
    }
    const yTop = Math.min(chunk.maxY ?? WORLD_HEIGHT - 1, WORLD_HEIGHT - 1);
    yield; // 131 slice: glow/colTop setup done
    // 724 perf follow-up (probe726 census + probe726b synth/walls):
    // every special mesher branch (decor crops/cane, stations,
    // redstone, glass, door/fence/torch, shape stairs/slabs) emitted
    // every sub-box face unconditionally -- a buried bookshelf cost
    // its full exposed triangles, a 3-thick bookshelf wall ~485
    // tris/block, glass wall ~163, lamp wall ~170, and every station
    // sitting on a floor or against a wall emitted its hidden
    // boundary faces. Natural chunks carry no buried specials
    // (census: 0 at spawn/forest/ocean/desert/hut), so this is
    // player-build waste, culled exactly like generic faces: a
    // sub-box face on the cell boundary facing an opaque neighbour
    // is invisible and skipped, a sub-box entirely in the boundary
    // slab facing one (book spines, furnace mouth, glass streaks)
    // is skipped whole, and a fully buried special emits nothing.
    // Inset faces keep emitting (the gap slot beside a chest is
    // visible), exposed faces keep every detail box.
    let hide724 = null; // hidden dir strings for the current special cell
    const isSpecial724 = (b) => (b >= 95 && b <= 97) ||
      (b >= 136 && b <= 141) || b === 200 || b === 152 || b === 208 ||
      b === 8 || b === 155 || b === 156 || b === 36 || b === 99 ||
      b === 100 || b === 197 || b === 198 || b === 211 || b === 212 ||
      b === 207 || b === 147 || (b >= 216 && b <= 232) || b === 209 ||
      b === 210 || b === 213 || b === 214 || b === 215 || b === 157 ||
      b === 159 || b === 234 || !!BLOCKS[b].shape ||
      (b >= 105 && b <= 108) || (b >= 101 && b <= 104) ||
      (b >= 77 && b <= 79) || b === 76 || b === 38;
    const faceHidden724 = (face, x0, y0, z0, x1, y1, z1) => {
      if (!hide724 || !hide724.has(face.dir.join(','))) return false;
      const d = face.dir;
      if (d[0]) return d[0] > 0 ? x1 >= 0.98 : x0 <= 0.02;
      if (d[1]) return d[1] > 0 ? y1 >= 0.98 : y0 <= 0.02;
      return d[2] > 0 ? z1 >= 0.98 : z0 <= 0.02;
    };
    const boxBuried724 = (x0, y0, z0, x1, y1, z1) => !!hide724 && (
      (hide724.has('-1,0,0') && x1 <= 0.02) ||
      (hide724.has('1,0,0') && x0 >= 0.98) ||
      (hide724.has('0,-1,0') && y1 <= 0.02) ||
      (hide724.has('0,1,0') && y0 >= 0.98) ||
      (hide724.has('0,0,-1') && z1 <= 0.02) ||
      (hide724.has('0,0,1') && z0 >= 0.98));
    for (let y = 0; y <= yTop; y++) {
      if (y > 0) yield; // 723 slice per y-row (167 per 2: slice max still 31-62ms headless)
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const idx = (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
          const b = data[idx];
          if (!b || BLOCKS[b].item || BLOCKS[b].liquid) continue; // items/fluids never cube-meshed (0.0.0.50: was b>=16, which made coal ore/furnace invisible)
          hide724 = null; // 724: hidden dirs for special branches
          if (isSpecial724(b)) {
            hide724 = new Set();
            for (const face of FACES) {
              const n724 = local(lx + face.dir[0], y + face.dir[1],
                lz + face.dir[2]);
              if (n724 && BLOCKS[n724].opaque &&
                  !(fancyLeaves && n724 === 6))
                hide724.add(face.dir.join(','));
            }
            if (hide724.size === 6) continue; // fully buried: no tris
            if (!hide724.size) hide724 = null;
          }
          if ((b >= 95 && b <= 97) || (b >= 136 && b <= 141)) { // crops: crossed stalks (wheat/carrot/potato)
            const cropBase = b <= 97 ? 95 : b <= 138 ? 136 : 139;
            const stage = b - cropBase; // 0 young, 1 growing, 2 mature
            const hgt = (cropBase === 95 ? [0.34, 0.62, 0.92] : cropBase === 136 ? [0.28, 0.46, 0.64] : [0.30, 0.55, 0.80])[stage];
            const wid = [0.14, 0.18, 0.21][stage];
            // 710: probe712 mature carrot field was indistinguishable
            // from wheat (same warm tile, whole stalk orange) and
            // mature wheat was pale-cream fins by day, glowing orange
            // at midnight; young crops were neon lime. Vertex gradient
            // base->top now: carrot tops stay green with orange only
            // at the base, wheat heads golden over straw, potato
            // yellows at the tips, all toned down for night.
            const tintPair = (cropBase === 136
              ? [[[0.34,0.72,0.30],[0.48,1.02,0.38]], [[0.36,0.74,0.30],[0.58,1.04,0.36]],
                 [[1.45,0.72,0.28],[0.52,1.00,0.38]]]
              : cropBase === 139
              ? [[[0.32,0.70,0.30],[0.46,0.98,0.38]], [[0.36,0.72,0.30],[0.54,0.98,0.36]],
                 [[0.42,0.66,0.30],[0.82,0.92,0.42]]]
              : [[[0.34,0.72,0.30],[0.50,1.02,0.38]], [[0.48,0.78,0.30],[0.78,0.98,0.36]],
                 [[0.58,0.52,0.26],[1.02,0.80,0.34]]])[stage];
            const cropTile = stage === 2 && cropBase === 95 ? 13 : 7; // mature wheat warm tile; carrot/potato leafy
            // 650: three offset narrow crossed stalks -- one wide
            // crossed slab read as a solid golden/green block.
            // 710: per-stalk height jitter so a field is not a row
            // of identical fins.
            let stalkI = 0;
            for (const [sox, soz] of [[0, 0], [-0.24, 0.18], [0.24, -0.18]]) { stalkI++;
              const sh = hgt * (0.82 + hash3(x0 + lx, y, z0 + lz, 853 + stalkI) * 0.30);
            for (const [dx, dz] of [[1, 0], [0, 1]]) {
              if (vCount + 4 > cap) grow();
              const ndx = vCount, tCol = cropTile % 4, tRow = Math.floor(cropTile / 4);
              const sw = wid * 0.55;
              const cs = [[sox - dx * sw, 0, soz - dz * sw, 0, 0], [sox + dx * sw, 0, soz + dz * sw, 1, 0],
                          [sox + dx * sw, sh, soz + dz * sw, 1, 1], [sox - dx * sw, sh, soz - dz * sw, 0, 1]];
              for (const c of cs) {
                const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                positions[vi] = lx + 0.5 + c[0]; positions[vi + 1] = y + c[1]; positions[vi + 2] = lz + 0.5 + c[2];
                normals[vi] = 0; normals[vi + 1] = 1; normals[vi + 2] = 0;
                uvs[ui] = (tCol + inset + c[3] * (1 - 2 * inset)) / 4;
                uvs[ui + 1] = 1 - (tRow + 1 - (inset + c[4] * (1 - 2 * inset))) / 5;
                const tg2 = c[4]; // 710 base->top gradient
                colours[vi] = tintPair[0][0] + (tintPair[1][0] - tintPair[0][0]) * tg2;
                colours[vi + 1] = tintPair[0][1] + (tintPair[1][1] - tintPair[0][1]) * tg2;
                colours[vi + 2] = tintPair[0][2] + (tintPair[1][2] - tintPair[0][2]) * tg2;
                vCount++;
              }
              indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
              indices[iCount++] = ndx; indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 3;
              indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx;
              indices[iCount++] = ndx + 3; indices[iCount++] = ndx + 2; indices[iCount++] = ndx;
            } }
            continue;
          }
          if (b === 200) { // 142 redstone wire: flat dust, arms to neighbours
            const lvl = (typeof window !== 'undefined' &&
              window.__voxWirePower?.get((x0 + lx) + ',' + y + ',' + (z0 + lz))) || 0;
            // 709: probe711 powered wire at midnight was dark maroon,
            // barely brighter than unpowered (Lambert night light ate
            // the old 2.37 max red), and the noon gradient saturated
            // uniform. Red now runs to ~4.2 (survives night) while
            // green stays low, so level reads as deep-red -> bright
            // orange-red by day and a real glow by night.
            const wf = lvl / 15;
            const wireCol = [0.59 + 3.6 * Math.pow(wf, 1.2),
              0.09 + 0.25 * wf, 0.08 + 0.18 * wf];
            const tCol = 11 % 4, tRow = Math.floor(11 / 4);
            const quad = (qx0, qz0, qx1, qz1) => {
              if (vCount + 4 > cap) grow();
              const ndx = vCount;
              for (const [cx, cz, u, v] of [[qx0,qz0,0,0],[qx1,qz0,1,0],[qx1,qz1,1,1],[qx0,qz1,0,1]]) {
                const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                positions[vi] = lx + cx; positions[vi + 1] = y + 0.03;
                positions[vi + 2] = lz + cz;
                normals[vi] = 0; normals[vi + 1] = 1; normals[vi + 2] = 0;
                uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                colours[vi] = wireCol[0]; colours[vi + 1] = wireCol[1];
                colours[vi + 2] = wireCol[2];
                vCount++;
              }
              indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
              indices[iCount++] = ndx; indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 3;
              indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx;
              indices[iCount++] = ndx + 3; indices[iCount++] = ndx + 2; indices[iCount++] = ndx;
            };
            const connects = (nb) => [200, 203, 209, 210, 211, 212, 213, 214,
              215, 78, 79, 101, 102, 103, 104, 105, 106, 107, 108, 147].includes(nb) ||
              (nb >= 216 && nb <= 232);
            const dirs = [];
            for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
              const nb = local(lx + dx, y, lz + dz);
              const stepUp = local(lx + dx, y + 1, lz + dz) === 200;
              const step = stepUp || local(lx + dx, y - 1, lz + dz) === 200;
              if (connects(nb) || step) dirs.push([dx, dz, stepUp]);
            }
            // 709: straight and single-connection wire is one uniform
            // line across the cell (probe711: centre blob per cell
            // beaded every straight run, and a stub ending at a stone
            // block stopped mid-cell). Dot/corner/T/cross keep the
            // centre + arms.
            const ew = dirs.every(([dx]) => dx !== 0), ns = dirs.every(([, dz]) => dz !== 0);
            if (dirs.length && ew && dirs.length <= 2) quad(0, 0.36, 1, 0.64);
            else if (dirs.length && ns && dirs.length <= 2) quad(0.36, 0, 0.64, 1);
            else {
              quad(0.30, 0.30, 0.70, 0.70); // centre
              for (const [dx, dz] of dirs) {
                if (dx === 1) quad(0.70, 0.36, 1.0, 0.64);
                else if (dx === -1) quad(0.0, 0.36, 0.30, 0.64);
                else if (dz === 1) quad(0.36, 0.70, 0.64, 1.0);
                else quad(0.36, 0.0, 0.64, 0.30);
              }
            }
            // 709: wire climbing a step paints the block face too
            // (probe711 step run had a bare vertical gap between the
            // lower arm and the dust on top).
            for (const [dx, dz, stepUp] of dirs) {
              if (!stepUp) continue;
              if (vCount + 4 > cap) grow();
              const ndx = vCount, tCol = 11 % 4, tRow = Math.floor(11 / 4);
              const ex = dx === 1 ? 1.0 : dx === -1 ? 0.0 : null;
              const ez = dz === 1 ? 1.0 : dz === -1 ? 0.0 : null;
              const cs = ex !== null
                ? [[ex, 0.03, 0.36], [ex, 0.03, 0.64], [ex, 1.03, 0.64], [ex, 1.03, 0.36]]
                : [[0.36, 0.03, ez], [0.64, 0.03, ez], [0.64, 1.03, ez], [0.36, 1.03, ez]];
              cs.forEach((c, i) => {
                const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                positions[vi] = lx + c[0]; positions[vi + 1] = y + c[1];
                positions[vi + 2] = lz + c[2];
                normals[vi] = -dx; normals[vi + 1] = 0; normals[vi + 2] = -dz;
                const u = i === 1 || i === 2 ? 1 : 0, v = i >= 2 ? 1 : 0;
                uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                colours[vi] = wireCol[0] * 0.82; colours[vi + 1] = wireCol[1] * 0.82;
                colours[vi + 2] = wireCol[2] * 0.82;
                vCount++;
              });
              indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
              indices[iCount++] = ndx; indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 3;
              indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx;
              indices[iCount++] = ndx + 3; indices[iCount++] = ndx + 2; indices[iCount++] = ndx;
            }
            continue;
          }
          if (b === 152 || b === 208) { // sugar cane / sapling, no collision
            // 711: probe713d clean stage -- sapling and cane were the
            // same neon-green crossed fin (sapling had no trunk or
            // canopy, cane had no segment joints), told apart only
            // by height. Sapling is now a brown trunk cross under a
            // wider leaf canopy cross; cane is two narrower stalks
            // in three jointed segments, pale yellow-green with a
            // darker joint at each segment base. Tints toned so
            // midnight stays dark.
            // parts: [ox, oz, halfWidth, y0, y1, tile, baseRGB, topRGB]
            const parts = b === 152
              ? [[0, 0, 0.11], [0.22, -0.18, 0.08]].flatMap(([ox, oz, sw]) =>
                  [0, 1, 2].map(seg => [ox, oz, sw, seg / 3, (seg + 1) / 3 - 0.012, 7,
                    [0.40, 0.62, 0.30], [0.78, 1.02, 0.50]]))
              : [[0, 0, 0.055, 0, 0.48, 4, [0.85, 0.62, 0.42], [1.05, 0.78, 0.52]],
                 [0, 0, 0.34, 0.34, 0.88, 7, [0.34, 0.68, 0.30], [0.52, 0.98, 0.38]],
                 [0, 0, 0.22, 0.72, 1.0, 7, [0.44, 0.82, 0.34], [0.60, 1.04, 0.42]]];
            for (const [sox, soz, sw, y0, y1, tile, cBase, cTop] of parts)
            for (const [dx, dz] of [[1, 0], [0, 1]]) {
              if (vCount + 4 > cap) grow();
              const ndx = vCount, tCol = tile % 4, tRow = Math.floor(tile / 4);
              const cs = [[sox - dx * sw, y0, soz - dz * sw, 0, 0], [sox + dx * sw, y0, soz + dz * sw, 1, 0],
                          [sox + dx * sw, y1, soz + dz * sw, 1, 1], [sox - dx * sw, y1, soz - dz * sw, 0, 1]];
              for (const c of cs) {
                const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                positions[vi] = lx + 0.5 + c[0]; positions[vi + 1] = y + c[1]; positions[vi + 2] = lz + 0.5 + c[2];
                normals[vi] = 0; normals[vi + 1] = 1; normals[vi + 2] = 0;
                uvs[ui] = (tCol + inset + c[3] * (1 - 2 * inset)) / 4;
                uvs[ui + 1] = 1 - (tRow + 1 - (inset + c[4] * (1 - 2 * inset))) / 5;
                const gt = c[4]; // base -> top gradient (cane joint at base)
                colours[vi] = cBase[0] + (cTop[0] - cBase[0]) * gt;
                colours[vi + 1] = cBase[1] + (cTop[1] - cBase[1]) * gt;
                colours[vi + 2] = cBase[2] + (cTop[2] - cBase[2]) * gt;
                vCount++;
              }
              indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
              indices[iCount++] = ndx; indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 3;
              indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx;
              indices[iCount++] = ndx + 3; indices[iCount++] = ndx + 2; indices[iCount++] = ndx;
            }
            continue;
          }
          if (b === 8) { // glass: framed pane (641: probe641b 5x3 wall
            // was a faint dashed outline, near-invisible by day -- a
            // solid wall reading as air. Pale edge bars on all 12
            // edges + a diagonal streak per side; no pane fill, so
            // windows stay see-through and adjacent panes read as a
            // grid like Minecraft)
            const glassBox = (x0, y0, z0, x1, y1, z1, tr, tg, tb) => {
              const tCol = 14 % 4, tRow = Math.floor(14 / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            const fr = [0.92, 1.14, 1.22], e = 0.04; // 698 pale cyan frame, no midnight glow
            for (const a of [0, 1 - e]) for (const c of [0, 1 - e]) {
              glassBox(a, 0, c, a + e, 1, c + e, fr[0], fr[1], fr[2]);       // verticals
              glassBox(0, a, c, 1, a + e, c + e, fr[0], fr[1], fr[2]);       // x-bars
              glassBox(c, a, 0, c + e, a + e, 1, fr[0], fr[1], fr[2]);       // z-bars
            }
            // diagonal streaks, stepped, on the four sides
            for (let i = 0; i < 3; i++) {
              const t = 0.18 + i * 0.16;
              glassBox(t, 0.64 - i * 0.16, -0.008, t + 0.16, 0.685 - i * 0.16, 0.008, 1.12, 1.28, 1.34);
              glassBox(t, 0.64 - i * 0.16, 0.992, t + 0.16, 0.685 - i * 0.16, 1.008, 1.12, 1.28, 1.34);
              glassBox(-0.008, 0.64 - i * 0.16, t, 0.008, 0.685 - i * 0.16, t + 0.16, 1.12, 1.28, 1.34);
              glassBox(0.992, 0.64 - i * 0.16, t, 1.008, 0.685 - i * 0.16, t + 0.16, 1.12, 1.28, 1.34);
            }
            continue;
          }
          if (b === 155) { // enchanting table: obsidian base, diamond corners, open book (original)
            const tableBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            tableBox(0, 0, 0, 1, 0.5, 1, 12, 0.42, 0.34, 0.62);            // obsidian base, purple-black
            tableBox(0, 0.5, 0, 1, 0.75, 1, 10, 1.15, 0.42, 0.42);          // red cloth band
            for (const [cx, cz] of [[0.02,0.02],[0.82,0.02],[0.02,0.82],[0.82,0.82]])
              tableBox(cx, 0.75, cz, cx + 0.16, 0.92, cz + 0.16, 11, 0.55, 1.9, 1.8); // diamond corners
            tableBox(0.24, 0.75, 0.30, 0.49, 0.84, 0.72, 14, 1.45, 1.42, 1.30); // book left page
            tableBox(0.51, 0.75, 0.30, 0.76, 0.84, 0.72, 14, 1.38, 1.35, 1.24); // book right page
            continue;
          }
          if (b === 156) { // bookshelf: plank frame + coloured book spines (original)
            const shelfBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            shelfBox(0, 0, 0, 1, 1, 1, 6, 0.92, 0.78, 0.58); // plank carcass
            const spineCols = [[1.5,0.45,0.4],[0.45,0.8,1.5],[0.5,1.4,0.6],[1.5,1.15,0.4],[1.0,0.55,1.4],[0.45,1.35,1.3]];
            for (const rowY of [0.08, 0.55]) // two shelves of book spines on every side
              for (let i = 0; i < 6; i++) {
                const c = spineCols[(i + (rowY > 0.3 ? 3 : 0)) % 6], a = 0.06 + i * 0.15;
                shelfBox(a, rowY, -0.012, a + 0.11, rowY + 0.36, 0.012, 14, c[0], c[1], c[2]);
                shelfBox(a, rowY, 0.988, a + 0.11, rowY + 0.36, 1.012, 14, c[0], c[1], c[2]);
                shelfBox(-0.012, rowY, a, 0.012, rowY + 0.36, a + 0.11, 14, c[2], c[0], c[1]);
                shelfBox(0.988, rowY, a, 1.012, rowY + 0.36, a + 0.11, 14, c[1], c[2], c[0]);
              }
            shelfBox(0, 0.47, -0.012, 1, 0.53, 1.012, 6, 1.05, 0.9, 0.68); // middle shelf board
            continue;
          }
          if (b === 36) { // furnace: cobble body, dark opening + ember
            // slit on every side (572: probe573 read as plain brick --
            // side tile is brick, no opening at all; no facing id, so
            // like the bookshelf the detail goes on all four sides)
            const furnBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            furnBox(0, 0, 0, 1, 1, 1, 11, 0.62, 0.60, 0.64);              // cobble body, sooty grey
            furnBox(0, 0.86, 0, 1, 1, 1, 11, 0.42, 0.40, 0.44);          // dark top rim
            for (const side of [0, 1, 2, 3]) { // opening + ember slit, 4 sides
              const rot = (a, b2) => side === 0 ? [a, b2] : side === 1 ? [1 - a, 1 - b2]
                : side === 2 ? [b2, a] : [1 - b2, 1 - a];
              const box4 = (a0, y0, a1, y1, d0, d1, tile, tr, tg, tb) => {
                const [x0, z0] = rot(a0, d0), [x1, z1] = rot(a1, d1);
                furnBox(Math.min(x0, x1), y0, Math.min(z0, z1),
                  Math.max(x0, x1), y1, Math.max(z0, z1), tile, tr, tg, tb);
              };
              box4(0.22, 0.18, 0.78, 0.68, -0.012, 0.012, 14, 0.07, 0.06, 0.07); // 698 flat dark mouth
              box4(0.28, 0.22, 0.72, 0.42, -0.02, 0.02, 14, 2.30, 0.85, 0.16);   // 702 taller/brighter ember (was thin tan slit)
              box4(0.18, 0.68, 0.82, 0.76, -0.012, 0.012, 14, 0.34, 0.32, 0.36); // 698 flat lintel
            }
            continue;
          }
          if (b === 99) { // bed: plank frame, white mattress/pillow, red blanket
            const bedBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            bedBox(0.03, 0, 0.03, 0.97, 0.25, 0.97, 6, 1.08, 0.94, 0.74);        // frame
            bedBox(0.03, 0.25, 0.03, 0.97, 0.45, 0.97, 14, 1.30, 1.30, 1.28);   // mattress
            bedBox(0.03, 0.45, 0.42, 0.97, 0.5625, 0.97, 10, 1.85, 0.42, 0.42); // red blanket
            bedBox(0.12, 0.45, 0.06, 0.88, 0.64, 0.38, 14, 1.38, 1.38, 1.36); // 702 pillow proud of blanket (was hidden)
            continue;
          }
          if (b === 100) { // chest: plank body, darker lid band, iron latch
            const chestBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  // 698 UVs follow the sub-box footprint: plank
                  // boards keep full-block size across body/lid.
                  const u0 = face.dir[0] !== 0 ? z0 : x0;
                  const uS = face.dir[0] !== 0 ? z1 - z0 : x1 - x0;
                  const v0 = face.dir[1] !== 0 ? z0 : y0;
                  const vS = face.dir[1] !== 0 ? z1 - z0 : y1 - y0;
                  const u = u0 + (face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0])) * uS;
                  const v = v0 + (face.dir[1] !== 0 ? c[2] : c[1]) * vS;
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            chestBox(0.0625, 0, 0.0625, 0.9375, 0.5625, 0.9375, 6, 1.35, 1.02, 0.62);   // body
            // 667 open lid: probe669b lid stayed shut while open.
            // State via __voxChestLids (wire-power pattern); lid
            // swings up/back over a dark mouth, latch rides with it.
            const lidUp667 = typeof window !== 'undefined' &&
              window.__voxChestLids?.has((x0 + lx) + ',' + y + ',' + (z0 + lz));
            if (lidUp667) { // 702 hinged upright (was floating slab)
              chestBox(0.14, 0.50, 0.14, 0.86, 0.575, 0.86, 14, 0.13, 0.10, 0.06); // flat dark mouth, flush
              chestBox(0.0625, 0.5625, 0.96, 0.9375, 1.34, 1.16, 6, 0.85, 0.60, 0.36); // lid up at far hinge
              chestBox(0.42, 1.02, 0.90, 0.58, 1.30, 0.96, 14, 0.55, 0.58, 0.64); // latch on lid inner face
            } else {
              chestBox(0.0625, 0.5625, 0.0625, 0.9375, 0.875, 0.9375, 6, 0.72, 0.50, 0.30); // lid
              // 702 latch proud + pale iron (was dull, lost in the lid)
              chestBox(0.42, 0.32, -0.03, 0.58, 0.70, 0.0625, 14, 0.55, 0.58, 0.64);         // latch N
              chestBox(0.42, 0.32, 0.9375, 0.58, 0.70, 1.03, 14, 0.55, 0.58, 0.64);         // latch S
            }
            continue;
          }
          if (b === 197) { // barrel: plank staves, dark hoops, inset top (original)
            const barrelBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            barrelBox(0.03, 0, 0.03, 0.97, 1, 0.97, 6, 1.02, 0.78, 0.50);              // staves
            barrelBox(0.0, 0.10, 0.0, 1, 0.24, 1, 11, 0.42, 0.40, 0.44);               // lower hoop
            barrelBox(0.0, 0.72, 0.0, 1, 0.86, 1, 11, 0.42, 0.40, 0.44);               // upper hoop
            // 667 open barrel: top boards lift over a dark mouth
            const barrelUp667 = typeof window !== 'undefined' &&
              window.__voxChestLids?.has((x0 + lx) + ',' + y + ',' + (z0 + lz));
            if (barrelUp667) { // 702 hinged upright (was floating slab)
              barrelBox(0.14, 0.90, 0.14, 0.86, 0.97, 0.86, 11, 0.16, 0.12, 0.08);
              barrelBox(0.14, 0.97, 0.97, 0.86, 1.58, 1.05, 6, 1.30, 1.00, 0.64); // far hinge
            } else
              barrelBox(0.14, 0.97, 0.14, 0.86, 1.0, 0.86, 6, 1.30, 1.00, 0.64);         // top boards
            continue;
          }
          if (b === 198) { // ender chest: obsidian body, purple lid band, glowing eye (original)
            const enderBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            enderBox(0.0625, 0, 0.0625, 0.9375, 0.5625, 0.9375, 12, 0.34, 0.22, 0.52); // obsidian body
            const enderUp667 = typeof window !== 'undefined' &&
              window.__voxChestLids?.has((x0 + lx) + ',' + y + ',' + (z0 + lz));
            if (enderUp667) { // 702 hinged lid, dark mouth (was pink slab)
              enderBox(0.14, 0.50, 0.14, 0.86, 0.575, 0.86, 14, 0.30, 0.14, 0.55);
              enderBox(0.0625, 0.5625, 0.96, 0.9375, 1.34, 1.16, 12, 0.92, 0.52, 1.35); // far hinge
              enderBox(0.42, 1.02, 0.90, 0.58, 1.30, 0.96, 14, 0.20, 1.55, 1.25); // teal eye on lid inner face
            } else {
              enderBox(0.0625, 0.5625, 0.0625, 0.9375, 0.875, 0.9375, 12, 0.78, 0.42, 1.18); // purple lid
              enderBox(0.42, 0.32, -0.03, 0.58, 0.70, 0.0625, 14, 0.20, 1.55, 1.25);           // 702 teal eye N
              enderBox(0.42, 0.32, 0.9375, 0.58, 0.70, 1.03, 14, 0.20, 1.55, 1.25);          // 702 teal eye S
            }
            continue;
          }
          if (b === 188 || b === 189) { // mossy / cracked stone bricks:
            // brick body, moss or crack flecks (580: probe580 embedded
            // in a stone-brick wall portrait+landscape, both read as
            // flat green/dark washes with the brick pattern lost --
            // whole-face tint like the pre-579 ores. Now the stone-
            // brick tile stays and hashed moss patches / dark crack
            // flecks sit proud of the sides and top. Stairs/slabs of
            // every material probed readable, untouched)
            const brickBox = (x0b, y0b, z0b, x1b, y1b, z1b, tile, tr, tg, tb, dirs723) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              for (const face of FACES) {
                if (dirs723 && !dirs723.has(face.dir.join(','))) continue; // 723
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0b + (x1b - x0b) * c[0];
                  positions[vi + 1] = y + y0b + (y1b - y0b) * c[1];
                  positions[vi + 2] = lz + z0b + (z1b - z0b) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            const mossy = b === 188;
            const fleck = mossy ? [0.42, 1.22, 0.48] : [0.20, 0.20, 0.22];
            // 723 perf: body + 30 fleck boxes (372 tris) emitted for
            // every brick even fully buried in a wall. Cull exactly
            // like generic faces: exposed sides keep every fleck,
            // buried sides emit nothing (probe725 census).
            const exp723 = new Set();
            for (const face of FACES) {
              const n723 = local(lx + face.dir[0], y + face.dir[1], lz + face.dir[2]);
              if (!(n723 && ((BLOCKS[n723].opaque && !(fancyLeaves && n723 === 6)) ||
                  (n723 === b && !(fancyLeaves && b === 6)))))
                exp723.add(face.dir.join(','));
            }
            if (!exp723.size) continue;
            brickBox(0, 0, 0, 1, 1, 1, 19, mossy ? 0.94 : 0.88, mossy ? 0.98 : 0.88, mossy ? 0.92 : 0.90, exp723);
            const wxb = x0 + lx, wzb = z0 + lz;
            const fleckDir723 = ['0,0,-1', '0,0,1', '-1,0,0', '1,0,0', '0,1,0'];
            for (let f = 0; f < 5; f++) { if (!exp723.has(fleckDir723[f])) continue;
              for (let i = 0; i < 6; i++) {
              const a = 0.04 + hash3(wxb, y, wzb, 950 + f * 19 + i * 3) * 0.62;
              const c2 = 0.04 + hash3(wxb, y, wzb, 951 + f * 19 + i * 3) * 0.62;
              const sz = mossy ? 0.22 + hash3(wxb, y, wzb, 952 + f * 19 + i * 3) * 0.14
                               : 0.26 + hash3(wxb, y, wzb, 952 + f * 19 + i * 3) * 0.16;
              const th = mossy ? sz : 0.07; // cracks are long and thin
              if (f === 0) brickBox(a, c2, -0.012, a + sz, c2 + th, 0.012, 11, fleck[0], fleck[1], fleck[2]);
              else if (f === 1) brickBox(a, c2, 0.988, a + sz, c2 + th, 1.012, 11, fleck[0], fleck[1], fleck[2]);
              else if (f === 2) brickBox(-0.012, c2, a, 0.012, c2 + th, a + sz, 11, fleck[0], fleck[1], fleck[2]);
              else if (f === 3) brickBox(0.988, c2, a, 1.012, c2 + th, a + sz, 11, fleck[0], fleck[1], fleck[2]);
              else brickBox(a, 0.988, c2, a + sz, 1.012, c2 + th, 11, fleck[0], fleck[1], fleck[2]);
              } }
            continue;
          }
          if (b === 34 || b === 39 || b === 52 || b === 46 || b === 149 ||
              b === 180 || b === 199) { // ores: stone body, coloured
            // flecks (579: probe579 ores embedded in a stone wall read
            // as flat whole-face colour squares -- coal/iron/gold/
            // diamond/lapis/emerald/redstone distinguishable only as
            // solid blocks, no stone base. Now a stone cube with
            // hashed mineral flecks proud of the sides and top, like
            // Minecraft; mineral blocks row probed readable, untouched)
            const oreBox = (x0b, y0b, z0b, x1b, y1b, z1b, tile, tr, tg, tb, dirs723) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              for (const face of FACES) {
                if (dirs723 && !dirs723.has(face.dir.join(','))) continue; // 723
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0b + (x1b - x0b) * c[0];
                  positions[vi + 1] = y + y0b + (y1b - y0b) * c[1];
                  positions[vi + 2] = lz + z0b + (z1b - z0b) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            const fleck = { 34: [0.15, 0.15, 0.17], 39: [1.68, 1.20, 0.80],
              52: [1.85, 1.45, 0.40], 46: [0.55, 1.72, 1.78],
              149: [0.36, 0.58, 1.80], 180: [0.40, 1.68, 0.62],
              199: [1.85, 0.36, 0.30] }[b]; // 698 flat mineral colours, iron tan not cream
            // 723 perf: body + 60 fleck boxes (732 tris) emitted for
            // every ore even fully buried underground -- probe725
            // census: 79,366 tris in spawn chunk vs 2,722 exposed,
            // ~88% below y14, streaming starved by remesh cost.
            // Cull exactly like generic faces: an exposed ore face
            // keeps every fleck, a buried ore emits nothing.
            const exp723 = new Set();
            for (const face of FACES) {
              const n723 = local(lx + face.dir[0], y + face.dir[1], lz + face.dir[2]);
              if (!(n723 && ((BLOCKS[n723].opaque && !(fancyLeaves && n723 === 6)) ||
                  (n723 === b && !(fancyLeaves && b === 6)))))
                exp723.add(face.dir.join(','));
            }
            if (!exp723.size) continue;
            oreBox(0, 0, 0, 1, 1, 1, 3, 0.98, 0.98, 1.0, exp723); // stone body
            const wxo = x0 + lx, wzo = z0 + lz;
            const fleckDir723 = ['0,0,-1', '0,0,1', '-1,0,0', '1,0,0', '0,1,0'];
            for (let f = 0; f < 5; f++) { if (!exp723.has(fleckDir723[f])) continue;
              for (let i = 0; i < 6; i++) {
              const a = 0.05 + hash3(wxo, y, wzo, 900 + f * 17 + i * 3) * 0.72;
              const c2 = 0.05 + hash3(wxo, y, wzo, 901 + f * 17 + i * 3) * 0.72;
              const sz = 0.11 + hash3(wxo, y, wzo, 902 + f * 17 + i * 3) * 0.08;
              // 698 main fleck + offset satellite: an irregular
              // mineral cluster, not one dotted square sticker.
              for (const [oa, oc, os] of [[0, 0, 1], [sz * 0.85, sz * 0.55, 0.58]]) {
                const aa = Math.min(0.93, a + oa), cc = Math.min(0.93, c2 + oc), ss = sz * os;
                if (f === 0) oreBox(aa, cc, -0.012, aa + ss, cc + ss, 0.012, 14, fleck[0], fleck[1], fleck[2]);
                else if (f === 1) oreBox(aa, cc, 0.988, aa + ss, cc + ss, 1.012, 14, fleck[0], fleck[1], fleck[2]);
                else if (f === 2) oreBox(-0.012, cc, aa, 0.012, cc + ss, aa + ss, 14, fleck[0], fleck[1], fleck[2]);
                else if (f === 3) oreBox(0.988, cc, aa, 1.012, cc + ss, aa + ss, 14, fleck[0], fleck[1], fleck[2]);
                else oreBox(aa, 0.988, cc, aa + ss, 1.012, cc + ss, 14, fleck[0], fleck[1], fleck[2]);
              }
              } }
            continue;
          }
          if (b === 211 || b === 212) { // redstone lamp: framed amber
            // panes (578: probe578b unlit lamp was bedrock tile tinted
            // amber-brown, indistinguishable from bedrock/obsidian in
            // the same row; lit lamp read as a plain glow block. Now
            // both states carry a dark frame -- corner posts, top and
            // bottom rims, mid band -- around amber panes, dull when
            // unlit and bright when lit, like Minecraft)
            const lampBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            const lit = b === 212;
            // 709: probe711 lit lamp was a black square from above
            // (full-slab top rim covered the pane) and dark panes at
            // midnight, unlit nearly as amber as lit at noon. Panes
            // now self-bright when lit, dull brown when unlit, and
            // rims are frame bars so the top pane shows.
            const pane = lit ? [3.40, 2.10, 0.95] : [0.62, 0.40, 0.28];
            const frame = lit ? [0.62, 0.44, 0.30] : [0.38, 0.27, 0.20];
            lampBox(0.03, 0.03, 0.03, 0.97, 0.97, 0.97, 13, pane[0], pane[1], pane[2]); // panes
            for (const [cx, cz] of [[0, 0], [0.86, 0], [0, 0.86], [0.86, 0.86]])
              lampBox(cx, 0, cz, cx + 0.14, 1, cz + 0.14, 11, frame[0], frame[1], frame[2]); // posts
            for (const [ry0, ry1] of [[0, 0.14], [0.45, 0.55], [0.86, 1]]) {
              lampBox(0, ry0, 0, 1, ry1, 0.14, 11, frame[0], frame[1], frame[2]);
              lampBox(0, ry0, 0.86, 1, ry1, 1, 11, frame[0], frame[1], frame[2]);
              lampBox(0, ry0, 0.14, 0.14, ry1, 0.86, 11, frame[0], frame[1], frame[2]);
              lampBox(0.86, ry0, 0.14, 1, ry1, 0.86, 11, frame[0], frame[1], frame[2]);
            }
            continue;
          }
          if (b === 207) { // cartography table: plank body, parchment map top (original)
            const cartoBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            cartoBox(0.03, 0, 0.03, 0.97, 0.80, 0.97, 6, 0.95, 0.72, 0.46);       // body
            cartoBox(0.0, 0.80, 0.0, 1, 0.97, 1, 6, 1.18, 0.90, 0.58);            // tabletop rim
            cartoBox(0.12, 0.97, 0.12, 0.88, 1.0, 0.88, 14, 1.28, 1.16, 0.92);    // parchment map
            cartoBox(0.20, 1.0, 0.55, 0.80, 1.02, 0.66, 14, 0.35, 0.62, 1.35);    // drawn river
            cartoBox(0.24, 1.0, 0.22, 0.48, 1.02, 0.44, 14, 0.55, 1.05, 0.45);    // drawn land
            cartoBox(0.62, 1.0, 0.24, 0.74, 1.03, 0.36, 11, 1.50, 0.45, 0.40);    // red pin
            // 581 parchment map panels on every side: probe581 station
            // row south+north portrait+landscape -- every other station
            // read from both approaches, cartography was a plain plank
            // box from the side (map only on top)
            for (const side of [0, 1, 2, 3]) {
              const panel = (a0, y0b, a1, y1b, tile, tr, tg, tb) => {
                if (side === 0) cartoBox(a0, y0b, 0.012, a1, y1b, 0.045, tile, tr, tg, tb);
                else if (side === 1) cartoBox(a0, y0b, 0.955, a1, y1b, 0.988, tile, tr, tg, tb);
                else if (side === 2) cartoBox(0.012, y0b, a0, 0.045, y1b, a1, tile, tr, tg, tb);
                else cartoBox(0.955, y0b, a0, 0.988, y1b, a1, tile, tr, tg, tb);
              };
              panel(0.16, 0.16, 0.84, 0.68, 14, 1.28, 1.16, 0.92);  // parchment
              panel(0.22, 0.24, 0.52, 0.46, 14, 0.55, 1.05, 0.45);  // drawn land
              panel(0.30, 0.50, 0.78, 0.60, 14, 0.35, 0.62, 1.35);  // drawn river
              panel(0.62, 0.28, 0.72, 0.38, 11, 1.50, 0.45, 0.40);  // red pin
            }
            continue;
          }
          if (b === 147) { // TNT: bright red body, white band, dark fuse cap (original)
            const tntBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  const tTop = face.kind === 'top' ? 0.66 : 1; // 698 top not salmon
                  colours[vi] = face.shade * tr * tTop; colours[vi + 1] = face.shade * tg * tTop;
                  colours[vi + 2] = face.shade * tb * tTop;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            tntBox(0, 0, 0, 1, 1, 1, 14, 1.5, 0.15, 0.12);                 // 566 deep red body (was 2.3/.34/.28 pink)
            tntBox(-0.002, 0.36, -0.002, 1.002, 0.64, 1.002, 14, 0.98, 0.96, 0.90); // white band
            tntBox(0.34, 0.99, 0.34, 0.66, 1.03, 0.66, 14, 0.36, 0.36, 0.42);      // 698 flat fuse cap
            continue;
          }

          if (b >= 216 && b <= 232) { // 143 piston / sticky / head / repeater
            const box = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]]; // facing index
            // Box measured along facing: t 0=back..1=front, w across.
            const boxA = (dx, dz, t0, t1, w0, w1, y0, y1, tile, tr, tg, tb) => {
              if (dx !== 0) box(dx > 0 ? t0 : 1 - t1, y0, w0,
                                dx > 0 ? t1 : 1 - t0, y1, w1, tile, tr, tg, tb);
              else box(w0, y0, dz > 0 ? t0 : 1 - t1,
                       w1, y1, dz > 0 ? t1 : 1 - t0, tile, tr, tg, tb);
            };
            if (b === 224) { // piston head: plate + arm back to the base
              let dx = 0, dz = 1, sticky = false;
              for (let i = 0; i < 4; i++) {
                const [ax, az] = DIRS[i];
                const nb = local(lx - ax, y, lz - az);
                if (nb >= 216 && nb <= 223 &&
                    (nb - (nb >= 220 ? 220 : 216)) === i) {
                  dx = ax; dz = az; sticky = nb >= 220; break;
                }
              }
              const face = sticky ? [0.55, 1.25, 0.45] : [1.18, 0.92, 0.58];
              boxA(dx, dz, 0.72, 1, 0, 1, 0, 1, 6, face[0], face[1], face[2]);
              boxA(dx, dz, 0, 0.72, 0.36, 0.64, 0.36, 0.64, 6, 0.95, 0.78, 0.52);
            } else if (b <= 223) { // piston / sticky piston base
              const sticky = b >= 220;
              const [dx, dz] = DIRS[(b - (sticky ? 220 : 216)) % 4];
              const extended = local(lx + dx, y, lz + dz) === 224;
              const face = sticky ? [0.55, 1.25, 0.45] : [1.18, 0.92, 0.58];
              // 709: body stays a full cube extended too (probe711:
              // shortened body left a black void under the arm and
              // the iron band floated as a detached collar). The arm
              // lives in the head cell, plate at its front.
              boxA(dx, dz, 0, 1, 0, 1, 0, 1,
                   11, 0.92, 0.88, 0.84); // cobble body
              boxA(dx, dz, 0.78, 0.88, -0.01, 1.01, -0.01, 1.01,
                   11, 1.35, 1.35, 1.42); // iron band
              if (!extended)
                boxA(dx, dz, 0.92, 1.005, 0.05, 0.95, 0.05, 0.95,
                     6, face[0], face[1], face[2]); // wooden / slime face
            } else { // repeater: stone slab, two torches, direction arrow
              const [dx, dz] = DIRS[(b - 225) % 4];
              const powered = b >= 229;
              // 709: probe711 unpowered repeater slab was the same
              // stone tile/tint as a stone floor and vanished into
              // it (only torch dots showed). Dark base + pale inset
              // panel, like the 585 button treatment.
              box(0.02, 0, 0.02, 0.98, 0.125, 0.98, 3, 0.66, 0.66, 0.70);
              box(0.08, 0.125, 0.08, 0.92, 0.165, 0.92, 3, 1.28, 1.28, 1.30);
              const torch = powered ? [3.4, 0.55, 0.38] : [0.85, 0.20, 0.18];
              for (const t of [0.24, 0.74]) { // input + output torches
                boxA(dx, dz, t - 0.035, t + 0.035, 0.465, 0.535,
                     0.125, 0.32, 6, 0.80, 0.62, 0.42);
                boxA(dx, dz, t - 0.05, t + 0.05, 0.45, 0.55,
                     0.32, 0.43, 13, torch[0], torch[1], torch[2]);
              }
              const arrow = powered ? [2.6, 0.45, 0.36] : [0.75, 0.26, 0.24];
              boxA(dx, dz, 0.36, 0.64, 0.46, 0.54, 0.165, 0.195,
                   11, arrow[0], arrow[1], arrow[2]); // shaft on panel
              boxA(dx, dz, 0.60, 0.72, 0.40, 0.60, 0.165, 0.195,
                   11, arrow[0], arrow[1], arrow[2]); // arrowhead
            }
            continue;
          }
          if (b === 209 || b === 210 || b === 213 || b === 214 || b === 215) {
            // lever / button / pressure plate detail (585: probe585
            // close-ups portrait+landscape on a stone floor -- lever
            // was a tiny brown stick on a cobble lump, on/off barely
            // distinguishable; button and plate were flat stone
            // shapes invisible against stone. Now lever has a cobble
            // base, stepped wooden handle tilting to opposite sides
            // off/on with a knob; button sits on a base plate with a
            // bevelled cap, pressed flatter and darker; plate has a
            // border groove, raised centre and corner screws)
            const rsBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            if (b === 209 || b === 210) { // lever off / on
              const on = b === 210, dir = on ? 1 : -1;
              rsBox(0.26, 0, 0.26, 0.74, 0.16, 0.74, 11, 0.95, 0.92, 0.90);   // cobble base
              rsBox(0.36, 0.16, 0.36, 0.64, 0.26, 0.64, 11, 0.62, 0.60, 0.58); // pivot housing
              for (let i = 0; i < 3; i++) { // stepped handle tilting by state
                const cx = 0.5 + dir * (0.04 + i * 0.09);
                rsBox(cx - 0.055, 0.26 + i * 0.16, 0.445, cx + 0.055, 0.44 + i * 0.16, 0.555,
                      6, 1.12, 0.86, 0.56);
              }
              const kx = 0.5 + dir * 0.30;
              rsBox(kx - 0.09, 0.70, 0.41, kx + 0.09, 0.88, 0.59, 6, 0.85, 0.60, 0.36); // knob
              if (on) rsBox(0.44, 0.26, 0.44, 0.56, 0.34, 0.56, 13, 1.90, 0.35, 0.30); // lit pivot
            } else if (b === 213 || b === 214) { // stone button
              const pressed = b === 214;
              rsBox(0.24, 0, 0.24, 0.76, 0.06, 0.76, 3, 0.72, 0.72, 0.75);    // base plate
              const top = pressed ? 0.13 : 0.22;
              rsBox(0.32, 0.06, 0.32, 0.68, top, 0.68, 3,
                    pressed ? 0.85 : 1.18, pressed ? 0.85 : 1.18, pressed ? 0.88 : 1.20);
              rsBox(0.38, top, 0.38, 0.62, top + 0.04, 0.62, 3,
                    pressed ? 0.95 : 1.32, pressed ? 0.95 : 1.32, pressed ? 0.98 : 1.34); // cap
            } else { // stone pressure plate
              // 666: pressed plate sinks its centre and warms red
              // (probe668 pressed/unpressed were pixel-identical);
              // state arrives via __voxPlatePressed like wire power.
              const down = typeof window !== 'undefined' &&
                window.__voxPlatePressed?.has((x0 + lx) + ',' + y + ',' + (z0 + lz));
              rsBox(0.04, 0, 0.04, 0.96, 0.07, 0.96, 3,
                    down ? 1.05 : 0.78, down ? 0.62 : 0.78, down ? 0.60 : 0.81);
              rsBox(0.14, 0.07, 0.14, 0.86, down ? 0.085 : 0.12, 0.86, 3,
                    down ? 1.45 : 1.12, down ? 0.85 : 1.12, down ? 0.80 : 1.15);
              for (const [cx, cz] of [[0.09, 0.09], [0.91, 0.09], [0.09, 0.91], [0.91, 0.91]])
                rsBox(cx - 0.035, 0.07, cz - 0.035, cx + 0.035, 0.11, cz + 0.035,
                      11, down ? 1.6 : 0.36, down ? 0.45 : 0.36, down ? 0.40 : 0.40);
            }
            continue;
          }
          if (b === 157 || b === 159) { // anvil / grindstone detail
            // (584: probe584 close-ups portrait+landscape -- both were
            // the generic shape mesher's single tint: anvil a bedrock-
            // grid T with no iron sheen or horn, grindstone a plain
            // grey slab with barely-visible supports, no wheel/axle.
            // Now anvil has a pale iron top plate, stepped horn, dark
            // waist and base; grindstone has plank supports, a rimmed
            // stone wheel, iron axle and crank handle)
            const stBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            if (b === 157) { // anvil
              stBox(0.14, 0, 0.26, 0.86, 0.18, 0.74, 14, 0.52, 0.56, 0.62); // 702 flat iron      // base
              stBox(0.24, 0.18, 0.34, 0.76, 0.30, 0.66, 14, 0.42, 0.46, 0.52);   // foot
              stBox(0.34, 0.30, 0.40, 0.66, 0.62, 0.60, 14, 0.38, 0.42, 0.48);   // waist
              stBox(0.06, 0.62, 0.24, 0.94, 0.92, 0.76, 14, 0.78, 0.84, 0.92);   // top plate
              stBox(0.06, 0.92, 0.24, 0.94, 1.0, 0.76, 14, 1.02, 1.08, 1.16);    // polished face
              stBox(0.94, 0.68, 0.34, 1.0, 0.88, 0.66, 14, 0.68, 0.74, 0.82);    // horn step
              stBox(0.0, 0.66, 0.30, 0.06, 0.90, 0.70, 14, 0.60, 0.66, 0.74);     // heel
            } else { // grindstone
              stBox(0.04, 0, 0.14, 0.18, 0.58, 0.86, 6, 1.05, 0.82, 0.55);       // support W
              stBox(0.82, 0, 0.14, 0.96, 0.58, 0.86, 6, 1.05, 0.82, 0.55);       // support E
              stBox(0.04, 0.50, 0.14, 0.18, 0.62, 0.86, 6, 0.78, 0.58, 0.36);    // support caps
              stBox(0.82, 0.50, 0.14, 0.96, 0.62, 0.86, 6, 0.78, 0.58, 0.36);
              stBox(0.24, 0.30, 0.30, 0.76, 0.94, 0.70, 3, 1.02, 1.02, 1.05);    // stone wheel
              stBox(0.24, 0.30, 0.26, 0.76, 0.42, 0.74, 3, 0.62, 0.62, 0.66);    // wheel rim low
              stBox(0.24, 0.82, 0.26, 0.76, 0.94, 0.74, 3, 0.62, 0.62, 0.66);    // wheel rim high
              stBox(0.02, 0.56, 0.44, 0.98, 0.68, 0.56, 11, 0.34, 0.34, 0.38);   // iron axle
              stBox(0.96, 0.68, 0.46, 1.0, 0.92, 0.54, 6, 0.85, 0.64, 0.40);     // crank arm
              stBox(0.92, 0.88, 0.42, 1.0, 0.98, 0.58, 6, 1.10, 0.86, 0.56);     // crank handle
            }
            continue;
          }
          if (b === 234) { // brewing stand: cobble base, blaze rod,
            // iron arms, three hanging potion bottles (582: probe582
            // close-ups south/north/east/top -- the generic shape
            // mesher painted base/pole/cross arms one warm-grey tint
            // with bare arm ends, no bottles, reading as a small
            // stone cross. Now the rod glows orange, the arms are
            // dark iron, and magenta/teal/amber bottles hang from
            // three arm ends like Minecraft's three-bottle brew)
            const brewBox = (x0, y0, z0, x1, y1, z1, tile, tr, tg, tb) => {
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            brewBox(0.08, 0, 0.08, 0.92, 0.14, 0.92, 11, 0.95, 0.90, 0.85); // cobble base
            brewBox(0.16, 0.14, 0.16, 0.84, 0.22, 0.84, 11, 0.62, 0.58, 0.55); // base step
            brewBox(0.44, 0.14, 0.44, 0.56, 0.92, 0.56, 13, 1.85, 0.95, 0.30); // blaze rod
            brewBox(0.40, 0.86, 0.40, 0.60, 1.0, 0.60, 13, 1.55, 0.75, 0.25); // rod cap
            brewBox(0.06, 0.72, 0.44, 0.94, 0.84, 0.56, 11, 0.34, 0.34, 0.38); // arm E-W
            brewBox(0.44, 0.72, 0.06, 0.56, 0.84, 0.94, 11, 0.34, 0.34, 0.38); // arm N-S
            // three hanging bottles (W, E, S ends): cork, glass neck,
            // coloured liquid body, glass base
            const bottle = (cx, cz, lr, lg, lb) => {
              brewBox(cx - 0.045, 0.66, cz - 0.045, cx + 0.045, 0.74, cz + 0.045, 6, 0.85, 0.65, 0.42);
              brewBox(cx - 0.05, 0.54, cz - 0.05, cx + 0.05, 0.66, cz + 0.05, 14, 0.75, 0.95, 1.05);
              brewBox(cx - 0.085, 0.30, cz - 0.085, cx + 0.085, 0.54, cz + 0.085, 14, lr, lg, lb); // 702 slimmer
              brewBox(cx - 0.085, 0.24, cz - 0.085, cx + 0.085, 0.30, cz + 0.085, 14, 0.75, 0.95, 1.05);
            };
            bottle(0.14, 0.50, 1.55, 0.35, 1.35); // magenta
            bottle(0.86, 0.50, 0.25, 1.25, 1.45); // teal
            bottle(0.50, 0.86, 1.75, 1.05, 0.25); // amber
            continue;
          }
          if (BLOCKS[b].shape) { // shaped block: render the collision sub-boxes
            const shapeTile = BLOCKS[b].shapeTile ?? 6; // stairs/slabs: planks
            const shapeTint = BLOCKS[b].shapeTint || [1.10, 0.92, 0.66];
            const tCol = shapeTile % 4, tRow = Math.floor(shapeTile / 4);
            for (const [sx0, sy0, sz0, sx1, sy1, sz1] of BLOCKS[b].shape) {
              if (boxBuried724(sx0, sy0, sz0, sx1, sy1, sz1)) continue; // 724
              for (const face of FACES) {
                if (faceHidden724(face, sx0, sy0, sz0, sx1, sy1, sz1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + sx0 + (sx1 - sx0) * c[0];
                  positions[vi + 1] = y + sy0 + (sy1 - sy0) * c[1];
                  positions[vi + 2] = lz + sz0 + (sz1 - sz0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  const tint = sy0 >= 0.5 ? 1.06 : 0.98; // upper part reads lighter
                  colours[vi] = face.shade * shapeTint[0] * tint;
                  colours[vi + 1] = face.shade * shapeTint[1] * tint;
                  colours[vi + 2] = face.shade * shapeTint[2] * tint;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            }
            continue;
          }
          if (b >= 105 && b <= 108) { // oak trapdoor: 3/16 slab, frame + handle
            const tCol = 6 % 4, tRow = Math.floor(6 / 4); // planks tile
            const box = (x0, y0, z0, x1, y1, z1, tr, tg, tb) => {
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            const open = b === 106 || b === 108;
            const hingeZ = b === 105 || b === 106; // hinge edge runs along x
            // 575 deeper oak + dark rails/ring, mirroring the 573 door:
            // probe575 closed trapdoor slab vanished into a plank floor
            if (!open) { // closed: slab across the cell bottom + frame rails
              box(0.02, 0, 0.02, 0.98, 0.1875, 0.98, 0.92, 0.70, 0.46);
              box(0.14, 0.1875, 0.14, 0.86, 0.22, 0.30, 0.48, 0.34, 0.20);
              box(0.14, 0.1875, 0.70, 0.86, 0.22, 0.86, 0.48, 0.34, 0.20);
              box(0.40, 0.1875, 0.40, 0.60, 0.28, 0.60, 0.30, 0.30, 0.34); // dark iron ring
            } else if (hingeZ) { // open: swung up against the -z edge
              box(0.02, 0, 0.02, 0.98, 0.98, 0.2075, 1.02, 0.78, 0.52); // 702 lighter oak
              box(0.14, 0.14, 0.2075, 0.86, 0.30, 0.24, 0.48, 0.34, 0.20);
              box(0.14, 0.70, 0.2075, 0.86, 0.86, 0.24, 0.48, 0.34, 0.20);
              box(0.14, 0.14, -0.0125, 0.86, 0.30, 0.02, 0.48, 0.34, 0.20); // 702 back rails
              box(0.14, 0.70, -0.0125, 0.86, 0.86, 0.02, 0.48, 0.34, 0.20);
            } else { // open: swung up against the -x edge
              box(0.02, 0, 0.02, 0.2075, 0.98, 0.98, 1.02, 0.78, 0.52);
              box(0.2075, 0.14, 0.14, 0.24, 0.30, 0.86, 0.48, 0.34, 0.20);
              box(0.2075, 0.70, 0.14, 0.24, 0.86, 0.86, 0.48, 0.34, 0.20);
              box(-0.0125, 0.14, 0.14, 0.02, 0.30, 0.86, 0.48, 0.34, 0.20); // 702 back rails
              box(-0.0125, 0.70, 0.14, 0.02, 0.86, 0.86, 0.48, 0.34, 0.20);
            }
            continue;
          }
          if (b >= 101 && b <= 104) { // oak door: thin slab, panels + handle
            const tCol = 6 % 4, tRow = Math.floor(6 / 4); // planks tile
            const box = (x0, y0, z0, x1, y1, z1, tr, tg, tb) => {
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            const belowB = local(lx, y - 1, lz);
            const upper = belowB >= 101 && belowB <= 104; // 610 top half: any door below (legacy 101/103 halves both rendered as bottoms)
            const thinZ = b === 101 || b === 104; // slab plane runs along x
            const open = b === 102 || b === 104;
            // Slab bounds: closed = centred thin slab; open = swung flat
            // against the hinge-side edge of the cell.
            let x0, x1, z0, z1;
            if (!open && thinZ)      { x0 = 0.03; x1 = 0.97; z0 = 0.406; z1 = 0.594; }
            else if (!open)          { x0 = 0.406; x1 = 0.594; z0 = 0.03; z1 = 0.97; }
            else if (thinZ)          { x0 = 0.03; x1 = 0.97; z0 = 0.03; z1 = 0.218; }
            else                     { x0 = 0.03; x1 = 0.218; z0 = 0.03; z1 = 0.97; }
            box(x0, 0, z0, x1, 1, z1, 1.06, 0.82, 0.55); // 702 lighter oak (probe702 near-black against floor/wall)
            // Recessed panels (darker, proud of both faces) + handle.
            const panel = (u0, u1, y0, y1) => { // 573 much darker recess
              if (thinZ) box(u0, y0, z0 - 0.012, u1, y1, z1 + 0.012, 0.48, 0.34, 0.20);
              else box(x0 - 0.012, y0, u0, x1 + 0.012, y1, u1, 0.48, 0.34, 0.20);
            };
            // 573 dark frame stiles down both edges so the door outline
            // reads against a plank wall at phone distance
            if (thinZ) { box(0.03, 0, z0 - 0.014, 0.11, 1, z1 + 0.014, 0.42, 0.29, 0.17);
              box(0.89, 0, z0 - 0.014, 0.97, 1, z1 + 0.014, 0.42, 0.29, 0.17); }
            else { box(x0 - 0.014, 0, 0.03, x1 + 0.014, 1, 0.11, 0.42, 0.29, 0.17);
              box(x0 - 0.014, 0, 0.89, x1 + 0.014, 1, 0.97, 0.42, 0.29, 0.17); }
            if (upper) { panel(0.16, 0.44, 0.30, 0.86); panel(0.56, 0.84, 0.30, 0.86); }
            else {
              panel(0.16, 0.84, 0.14, 0.52); panel(0.16, 0.84, 0.62, 0.94);
              // iron handle near the opening edge of the lower half
              if (thinZ) box(0.78, 0.74, z0 - 0.07, 0.92, 0.92, z1 + 0.07, 0.85, 0.88, 0.94);
              else box(x0 - 0.07, 0.74, 0.78, x1 + 0.07, 0.92, 0.92, 0.85, 0.88, 0.94); // 702 pale iron handle (was invisible)
            }
            continue;
          }
          if (b >= 77 && b <= 79) { // fence / gate: post + connecting rails
            const connects = (dx, dz) => {
              const n = local(lx + dx, y, lz + dz);
              return n >= 77 && n <= 79 || (n >= 101 && n <= 104) || !!(n && BLOCKS[n] && BLOCKS[n].solid);
            };
            const tCol = 6 % 4, tRow = Math.floor(6 / 4); // planks tile
            const box = (x0, y0, z0, x1, y1, z1, tr = 1.08, tg = 0.94, tb = 0.74) => {
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  colours[vi] = face.shade * tr; colours[vi + 1] = face.shade * tg;
                  colours[vi + 2] = face.shade * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            const railY = [[0.34, 0.52], [0.72, 0.90]];
            if (b === 77) {
              box(0.375, 0, 0.375, 0.625, 1, 0.625); // post
              for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                if (!connects(dx, dz)) continue;
                for (const [ry0, ry1] of railY) {
                  if (dx) box(Math.min(0.5, 0.5 + dx * 0.5), ry0, 0.4375,
                              Math.max(0.5, 0.5 + dx * 0.5), ry1, 0.5625);
                  else box(0.4375, ry0, Math.min(0.5, 0.5 + dz * 0.5),
                           0.5625, ry1, Math.max(0.5, 0.5 + dz * 0.5));
                }
              }
            } else {
              // Gate axis from its fence line: E/W neighbours (or none)
              // span x, N/S neighbours span z.
              const spanX = connects(1, 0) || connects(-1, 0) || !(connects(0, 1) || connects(0, -1));
              const open = b === 79;
              for (const end of [0, 1]) { // end posts
                const a = end ? 0.8125 : 0.0625, c = end ? 0.9375 : 0.1875;
                if (spanX) box(a, 0, 0.375, c, 1, 0.625); else box(0.375, 0, a, 0.625, 1, c);
              }
              for (const [ry0, ry1] of railY) {
                if (!open) {
                  if (spanX) box(0.1875, ry0, 0.4375, 0.8125, ry1, 0.5625);
                  else box(0.4375, ry0, 0.1875, 0.5625, ry1, 0.8125);
                } else { // swung open against the -axis end post
                  if (spanX) box(0.0625, ry0, 0.625, 0.1875, ry1, 1);
                  else box(0.625, ry0, 0.0625, 1, ry1, 0.1875);
                }
              }
              // centre stile on the closed gate
              if (!open) {
                box(0.4375, 0.34, 0.4375, 0.5625, 0.90, 0.5625);
                // 577 dark iron latch proud of both faces: probe576
                // closed gate was indistinguishable from the fence
                // line against a plank wall; open gate already reads
                // as a gap, so latch only on the closed gate
                if (spanX) box(0.42, 0.52, 0.40, 0.58, 0.82, 0.60, 0.30, 0.30, 0.34);
                else box(0.40, 0.52, 0.42, 0.60, 0.82, 0.58, 0.30, 0.30, 0.34);
              }
            }
            continue;
          }
          if (b === 76) { // ladder: rails + rungs against its support wall
            // Support side = first solid horizontal neighbour; a floating
            // ladder (e.g. /setblock) renders against the -z side.
            let sx = 0, sz = -1;
            for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nb2 = local(lx + ax, y, lz + az);
              if (nb2 && BLOCKS[nb2].solid) { sx = ax; sz = az; break; }
            }
            // Plane sits just off the wall face inside this cell; u runs
            // along the wall. Quads: [u0, u1, y0, y1, brightness].
            const quads = [
              [0.08, 0.22, 0, 1, 0.92], [0.78, 0.92, 0, 1, 0.92], // rails
              [0.08, 0.92, 0.10, 0.22, 1.05], [0.08, 0.92, 0.35, 0.47, 1.05],
              [0.08, 0.92, 0.60, 0.72, 1.05], [0.08, 0.92, 0.85, 0.97, 1.05], // rungs
            ];
            const tCol = 6 % 4, tRow = Math.floor(6 / 4); // planks tile
            for (const [u0, u1, y0, y1, bright] of quads) {
              if (vCount + 4 > cap) grow();
              const ndx = vCount;
              const cs = [[u0, y0, 0, 0], [u1, y0, 1, 0], [u1, y1, 1, 1], [u0, y1, 0, 1]];
              for (const c of cs) {
                const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                if (sx !== 0) { // wall to +/-x: plane x fixed, u = z
                  positions[vi] = lx + 0.5 + sx * 0.44;
                  positions[vi + 2] = lz + c[0];
                } else {        // wall to +/-z: plane z fixed, u = x
                  positions[vi] = lx + c[0];
                  positions[vi + 2] = lz + 0.5 + sz * 0.44;
                }
                positions[vi + 1] = y + c[1];
                normals[vi] = -sx; normals[vi + 1] = 0; normals[vi + 2] = -sz;
                uvs[ui] = (tCol + inset + c[2] * (1 - 2 * inset)) / 4;
                uvs[ui + 1] = 1 - (tRow + 1 - (inset + c[3] * (1 - 2 * inset))) / 5;
                colours[vi] = 1.12 * bright; colours[vi + 1] = 0.94 * bright;
                colours[vi + 2] = 0.72 * bright;
                vCount++;
              }
              indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
              indices[iCount++] = ndx; indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 3;
              indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx;
              indices[iCount++] = ndx + 3; indices[iCount++] = ndx + 2; indices[iCount++] = ndx;
            }
            continue;
          }
          if (b === 38) { // torch: stick + tapered flame (574; was crossed
            // tile-13 quads at up to 2.48 colour — a blown-out white card
            // close up, probe575 portrait+landscape, no stick or flame shape)
            const box = (tile, x0, y0, z0, x1, y1, z1, tr, tg, tb, flat = false) => {
              if (boxBuried724(x0, y0, z0, x1, y1, z1)) return; // 724
              const tCol = tile % 4, tRow = Math.floor(tile / 4);
              for (const face of FACES) {
                if (faceHidden724(face, x0, y0, z0, x1, y1, z1)) continue; // 724
                if (vCount + 4 > cap) grow();
                const ndx = vCount;
                for (const c of face.corners) {
                  const vi = vCount * 3, ui = vCount * 2, inset = 0.5 / 64;
                  positions[vi] = lx + x0 + (x1 - x0) * c[0];
                  positions[vi + 1] = y + y0 + (y1 - y0) * c[1];
                  positions[vi + 2] = lz + z0 + (z1 - z0) * c[2];
                  normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
                  const u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
                  const v = face.dir[1] !== 0 ? c[2] : c[1];
                  uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
                  uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
                  const fs696 = flat ? 1 : Math.max(face.shade, 0.72); // 696
                  colours[vi] = fs696 * tr; colours[vi + 1] = fs696 * tg;
                  colours[vi + 2] = fs696 * tb;
                  vCount++;
                }
                indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
                indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              }
            };
            // 717 wall sconce: probe719 hut torch (dy2, air below,
            // plank wall behind -- every hut) rendered as a floor
            // stick floating a block over the floor, gap to the wall
            // in profile. Placement allows beside-support, so mesh
            // that case as a bracket + stepped diagonal stick.
            const below717 = local(lx, y - 1, lz);
            let wall717 = null;
            if (!(below717 && BLOCKS[below717].solid))
              for (const [ax, az] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
                const nb717 = local(lx + ax, y, lz + az);
                if (nb717 && BLOCKS[nb717].solid) { wall717 = [ax, az]; break; }
              }
            if (!wall717) {
              box(6, 0.44, 0, 0.44, 0.56, 0.36, 0.56, 0.92, 0.68, 0.44); // stick 696 brighter
              box(6, 0.42, 0.36, 0.42, 0.58, 0.46, 0.58, 0.55, 0.40, 0.27); // charred head
              box(13, 0.40, 0.46, 0.40, 0.60, 0.62, 0.60, 1.90, 0.86, 0.22, true); // flame 696 emissive-flat
              box(13, 0.45, 0.62, 0.45, 0.55, 0.74, 0.55, 2.00, 1.35, 0.45, true); // core
              box(13, 0.475, 0.74, 0.475, 0.525, 0.82, 0.525, 1.80, 1.05, 0.36, true); // tip
            } else {
              const [wx, wz] = wall717;
              const at717 = (tile, off, y0, y1, half, tr, tg, tb, flat = false) => {
                const cx = 0.5 + wx * off, cz = 0.5 + wz * off;
                box(tile, cx - half, y0, cz - half, cx + half, y1, cz + half,
                  tr, tg, tb, flat);
              };
              // iron bracket plate flat on the wall face
              if (wz) box(11, 0.38, 0.02, wz < 0 ? 0 : 0.94, 0.62, 0.36,
                wz < 0 ? 0.06 : 1, 0.34, 0.32, 0.36);
              else box(11, wx < 0 ? 0 : 0.94, 0.02, 0.38,
                wx < 0 ? 0.06 : 1, 0.36, 0.62, 0.34, 0.32, 0.36);
              // stepped diagonal: foot at the wall, head out in the room
              at717(6, 0.38, 0.04, 0.22, 0.06, 0.92, 0.68, 0.44);
              at717(6, 0.27, 0.18, 0.38, 0.06, 0.92, 0.68, 0.44);
              at717(6, 0.16, 0.34, 0.54, 0.06, 0.92, 0.68, 0.44);
              at717(6, 0.13, 0.50, 0.60, 0.08, 0.55, 0.40, 0.27); // charred head
              at717(13, 0.11, 0.58, 0.76, 0.10, 1.90, 0.86, 0.22, true); // flame
              at717(13, 0.11, 0.74, 0.88, 0.05, 2.00, 1.35, 0.45, true); // core
              at717(13, 0.11, 0.86, 0.95, 0.025, 1.80, 1.05, 0.36, true); // tip
            }
            continue;
          }
          const def = BLOCKS[b];
          const interior = lx > 0 && lx < CHUNK_SIZE - 1 && lz > 0 && lz < CHUNK_SIZE - 1;
          for (let fi = 0; fi < 6; fi++) {
            const face = FACES[fi];
            let n;
            if (interior && y > 0 && y < WORLD_HEIGHT - 1) {
              n = data[idx + (fi === 0 ? -1 : fi === 1 ? 1 : fi === 2 ? -STRIDE_Y : fi === 3 ? STRIDE_Y : fi === 4 ? -CHUNK_SIZE : CHUNK_SIZE)];
            } else {
              n = local(lx + face.dir[0], y + face.dir[1], lz + face.dir[2]);
            }
            if (n && ((BLOCKS[n].opaque && !(fancyLeaves && n === 6)) || (n === b && !(fancyLeaves && b === 6)))) continue; // hidden face
            let tile = def.tiles[face.kind];
            // Baked per-vertex ambient occlusion (Minecraft-style corner
            // darkening): neighbours in the face plane occlude the vertex.
            const aoF = [0.52, 0.70, 0.85, 1.0];
            const tang = [0,1,2].filter(a => face.dir[a] === 0);
            const nb = [lx + face.dir[0], y + face.dir[1], lz + face.dir[2]];
            const opaqueAt = (c) => { const n = local(c[0], c[1], c[2]);
              return !!(n && BLOCKS[n] && BLOCKS[n].opaque); };
            const ao = face.corners.map(c => {
              const s1 = c[tang[0]] ? 1 : -1, s2 = c[tang[1]] ? 1 : -1;
              const a = [...nb]; a[tang[0]] += s1;
              const b2 = [...nb]; b2[tang[1]] += s2;
              const cc = [...nb]; cc[tang[0]] += s1; cc[tang[1]] += s2;
              const o1 = opaqueAt(a), o2 = opaqueAt(b2), oc = opaqueAt(cc);
              return aoF[(o1 && o2) ? 0 : 3 - (o1 + o2 + oc)];
            });
            // Depth gradient: underground/cave faces darken with depth;
            // glow blocks stay warm-bright (emissive feel, no extra lights).
            const topHere = colTop[(lz + 1) * (CHUNK_SIZE + 2) + (lx + 1)];
            // 696 interior/cave lighting: a side face's sky exposure is
            // the NEIGHBOUR column's top (cliff/slope faces stay bright,
            // cave/hut walls darken by how far the roof is above them);
            // top/bottom faces use their own column. Deeper floor and
            // steeper falloff — probe696 sealed room at noon was bright
            // blue-grey (wall 52,59,60, floor 62,71,78) and the deep
            // cave floor read 75,57,56 at noon vs 31,16,18 at midnight.
            const nbTop696 = face.kind === 'side'
              ? colTop[(lz + face.dir[2] + 1) * (CHUNK_SIZE + 2) + (lx + face.dir[0] + 1)]
              : topHere;
            // 696b ceiling underside: own column top is the roof
            // itself (depth 0, sealed-room ceiling stayed noon-bright
            // 55,62,63). Enclosed ceilings have roofed neighbours;
            // an open overhang/canopy edge has low neighbours and
            // keeps its bounce light.
            const depthBelow = face.kind === 'bottom'
              ? Math.max(0, topHere - y, Math.min(
                  colTop[(lz + 1) * (CHUNK_SIZE + 2) + lx],
                  colTop[(lz + 1) * (CHUNK_SIZE + 2) + lx + 2],
                  colTop[lz * (CHUNK_SIZE + 2) + lx + 1],
                  colTop[(lz + 2) * (CHUNK_SIZE + 2) + lx + 1]) - y + 3)
              : Math.max(0, nbTop696 - y);
            const skyF = (b === 12 || b === 212) ? 1
              : Math.max(0.18, 1 - depthBelow * 0.11);
            const shade = b === 12 ? (face.kind === 'bottom' ? 2.6 : 2.0) : face.shade;
            // Per-block tint: subtle deterministic jitter kills the flat
            // tiled look; grass/leaves get biome patch hue (yellow-green
            // to deep green) from low-frequency noise.
            const wx = x0 + lx, wz = z0 + lz;
            const jit = 0.985 + hash3(wx, y, wz, 811) * 0.03; // 0.0.0.121 no checkerboard
            let tr = jit, tg = jit, tb = jit;
            if (b === 1 || b === 6) {
              const patch = patchAt(wx, wz, 813, 0.045, 300, -300); // 130 cached
              tr *= 0.90 + patch * 0.22; tg *= 0.97 + patch * 0.06; tb *= 0.88 + patch * 0.16;
              // 690 gradient tint (probe692: wetland stepped only
              // the red channel at an invisible line and stayed
              // plains lime; dry grass never yellowed before sand).
              // Wet side deepens to teal, dry side to olive-straw,
              // leaves follow at reduced strength.
              const dry = dryOf(wx, wz);
              // spawn clearing keeps its colour (dryness there is
              // wetland-low); wet tint fades in past it
              const wetF = smooth(clamp((0.46 - dry) / 0.16, 0, 1)) *
                smooth(clamp((Math.hypot(wx, wz) - 14) / 12, 0, 1));
              const dryF = smooth(clamp((dry - 0.52) / 0.16, 0, 1));
              const k = b === 6 ? 0.65 : 1;
              tr *= (1 - 0.70 * wetF * k) * (1 + 0.90 * dryF * k);
              tg *= (1 - 0.45 * wetF * k) * (1 - 0.15 * dryF * k);
              tb *= (1 + 0.28 * wetF * k) * (1 - 0.65 * dryF * k);
              if (b === 6) { const v = 0.94 + hash3(wx, y, wz, 815) * 0.12; tr *= v; tg *= v; tb *= v;
                if (face.kind === 'top') { tr *= 1.22; tg *= 1.30; tb *= 1.05; } // 688 sunlit crown
                if (patch > 0.80) { tr *= 1.9; tg *= 0.95; tb *= 0.45; } } // autumn canopy patches
            } else if (b === 98) { // 698 white wool: warm cream, texture not clipped white
              tr *= 1.16; tg *= 1.09; tb *= 0.92;
            } else if (b === 13) { // 698 snow: icy blue against wool cream
              tr *= 0.90; tg *= 0.97; tb *= 1.12;
            } else if (b === 7 && y >= 14) { // 698 dry sand warm gold; shore/seabed grades below keep theirs
              tr *= 1.10; tg *= 0.96; tb *= 0.74;
            } else if (b === 86) { // farmland: wet dark, dry dusty
              // 710: probe712 wet (water-adjacent, hydrated) and dry
              // farmland were pixel-identical dark brown, so a player
              // could not tell a hydrated field from a thirsty one.
              // Same hydration rule as farmHydrated (water within 4,
              // same level or one above), cached per cell per mesh.
              const fk = lx + ',' + y + ',' + lz;
              let wetFarm = farmWetCache.get(fk);
              if (wetFarm === undefined) { wetFarm = false;
                for (let fdx = -4; fdx <= 4 && !wetFarm; fdx++)
                for (let fdz = -4; fdz <= 4; fdz++) {
                  const wb = local(lx + fdx, y, lz + fdz);
                  const wb2 = local(lx + fdx, y + 1, lz + fdz);
                  if (wb === 16 || wb === 17 || wb2 === 16 || wb2 === 17) { wetFarm = true; break; } }
                farmWetCache.set(fk, wetFarm); }
              if (wetFarm) { tr *= 0.50; tg *= 0.38; tb *= 0.30; }
              else { tr *= 0.92; tg *= 0.74; tb *= 0.55; }
            } else if (b === 241) { // stripped log: pale smooth wood
              // 711: probe713d log/stripped/planks columns -- stripped
              // was indistinguishable from log (same dark bark grain,
              // 1.85 tint lost to tone mapping). Bleach much harder
              // and warm it toward plank tan so the side reads as
              // bare pale wood at noon and midnight alike.
              if (face.kind === 'side') { tr *= 3.10; tg *= 2.55; tb *= 1.70; }
              else { tr *= 1.45; tg *= 1.30; tb *= 1.00; }
            } else if (b === 4) { // occasional pale birch-like trunk column
              if (hash2(wx, wz, 819) < 0.16) { tr *= 1.55; tg *= 1.48; tb *= 1.32; }
              else if (face.kind === 'side') { tr *= 1.28; tg *= 1.16; tb *= 1.00; } // 698 bark grain readable
            } else if (b === 34) { // coal ore: stone darkened toward black flecks
              const v = 0.38 + hash3(wx, y, wz, 821) * 0.30; tr *= v; tg *= v; tb *= v * 1.05;
            } else if (b === 46) { // diamond ore: stone cooled toward cyan flecks
              const v = 0.85 + hash3(wx, y, wz, 825) * 0.35; tr *= v * 0.55; tg *= v * 1.25; tb *= v * 1.35;
            } else if (b === 52) { // gold ore: stone warmed toward bright yellow flecks
              const v = 0.85 + hash3(wx, y, wz, 827) * 0.35; tr *= v * 1.55; tg *= v * 1.28; tb *= v * 0.38;
            } else if (b === 39) { // iron ore: stone warmed toward tan flecks
              const v = 0.85 + hash3(wx, y, wz, 823) * 0.35; tr *= v * 1.25; tg *= v * 0.92; tb *= v * 0.72;
            } else if (b === 149) { // lapis ore: stone toward deep blue flecks
              const v = 0.85 + hash3(wx, y, wz, 829) * 0.35; tr *= v * 0.42; tg *= v * 0.62; tb *= v * 1.85;
            } else if (b === 180) { // emerald ore: stone toward bright green flecks
              const v = 0.85 + hash3(wx, y, wz, 833) * 0.35; tr *= v * 0.72; tg *= v * 1.08; tb *= v * 0.85;
            } else if (b === 199) { // redstone ore: stone toward glowing red flecks
              const v = 0.85 + hash3(wx, y, wz, 843) * 0.35; tr *= v * 1.85; tg *= v * 0.38; tb *= v * 0.36;
            } else if (b === 211) { // unlit lamp: dull amber-brown
              tr *= 0.95; tg *= 0.62; tb *= 0.38;
            } else if (b === 212) { // lit lamp: bright warm glow
              tr *= 1.85; tg *= 1.25; tb *= 0.62;
            } else if (b === 203) { // block of redstone: deep red
              tr *= 1.55; tg *= 0.30; tb *= 0.28;
            } else if (b === 15) { // 702 crafting top grid washed out at noon
              if (face.kind === 'top') { tr *= 0.80; tg *= 0.78; tb *= 0.76; }
            } else if (b === 151) { // obsidian: near-black purple glass
              const v = 0.30 + hash3(wx, y, wz, 831) * 0.14; tr *= v * 0.85; tg *= v * 0.62; tb *= v * 1.35;
            } else if (b === 158) { // iron block: pale steel
              tr *= 1.45; tg *= 1.48; tb *= 1.55;
            } else if (b === 191) { // gold block: rich yellow
              tr *= 1.85; tg *= 1.45; tb *= 0.42;
            } else if (b === 192) { // diamond block: bright cyan
              tr *= 0.62; tg *= 1.55; tb *= 1.70;
            } else if (b === 193) { // emerald block: vivid green
              tr *= 0.42; tg *= 1.55; tb *= 0.72;
            } else if (b === 194) { // lapis block: deep blue
              tr *= 0.34; tg *= 0.55; tb *= 1.85;
            } else if (b === 195) { // coal block: near black
              tr *= 0.24; tg *= 0.24; tb *= 0.26;
            } else if (b === 188) { // mossy stone bricks: green creeping tint
              const v = 0.75 + hash3(wx, y, wz, 839) * 0.45; tr *= v * 0.62; tg *= v * 1.18; tb *= v * 0.55;
            } else if (b === 189) { // cracked stone bricks: darkened, worn
              const v = 0.55 + hash3(wx, y, wz, 841) * 0.25; tr *= v; tg *= v; tb *= v * 1.04;
            } else if (b === 36) { // furnace: sooty warm brick
              tr *= 0.72; tg *= 0.58; tb *= 0.50;
            } else if (b === 147) { // TNT: red sides, pale top (original tint)
              if (face.kind === 'top') { tr *= 1.1; tg *= 0.9; tb *= 0.68; } // 566
              else { tr *= 1.5; tg *= 0.2; tb *= 0.16; } // 566 deep red, not pink
            } else if (b === 3 || b === 10 || b === 11) {
              const v = 0.92 + hash3(wx, y, wz, 817) * 0.14; tr *= v; tg *= v; tb *= v * 1.02;
              if (b === 3 && y >= 14) { // 689 sunlit cliff rock
                const patch = patchAt(wx, wz, 899, 0.05, 700, -700);
                const lift = 1.14 + patch * 0.22;
                tr *= lift; tg *= lift; tb *= lift * 0.98;
                if (dryOf(wx, wz) > 0.58) { // 690 warm dry rock, graded in
                  tr *= 1.22; tg *= 1.05; tb *= 0.80; }
                if (face.kind === 'side' && y % 4 === 0) {
                  tr *= 0.88; tg *= 0.88; tb *= 0.92; } // strata band
                if (face.kind === 'top') { tr *= 1.06; tg *= 1.06; tb *= 1.04; }
              }
              if (b === 3 && y <= 6) { const dk = 0.60 + y * 0.055; // 686 deep stone
                tr *= dk; tg *= dk; tb *= dk * 1.08; }
            }
            // 0.0.0.20 terrain variety (visual only, no block/gen change):
            if (b === 1 && face.kind === 'top') {
              // 162 Azure: random dirt fix — the worn-dirt path
              // contour read as scattered dirt blocks in grass.
              // Gentle grass tint variation only, never dirt tile.
              const pv = patchAt(wx, wz, 855, 0.04, -500, 500); // 130 cached
              const gv = 0.94 + pv * 0.12; tr *= gv; tg *= 0.97 + pv * 0.08; tb *= gv;
            } else if (b === 14 && y <= 11) {
              // 687 seabed gravel: pale blue-grey, not a black trench
              // wall (probe689 lookdown: patch edges near-black).
              tr *= 0.95; tg *= 1.05; tb *= 1.25; // 695 was pale plain
            } else if (b === 7 && face.kind === 'top') {
              // Shore gradient: wet dark sand at water level, pale dry above.
              if (y <= 11) { tr *= 0.62; tg *= 0.74; tb *= 0.82; } // 687/695 seabed sand, not snow
              else if (y === 12) { tr *= 0.70; tg *= 0.66; tb *= 0.60; }
              else if (y === 13) { tr *= 0.88; tg *= 0.85; tb *= 0.80; }
              else { const sv = 0.94 + patchAt(wx, wz, 857, 0.05, 600, -600) * 0.14; // 542 dry-sand patches break flat bands
                tr *= 1.02 * sv; tg *= 1.04 * sv; tb *= 1.10 * sv; } // 698 base tint already warm
            } else if (b === 13 && face.kind === 'top') {
              const v = 0.96 + hash3(wx, y, wz, 835) * 0.10; tr *= v * 0.97; tg *= v; tb *= v * 1.08; // snow sparkle tint
            } else if (b === 6 && patchAt(wx, wz, 837, 0.03, -400, 400) > 0.87) { // 130 cached
              tr *= 2.1; tg *= 0.95; tb *= 1.55; // rare blossom canopy patch
            }
            // 695 seabed depth grade + caustic web (probe695 lookdown:
            // deep sand/gravel washed pale as snow, centre 156,173,175,
            // no light pattern on the floor at all). Faces exposed to
            // water darken/blue with depth; top faces get a baked
            // caustic web (the animated surface shader sells motion).
            if (y <= 11 && (n === 16 || n === 17)) {
              // 695b first pass still saturated pale under noon sun
              // (centre unchanged 155,172,171): grade harder, and the
              // web needs a dark base to read against.
              const depF = clamp((12 - y) / 7, 0, 1);
              tr *= 1 - 0.66 * depF; tg *= 1 - 0.48 * depF; tb *= 1 - 0.24 * depF; // 695c
              if (face.kind === 'top') {
                const c = patchAt(wx, wz, 907, 0.55, 300, 300);
                const web = Math.pow(Math.max(0, 1 - Math.abs(c - 0.5) * 3.2), 2);
                const lift = 0.72 + web * 0.62 * (1 - depF * 0.45);
                tr *= lift * 0.92; tg *= lift; tb *= lift * 1.04;
              }
            }
            tr *= skyF; tg *= skyF; tb *= skyF; // 696 daylight occluded, block light is not
            if (glowPts.length && b !== 12) {
              let glow = 0, glowR = 1, glowG = 0.72, glowB = 0.38;
              const gx = Math.floor((lx + 0.5) / 8), gy = Math.floor((y + 0.5) / 8), gz = Math.floor((lz + 0.5) / 8);
              for (let ax = gx - 1; ax <= gx + 1 && glow < 1; ax++)
              for (let ay = gy - 1; ay <= gy + 1 && glow < 1; ay++)
              for (let az = gz - 1; az <= gz + 1 && glow < 1; az++) {
                const bucket = glowGrid.get(ax + ',' + ay + ',' + az);
                if (!bucket) continue;
                for (const gp of bucket) {
                  const dx = gp[0] - (lx + 0.5), dy = gp[1] - (y + 0.5), dz = gp[2] - (lz + 0.5);
                  const d2 = dx * dx + dy * dy + dz * dz;
                  if (d2 < 81) { let gv = (1 - Math.sqrt(d2) / 9) * gp[3];
                    if (gv > glow) {
                      // 696 through-wall attenuation: sample the segment
                      // glow->face; an opaque cell between (endpoints
                      // excluded) cuts the baked light to a spill.
                      // 696b aim at the face centre, not the block
                      // centre: block-centre segments dipped into the
                      // floor/ceiling plane and attenuated the torch
                      // pool itself (floor 81->52 at midnight).
                      const fx696 = lx + 0.5 + face.dir[0] * 0.5;
                      const fy696 = y + 0.5 + face.dir[1] * 0.5;
                      const fz696 = lz + 0.5 + face.dir[2] * 0.5;
                      const steps696 = Math.max(2, Math.ceil(Math.sqrt(d2) * 2));
                      for (let si = 1; si < steps696; si++) {
                        const tt = si / steps696;
                        if (tt < 0.15 || tt > 0.88) continue;
                        const sy696 = Math.floor(gp[1] + (fy696 - gp[1]) * tt);
                        // light travels under a ceiling plane / over
                        // a floor plane: same-row samples are the
                        // plane itself, not a wall between.
                        if (face.kind === 'bottom' && sy696 === y) continue;
                        if (face.kind === 'top' && sy696 === Math.floor(gp[1])) continue;
                        const oc = local(Math.floor(gp[0] + (fx696 - gp[0]) * tt),
                          sy696,
                          Math.floor(gp[2] + (fz696 - gp[2]) * tt));
                        if (oc && BLOCKS[oc]?.opaque &&
                            !(oc === 12 || oc === 212)) { gv *= 0.16; break; }
                      }
                      if (gv > glow) { glow = gv; glowR = gp[4]; glowG = gp[5]; glowB = gp[6]; } } }
                }
              }
              if (glow > 0) {
                // 696 baked glow is vertex tint multiplied by night
                // lighting, so at 1.15 a ceiling beside a glow block
                // read 20,19,18 at midnight and a torch 12 blocks
                // away left no pool. Stronger, and bottom faces
                // (ceilings over torches/glow) lift most.
                const g = Math.min(1.9, glow * glow * 1.9) *
                  (face.kind === 'bottom' ? 1.7 : 1);
                tr += g * glowR; tg += g * glowG; tb += g * glowB; }
            }
            if (vCount + 4 > cap) grow();
            const ndx = vCount;
            const tCol = tile % 4, tRow = Math.floor(tile / 4);
            let ci = 0;
            for (const c of face.corners) {
              const vShade = shade * (b === 12 ? 1 : ao[ci++]);
              const vi = vCount * 3, ui = vCount * 2;
              positions[vi] = lx + c[0]; positions[vi + 1] = y + c[1]; positions[vi + 2] = lz + c[2];
              normals[vi] = face.dir[0]; normals[vi + 1] = face.dir[1]; normals[vi + 2] = face.dir[2];
              let u = face.dir[1] !== 0 ? c[0] : (face.dir[0] !== 0 ? c[2] : c[0]);
              let v = face.dir[1] !== 0 ? c[2] : c[1];
              // 698 mirror per block so patches do not stamp the
              // same cracks/spots/stones identically on every block.
              if ([1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 13, 14, 161].includes(b) &&
                  hash3(wx, y, wz, 851) > 0.5) u = 1 - u;
              if (face.dir[1] !== 0 && [2, 3, 6, 7, 10, 11, 13, 14].includes(b) &&
                  hash3(wx, y, wz, 853) > 0.5) v = 1 - v;
              const inset = 0.5 / 64;
              uvs[ui] = (tCol + inset + u * (1 - 2 * inset)) / 4;
              uvs[ui + 1] = 1 - (tRow + 1 - (inset + v * (1 - 2 * inset))) / 5;
              colours[vi] = vShade * tr;
              colours[vi + 1] = (b === 12 ? vShade * 0.88 : vShade) * tg;
              colours[vi + 2] = (b === 12 ? vShade * 0.62 : vShade) * tb;
              vCount++;
            }
            if (ao[0] + ao[3] > ao[1] + ao[2]) { // flip diagonal for clean AO interpolation
              indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
              indices[iCount++] = ndx; indices[iCount++] = ndx + 3; indices[iCount++] = ndx + 2;
            } else {
              indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
              indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 3;
            }
          }
        }
      }
    }
    // Ground decoration: grass tufts + occasional flowers on exposed grass.
    // Cross quads, vertex-colour gradient, no collision. Deterministic.
    {
      const quad = (cx, cy, cz, dx, dz, wHalf, hgt, tile, r, g, bcol, topMul) => {
        if (vCount + 4 > cap) grow();
        const ndx = vCount, tCol = tile % 4, tRow = Math.floor(tile / 4);
        const corners = [
          [cx - dx * wHalf, cy, cz - dz * wHalf, 0, 0, topMul * 0.66],
          [cx + dx * wHalf, cy, cz + dz * wHalf, 1, 0, topMul * 0.66],
          [cx + dx * wHalf, cy + hgt, cz + dz * wHalf, 1, 1, topMul],
          [cx - dx * wHalf, cy + hgt, cz - dz * wHalf, 0, 1, topMul]];
        for (const c of corners) {
          const vi = vCount * 3, ui = vCount * 2;
          positions[vi] = c[0]; positions[vi + 1] = c[1]; positions[vi + 2] = c[2];
          normals[vi] = 0; normals[vi + 1] = 1; normals[vi + 2] = 0;
          const inset = 0.5 / 64;
          uvs[ui] = (tCol + inset + c[3] * (1 - 2 * inset)) / 4;
          uvs[ui + 1] = 1 - (tRow + 1 - (inset + c[4] * (1 - 2 * inset))) / 5;
          colours[vi] = r * c[5]; colours[vi + 1] = g * c[5]; colours[vi + 2] = bcol * c[5];
          vCount++;
        }
        indices[iCount++] = ndx; indices[iCount++] = ndx + 1; indices[iCount++] = ndx + 2;
        indices[iCount++] = ndx; indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 3;
        indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1; indices[iCount++] = ndx;
        indices[iCount++] = ndx + 3; indices[iCount++] = ndx + 2; indices[iCount++] = ndx;
      };
      const flatQuad = (cx, cy, cz, half, tile, r, g, bcol) => { // pebble / shell slab
        if (vCount + 4 > cap) grow();
        const ndx = vCount, tCol = tile % 4, tRow = Math.floor(tile / 4);
        const cs = [[-1,-1,0,0],[1,-1,1,0],[1,1,1,1],[-1,1,0,1]];
        for (const c of cs) {
          const vi = vCount * 3, ui = vCount * 2;
          positions[vi] = cx + c[0] * half; positions[vi + 1] = cy; positions[vi + 2] = cz + c[1] * half;
          normals[vi] = 0; normals[vi + 1] = 1; normals[vi + 2] = 0;
          const inset = 0.5 / 64;
          uvs[ui] = (tCol + inset + c[2] * (1 - 2 * inset)) / 4;
          uvs[ui + 1] = 1 - (tRow + 1 - (inset + c[3] * (1 - 2 * inset))) / 5;
          colours[vi] = r; colours[vi + 1] = g; colours[vi + 2] = bcol;
          vCount++;
        }
        indices[iCount++] = ndx; indices[iCount++] = ndx + 2; indices[iCount++] = ndx + 1;
        indices[iCount++] = ndx; indices[iCount++] = ndx + 3; indices[iCount++] = ndx + 2;
      };
      let decorCount = 0;
      yield; // 131 slice before decor
      for (let lz = 0; lz < CHUNK_SIZE; lz++) { yield; // 723 decor slice per row
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        if (decorCount >= 110) break; // hard cap: phone triangle budget
        let top = colTop[(lz + 1) * (CHUNK_SIZE + 2) + (lx + 1)];
        if (top < 0 || top >= WORLD_HEIGHT - 1) continue;
        let topBlock = data[(top * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
        let underCanopy = false;
        if (topBlock === 6 || topBlock === 4) { // 688 forest floor
          for (let y = top - 1; y >= Math.max(1, top - 11); y--) {
            const b = data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
            if (b === 1 && data[((y + 1) * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] === 0) {
              top = y; topBlock = 1; underCanopy = true; break;
            }
            if (b && b !== 6 && b !== 4) break;
          }
          if (!underCanopy) continue;
        }
        if (topBlock !== 1 && topBlock !== 7 && topBlock !== 14 &&
            topBlock !== 2) continue; // 690 mud decor
        const aboveTop = local(lx, top + 1, lz);
        // 687 seabed decor needs water above, land decor air above
        // (probe689: above-seabed census was water only, no plants).
        const submerged = aboveTop === 16 && top < 12 &&
          (topBlock === 7 || topBlock === 14);
        if (aboveTop !== 0 && !submerged) continue;
        const wx = x0 + lx, wz = z0 + lz;
        const h = hash3(wx, top, wz, 821);
        const ox = 0.25 + hash3(wx, top, wz, 823) * 0.5;
        const oz = 0.25 + hash3(wx, top, wz, 825) * 0.5;
        const meadow = fbm(wx * 0.05 - 700, wz * 0.05 + 700, 2, 833);
        const decorDry = dryAt(wx, wz); // 690 blended decor
        const wetF = smooth(clamp((0.46 - decorDry) / 0.16, 0, 1));
        const dryF = smooth(clamp((decorDry - 0.52) / 0.16, 0, 1));
        const wet = wetF > 0.5;
        const spawnMeadow = Math.hypot(wx, wz) < 15 ? 1 : 0; // 691
        const flowerP = (meadow > 0.62 ? 0.14 : 0.035) *
          (1 - 0.7 * wetF) * (1 - 0.85 * dryF) * (1 + 2.4 * spawnMeadow);
        const tuftP = Math.max(0.035,
          0.11 + 0.09 * wetF - 0.065 * dryF + 0.15 * spawnMeadow);
        if (submerged && h < 0.20) { // 687 seagrass / kelp / shells
          decorCount++;
          const v = (0.85 + hash3(wx, top, wz, 867) * 0.35) *
            (1 - 0.45 * clamp((12 - top) / 7, 0, 1)); // 695 deep kelp/seagrass dimmer
          if (top <= 7 && meadow > 0.58 && h < 0.10) {
            // kelp: segmented stalk rising toward the surface,
            // never poking through it (top+segs <= 12).
            const segs = Math.min(2 + Math.floor(hash3(wx, top, wz, 869) * 3),
              11 - top);
            for (let sg = 0; sg < segs; sg++) {
              const sway = Math.sin(sg * 1.1 + hash3(wx, top, wz, 871) * 6) * 0.07 * sg;
              const ww = 0.13 - sg * 0.015;
              quad(lx + ox + sway, top + 1 + sg * 0.92, lz + oz, 1, 0, ww, 0.98, 7,
                0.16 * v, 0.52 * v, 0.30 * v, 1.05);
              quad(lx + ox + sway, top + 1 + sg * 0.92, lz + oz, 0, 1, ww, 0.98, 7,
                0.16 * v, 0.52 * v, 0.30 * v, 1.05);
            }
          } else if (h < 0.16) { // seagrass tuft cluster
            const stalks = [[0, 0, 0.62], [0.15, 0.09, 0.45], [-0.12, 0.13, 0.36]];
            stalks.forEach(([sox, soz, sh], si) => {
              const hh = sh * (0.85 + hash3(wx + si, top, wz, 873) * 0.35);
              quad(lx + ox + sox, top + 1, lz + oz + soz, 1, 0, 0.075, hh, 7,
                0.14 * v, 0.58 * v, 0.38 * v, 1.1);
              quad(lx + ox + sox, top + 1, lz + oz + soz, 0, 1, 0.075, hh * 0.92, 7,
                0.14 * v, 0.58 * v, 0.38 * v, 1.1);
            });
          } else { // shell cluster on the seabed
            flatQuad(lx + ox, top + 1.03, lz + oz, 0.11, 13, 1.25 * v, 0.95 * v, 0.85 * v);
            flatQuad(lx + 1 - ox, top + 1.02, lz + 1 - oz, 0.08, 13, 1.15 * v, 0.80 * v, 0.78 * v);
          }
        } else if (topBlock === 7 && top >= 12 && top <= 13 &&
            h >= 0.13 && h < 0.18) { // 687 shells on shore sand
          decorCount++;
          const v = 0.9 + hash3(wx, top, wz, 875) * 0.3;
          flatQuad(lx + ox, top + 1.03, lz + oz, 0.11, 13, 1.3 * v, 1.0 * v, 0.88 * v);
          if (hash3(wx, top, wz, 877) > 0.45)
            flatQuad(lx + 1 - ox, top + 1.02, lz + 1 - oz, 0.08, 13, 1.2 * v, 0.85 * v, 0.82 * v);
        } else if (topBlock === 7 && top <= 13 && h < 0.13) { // shore reeds
          // 543 cluster of three sage stalks + brown cattail tip:
          // single saturated cross read as a neon green stick
          // lying on the sand (Azure 15:05).
          decorCount++;
          const v = 0.85 + hash3(wx, top, wz, 841) * 0.3;
          const stalks = [[0, 0, 0.95], [0.16, 0.10, 0.72], [-0.13, 0.14, 0.58]];
          stalks.forEach(([sox, soz, sh], si) => {
            const hh = sh * (0.85 + hash3(wx + si, top, wz, 859) * 0.3);
            quad(lx + ox + sox, top + 1, lz + oz + soz, 1, 0, 0.045, hh, 7, 0.36 * v, 0.58 * v, 0.30 * v, 1.08);
            quad(lx + ox + sox, top + 1, lz + oz + soz, 0, 1, 0.045, hh * 0.94, 7, 0.36 * v, 0.58 * v, 0.30 * v, 1.08);
            if (si === 0) { // cattail head on the tallest stalk
              quad(lx + ox + sox, top + 1 + hh - 0.22, lz + oz + soz, 1, 0, 0.055, 0.24, 13, 0.42, 0.26, 0.14, 1.0);
              quad(lx + ox + sox, top + 1 + hh - 0.22, lz + oz + soz, 0, 1, 0.055, 0.24, 13, 0.42, 0.26, 0.14, 1.0);
            }
          });
        } else if (topBlock === 2 && h < 0.20) { // 690 reeds on mud
          decorCount++;
          const v = 0.85 + hash3(wx, top, wz, 909) * 0.3;
          const stalks = [[0, 0, 0.92], [0.16, 0.10, 0.70], [-0.13, 0.14, 0.56]];
          stalks.forEach(([sox, soz, sh], si) => {
            const hh = sh * (0.85 + hash3(wx + si, top, wz, 911) * 0.3);
            quad(lx + ox + sox, top + 1, lz + oz + soz, 1, 0, 0.045, hh, 7, 0.20 * v, 0.56 * v, 0.34 * v, 1.08);
            quad(lx + ox + sox, top + 1, lz + oz + soz, 0, 1, 0.045, hh * 0.94, 7, 0.20 * v, 0.56 * v, 0.34 * v, 1.08);
            if (si === 0) {
              quad(lx + ox + sox, top + 1 + hh - 0.22, lz + oz + soz, 1, 0, 0.055, 0.24, 13, 0.42, 0.26, 0.14, 1.0);
              quad(lx + ox + sox, top + 1 + hh - 0.22, lz + oz + soz, 0, 1, 0.055, 0.24, 13, 0.42, 0.26, 0.14, 1.0);
            }
          });
        } else if (topBlock === 7 && top > 13 && decorDry > 0.54 &&
            h >= 0.03 && h < 0.05 + 0.05 * dryF) { // 690 dry shrub, ecotone in
          // probe687: dry desert was completely bare at any height.
          decorCount++;
          const v = 0.85 + hash3(wx, top, wz, 863) * 0.3;
          const hh = 0.34 + hash3(wx, top, wz, 865) * 0.18;
          quad(lx + ox, top + 1, lz + oz, 1, 0, 0.19, hh, 13,
            0.46 * v, 0.44 * v, 0.23 * v, 1.05);
          quad(lx + ox, top + 1, lz + oz, 0, 1, 0.19, hh * 0.9, 13,
            0.46 * v, 0.44 * v, 0.23 * v, 1.05);
          quad(lx + ox, top + 1 + hh * 0.55, lz + oz, 1, 0, 0.12,
            hh * 0.5, 13, 0.53 * v, 0.50 * v, 0.27 * v, 1.1);
        } else if (h < 0.025 && topBlock !== 1 || (topBlock === 1 && h >= 0.30 && h < 0.325)) { // pebble cluster
          decorCount++;
          const v = 0.95 + hash3(wx, top, wz, 843) * 0.40;
          flatQuad(lx + ox, top + 1.03, lz + oz, 0.12 + hash3(wx, top, wz, 845) * 0.10, 11, v, v, v * 1.04);
          if (hash3(wx, top, wz, 847) > 0.5)
            flatQuad(lx + 1 - ox, top + 1.02, lz + 1 - oz, 0.10, 11, v * 0.85, v * 0.85, v * 0.9);
        } else if (topBlock !== 1) {
          // sand/gravel: no tufts/flowers
        } else if (underCanopy && h < 0.30) { // 688 fern / mushroom / litter
          decorCount++;
          const v = 0.85 + hash3(wx, top, wz, 879) * 0.3;
          if (h < 0.16) { // fern: three arching blade clusters, deep green
            const stalks = [[0, 0, 0.52], [0.17, 0.08, 0.38], [-0.14, 0.12, 0.30]];
            stalks.forEach(([sox, soz, sh], si) => {
              const hh = sh * (0.85 + hash3(wx + si, top, wz, 881) * 0.35);
              quad(lx + ox + sox, top + 1, lz + oz + soz, 1, 0, 0.11, hh, 7,
                0.16 * v, 0.52 * v, 0.24 * v, 1.1);
              quad(lx + ox + sox, top + 1, lz + oz + soz, 0, 1, 0.11, hh * 0.9, 7,
                0.16 * v, 0.52 * v, 0.24 * v, 1.1);
            });
          } else if (h < 0.22) { // mushroom pair: pale stem, red cap
            quad(lx + ox, top + 1, lz + oz, 1, 0, 0.045, 0.20, 13, 1.25, 1.15, 0.95, 1.0);
            quad(lx + ox, top + 1, lz + oz, 0, 1, 0.045, 0.20, 13, 1.25, 1.15, 0.95, 1.0);
            flatQuad(lx + ox, top + 1.22, lz + oz, 0.13, 13, 1.45 * v, 0.30 * v, 0.26 * v);
            flatQuad(lx + 1 - ox, top + 1.13, lz + 1 - oz, 0.09, 13, 1.30 * v, 0.34 * v, 0.30 * v);
          } else { // leaf litter slabs in autumn browns
            flatQuad(lx + ox, top + 1.03, lz + oz, 0.17, 13, 0.85 * v, 0.52 * v, 0.24 * v);
            flatQuad(lx + 1 - ox, top + 1.02, lz + 1 - oz, 0.13, 13, 0.70 * v, 0.58 * v, 0.22 * v);
          }
        } else if (underCanopy) {
          // shaded ground: no meadow tufts/flowers under a crown
        } else if (h < tuftP) { // tuft, varied height/width/hue; some tall grass
          decorCount++;
          const v = 0.85 + hash3(wx, top, wz, 827) * 0.35;
          const tall = hash3(wx, top, wz, 849) > 0.82 - 0.20 * wetF;
          const hh = (tall ? 0.78 : 0.34 + hash3(wx, top, wz, 851) * 0.2) +
            0.14 * wetF - 0.08 * dryF; // 690 tufts grade with dryness
          const ww = tall ? 0.10 : 0.12 + hash3(wx, top, wz, 853) * 0.05;
          const tc = [0.40 - 0.20 * wetF + 0.30 * dryF,
            0.86 - 0.26 * wetF - 0.18 * dryF,
            0.34 + 0.06 * wetF - 0.14 * dryF];
          // 688 blade cluster (probe690: one solid slab read as a
          // dark cactus stick); narrow stalks, varied heights.
          const blades = [[0, 0, 1], [0.14, 0.07, 0.72], [-0.11, 0.12, 0.55]];
          blades.forEach(([sox, soz, sf], si) => {
            const bh = hh * sf * (0.85 + hash3(wx + si, top, wz, 883) * 0.3);
            const bw = Math.min(ww, 0.075);
            quad(lx + ox + sox, top + 1, lz + oz + soz, 1, 0, bw, bh, 7,
              tc[0] * v, tc[1] * v, tc[2] * v, 1.12);
            quad(lx + ox + sox, top + 1, lz + oz + soz, 0, 1, bw, bh * 0.92, 7,
              tc[0] * v, tc[1] * v, tc[2] * v, 1.12);
          });
        } else if (h < tuftP + flowerP) { // flower: green stem cross + coloured head
          decorCount++;
          const fh = 0.30 + hash3(wx, top, wz, 885) * 0.16;
          quad(lx + ox, top + 1, lz + oz, 1, 0, 0.05, fh, 0, 0.35, 0.85, 0.30, 1.1);
          quad(lx + ox, top + 1, lz + oz, 0, 1, 0.05, fh, 0, 0.35, 0.85, 0.30, 1.1); // 688 crossed stem
          const cols = [[1.5,0.35,0.35],[1.5,1.25,0.30],[1.45,1.45,1.45],[1.25,0.55,1.35]];
          // 688 species by meadow patch, not per-block confetti
          const c = cols[Math.floor(fbm(wx * 0.03 - 300, wz * 0.03 + 300, 2, 887) * 4) % 4];
          quad(lx + ox, top + 1 + fh - 0.04, lz + oz, 1, 0, 0.16, 0.20, 13, c[0], c[1], c[2], 1.15);
          quad(lx + ox, top + 1 + fh - 0.04, lz + oz, 0, 1, 0.16, 0.20, 13, c[0], c[1], c[2], 1.15);
          flatQuad(lx + ox, top + 1 + fh + 0.17, lz + oz, 0.09, 13,
            c[0] * 1.1, c[1] * 1.1, c[2] * 1.1); // sunlit petal top
        }
      } }
    }
    yield; // 131 slice before geometry upload
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions.slice(0, vCount * 3), 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals.slice(0, vCount * 3), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.slice(0, vCount * 2), 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colours.slice(0, vCount * 3), 3));
    geo.setIndex(new THREE.BufferAttribute(indices.slice(0, iCount), 1));
    // 150 tighter sphere (chunk maxY, not full world height) so
    // frustum culling actually rejects off-screen chunks.
    const bsTop = Math.max(8, (chunk.maxY ?? 24) + 2);
    geo.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(CHUNK_SIZE / 2, bsTop / 2, CHUNK_SIZE / 2),
      Math.hypot(CHUNK_SIZE, bsTop, CHUNK_SIZE) / 2);
    if (chunk.mesh) {
      chunk.mesh.geometry.dispose();
      chunk.mesh.geometry = geo;
    } else {
      chunk.mesh = new THREE.Mesh(geo, material);
      chunk.mesh.castShadow = true;
      chunk.mesh.receiveShadow = true;
      chunk.mesh.position.set(x0, 0, z0);
      chunk.mesh.matrixAutoUpdate = false;
      chunk.mesh.updateMatrix();
      scene.add(chunk.mesh);
    }
    // 131: only clear dirty if no edit landed while we were sliced;
    // the scheduler captured dirtyGen when the job started.
    if ((chunk.dirtyGen || 0) === (chunk._meshGen ?? -1)) chunk.dirty = false;
    chunk.fluidDirty = false;
    yield; // 131 slice before fluid meshes
    meshWater(chunk, 16, 17, waterMaterial, 'waterMesh', waterThrough, waterLevels, 8);
    yield;
    meshWater(chunk, 20, 21, lavaMaterial, 'lavaMesh', lavaThrough, lavaLevels, 4);
  }


  // Sloped fluid surface (0.0.0.106, Minecraft): a cell's surface height
  // follows its level (source = 0.875, thinnest flow = 0.125), and each
  // top corner averages the heights of the wet cells sharing it, so a
  // stream visibly slopes downhill instead of rendering as flat-topped
  // full blocks. Dry neighbours are ignored (a pool stays flat); a cell
  // with fluid above is full height so waterfall columns have no gaps.
  function meshWater(chunk, srcId, flowId, mat, meshKey, through, levels, maxLevel) {
    if (!scene || !mat) return;
    const { cx, cz, data } = chunk;
    // 131: dry chunk + no existing fluid mesh = nothing to do; the
    // full 12k-cell scan ran twice per remesh regardless.
    if (!chunk[meshKey] && !through.size) {
      let any = false;
      for (let i = 0; i < data.length; i++)
        if (data[i] === srcId || data[i] === flowId) { any = true; break; }
      if (!any) return;
    }
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    const pos = [], nor = [], idx = [], flo = [], lit = []; // 708/716
    // 716 sky exposure per column (highest opaque, own chunk data;
    // a fluid column's roof is always in its own chunk) + baked
    // glow points for water (torch/glow/lamp/lava in this chunk).
    const colTopF = new Int16Array(CHUNK_SIZE * CHUNK_SIZE).fill(-1);
    const glowGridF = new Map();
    {
      const maxYF = Math.min(chunk.maxY ?? 0, WORLD_HEIGHT - 1);
      let glowN = 0;
      for (let lz = 0; lz < CHUNK_SIZE; lz++)
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          for (let y = maxYF; y >= 0; y--) {
            const b = data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
            if (b && BLOCKS[b].opaque) { colTopF[lz * CHUNK_SIZE + lx] = y; break; }
          }
        }
      if (srcId === 16) for (let y = 0; y <= maxYF && glowN < 160; y++)
        for (let lz = 0; lz < CHUNK_SIZE && glowN < 160; lz++)
          for (let lx = 0; lx < CHUNK_SIZE && glowN < 160; lx++) {
            const b = data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
            const str = (b === 38 || b === 12 || b === 212) ? 1
              : (b === 20 || b === 21) ? 1.25 : 0;
            if (!str) continue;
            const gp = [lx + 0.5, y + 0.5, lz + 0.5, str];
            const k = Math.floor(gp[0] / 8) + ',' + Math.floor(gp[1] / 8) +
              ',' + Math.floor(gp[2] / 8);
            const arr = glowGridF.get(k);
            if (arr) arr.push(gp); else glowGridF.set(k, [gp]);
            glowN++;
          }
    }
    const lightAt = (lx, y, lz) => {
      const depth = colTopF[lz * CHUNK_SIZE + lx] - y;
      // Steeper than terrain skyF: the shader is unlit, so
      // terrain's 0.11/depth + 0.18 floor left aquifer slabs
      // glowing blue against black cave walls (probe718c).
      const sky = depth <= 0 ? 1 : Math.max(0.05, 1 - depth * 0.17);
      let glow = 0;
      if (glowGridF.size) {
        const gx = Math.floor((lx + 0.5) / 8), gy = Math.floor((y + 0.5) / 8),
          gz = Math.floor((lz + 0.5) / 8);
        for (let ax = gx - 1; ax <= gx + 1 && glow < 1; ax++)
        for (let ay = gy - 1; ay <= gy + 1 && glow < 1; ay++)
        for (let az = gz - 1; az <= gz + 1 && glow < 1; az++) {
          const bucket = glowGridF.get(ax + ',' + ay + ',' + az);
          if (!bucket) continue;
          for (const gp of bucket) {
            const dx = gp[0] - (lx + 0.5), dy = gp[1] - (y + 0.5),
              dz = gp[2] - (lz + 0.5), d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < 81) glow = Math.max(glow,
              (1 - Math.sqrt(d2) / 9) * gp[3]);
          }
        }
        glow = Math.min(1, glow * glow * 1.9); // terrain 696 curve
      }
      return [sky, glow];
    };
    const at = (lx, y, lz) => (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE && y >= 0 && y < WORLD_HEIGHT)
      ? data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] : getBlock(x0 + lx, y, z0 + lz);
    // Wet = source/flowing, or a flow-through cell (open door/ladder…)
    const wet = (lx, y, lz) => { const b = at(lx, y, lz);
      return b === srcId || b === flowId || through.has(key3(x0 + lx, y, z0 + lz)); };
    // Surface height of one wet cell; null when dry. Sources beyond the
    // simulation radius have no level entry and render full (pool-flat).
    const heightCache = new Map();
    const heightAt = (lx, y, lz) => {
      const ck = (lx + 2) + ',' + y + ',' + (lz + 2);
      if (heightCache.has(ck)) return heightCache.get(ck);
      let h = null;
      if (wet(lx, y, lz)) {
        if (wet(lx, y + 1, lz)) h = 1;
        else {
          const level = levels.get(key3(x0 + lx, y, z0 + lz)) ?? maxLevel;
          const t = Math.max(0, Math.min(1, (level - 1) / Math.max(1, maxLevel - 1)));
          h = 0.125 + t * 0.75;
        }
      }
      heightCache.set(ck, h);
      return h;
    };
    // Height of the top corner at (lx+cx, lz+cz): average of the wet
    // cells sharing that corner (read globally, so chunk seams match).
    const cornerHeight = (lx, y, lz, cx, cz, own) => {
      if (own >= 1) return 1; // waterfall column: no gap under the cell above
      let sum = 0, n = 0;
      for (const dx of [cx - 1, cx]) for (const dz of [cz - 1, cz]) {
        const h = heightAt(lx + dx, y, lz + dz);
        if (h !== null) { sum += h; n++; }
      }
      return n ? sum / n : own;
    };
    const yCap = Math.min(WORLD_HEIGHT - 1, Math.max(chunk.maxY ?? 0,
      srcId === 16 ? SEA_LEVEL : 0)); // 560, 687 sea surface always meshes
    for (let y = 0; y <= yCap; y++) for (let lz = 0; lz < CHUNK_SIZE; lz++) for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const own = heightAt(lx, y, lz);
      if (own === null) continue;
      // 724: enclosed fluid cell (every neighbour wet or opaque,
      // no waterfall seal to emit) produces zero faces -- skip the
      // flow/corner/light work below. Probe726 census: 79% of ocean
      // water cells and ~all underground lava cells are enclosed.
      {
        let enclosed724 = true;
        for (const face of FACES) {
          const nx = lx + face.dir[0], ny = y + face.dir[1],
            nz = lz + face.dir[2];
          if (wet(nx, ny, nz)) {
            if (face.dir[1] === 0 && own >= 1 &&
                (heightAt(nx, ny, nz) ?? 1) < 1) {
              enclosed724 = false; break; // seal quad needed
            }
          } else {
            const n = at(nx, ny, nz);
            if (!(n && BLOCKS[n] && BLOCKS[n].opaque)) {
              enclosed724 = false; break;
            }
          }
        }
        if (enclosed724) continue;
      }
      // 708 flow vector from the level gradient (same rule as
      // flowAt: open air pulls, a solid bank doesn't), falling flag
      // for stream cells with nothing solid under them.
      const myLevel = levels.get(key3(x0 + lx, y, z0 + lz)) ?? maxLevel;
      let fvx = 0, fvz = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nb = at(lx + dx, y, lz + dz);
        const nl = wet(lx + dx, y, lz + dz)
          ? (levels.get(key3(x0 + lx + dx, y, z0 + lz + dz)) ?? maxLevel)
          : (nb === 0 || nb === flowId ? 0 : myLevel);
        fvx += (myLevel - nl) * dx; fvz += (myLevel - nl) * dz;
      }
      fvx /= maxLevel * 0.5; fvz /= maxLevel * 0.5;
      const fmag = Math.hypot(fvx, fvz);
      if (fmag > 1) { fvx /= fmag; fvz /= fmag; }
      const falling = at(lx, y, lz) === flowId &&
        !(BLOCKS[at(lx, y - 1, lz)]?.solid) ? 1 : 0;
      // 708 shore corner: a bank cell sharing the corner at this
      // level, or falling fluid above it (splash ring at a fall's
      // foot). Interpolated across the top quad, so foam/crust
      // feathers from the edge instead of banding per cell.
      const cornerShore = (cx, cz) => {
        // 717: a bank touching only diagonally (well centre cell:
        // ring at every diagonal) made the whole 3x3 surface shore
        // foam -- probe719 well water read as pale tiled ice over
        // cobble. Edge-sharing bank = full foam, diagonal = weak.
        if (at(lx, y + 1, lz) === flowId) return 1; // splash under a fall
        let weak = 0;
        for (const dx of [cx - 1, cx]) for (const dz of [cz - 1, cz]) {
          if (!dx && !dz) continue;
          const b = at(lx + dx, y, lz + dz);
          const bank = (b && BLOCKS[b]?.opaque) ||
            at(lx + dx, y + 1, lz + dz) === flowId;
          if (!bank) continue;
          if (!dx || !dz) return 1;
          weak = 0.3;
        }
        return weak;
      };
      const corners = [0, 1].map(cx => [0, 1].map(cz => cornerHeight(lx, y, lz, cx, cz, own)));
      const cellLight = lightAt(lx, y, lz); // 716
      for (const face of FACES) {
        const nx = lx + face.dir[0], ny = y + face.dir[1], nz = lz + face.dir[2];
        const n = at(nx, ny, nz);
        const nWet = wet(nx, ny, nz);
        // Partial side quad sealing a waterfall column against low
        // flowing water beside it (otherwise a slit opens above the
        // neighbour's sloped surface).
        const seal = nWet && face.dir[1] === 0 && own >= 1 && (heightAt(nx, ny, nz) ?? 1) < 1;
        if ((nWet && !seal) || (n && BLOCKS[n] && BLOCKS[n].opaque)) continue;
        const ndx = pos.length / 3;
        for (const c of face.corners) {
          const top = corners[c[0]][c[2]];
          const bottom = seal ? cornerHeight(lx, y, lz, c[0], c[2], 0) : 0;
          pos.push(lx + c[0], y + (c[1] ? top : bottom), lz + c[2]);
          nor.push(face.dir[0], face.dir[1], face.dir[2]);
          flo.push(fvx, fvz, falling,
            face.dir[1] === 1 ? cornerShore(c[0], c[2]) : 0); // 708
          lit.push(cellLight[0], cellLight[1]); // 716
        }
        idx.push(ndx, ndx + 1, ndx + 2, ndx + 2, ndx + 1, ndx + 3);
      }
    }
    if (!idx.length) {
      if (chunk[meshKey]) { scene.remove(chunk[meshKey]); chunk[meshKey].geometry.dispose(); chunk[meshKey] = null; }
      return;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flo, 4)); // 708
    geo.setAttribute('aLight', new THREE.Float32BufferAttribute(lit, 2)); // 716
    geo.setIndex(idx);
    const bsTop2 = Math.max(8, (chunk.maxY ?? 24) + 2); // 150 culling
    geo.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(CHUNK_SIZE / 2, bsTop2 / 2, CHUNK_SIZE / 2),
      Math.hypot(CHUNK_SIZE, bsTop2, CHUNK_SIZE) / 2);
    if (chunk[meshKey]) { chunk[meshKey].geometry.dispose(); chunk[meshKey].geometry = geo; chunk[meshKey].material = mat; }
    else {
      chunk[meshKey] = new THREE.Mesh(geo, mat);
      chunk[meshKey].position.set(x0, 0, z0);
      chunk[meshKey].matrixAutoUpdate = false; chunk[meshKey].updateMatrix();
      chunk[meshKey].renderOrder = 3; // 150: frustumCulled stays true (was false)
      scene.add(chunk[meshKey]);
    }
  }

  function markDirtyAround(x, z, glowRadius = false) {
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
    const targets = [[cx, cz]];
    // 696 baked glow reaches 9 blocks: placing/removing a torch,
    // glow, lamp or lava near a border must relight the neighbour
    // chunk's border faces, not just the adjacent cell's chunk.
    const reach = glowRadius ? 9 : 1;
    if (lx < reach) targets.push([cx - 1, cz]);
    if (lx >= CHUNK_SIZE - reach) targets.push([cx + 1, cz]);
    if (lz < reach) targets.push([cx, cz - 1]);
    if (lz >= CHUNK_SIZE - reach) targets.push([cx, cz + 1]);
    if (glowRadius) {
      if (lx < reach && lz < reach) targets.push([cx - 1, cz - 1]);
      if (lx < reach && lz >= CHUNK_SIZE - reach) targets.push([cx - 1, cz + 1]);
      if (lx >= CHUNK_SIZE - reach && lz < reach) targets.push([cx + 1, cz - 1]);
      if (lx >= CHUNK_SIZE - reach && lz >= CHUNK_SIZE - reach) targets.push([cx + 1, cz + 1]);
    }
    // Corner-averaged fluid surfaces (0.0.0.106) also reach the
    // diagonal chunk from a chunk-corner cell.
    if ((lx === 0 || lx === CHUNK_SIZE - 1) && (lz === 0 || lz === CHUNK_SIZE - 1))
      targets.push([cx + (lx === 0 ? -1 : 1), cz + (lz === 0 ? -1 : 1)]);
    for (const [tx, tz] of targets) {
      const c = chunks.get(chunkKey(tx, tz));
      if (c) { c.dirty = true; c.dirtyGen = (c.dirtyGen || 0) + 1; }
    }
  }
  // Fluid-only remesh (0.0.0.106): level changes never affect solid
  // geometry, so re-sloping a stream shouldn't rebuild the whole chunk.
  function markFluidDirtyAround(x, z) {
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
    const targets = [[cx, cz]];
    if (lx === 0) targets.push([cx - 1, cz]);
    if (lx === CHUNK_SIZE - 1) targets.push([cx + 1, cz]);
    if (lz === 0) targets.push([cx, cz - 1]);
    if (lz === CHUNK_SIZE - 1) targets.push([cx, cz + 1]);
    if ((lx === 0 || lx === CHUNK_SIZE - 1) && (lz === 0 || lz === CHUNK_SIZE - 1))
      targets.push([cx + (lx === 0 ? -1 : 1), cz + (lz === 0 ? -1 : 1)]);
    for (const [tx, tz] of targets) {
      const c = chunks.get(chunkKey(tx, tz));
      if (c) c.fluidDirty = true;
    }
  }

  // ---- player helpers ------------------------------------------------------
  function playerPos() {
    try {
      const p = opts.getPlayerPos && opts.getPlayerPos();
      if (p && Number.isFinite(p.x)) return { x: p.x, y: p.y, z: p.z };
    } catch (e) { /* fall through */ }
    if (opts.camera && opts.camera.position) {
      const p = opts.camera.position;
      return { x: p.x, y: p.y - 1.62, z: p.z }; // eye -> feet approximation
    }
    return spawnPoint();
  }
  function playerVel() {
    try {
      const v = opts.getPlayerVel && opts.getPlayerVel();
      if (v && Number.isFinite(v.x)) return { x: v.x, y: v.y, z: v.z };
    } catch (e) { /* fall through */ }
    return { x: 0, y: 0, z: 0 };
  }
  function username() {
    try { return typeof opts.username === 'function' ? opts.username() : (opts.username || null); }
    catch (e) { return null; }
  }
  // 147 safe spawn (Azure: "world spawn weird between players,
  // sometimes illegal places"): the old fixed (0.5, terrain+1.01, 0.5)
  // ignored builds/edits at spawn, so players materialised inside
  // blocks, on fences/leaves, over lava, or stacked on each other.
  // A legal spawn cell: solid non-hazard support under the feet,
  // the full 0.6x1.8 player box clear of shaped blocks, feet/head
  // not in water or lava. safeSpawnNear searches rings around the
  // preferred cell, preferring close + similar height + unoccupied.
  const SPAWN_BAD_SUPPORT = new Set([6, 77, 78, 79, 99, 100, 101, 102,
    103, 104, 105, 106, 107, 108, 147, 16, 17, 20, 21]);
  function spawnCellFeet(cx, cy, cz) {
    // Returns feet Y if standing in cell (cx,cy,cz) is legal, else null.
    if (cy < 1 || cy > WORLD_HEIGHT - 2) return null;
    const sup = getBlock(cx, cy - 1, cz);
    // 154 Azure criteria: support is a SOLID FULL block (no slabs,
    // stairs, fences, beds, leaves…), feet+head cells completely
    // unobstructed (air only — no water, plants, torches, shapes).
    if (!sup || SPAWN_BAD_SUPPORT.has(sup) || !BLOCKS[sup]?.solid ||
        BLOCKS[sup].shape || (BLOCKS[sup].collisionHeight || 1) !== 1)
      return null;
    const feetY = cy;
    for (const yy of [cy, cy + 1])
      if (getBlock(cx, yy, cz) !== 0) return null;
    for (const ox of [-0.29, 0, 0.29]) for (const oz of [-0.29, 0, 0.29])
      for (const oy of [0.05, 0.9, 1.75])
        if (pointInShape(cx + 0.5 + ox, feetY + oy, cz + 0.5 + oz)) return null;
    return feetY + 0.01;
  }
  function isSpawnSafe(x, y, z) {
    if (![x, y, z].every(Number.isFinite)) return false;
    const fy = spawnCellFeet(Math.floor(x), Math.floor(y), Math.floor(z));
    return fy !== null && Math.abs(fy - y) < 0.6;
  }
  function safeSpawnNear(x, y, z, opts = {}) {
    const radius = opts.radius ?? 16;
    const avoid = (opts.avoid || []).filter((a) => a && Number.isFinite(a.x));
    const px = Math.floor(x), pz = Math.floor(z);
    const py = Number.isFinite(y) ? Math.floor(y) : groundHeight(px, pz) + 1;
    const occupied = (cx, cy, cz) => avoid.some((a) =>
      Math.abs(a.y - cy) < 2.2 &&
      (a.x - (cx + 0.5)) ** 2 + (a.z - (cz + 0.5)) ** 2 < 1.69);
    for (const respectAvoid of [true, false]) {
      let best = null;
      for (let r = 0; r <= radius; r++) {
        for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const cx = px + dx, cz = pz + dz;
          // Same level first (bed/cave spawns stay underground), then
          // the floor under the preferred level, then the surface.
          // 157 open-water columns (terrain under sea, no edits)
          // cannot host a surface spawn: skip their column scans
          // (the full ocean radius scan measured ~0.5s+).
          const openWater = terrainHeight(cx, cz) < SEA_LEVEL &&
            !editsByColumn.has(cx + ',' + cz);
          const ys = openWater && py > SEA_LEVEL ? [py]
            : [py, Math.floor(floorHeight(cx, py + 1, cz)) + 1,
               Math.floor(groundHeight(cx, cz)) + 1];
          for (const cy of [...new Set(ys)]) {
            const fy = spawnCellFeet(cx, cy, cz);
            if (fy === null) continue;
            if (respectAvoid && occupied(cx, fy, cz)) continue;
            const score = dx * dx + dz * dz + Math.abs(cy - py) * 6;
            if (!best || score < best.score)
              best = { x: cx + 0.5, y: fy, z: cz + 0.5, score };
          }
        }
        if (best && r >= 2) return { x: best.x, y: best.y, z: best.z };
      }
      if (best) return { x: best.x, y: best.y, z: best.z };
    }
    // 157 nothing legal in radius (open ocean / flooded build):
    // widen coarsely to 128 before giving up — the old fallback
    // returned seabed+1, i.e. spawning underwater and drowning,
    // which breaks the strict spawn criteria.
    // Coarse rings, nearest first, early exit (full-square scan
    // measured 0.6-1.7s headless — a respawn hitch).
    for (const R of [32, 48, 64, 96, 128]) {
      if (R <= radius) continue;
      let wide = null;
      for (let d = -R; d <= R; d += 4)
        for (const [dx, dz] of [[d, -R], [d, R], [-R, d], [R, d]]) {
          const cx = px + dx, cz = pz + dz;
          if (terrainHeight(cx, cz) < SEA_LEVEL &&
              !editsByColumn.has(cx + ',' + cz)) continue; // open water
          const cy = Math.floor(groundHeight(cx, cz)) + 1;
          const fy = spawnCellFeet(cx, cy, cz);
          if (fy === null || occupied(cx, fy, cz)) continue;
          const score = dx * dx + dz * dz;
          if (!wide || score < wide.score)
            wide = { x: cx + 0.5, y: fy, z: cz + 0.5, score };
        }
      if (wide) return { x: wide.x, y: wide.y, z: wide.z };
    }
    // Still nothing (mid-ocean): surface, never the seabed — worst
    // case you drop in and swim, you do not spawn drowning.
    return { x: px + 0.5,
      y: Math.max(groundHeight(px, pz), SEA_LEVEL) + 1.01, z: pz + 0.5 };
  }
  function spawnPoint(opts) {
    // 154: closest valid cell to 0,0,0's surface column.
    return safeSpawnNear(0, terrainHeight(0, 0) + 1, 0,
      { radius: 24, avoid: opts?.avoid });
  }
  function groundHeight(x, z) {
    x = Math.floor(x); z = Math.floor(z);
    // 157 cached per column (invalidated in setOverlay/reset):
    // the uncached 64-block scan ran per column in spawn search,
    // mob/drop/shadow checks, and genBlock for unloaded columns.
    const ck = x + ',' + z;
    const hit = groundCache.get(ck);
    if (hit !== undefined) return hit;
    let out = 0;
    for (let y = WORLD_HEIGHT - 1; y >= 0; y--) if (isSolid(x, y, z)) {
      out = y + ((BLOCKS[getBlock(x, y, z)]?.collisionHeight || 1) - 1); // fence top
      break;
    }
    if (groundCache.size > 20000) groundCache.clear();
    groundCache.set(ck, out);
    return out;
  }
  // Highest solid at or below y (the floor you are actually over — under
  // trees/roofs groundHeight is the canopy, which teleported drops/shadows).
  function floorHeight(x, y, z) {
    x = Math.floor(x); z = Math.floor(z);
    for (let yy = Math.min(WORLD_HEIGHT - 1, Math.floor(y)); yy >= 0; yy--)
      if (isSolid(x, yy, z)) return yy + ((BLOCKS[getBlock(x, yy, z)]?.collisionHeight || 1) - 1);
    return -1;
  }
  // Ocean plane (0.0.0.101): the visual sea surface sits at y=12.82 over
  // lowlands, but the water only exists in the column ABOVE the seabed.
  // The old checks used groundHeight (the surface height) alone, so a
  // cave dug under the seabed counted as ocean — you swam, drowned and
  // scooped buckets in dry cave air. oceanTop is the top face of the
  // highest solid at/below the surface; a point is ocean only between
  // that top and the surface. A submerged roof therefore dams the fake
  // sea below it (documented simplification; placed water still works).
  const OCEAN_SURFACE = 12.82;
  function oceanTop(x, z) {
    const top = floorHeight(x, 12, z) + 1;
    return top <= 12 ? top : null;
  }
  function oceanAt(x, y, z) {
    if (!(y < OCEAN_SURFACE)) return false;
    const top = oceanTop(x, z);
    return top !== null && y >= top - 0.01;
  }

  // ---- edits ---------------------------------------------------------------
  function fireEdit(e) {
    for (const cb of [...listeners]) { try { cb(e); } catch (err) { /* listener's problem */ } }
  }
  // 517 (probe517): local commands refuse/clip at the world
  // border (515/516) but a peer's remote edits built straight
  // through it. 518 (probe518): hand place/mine, bucket pour,
  // local bulk edits and fluid-derived formation/wash/obsidian
  // still landed outside. Every persisted edit source refuses/
  // clips outside now; only derived flowing fluid (source
  // 'water', never persisted) crosses visually, and DB rows
  // outside still load (pre-existing builds). worldBorder is
  // the half-width; inside is -half <= c < half, as in 516.
  const outsideBorder517 = (x, z) => worldBorder !== null &&
    (x < -worldBorder || x >= worldBorder ||
     z < -worldBorder || z >= worldBorder);
  function applyEdit(x, y, z, b, { broadcast, persist, source, by,
                                   rev: inRev, actor: inActor, db: inDb }) {
    if (![x, y, z].every(Number.isFinite)) return false;
    if (!Number.isInteger(b)) return false; // NaN/null/float must not coerce to air
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (Math.abs(x) > 100000 || Math.abs(z) > 100000) return false; // world border
    if (source !== 'water' && outsideBorder517(x, z)) return false; // 518
    // flowing fluid only from the local fluid sim; items never enter the world
    if (y < 0 || y >= WORLD_HEIGHT || !(isWorldId(b) || ((b === 17 || b === 21) && source === 'water'))) return false;
    const prev = getBlock(x, y, z); // listeners reconcile chest/support state
    // Revision ordering (0.0.0.111): fluid-derived edits exempt.
    const fluidDerived = source === 'water' || source === 'fluid';
    let rev = null, actor = null, queueForDb = persist;
    if (!fluidDerived) {
      const k = key3(x, y, z);
      if (source === 'remote' && Number.isFinite(inRev)) {
        // Pre-reset edit from a stale client: the old world is gone.
        if (resetEpoch && inRev <= resetEpoch) return false;
        rev = clampRev(inRev); actor = String(inActor || by || '');
        if (!revBeats(rev, actor, editRev.get(k))) return false; // loser: drop whole
        // Winner replaces any pending write for this cell.
        const pend = pendingDb.get(k);
        if (pend && (pend.rev === undefined || !revBeats(pend.rev, pend.actor || '', [rev, actor])))
          pendingDb.delete(k);
        // A remote edit is never queued to the DB here: the sender
        // persists its own edit (db:true, guest or account since
        // 655); db:false means a legacy/offline sender whose edit
        // is unverified, so it stays local-only on receivers.
        queueForDb = false;
        if (inDb === true) localOnlyEdits.delete(k);
        else localOnlyEdits.add(k);
      } else if (source === 'remote') {
        // Legacy sender (no rev): apply, stamp a fresh rev so later
        // ordered edits order against it, never cancel a pending
        // write of a different value.
        rev = nextRev(x, y, z); actor = String(inActor || by || '');
        const pend = pendingDb.get(k);
        if (pend && pend.b === b) pendingDb.delete(k);
        queueForDb = false;
        localOnlyEdits.add(k); // legacy sender: origin unknown, never DB-write it
      } else {
        // A local no-op claims nothing (0.0.0.112 audit): stamping
        // the rev without broadcasting silently dropped a partner's
        // concurrent real edit. Same value WITH an overlay entry is
        // a true no-op; without one it falls through and writes
        // overlay + DB + broadcast, so a stale DB row can't flip
        // the cell back on reload.
        if (prev === b && edits.has(k)) return true;
        rev = nextRev(x, y, z); actor = actorId();
        // Our own edit: guest and account edits both persist to
        // world_blocks (655), clearing any unpersisted mark; only a
        // no-config/offline client keeps the edit local-only.
        if (dbPersisted()) localOnlyEdits.delete(k);
        else localOnlyEdits.add(k);
      }
      stampRev(x, y, z, rev, actor);
      // Remote same-value: the ordered stamp stays (the sender did
      // broadcast it), no mesh/fire. But with no overlay entry the
      // value must still be written + queued (0.0.0.113 audit):
      // otherwise an unfetched stale DB row flips the cell back
      // next session, when revs are gone.
      if (prev === b && source !== 'local') {
        if (!edits.has(k)) {
          setOverlay(x, y, z, b); stampEdit(x, y, z);
          if (persist) { saveLocalSoon();
            if (queueForDb) queueDb(x, y, z, b, rev, actor); }
        }
        return true;
      }
    }
    setOverlay(x, y, z, b);
    if ((source !== 'water' && source !== 'fluid') || b === 151 || b === 10 || b === 16) stampEdit(x, y, z); // obsidian/cobble/source formation is a real persisted edit
    if (b === 16) { waterSources.add(key3(x, y, z)); waterDirty = true; }
    else if (waterSources.delete(key3(x, y, z))) waterDirty = true;
    if (b !== 17) waterFlowing.delete(key3(x, y, z));
    if (b === 20) { lavaSources.add(key3(x, y, z)); lavaDirty = true; }
    else if (lavaSources.delete(key3(x, y, z))) lavaDirty = true;
    if (b !== 21) lavaFlowing.delete(key3(x, y, z));
    // Any real edit can dam/reroute either fluid. Fluid-derived edits
    // (flow cells, wash-away, obsidian/cobble/source formation) don't
    // re-dirty: the sim that made them already accounts for them.
    if (source !== 'water' && source !== 'fluid') fluidDirty();
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const c = chunks.get(chunkKey(cx, cz));
    if (c) { c.data[(y * CHUNK_SIZE + (z - cz * CHUNK_SIZE)) * CHUNK_SIZE + (x - cx * CHUNK_SIZE)] = b; if (b && y > c.maxY) c.maxY = y; }
    markDirtyAround(x, z,
      [12, 20, 21, 38, 198, 212].includes(b) ||
      [12, 20, 21, 38, 198, 212].includes(prev)); // 696
    if (persist) { saveLocalSoon(); if (queueForDb) queueDb(x, y, z, b, rev, actor); }
    if (broadcast && opts.sendBlockEdit) {
      try { opts.sendBlockEdit({ x, y, z, b, by: by ?? username(),
        rev, actor, db: Boolean(persist && (supabase || dbRest) && dbPersisted()),
        ...(fluidDerived ? { source: 'fluid' } : {}) }); }
      catch (e) { /* shell's problem */ }
    }
    fireEdit({ x, y, z, b, prev, by: by ?? username(), source });
    return true;
  }
  function setBlock(x, y, z, b, { broadcast = true, persist = true } = {}) {
    return applyEdit(x, y, z, b, { broadcast, persist, source: 'local' });
  }
  function applyRemoteEdit(e = {}) {
    const b = e.b ?? e.block ?? (e.block_type === 'air' ? 0 : parseInt(e.block_type, 10));
    // Rev ordering inside applyEdit decides; a losing/stale edit is
    // dropped whole and must not cancel a pending local DB write
    // (0.0.0.111 — the old unconditional pendingDb.delete did both).
    const ok = applyEdit(e.x, e.y, e.z, b, { broadcast: false, persist: true,
      source: e.source === 'fluid' ? 'fluid' : 'remote',
      by: e.by, rev: e.rev, actor: e.actor, db: e.db });
    if (ok && opts.onRemoteEdit) { try { opts.onRemoteEdit({ x: e.x, y: e.y, z: e.z, b, by: e.by }); } catch (err) {} }
    return ok;
  }


  // ---- bulk fill (/fill) ---------------------------------------------------
  // Caps volume at 32,768 (Minecraft's limit), batches chunk mesh rebuilds
  // (dirty-flag set, rebuilt in update), coalesces persistence through the
  // same pendingDb upsert queue, and sends ONE broadcast for the whole fill.
  const FILL_MAX_VOLUME = 32768;
  function fill(x1, y1, z1, x2, y2, z2, b, { broadcast = true, persist = true, db = true, by, source = 'local', rev: inRev, actor: inActor, dbPersisted: inDb } = {}) {
    if (!Number.isInteger(b)) return { ok: false, reason: 'not a placeable block', count: 0 };
    if (!isWorldId(b)) return { ok: false, reason: 'not a placeable block', count: 0 };
    if (![x1, y1, z1, x2, y2, z2].every(Number.isFinite) ||
        Math.max(Math.abs(x1), Math.abs(x2), Math.abs(z1), Math.abs(z2)) > 100000)
      return { ok: false, reason: 'outside the world border', count: 0 };
    let xa = Math.floor(Math.min(x1, x2)), xb = Math.floor(Math.max(x1, x2));
    const ya = Math.max(0, Math.floor(Math.min(y1, y2)));
    const yb = Math.min(WORLD_HEIGHT - 1, Math.floor(Math.max(y1, y2)));
    let za = Math.floor(Math.min(z1, z2)), zb = Math.floor(Math.max(z1, z2));
    // 517: a remote fill clips at the world border like the
    // local command; entirely outside refuses. 518: local
    // bulk fills (TNT/clone/shell) clip the same way.
    let borderSkipped517 = 0;
    if (worldBorder !== null) {
      const fullVol = Math.max(0, xb - xa + 1) *
        Math.max(0, yb - ya + 1) * Math.max(0, zb - za + 1);
      xa = Math.max(xa, Math.ceil(-worldBorder));
      xb = Math.min(xb, Math.ceil(worldBorder) - 1);
      za = Math.max(za, Math.ceil(-worldBorder));
      zb = Math.min(zb, Math.ceil(worldBorder) - 1);
      const clipVol = Math.max(0, xb - xa + 1) *
        Math.max(0, yb - ya + 1) * Math.max(0, zb - za + 1);
      borderSkipped517 = fullVol - clipVol;
      if (!clipVol)
        return { ok: false, reason: 'outside the world border',
                 count: 0, skipped: borderSkipped517 };
    }
    const volume = (xb - xa + 1) * (yb - ya + 1) * (zb - za + 1);
    if (!(volume > 0)) return { ok: false, reason: 'empty region', count: 0 };
    if (volume > FILL_MAX_VOLUME) {
      return { ok: false, reason: `too large (${volume} > ${FILL_MAX_VOLUME})`, count: 0, volume };
    }
    // Two passes (0.0.0.112 audit): pass 1 collects prev values so
    // the op rev can be symmetric — the old code stamped each cell
    // max(opRev, stored+1) locally but broadcast only the max, so
    // the receiver stamped the whole volume with a rev the sender
    // didn't hold and the sender's next edit there lost. Now one
    // opRev (past every stored rev in the volume) stamps every
    // cell identically on both sides. A fill that changes nothing
    // claims nothing: no stamps, no broadcast.
    const entries = [];
    let diffs = 0, maxStored = 0;
    for (let x = xa; x <= xb; x++)
      for (let z = za; z <= zb; z++)
        for (let y = ya; y <= yb; y++) {
          const prev = getBlock(x, y, z);
          entries.push([x, y, z, prev]);
          if (prev !== b) diffs++;
          const st = editRev.get(key3(x, y, z))?.[0] || 0;
          if (st > maxStored) maxStored = st;
        }
    // A fill that changes nothing claims nothing — unless some
    // same-value cells have no overlay entry, where writing them
    // stops a stale DB row flipping them back (0.0.0.113 audit,
    // same rule as setBlocks). Those claim silently: no count.
    const claimable = entries.some(([x, y, z, prev]) =>
      prev === b && !edits.has(key3(x, y, z)));
    if (source === 'local' && diffs === 0 && !claimable)
      return { ok: true, count: 0, claimed: 0, volume };
    let count = 0, claimed = 0;
    const cells = []; // changed cells [x,y,z,prev] for edit listeners
    const dirty = new Set();
    // One rev per op, compared per cell (0.0.0.111): a newer single
    // edit inside a concurrent older fill volume survives; the rest
    // of the fill still applies and count stays honest.
    const remoteOrdered = source === 'remote' && Number.isFinite(inRev);
    // Pre-reset bulk op from a stale client (0.0.0.144): drop whole.
    if (source === 'remote' && resetEpoch && Number.isFinite(inRev) && inRev <= resetEpoch)
      return { ok: false, reason: 'pre-reset edit', count: 0, skipped: 0 };
    const opRev = remoteOrdered ? clampRev(inRev)
      : source === 'remote' ? null
      : Math.max(Date.now(), maxStored + 1);
    const opActor = source === 'remote' ? String(inActor || by || '') : actorId();
    // Remote bulk edits are never DB-queued here: senders persist
    // their own (guest or account, 655). Local bulk edits queue
    // through queueDb, gated on the writer mode.
    const queueDbCells = persist && db && source !== 'remote';
    for (const [x, y, z, prev] of entries) {
      const k = key3(x, y, z);
      if (remoteOrdered && !revBeats(opRev, opActor, editRev.get(k)))
        continue; // this cell has a newer edit: fill loses here
      if (opRev !== null) stampRev(x, y, z, opRev, opActor);
      else stampRev(x, y, z, nextRev(x, y, z), opActor); // legacy remote
      if (source === 'remote') { // winner cancels a losing pending write
        if (inDb === true) localOnlyEdits.delete(k); else localOnlyEdits.add(k);
        const pend = pendingDb.get(k);
        if (pend && (remoteOrdered
          ? (pend.rev === undefined || !revBeats(pend.rev, pend.actor || '', [opRev, opActor]))
          : pend.b === b)) pendingDb.delete(k);
      }
      if (prev === b) { // same value: claim silently if no overlay yet
        if (!edits.has(k)) {
          setOverlay(x, y, z, b); stampEdit(x, y, z);
          if (queueDbCells) queueDb(x, y, z, b, opRev, opActor);
          claimed++;
        }
        continue;
      }
      cells.push([x, y, z, prev]);
      setOverlay(x, y, z, b); // includes air (0) tombstones
      stampEdit(x, y, z);
      if (b === 16) waterSources.add(k);
      else waterSources.delete(k);
      if (b === 20) lavaSources.add(k);
      else lavaSources.delete(k);
      const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
      const c = chunks.get(chunkKey(cx, cz));
      if (c) {
        c.data[(y * CHUNK_SIZE + (z - cz * CHUNK_SIZE)) * CHUNK_SIZE + (x - cx * CHUNK_SIZE)] = b;
        if (b && y > c.maxY) c.maxY = y;
      }
      // mark this chunk + border neighbours dirty once
      if (!dirty.has(chunkKey(cx, cz)))
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          const dk = chunkKey(cx + dx, cz + dz);
          if (!dirty.has(dk)) { dirty.add(dk); const n = chunks.get(dk); if (n) { n.dirty = true; n.dirtyGen = (n.dirtyGen || 0) + 1; } }
        }
      if (queueDbCells) queueDb(x, y, z, b, opRev, opActor); // coalesced batched upsert
      count++;
    }
    if (count) fluidDirty(); // a /fill dam reroutes both fluids (0.0.0.107)
    if (persist && (count || claimed)) saveLocalSoon();
    if (broadcast && (count || claimed)) {
      const payload = { x1: xa, y1: ya, z1: za, x2: xb, y2: yb, z2: zb, b, by: by ?? username(),
        rev: opRev, actor: opActor, db: Boolean(persist && db && (supabase || dbRest) && dbPersisted()) };
      try {
        if (opts.sendFillEdit) opts.sendFillEdit(payload);
        else if (opts.sendBlockEdit) opts.sendBlockEdit({ fill: payload, ...payload });
      } catch (e) { /* shell's problem */ }
    }
    if (count) fireEdit({ fill: true, x1: xa, y1: ya, z1: za, x2: xb, y2: yb, z2: zb, b, count, cells, by: by ?? username(), source });
    return { ok: true, count, claimed, volume,
             skipped: borderSkipped517 }; // 517
  }
  // Bulk multi-block edit (0.0.0.65, for /clone): diff-only, one
  // broadcast payload, one edit-listener event after every cell is
  // placed (so support reconciliation sees the finished structure,
  // not a half-built one), coalesced DB queue. Cells [x,y,z,b];
  // out-of-bounds / non-world ids are skipped and counted.
  function setBlocks(cells, { broadcast = true, persist = true, db = true, by, source = 'local', rev: inRev, actor: inActor, dbPersisted: inDb } = {}) {
    if (!Array.isArray(cells) || cells.length > FILL_MAX_VOLUME)
      return { ok: false, reason: 'too large', count: 0, skipped: 0 };
    let count = 0, skipped = 0;
    const changed = [], prevCells = [], dirty = new Set();
    const remoteOrdered = source === 'remote' && Number.isFinite(inRev);
    // Pre-reset bulk op from a stale client (0.0.0.144): drop whole.
    if (source === 'remote' && resetEpoch && Number.isFinite(inRev) && inRev <= resetEpoch)
      return { ok: false, reason: 'pre-reset edit', count: 0, skipped: 0 };
    const opActor = source === 'remote' ? String(inActor || by || '') : actorId();
    // Dedupe by cell (last wins): duplicates double-counted and gave
    // wrong prev values to chest/support reconciliation (audit 0.0.0.66).
    const uniq = new Map();
    for (const c of cells) if (Array.isArray(c) && c.length >= 4)
      uniq.set(`${Math.floor(c[0])},${Math.floor(c[1])},${Math.floor(c[2])}`, c);
    // Pass 1 (0.0.0.112 audit): validate + collect the cells that
    // actually change, so one symmetric opRev (past every stored
    // rev among them) stamps exactly the broadcast cells on both
    // sides. Same-value cells with an overlay entry claim nothing
    // and aren't broadcast; same-value without one is included so
    // the overlay/DB write stops a stale row flipping it on reload.
    const todo = [];
    let maxStored = 0;
    for (const cell of uniq.values()) {
      const x = Math.floor(cell[0]), y = Math.floor(cell[1]),
            z = Math.floor(cell[2]), b = cell[3];
      if (![x, y, z].every(Number.isFinite) || Math.abs(x) > 100000 ||
          Math.abs(z) > 100000 || y < 0 || y >= WORLD_HEIGHT || !isWorldId(b) ||
          outsideBorder517(x, z)) { // 518
        skipped++; continue;
      }
      const prev = getBlock(x, y, z);
      const k = key3(x, y, z);
      if (remoteOrdered && !revBeats(clampRev(inRev), opActor, editRev.get(k))) {
        skipped++; continue; // newer edit already here: bulk op loses
      }
      if (prev === b && edits.has(k)) continue; // no-op claims nothing
      todo.push([x, y, z, b, prev]);
      const st = editRev.get(k)?.[0] || 0;
      if (st > maxStored) maxStored = st;
    }
    const opRev = remoteOrdered ? clampRev(inRev)
      : source === 'remote' ? null
      : Math.max(Date.now(), maxStored + 1);
    const queueDbCells = persist && db && source !== 'remote'; // remote never DB-queued; sender persists (655)
    for (const [x, y, z, b, prev] of todo) {
      const k = key3(x, y, z);
      if (opRev !== null) stampRev(x, y, z, opRev, opActor);
      else stampRev(x, y, z, nextRev(x, y, z), opActor); // legacy remote
      if (source === 'remote') {
        if (inDb === true) localOnlyEdits.delete(k); else localOnlyEdits.add(k);
        const pend = pendingDb.get(k);
        if (pend && (remoteOrdered
          ? (pend.rev === undefined || !revBeats(pend.rev, pend.actor || '', [opRev, opActor]))
          : pend.b === b)) pendingDb.delete(k);
      }
      prevCells.push([x, y, z, prev]);
      changed.push([x, y, z, b]);
      setOverlay(x, y, z, b);
      stampEdit(x, y, z);
      if (b === 16) waterSources.add(k);
      else waterSources.delete(k);
      if (b === 20) lavaSources.add(k);
      else lavaSources.delete(k);
      const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
      const c = chunks.get(chunkKey(cx, cz));
      if (c) {
        c.data[(y * CHUNK_SIZE + (z - cz * CHUNK_SIZE)) * CHUNK_SIZE + (x - cx * CHUNK_SIZE)] = b;
        if (b && y > c.maxY) c.maxY = y;
      }
      if (!dirty.has(chunkKey(cx, cz)))
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          const dk = chunkKey(cx + dx, cz + dz);
          if (!dirty.has(dk)) { dirty.add(dk); const n = chunks.get(dk); if (n) { n.dirty = true; n.dirtyGen = (n.dirtyGen || 0) + 1; } }
        }
      if (queueDbCells) queueDb(x, y, z, b, opRev, opActor);
      count++;
    }
    if (count) fluidDirty(); // clone can dam/reroute either fluid
    if (persist && count) saveLocalSoon();
    if (broadcast && count) {
      const payload = { cells: changed, by: by ?? username(),
        rev: opRev, actor: opActor, db: Boolean(persist && db && (supabase || dbRest) && dbPersisted()) };
      try {
        if (opts.sendBlocksEdit) opts.sendBlocksEdit(payload);
        else if (opts.sendBlockEdit) for (const [x, y, z, b] of changed)
          opts.sendBlockEdit({ x, y, z, b, by: payload.by });
      } catch (e) { /* shell's problem */ }
    }
    if (count) fireEdit({ fill: true, blocks: true, count, cells: prevCells, by: by ?? username(), source });
    return { ok: true, count, skipped };
  }
  // 153 join-sync block snapshot: overlay edits near a point with
  // per-cell revs, capped for broadcast size. 161: nearest-first
  // (was newest-first, so a big house's older foundation/walls fell
  // off the 2500 cap while recent far edits rode along) and the
  // caller now asks radius 128 (was 96 — a house just past 96 from
  // the joiner's spawn never synced at all).
  function editsSnapshot(x, z, radius = 128, limit = 2500) {
    const out = [];
    for (const [k, b] of edits) {
      const [ex, ey, ez] = k.split(',').map(Number);
      const dx = ex - x, dz = ez - z;
      if (Math.abs(dx) > radius || Math.abs(dz) > radius) continue;
      out.push([ex, ey, ez, b, editRev.get(k)?.[0] || 0, dx * dx + dz * dz]);
    }
    out.sort((a, b2) => (a[5] - b2[5]) || (b2[4] - a[4]));
    return out.slice(0, limit).map((c) => c.slice(0, 5));
  }
  function applyEditsSnapshot(cells) {
    if (!Array.isArray(cells)) return 0;
    let applied = 0;
    const changedCells = [];
    for (const c of cells.slice(0, 4000)) {
      if (!Array.isArray(c) || c.length < 4) continue;
      const [x, y, z, b] = [Math.floor(c[0]), Math.floor(c[1]),
        Math.floor(c[2]), c[3]];
      // 159: clamp like every other remote path — an unclamped
      // future rev here stamped the cell forever (stored > rev
      // rejected all legit edits), and unbounded x/z persisted
      // overlay entries at 1e9 into the local save.
      const rev = Number.isFinite(c[4]) ? clampRev(Math.max(0, c[4])) : 0;
      if (![x, y, z].every(Number.isFinite) || y < 0 ||
          y >= WORLD_HEIGHT || !isWorldId(b) ||
          Math.abs(x) > 100000 || Math.abs(z) > 100000 ||
          outsideBorder517(x, z)) continue; // 517
      if (resetEpoch && rev && rev <= Math.min(resetEpoch, Date.now()))
        continue; // pre-reset cell
      const k = key3(x, y, z);
      if (pendingDb.has(k)) continue; // our newer edit is in flight
      const stored = editRev.get(k)?.[0] || 0;
      if (stored > rev) continue; // we hold a newer edit here
      const prev = getBlock(x, y, z);
      if (rev) stampRev(x, y, z, rev, '');
      if (prev === b && edits.has(k)) continue;
      changedCells.push([x, y, z, prev]);
      setOverlay(x, y, z, b);
      localOnlyEdits.add(k); // snapshot cells aren't DB-verified
      if (b === 16) waterSources.add(k); else waterSources.delete(k);
      if (b === 20) lavaSources.add(k); else lavaSources.delete(k);
      const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
      const chunk = chunks.get(chunkKey(cx, cz));
      if (chunk) {
        chunk.data[(y * CHUNK_SIZE + (z - cz * CHUNK_SIZE)) *
          CHUNK_SIZE + (x - cx * CHUNK_SIZE)] = b;
        if (b && y > chunk.maxY) chunk.maxY = y;
        markDirtyAround(x, z);
      }
      applied++;
    }
    if (applied) { saveLocalSoon(); fluidDirty();
      fireEdit({ fill: true, resync: true, count: applied,
                 cells: changedCells, source: 'remote' }); }
    return applied;
  }
  function applyRemoteBlocks(e = {}) {
    // Per-cell rev compare inside setBlocks; pending writes are only
    // replaced for cells the remote op actually won (0.0.0.111 — the
    // old code deleted pending entries for every listed cell, even
    // skipped/unchanged ones, silently losing newer local edits).
    return setBlocks(e.cells, { broadcast: false, persist: true,
      db: false, by: e.by, source: 'remote',
      rev: e.rev, actor: e.actor, dbPersisted: e.db });
  }
  function applyRemoteFill(e = {}) {
    const b = e.b ?? e.block ?? (e.block_type === 'air' ? 0 : parseInt(e.block_type, 10));
    const res = fill(e.x1, e.y1, e.z1, e.x2, e.y2, e.z2, b,
      { broadcast: false, persist: true, db: false, by: e.by,
        source: 'remote', rev: e.rev, actor: e.actor, dbPersisted: e.db });
    if (res.ok && opts.onRemoteEdit) { try { opts.onRemoteEdit({ fill: true, ...e, b }); } catch (err) {} }
    return res;
  }

  // ---- Supabase persistence (region-scoped reads, batched writes) ----------
  // Single place for the future multi-world filter:
  //   .eq('world', WORLD_ID)  in buildEditQuery,  world: WORLD_ID in rows.
  function buildEditQuery(rx, rz) {
    const size = REGION_CHUNKS * CHUNK_SIZE;
    const x0 = rx * size, z0 = rz * size;
    return supabase.from(DB_TABLE)
      .select('x,y,z,block_type,updated_at')
      .gte('x', x0).lt('x', x0 + size)
      .gte('z', z0).lt('z', z0 + size)
      .gte('y', 0).lt('y', WORLD_HEIGHT)
      .order('x').order('y').order('z'); // stable paging (0.0.0.80)
  }
  function buildEditRow({ x, y, z, b, rev }) {
    // updated_at doubles as the row's rev on fetch (0.0.0.111), so
    // stamp the edit time, not flush time — clamped to now so a
    // fast clock can't poison ordering for everyone else.
    const at = Number.isFinite(rev) ? Math.min(rev, Date.now()) : Date.now();
    const row = { x, y, z, block_type: String(b), updated_at: new Date(at).toISOString() };
    try {
      const uid = opts.userId && opts.userId();
      if (typeof uid === 'string' && UUID_RE.test(uid)) row.updated_by = uid;
    } catch (e) { /* omit updated_by */ }
    return row;
  }
  const fetchedRegions = new Set();
  const fetchingRegions = new Set();
  const regionRetryAt = new Map();

  async function fetchRegionRows(rx, rz, from) {
    if (dbRest && typeof fetch === 'function') {
      const size = REGION_CHUNKS * CHUNK_SIZE;
      const q = new URLSearchParams({
        select: 'x,y,z,block_type,updated_at',
        order: 'x,y,z', offset: String(from), limit: String(DB_PAGE) });
      q.append('x', 'gte.' + (rx * size)); q.append('x', 'lt.' + (rx * size + size));
      q.append('z', 'gte.' + (rz * size)); q.append('z', 'lt.' + (rz * size + size));
      q.append('y', 'gte.0'); q.append('y', 'lt.' + WORLD_HEIGHT);
      const r = await fetch(dbRest.url.replace(/\/+$/, '') +
        '/rest/v1/' + DB_TABLE + '?' + q.toString(), {
        headers: { apikey: dbRest.key, Authorization: 'Bearer ' + dbRest.key } });
      if (!r.ok) throw new Error('world_blocks read HTTP ' + r.status);
      const data = await r.json();
      return Array.isArray(data) ? data : [];
    }
    const { data, error } = await buildEditQuery(rx, rz)
      .range(from, from + DB_PAGE - 1);
    if (error) throw error;
    return data || [];
  }
  async function fetchRegion(rx, rz) {
    const rk = rx + ',' + rz;
    if (!canReadDb() || fetchedRegions.has(rk) || fetchingRegions.has(rk)) return;
    if ((regionRetryAt.get(rk) || 0) > Date.now()) return;
    fetchingRegions.add(rk);
    const fetchStart = Date.now();
    const changedCells = []; // [x,y,z,prev] actually changed by this fetch
    try {
      let from = 0, total = 0;
      for (;;) {
        const rows = await fetchRegionRows(rx, rz, from);
        for (const row of rows) {
          const b = row.block_type === 'air' ? 0 : parseInt(row.block_type, 10);
          // 518 (probe518): a DB row at x=1000000 loaded into
          // the overlay; bound rows like snapshot/loadLocal.
          // Rows outside the world border still load: they
          // are pre-existing builds, just not editable there.
          if (!isWorldId(b) || ![row.x, row.y, row.z].every(
                Number.isInteger) ||
              Math.abs(row.x) > 100000 ||
              Math.abs(row.z) > 100000 ||
              row.y < 0 || row.y >= WORLD_HEIGHT) continue;
          const k = key3(row.x, row.y, row.z);
          if (pendingDb.has(k) || dirtyDb.has(k)) continue; // local edit is newer / local-only
          if ((editAt.get(k) || 0) > fetchStart) continue; // edited while fetching: snapshot is stale
          // Row rev (0.0.0.111): a DB row older than the rev we hold
          // lost the race — keep our value and repair the row.
          const rowRev = Date.parse(row.updated_at);
          // Pre-reset row (0.0.0.144): old-world edit, never apply
          // it onto the new terrain (a signed-in client also
          // deletes these rows; this covers guest-only resets).
          if (resetEpoch && Number.isFinite(rowRev) &&
              rowRev <= Math.min(resetEpoch, Date.now())) continue; // 153
          const stored = editRev.get(k);
          if (stored && Number.isFinite(rowRev) && rowRev < stored[0]) {
            if (dbPersisted() && edits.has(k) && !localOnlyEdits.has(k))
              queueDb(row.x, row.y, row.z, edits.get(k), stored[0], stored[1]);
            continue;
          }
          const prev = getBlock(row.x, row.y, row.z);
          if (Number.isFinite(rowRev) && (!stored || rowRev > stored[0]))
            stampRev(row.x, row.y, row.z, rowRev, '');
          if (prev === b) continue;
          changedCells.push([row.x, row.y, row.z, prev]);
          setOverlay(row.x, row.y, row.z, b);
          if (b === 16) waterSources.add(k);
          else waterSources.delete(k);
          if (b === 20) lavaSources.add(k);
          else lavaSources.delete(k);
          const cx = Math.floor(row.x / CHUNK_SIZE), cz = Math.floor(row.z / CHUNK_SIZE);
          const c = chunks.get(chunkKey(cx, cz));
          if (c) {
            c.data[(row.y * CHUNK_SIZE + (row.z - cz * CHUNK_SIZE)) * CHUNK_SIZE + (row.x - cx * CHUNK_SIZE)] = b;
            if (b && row.y > c.maxY) c.maxY = row.y;
            markDirtyAround(row.x, row.z);
          }
        }
        total += rows.length;
        if (rows.length < DB_PAGE) break;
        from += DB_PAGE;
      }
      fetchedRegions.add(rk);
      if (total) saveLocalSoon();
      // Reconcile chest/support state for DB-loaded changes (a chest
      // mined while we were offline must not resurrect its contents).
      // source 'remote': listeners delete contents, never drop dupes.
      if (changedCells.length) fluidDirty(); // DB-loaded dams/sources reroute
      if (changedCells.length)
        fireEdit({ fill: true, resync: true, count: changedCells.length,
                   cells: changedCells, source: 'remote' });
    } catch (e) {
      // Table may not exist yet / offline / RLS: degrade, retry in 30s.
      console.info('[VoxWorld] edit fetch deferred for region', rk, '-', e && e.message);
      regionRetryAt.set(rk, Date.now() + 30000);
    } finally {
      fetchingRegions.delete(rk);
    }
  }
  function ensureRegionsAround(pcx, pcz) {
    if (!canReadDb()) return;
    const rMinX = Math.floor((pcx - renderDistance) / REGION_CHUNKS);
    const rMaxX = Math.floor((pcx + renderDistance) / REGION_CHUNKS);
    const rMinZ = Math.floor((pcz - renderDistance) / REGION_CHUNKS);
    const rMaxZ = Math.floor((pcz + renderDistance) / REGION_CHUNKS);
    for (let rx = rMinX; rx <= rMaxX; rx++)
      for (let rz = rMinZ; rz <= rMaxZ; rz++) fetchRegion(rx, rz);
  }
  // Reconnect resync (0.0.0.80): edits missed while the socket was
  // down were never refetched (fetchedRegions only ever grew). Clear
  // the fetched set and refetch around the player; the editAt /
  // pendingDb / dirtyDb guards keep newer local edits safe.
  let lastResyncAt = 0;
  function resync() {
    if (!canReadDb() || disposed) return false;
    const now = Date.now();
    if (now - lastResyncAt < 5000) return false; // debounce reconnect flaps
    lastResyncAt = now;
    fetchedRegions.clear();
    regionRetryAt.clear();
    const p = playerPos();
    ensureRegionsAround(Math.floor(p.x / CHUNK_SIZE),
                        Math.floor(p.z / CHUNK_SIZE));
    return true;
  }

  function queueDb(x, y, z, b, rev, actor) {
    // Central gate (655): guest and account clients both queue
    // world_blocks writes (guest via anon REST in flushDb, account
    // via supabase-js). No-config clients keep edits local-only.
    // This queue is world edits only — never guest player data.
    if ((!supabase && !dbRest) || !dbPersisted()) return;
    pendingDb.set(key3(x, y, z), { x, y, z, b, rev, actor }); // coalesce: last wins
    if (pendingDb.size >= FLUSH_MAX) flushDb();
    else if (!flushTimer) flushTimer = setTimeout(flushDb, FLUSH_MS);
  }
  async function flushDb(attempt = 0) {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if ((!supabase && !dbRest) || pendingDb.size === 0 || disposed) return;
    const batch = [...pendingDb.values()];
    // Don't clear pendingDb up front (0.0.0.80): a region fetch landing
    // mid-upsert would see these edits as unprotected and overwrite
    // them with the pre-edit DB snapshot. Entries are removed after
    // success, only if unchanged since the batch was taken.
    try {
      // Chunk large batches (e.g. /fill) into 1000-row upserts.
      const mode = dbMode();
      for (let i = 0; i < batch.length; i += 1000) {
        const rows = batch.slice(i, i + 1000).map(buildEditRow);
        if (mode === 'account' && supabase) {
          const { error } = await supabase.from(DB_TABLE)
            .upsert(rows, { onConflict: 'x,y,z' });
          if (error) throw error;
        } else if (dbRest && typeof fetch === 'function') {
          // 655 guest write: direct anon PostgREST upsert (no auth
          // session is read, so a stale account session on this
          // device is never credited). updated_by is sent null:
          // the anon RLS policies require it, and it clears a
          // previous account attribution on cells a guest changes.
          const r = await fetch(dbRest.url.replace(/\/+$/, '') +
            '/rest/v1/' + DB_TABLE + '?on_conflict=x,y,z', {
            method: 'POST',
            headers: { apikey: dbRest.key,
              Authorization: 'Bearer ' + dbRest.key,
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify(rows.map((row) =>
              ({ ...row, updated_by: null }))) });
          if (!r.ok) {
            let msg = 'world_blocks write HTTP ' + r.status;
            try { const j = await r.json();
              if (j?.code) msg += ' (' + j.code + ')';
              if (j?.message) msg += ' ' + j.message; } catch {}
            throw new Error(msg);
          }
        } else throw new Error('no world_blocks writer available');
      }
      for (const it of batch) {
        const k = key3(it.x, it.y, it.z);
        if (pendingDb.get(k) === it) pendingDb.delete(k); // edited during flush stays queued
        dirtyDb.delete(k);
      }
      if (pendingDb.size && !flushTimer)
        flushTimer = setTimeout(flushDb, FLUSH_MS); // edited during flush
    } catch (e) {
      if (attempt < 1 && !disposed) {
        flushTimer = setTimeout(() => flushDb(attempt + 1), 2000);
      } else {
        console.info('[VoxWorld] edit upsert failed, kept in localStorage only -', e && e.message);
        for (const it of batch) {
          const k = key3(it.x, it.y, it.z);
          if (pendingDb.get(k) === it) pendingDb.delete(k);
          dirtyDb.add(k); // local-only: resync must not overwrite it
        }
        saveLocalSoon();
      }
    }
  }


  // ---- water flow ----------------------------------------------------------
  // Simple Minecraft-like flow: source level 8, falls straight down as a
  // falling column, spreads sideways losing 1 level per block (max 7) when
  // supported. Recomputed from sources; flowing cells are local-only.
  // Minecraft fluid rules (0.0.0.99): fluid flows through open doors,
  // gates and trapdoors, ladders and fences without replacing them, and
  // washes away torches, crops and sugar cane. Closed doors/gates/
  // trapdoors and every solid block still dam it.
  const FLOW_THROUGH = new Set([76, 77, 79, 102, 104, 106, 108]);
  const WASH_AWAY = new Set([38, 95, 96, 97, 136, 137, 138, 139, 140, 141, 152, 208, 200, 209, 210, 213, 214, 215, 225, 226, 227, 228, 229, 230, 231, 232]);
  function simulateFluid(sources, flowing, through, levels, srcId, flowId, maxLevel) {
    const p = playerPos();
    const desired = new Map(); // key -> level
    const queue = [];
    // Sim radius covers everything rendered (0.0.0.107): the old fixed
    // 48 made streams pop in whole at 48 blocks while terrain renders
    // to ~64-72, and fluid near your partner was a dry channel for you.
    const radius = Math.min(56, (renderDistance + 1) * CHUNK_SIZE); // 152
    const seeds = [];
    for (const k of sources) {
      const [x, y, z] = k.split(',').map(Number);
      if (Math.abs(x - p.x) > radius || Math.abs(z - p.z) > radius) continue;
      if (getBlock(x, y, z) !== srcId) continue;
      seeds.push([x, y, z, (x - p.x) ** 2 + (z - p.z) ** 2]);
    }
    // Nearest sources first, so if the BFS budget ever truncates a
    // huge pool the holes are far away, not under the player.
    seeds.sort((a, b) => a[3] - b[3]);
    for (const [x, y, z] of seeds) {
      desired.set(key3(x, y, z), maxLevel); queue.push([x, y, z, maxLevel]);
    }
    const passable = (x, y, z) => { const b = getBlock(x, y, z);
      // 518: wash-away cells outside the border dam the flow;
      // the derived flow overlay must not overwrite them.
      return b === 0 || b === flowId || FLOW_THROUGH.has(b) ||
        (WASH_AWAY.has(b) && !outsideBorder517(x, z)); };
    let guard = 0, qi = 0;
    while (qi < queue.length && guard++ < 9000) { // 152 BFS budget
      const [x, y, z, level] = queue[qi++];
      if (desired.get(key3(x, y, z)) !== level) continue;
      if (y > 0 && passable(x, y - 1, z)) {
        const k = key3(x, y - 1, z);
        if ((desired.get(k) || 0) < maxLevel) { desired.set(k, maxLevel); queue.push([x, y - 1, z, maxLevel]); } // falling column
        continue; // falling water does not spread sideways
      }
      if (level <= 1) continue;
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = x + dx, nz = z + dz, k = key3(nx, y, nz);
        if (!passable(nx, y, nz)) continue;
        if ((desired.get(k) || 0) < level - 1) { desired.set(k, level - 1); queue.push([nx, y, nz, level - 1]); }
      }
    }
    // Infinite water source (Minecraft): a flowing cell with two or
    // more horizontally adjacent sources and a solid block or source
    // below becomes a source itself. Water only — lava never does.
    // Deterministic from shared sources, so every client derives and
    // broadcasts the same cell; idempotent like obsidian formation.
    if (srcId === 16) {
      for (const k of desired.keys()) {
        if (sources.has(k)) continue;
        const [x, y, z] = k.split(',').map(Number);
        const b = getBlock(x, y, z);
        if (b !== 0 && b !== flowId && !WASH_AWAY.has(b)) continue; // never eat a door/ladder
        const below = getBlock(x, y - 1, z);
        if (below !== 16 && !BLOCKS[below]?.solid) continue;
        let adjacent = 0;
        for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]])
          if (getBlock(x + dx, y, z + dz) === 16) adjacent++;
        if (adjacent >= 2) {
          applyEdit(x, y, z, 16, { broadcast: true, persist: true, source: 'fluid' });
          desired.set(k, maxLevel); // render full-height immediately
        }
      }
    }
    // Apply diffs (local only: no broadcast, no persistence), except
    // wash-away, which is a real removal every client derives.
    for (const k of [...flowing]) {
      if (!desired.has(k)) {
        const [x, y, z] = k.split(',').map(Number);
        flowing.delete(k);
        if (getBlock(x, y, z) === flowId) applyEdit(x, y, z, 0, { broadcast: false, persist: false, source: 'water' });
      }
    }
    const prevThrough = new Set(through);
    through.clear();
    for (const k of desired.keys()) {
      const [x, y, z] = k.split(',').map(Number);
      const b = getBlock(x, y, z);
      if (b === 0) {
        flowing.add(k);
        applyEdit(x, y, z, flowId, { broadcast: false, persist: false, source: 'water' });
      } else if (WASH_AWAY.has(b)) {
        // Washed away (Minecraft): remove for real, then flow fills in.
        applyEdit(x, y, z, 0, { broadcast: true, persist: true, source: 'fluid' });
        flowing.add(k);
        applyEdit(x, y, z, flowId, { broadcast: false, persist: false, source: 'water' });
      } else if (FLOW_THROUGH.has(b)) {
        through.add(k); // block stays; fluid passes (and you swim in it)
      }
    }
    for (const k of [...prevThrough, ...through])
      if (prevThrough.has(k) !== through.has(k)) {
        const [x, , z] = k.split(',').map(Number);
        markDirtyAround(x, z);
      }
    // Level-only changes keep the same block id, so no edit fires to
    // dirty the chunk — remesh explicitly or the sloped surface (and
    // current strength) would render stale (0.0.0.106).
    for (const [k, level] of desired)
      if (levels.get(k) !== level) {
        const [x, , z] = k.split(',').map(Number);
        markFluidDirtyAround(x, z);
      }
    for (const k of levels.keys())
      if (!desired.has(k)) {
        const [x, , z] = k.split(',').map(Number);
        markFluidDirtyAround(x, z);
      }
    levels.clear();
    for (const [k, level] of desired) levels.set(k, level);
  }
  function reactFluids() {
    // Minecraft: water meeting a lava SOURCE makes obsidian; water
    // meeting flowing lava makes cobblestone. Deterministic from shared
    // sources, so every client derives the same cell; persist+broadcast
    // is idempotent if several clients report it.
    // Through-cells included (0.0.0.107): water and lava arriving at
    // the same open door/ladder cell used to coexist forever, both
    // isWater and isLava, never reacting.
    if (!lavaSources.size && !lavaFlowing.size && !lavaThrough.size) return;
    for (const k of [...lavaSources, ...lavaFlowing, ...lavaThrough]) {
      const [x, y, z] = k.split(',').map(Number);
      // The fake ocean counts as water too (0.0.0.101): a lava bucket
      // emptied into the sea makes obsidian, not a lava source in it.
      const wet = waterThrough.has(k) || oceanAt(x + 0.5, y + 0.5, z + 0.5) ||
        [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
        .some(([dx, dy, dz]) => { const b = getBlock(x + dx, y + dy, z + dz);
          return b === 16 || b === 17 || waterThrough.has(key3(x + dx, y + dy, z + dz)) ||
            oceanAt(x + dx + 0.5, y + dy + 0.5, z + dz + 0.5); });
      if (wet) {
        // 162 Minecraft stone rule: FLOWING lava dropping into
        // water below makes stone; water meeting flowing lava
        // side/top makes cobblestone; lava source makes obsidian.
        const belowB = getBlock(x, y - 1, z);
        const belowWet = belowB === 16 || belowB === 17 ||
          waterThrough.has(key3(x, y - 1, z)) ||
          oceanAt(x + 0.5, y - 0.5, z + 0.5);
        const rock = lavaSources.has(k) ? 151 : belowWet ? 3 : 10;
        applyEdit(x, y, z, rock,
          { broadcast: true, persist: true, source: 'fluid' });
        // The cell is rock now: drop stale derived state immediately
        // instead of waiting for the next lava tick (up to 1.5s of
        // phantom burning/swimming in a cobblestone door).
        lavaThrough.delete(k); lavaLevels.delete(k);
        if (waterThrough.delete(k)) waterLevels.delete(k);
        markDirtyAround(x, z);
      }
    }
  }
  function simulateWater() {
    waterDirty = false; waterSims++;
    const p = playerPos(); lastWaterSimPos = { x: p.x, z: p.z };
    simulateFluid(waterSources, waterFlowing, waterThrough, waterLevels, 16, 17, 8); // spreads 7
    reactFluids();
  }
  function simulateLava() {
    lavaDirty = false; lavaSims++;
    const p = playerPos(); lastLavaSimPos = { x: p.x, z: p.z };
    simulateFluid(lavaSources, lavaFlowing, lavaThrough, lavaLevels, 20, 21, 4); // lava spreads 3
    reactFluids();
  }
  function updateWater(dt = 0) {
    waterTimer -= dt; lavaTimer -= dt;
    // Moving brings new sources inside the sim radius (0.0.0.107).
    const p = playerPos();
    if (!lastWaterSimPos || Math.hypot(p.x - lastWaterSimPos.x, p.z - lastWaterSimPos.z) >= 8)
      waterDirty = true;
    if (!lastLavaSimPos || Math.hypot(p.x - lastLavaSimPos.x, p.z - lastLavaSimPos.z) >= 8)
      lavaDirty = true;
    // Minecraft tick pacing: water 0.25s, lava 1.5s. Extent still
    // appears in one step per sim (documented simplification — gradual
    // step-spread needs stateful cross-client flow), but lava reroutes
    // now genuinely lag water, and an unchanged world costs nothing.
    if (waterDirty && waterTimer <= 0) { waterTimer = 0.25; simulateWater(); }
    if (lavaDirty && lavaTimer <= 0) { lavaTimer = 1.5; simulateLava(); }
  }

  // ---- raycast (voxel DDA, shape-aware 0.0.0.70) -------------------------
  // Pick/physical sub-boxes (cell-local) for shaped blocks, matching the
  // mesher geometry. null = plain full cube (fast path). Fence/gate are
  // neighbour-aware like the mesher; physical fence/gate posts reach
  // their 1.5 collision height.
  const PICK_BOXES = {
    38: [[.39,0,.39,.61,.62,.61]],                       // torch
    95: [[.34,0,.34,.66,.34,.66]],                       // young wheat
    96: [[.28,0,.28,.72,.62,.72]],                       // growing wheat
    97: [[.22,0,.22,.78,.92,.78]],                       // mature wheat
    136: [[.34,0,.34,.66,.28,.66]], 137: [[.28,0,.28,.72,.46,.72]], 138: [[.22,0,.22,.78,.64,.78]], // carrots
    139: [[.34,0,.34,.66,.30,.66]], 140: [[.28,0,.28,.72,.55,.72]], 141: [[.22,0,.22,.78,.80,.78]], // potatoes
    99: [[0,0,0,1,.5625,1]],                             // bed
    152: [[.30,0,.30,.70,.95,.70]],                      // sugar cane stalk
    200: [[0,0,0,1,.12,1]],                             // redstone wire (142)
    225: [[0,0,0,1,.5,1]], 226: [[0,0,0,1,.5,1]],       // repeater (143)
    227: [[0,0,0,1,.5,1]], 228: [[0,0,0,1,.5,1]],
    229: [[0,0,0,1,.5,1]], 230: [[0,0,0,1,.5,1]],
    231: [[0,0,0,1,.5,1]], 232: [[0,0,0,1,.5,1]],
    101: [[0,0,.406,1,1,.594]], 103: [[.406,0,0,.594,1,1]],   // closed door
    102: [[0,0,0,.1875,1,1]],   104: [[0,0,0,1,1,.1875]],     // open door
    105: [[0,0,0,1,.1875,1]],   107: [[0,0,0,1,.1875,1]],     // closed trapdoor
    106: [[0,0,0,1,1,.1875]],   108: [[0,0,0,.1875,1,1]],     // open trapdoor
  };
  function pickBoxes(b, x, y, z, physical = false) {
    if (BLOCKS[b]?.shape) return BLOCKS[b].shape; // stairs/slabs
    if (PICK_BOXES[b]) return PICK_BOXES[b];
    const connects = (dx, dz) => {
      const n = getBlock(x + dx, y, z + dz);
      return n >= 77 && n <= 79 || (n >= 101 && n <= 104) || !!(n && BLOCKS[n] && BLOCKS[n].solid);
    };
    if (b === 76) { // ladder: thin box against its support wall
      let sx = 0, sz = -1;
      for (const [ax, az] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nb = getBlock(x + ax, y, z + az);
        if (nb && BLOCKS[nb].solid) { sx = ax; sz = az; break; }
      }
      if (sx > 0) return [[.8125,0,0,1,1,1]];
      if (sx < 0) return [[0,0,0,.1875,1,1]];
      if (sz > 0) return [[0,0,.8125,1,1,1]];
      return [[0,0,0,1,1,.1875]];
    }
    if (b === 77) { // fence: post + rails toward connections
      const top = physical ? 1.5 : 1;
      const boxes = [[.375,0,.375,.625,top,.625]];
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        if (!connects(dx, dz)) continue;
        for (const [ry0, ry1] of [[.34,.52],[.72,.90]]) {
          if (dx) boxes.push([Math.min(.5,.5+dx*.5),ry0,.4375,Math.max(.5,.5+dx*.5),ry1,.5625]);
          else boxes.push([.4375,ry0,Math.min(.5,.5+dz*.5),.5625,ry1,Math.max(.5,.5+dz*.5)]);
        }
      }
      return boxes;
    }
    if (b === 78 || b === 79) { // gate: end posts + rails (open = swung)
      const spanX = connects(1,0) || connects(-1,0) || !(connects(0,1) || connects(0,-1));
      const open = b === 79, top = physical && !open ? 1.5 : 1, boxes = [];
      for (const end of [0,1]) {
        const a = end ? .8125 : .0625, c = end ? .9375 : .1875;
        boxes.push(spanX ? [a,0,.375,c,top,.625] : [.375,0,a,.625,top,c]);
      }
      for (const [ry0, ry1] of [[.34,.52],[.72,.90]]) {
        if (!open) boxes.push(spanX ? [.1875,ry0,.4375,.8125,ry1,.5625]
                                    : [.4375,ry0,.1875,.5625,ry1,.8125]);
        else boxes.push(spanX ? [.0625,ry0,.625,.1875,ry1,1]
                              : [.625,ry0,.0625,1,ry1,.1875]);
      }
      if (!open) boxes.push([.4375,.34,.4375,.5625,.90,.5625]); // centre stile
      return boxes;
    }
    return null;
  }
  // Is a world point inside the block's actual shape? (arrows/eggs/camera)
  function pointInShape(px, py, pz) {
    const x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
    const b = getBlock(x, y, z);
    if (!b) return false;
    const physical = BLOCKS[b].solid || b === 79 || b === 102 || b === 104 || b === 106 || b === 108;
    if (!physical) return false;
    const boxes = pickBoxes(b, x, y, z, true);
    if (!boxes) return true; // full cube
    const lx = px - x, ly = py - y, lz = pz - z;
    return boxes.some(s => lx >= s[0] && lx <= s[3] && ly >= s[1] && ly <= s[4] && lz >= s[2] && lz <= s[5]);
  }
  // mode 'pick' (default): mining/placing target set incl. torch/ladder/
  // crops. mode 'physical': what stops punches/arrows/camera — solid
  // blocks + open door/gate/trapdoor slabs, never torch/ladder/crops.
  // Shaped cells are slab-tested per sub-box, so aiming through the
  // empty half of a slab/stair/door misses it (Minecraft). Returns the
  // hit point (px,py,pz) and world-space sub-box too.
  function raycastBlock(origin, dir, maxDist = 6, opts = {}) {
    const physical = opts.mode === 'physical';
    const o = Array.isArray(origin) ? { x: origin[0], y: origin[1], z: origin[2] } : origin;
    const d0 = Array.isArray(dir) ? { x: dir[0], y: dir[1], z: dir[2] } : dir;
    const len = Math.hypot(d0.x, d0.y, d0.z);
    if (!len) return null;
    const d = { x: d0.x / len, y: d0.y / len, z: d0.z / len };
    const targetable = (b) => !!b && (BLOCKS[b].solid || b === 79 || b === 102 || b === 104 ||
      b === 106 || b === 108 || (!physical && (b === 38 || b === 76 || b === 152 || b === 208 || b === 200 || (b >= 209 && b <= 215) || (b >= 225 && b <= 232) || (b >= 95 && b <= 97) || (b >= 136 && b <= 141))));
    // Slab-test one cell's sub-boxes; returns {t, nx,ny,nz, box} or null.
    const testCell = (cx, cy, cz, b, tMin) => {
      const boxes = pickBoxes(b, cx, cy, cz, physical);
      if (!boxes) { // full cube: cell entry is the hit
        return tMin <= maxDist ? { t: Math.max(tMin, 0), box: [cx, cy, cz, cx+1, cy+1, cz+1], full: true } : null;
      }
      let best = null;
      for (const s of boxes) {
        let t0 = -Infinity, t1 = Infinity, axis = -1;
        const lo = [cx + s[0], cy + s[1], cz + s[2]], hi = [cx + s[3], cy + s[4], cz + s[5]];
        const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
        let ok = true;
        for (let i = 0; i < 3; i++) {
          if (Math.abs(dd[i]) < 1e-9) { if (oo[i] < lo[i] || oo[i] > hi[i]) { ok = false; break; } }
          else {
            let ta = (lo[i] - oo[i]) / dd[i], tb = (hi[i] - oo[i]) / dd[i];
            if (ta > tb) [ta, tb] = [tb, ta];
            if (ta > t0) { t0 = ta; axis = i; }
            t1 = Math.min(t1, tb);
            if (t0 > t1) { ok = false; break; }
          }
        }
        if (!ok || t1 < Math.max(tMin, 0)) continue;
        const t = Math.max(t0, 0);
        if (t > maxDist) continue;
        if (!best || t < best.t) {
          const n = [0, 0, 0];
          if (axis >= 0 && t0 > 0) n[axis] = dd[axis] > 0 ? -1 : 1;
          best = { t, nx: n[0], ny: n[1], nz: n[2], box: [lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]] };
        }
      }
      return best;
    };
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const startBlock = getBlock(x, y, z);
    if (targetable(startBlock)) {
      const hit = testCell(x, y, z, startBlock, 0);
      if (hit && hit.t === 0) return { x, y, z, block: startBlock, nx: 0, ny: 0, nz: 0, dist: 0,
        px: o.x, py: o.y, pz: o.z, box: hit.box };
    }
    const stepX = d.x > 0 ? 1 : -1, stepY = d.y > 0 ? 1 : -1, stepZ = d.z > 0 ? 1 : -1;
    const tDeltaX = d.x !== 0 ? Math.abs(1 / d.x) : Infinity;
    const tDeltaY = d.y !== 0 ? Math.abs(1 / d.y) : Infinity;
    const tDeltaZ = d.z !== 0 ? Math.abs(1 / d.z) : Infinity;
    let tMaxX = d.x !== 0 ? ((d.x > 0 ? x + 1 - o.x : o.x - x) * tDeltaX) : Infinity;
    let tMaxY = d.y !== 0 ? ((d.y > 0 ? y + 1 - o.y : o.y - y) * tDeltaY) : Infinity;
    let tMaxZ = d.z !== 0 ? ((d.z > 0 ? z + 1 - o.z : o.z - z) * tDeltaZ) : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;
    while (t <= maxDist) {
      if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0; }
      else if (tMaxY < tMaxZ)             { y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0; }
      else                                { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ; }
      if (t > maxDist) break;
      const b = getBlock(x, y, z);
      if (!targetable(b)) continue;
      const hit = testCell(x, y, z, b, t);
      if (!hit) continue; // ray passed through the empty part of the shape
      const hn = hit.full ? { nx, ny, nz } : hit;
      return { x, y, z, block: b, nx: hn.nx, ny: hn.ny, nz: hn.nz, dist: hit.t,
        px: o.x + d.x * hit.t, py: o.y + d.y * hit.t, pz: o.z + d.z * hit.t, box: hit.box };
    }
    return null;
  }

  // ---- collision -------------------------------------------------------------
  // pos = feet-centre. Moves axis-by-axis, clamping against solid voxels.
  // Returns { pos, onGround, hitX, hitY, hitZ }.
  function resolveMovementOnce(pos, delta, radius = 0.3, height = 1.8) {
    const p = { x: pos.x, y: pos.y, z: pos.z };
    const out = { pos: p, onGround: false, hitX: false, hitY: false, hitZ: false };
    const EPS = 0.001;
    // Collision sub-boxes of a cell in world coords (0.0.0.65): shape
    // blocks (stairs/slab) collide as their boxes; everything else is
    // one box, collisionHeight tall (fence 1.5, bed, trapdoor).
    const cellBoxes = (bx, by, bz) => {
      const b = getBlock(bx, by, bz), def = BLOCKS[b];
      if (!def) return [];
      if (def.shape) return def.shape.map(s =>
        [bx + s[0], by + s[1], bz + s[2], bx + s[3], by + s[4], bz + s[5]]);
      // 610 door teleport (Azure house screenshots): closed doors
      // collided as FULL cubes (invisible wall 0.4 in front of the
      // slab) and open doors not at all. Collide as the pick slab;
      // open door/gate/trapdoor slabs are physical too (Minecraft).
      if (def.solid || b === 79 || b === 102 || b === 104 || b === 106 || b === 108) {
        const pb = pickBoxes(b, bx, by, bz, true);
        if (pb) return pb.map(s =>
          [bx + s[0], by + s[1], bz + s[2], bx + s[3], by + s[4], bz + s[5]]);
        if (!def.solid) return [];
        return [[bx, by, bz, bx + 1, by + (def.collisionHeight || 1), bz + 1]];
      }
      return [];
    };
    const overlaps = () => {
      const x0 = Math.floor(p.x - radius), x1 = Math.floor(p.x + radius - EPS);
      // y0-1: a fence/gate cell below feet level still collides up to
      // 1.5 blocks (Minecraft), into the cell above it.
      const y0 = Math.floor(p.y) - 1, y1 = Math.floor(p.y + height - EPS);
      const z0 = Math.floor(p.z - radius), z1 = Math.floor(p.z + radius - EPS);
      const hits = [];
      for (let bx = x0; bx <= x1; bx++)
        for (let by = y0; by <= y1; by++)
          for (let bz = z0; bz <= z1; bz++)
            for (const b of cellBoxes(bx, by, bz))
              if (b[0] < p.x + radius - EPS && b[3] > p.x - radius + EPS &&
                  b[1] < p.y + height - EPS && b[4] > p.y + EPS &&
                  b[2] < p.z + radius - EPS && b[5] > p.z - radius + EPS)
                hits.push(b);
      return hits;
    };
    // Y first (gravity/ground), then X, then Z.
    if (delta.y !== 0) {
      const prevY = p.y;
      p.y += delta.y;
      // Only blocks actually below the feet (falling) / above the head
      // (rising) collide vertically. Side blocks of a pillar you're
      // falling alongside must NOT ground you (edge-stick slow-mo bug).
      const hits = overlaps().filter(h => delta.y < 0
        ? h[4] <= prevY + 0.02
        : h[1] >= prevY + height - 0.02);
      if (hits.length) {
        if (delta.y < 0) { p.y = Math.max(...hits.map(h => h[4])); out.onGround = true; }
        else p.y = Math.min(...hits.map(h => h[1])) - height - EPS;
        out.hitY = true;
      }
    }
    if (delta.x !== 0) {
      p.x += delta.x;
      const hits = overlaps();
      if (hits.length) {
        p.x = delta.x > 0
          ? Math.min(...hits.map(h => h[0])) - radius - EPS
          : Math.max(...hits.map(h => h[3])) + radius + EPS;
        out.hitX = true;
      }
    }
    if (delta.z !== 0) {
      p.z += delta.z;
      const hits = overlaps();
      if (hits.length) {
        p.z = delta.z > 0
          ? Math.min(...hits.map(h => h[2])) - radius - EPS
          : Math.max(...hits.map(h => h[5])) + radius + EPS;
        out.hitZ = true;
      }
    }
    // Standing still on ground still counts as onGround: a collision
    // box top exactly at feet level under the footprint (normal block,
    // fence top at x.5, slab/stair step at x.5, trapdoor, bed).
    if (!out.onGround && delta.y <= 0) {
      const x0 = Math.floor(p.x - radius), x1 = Math.floor(p.x + radius - EPS);
      const z0 = Math.floor(p.z - radius), z1 = Math.floor(p.z + radius - EPS);
      outer:
      for (let bx = x0; bx <= x1; bx++)
        for (let by = Math.floor(p.y) - 1; by <= Math.floor(p.y); by++)
          for (let bz = z0; bz <= z1; bz++)
            for (const b of cellBoxes(bx, by, bz))
              if (Math.abs(b[4] - p.y) < 0.02 &&
                  b[0] < p.x + radius - EPS && b[3] > p.x - radius + EPS &&
                  b[2] < p.z + radius - EPS && b[5] > p.z - radius + EPS) {
                out.onGround = true; break outer;
              }
    }
    if (worldBorder !== null) {
      p.x = Math.max(-worldBorder, Math.min(worldBorder, p.x));
      p.z = Math.max(-worldBorder, Math.min(worldBorder, p.z));
    }
    return out;
  }

  function depenetrate(pos, radius, height) {
    let p = { x: pos.x, y: pos.y, z: pos.z };
    for (let iter = 0; iter < 4; iter++) {
      const EPS = 0.001, hits = [];
      const x0 = Math.floor(p.x - radius), x1 = Math.floor(p.x + radius - EPS);
      const y0 = Math.floor(p.y) - 1, y1 = Math.floor(p.y + height - EPS);
      const z0 = Math.floor(p.z - radius), z1 = Math.floor(p.z + radius - EPS);
      for (let bx = x0; bx <= x1; bx++) for (let by = y0; by <= y1; by++)
        for (let bz = z0; bz <= z1; bz++) {
          const b = getBlock(bx, by, bz), def = BLOCKS[b];
          if (!def) continue;
          // 610: same thin slabs as movement collision (see cellBoxes)
          const pb = (def.solid || b === 79 || b === 102 || b === 104 ||
            b === 106 || b === 108) ? pickBoxes(b, bx, by, bz, true) : null;
          const boxes = def.shape
            ? def.shape.map(sh => [bx+sh[0],by+sh[1],bz+sh[2],bx+sh[3],by+sh[4],bz+sh[5]])
            : pb ? pb.map(sh => [bx+sh[0],by+sh[1],bz+sh[2],bx+sh[3],by+sh[4],bz+sh[5]])
            : def.solid
            ? [[bx, by, bz, bx + 1, by + (def.collisionHeight || 1), bz + 1]]
            : [];
          for (const b of boxes)
            if (b[0] < p.x + radius - EPS && b[3] > p.x - radius + EPS &&
                b[1] < p.y + height - EPS && b[4] > p.y + EPS &&
                b[2] < p.z + radius - EPS && b[5] > p.z - radius + EPS)
              hits.push(b);
        }
      if (!hits.length) return p;
      // Candidate exits with penetration depth; prefer up (<=1.05)
      let best = null;
      for (const b of hits) {
        const cands = [
          { d: b[4] - p.y, apply: () => { p.y = b[4] + EPS; }, up: true },
          { d: (p.x + radius) - b[0], apply: () => { p.x = b[0] - radius - EPS; } },
          { d: b[3] - (p.x - radius), apply: () => { p.x = b[3] + radius + EPS; } },
          { d: (p.z + radius) - b[2], apply: () => { p.z = b[2] - radius - EPS; } },
          { d: b[5] - (p.z - radius), apply: () => { p.z = b[5] + radius + EPS; } },
        ];
        for (const c of cands) {
          if (c.up && c.d > 1.05) continue;
          // 610: NO upward bias — it ejected a player overlapping a
          // door centre UP through both halves and the lintel
          // (probe610door: y25 -> y29, Azure's touch-teleport).
          // Nearest face wins; up only when genuinely shallowest.
          const score = c.d;
          if (!best || score < best.score) best = { ...c, score };
        }
      }
      if (!best) return p;
      best.apply();
    }
    return p;
  }

  // Substep so no axis ever moves >0.45 blocks per collision pass:
  // terminal-velocity falls and knockback can't tunnel thin floors.
  // groundedHint enables step-down snap (walking downhill stays glued
  // instead of repeated mini-falls).
  function resolveMovement(pos, delta, radius = 0.3, height = 1.8, groundedHint = false) {
    // 132 push-out: if the entity already overlaps solid (block
    // placed/fell/closed into it, spawn inside geometry), eject
    // along the smallest penetration — up first when the top is
    // within a block and headroom is clear, else nearest face.
    // Without this, axis resolution from inside a block jittered
    // or pushed deeper: the 1x1-corner trap.
    pos = depenetrate(pos, radius, height);
    const steps = Math.max(1, Math.ceil(Math.max(
      Math.abs(delta.x), Math.abs(delta.y), Math.abs(delta.z)) / 0.45));
    let p = { x: pos.x, y: pos.y, z: pos.z };
    const out = { pos: p, onGround: false, hitX: false, hitY: false, hitZ: false, hitHead: false };
    const sub = { x: delta.x / steps, y: delta.y / steps, z: delta.z / steps };
    for (let i = 0; i < steps; i++) {
      const r = resolveMovementOnce(p, sub, radius, height);
      p = r.pos; out.pos = p;
      out.onGround = r.onGround;
      out.hitX = out.hitX || r.hitX;
      out.hitY = out.hitY || r.hitY;
      out.hitZ = out.hitZ || r.hitZ;
      if (r.hitY && delta.y > 0) out.hitHead = true;
      if (out.hitX) sub.x = 0;
      if (out.hitZ) sub.z = 0;
      if (out.hitY) sub.y = 0;
    }
    // Step-up assist (0.0.0.65, Minecraft stairs/slabs): blocked
    // horizontally while grounded -> retry the move lifted 0.51, then
    // snap down onto the step. Only kept if it travels further.
    if (groundedHint && (out.hitX || out.hitZ) && delta.y <= 0.01 &&
        (delta.x !== 0 || delta.z !== 0)) {
      const lifted = { x: pos.x, y: pos.y + 0.51, z: pos.z };
      const r = resolveMovementOnce(lifted, { x: delta.x, y: 0, z: delta.z }, radius, height);
      const prog = (q) => (q.x - pos.x) * delta.x + (q.z - pos.z) * delta.z;
      if (prog(r.pos) > prog(out.pos) + 0.0001) {
        out.pos = r.pos; out.hitX = r.hitX; out.hitZ = r.hitZ;
        out.onGround = false; // snap below re-grounds us on the step
      }
    }
    if (groundedHint && !out.onGround && delta.y <= 0.01) {
      p = out.pos; // snap the stepped-up position, not the pre-step one
      // Snap down up to 0.65 blocks to the highest support under us.
      let best = null;
      for (const [ox, oz] of [[0,0],[-radius,-radius],[radius,-radius],[-radius,radius],[radius,radius]]) {
        const sx = p.x + ox, sz = p.z + oz;
        for (let y = Math.floor(p.y - 0.01); y >= Math.floor(p.y - 1.51); y--) {
          const bb = getBlock(Math.floor(sx), y, Math.floor(sz));
          const def = BLOCKS[bb];
          if (!def || !def.solid) continue;
          const pb = pickBoxes(bb, Math.floor(sx), y, Math.floor(sz), true);
          const boxes = def.shape
            ? def.shape.map(s => [Math.floor(sx) + s[0], y + s[1], Math.floor(sz) + s[2],
                                  Math.floor(sx) + s[3], y + s[4], Math.floor(sz) + s[5]])
            : pb ? pb.map(s => [Math.floor(sx) + s[0], y + s[1], Math.floor(sz) + s[2],
                                  Math.floor(sx) + s[3], y + s[4], Math.floor(sz) + s[5]])
            : [[Math.floor(sx), y, Math.floor(sz), Math.floor(sx) + 1,
                y + (def.collisionHeight || 1), Math.floor(sz) + 1]];
          let found = false;
          for (const b of boxes)
            if (sx >= b[0] && sx < b[3] && sz >= b[2] && sz < b[5] && b[4] <= p.y + 0.01) {
              if (best === null || b[4] > best) best = b[4];
              found = true;
            }
          if (found) break;
        }
      }
      if (best !== null && best <= p.y + 0.01 && p.y - best <= 0.65) {
        p.y = best; out.onGround = true;
      }
    }
    return out;
  }

  // ---- day/night -------------------------------------------------------------
  let stars = null, sunSprite = null, moonSprite = null, skyDome = null;
  // 138: no world sky dome — the shell's dome owns the sky (see above).
  if (scene) {
    try {
      const N = 700, pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const a = hash2(i, 1, 900) * Math.PI * 2;
        const e = Math.asin(hash2(i, 2, 900)); // upper hemisphere
        const r = 170;
        pos.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      stars = new THREE.Points(g, new THREE.PointsMaterial({
        color: 0xffffff, size: 1.6, sizeAttenuation: false,
        transparent: true, opacity: 0, depthWrite: false, fog: false,
      }));
      stars.frustumCulled = false;
      scene.add(stars);
      if (typeof document !== 'undefined') {
        // 694: sun/moon were tiny washed squares (28/64 of a 36/22
        // sprite at 165) lost inside the dome glow. Bigger discs,
        // warm sun core, cratered moon with a shaded limb.
        const disc = (inner, outer, paint) => {
          const cv = document.createElement('canvas'); cv.width = cv.height = 64;
          const ctx = cv.getContext('2d');
          const grad = ctx.createRadialGradient(32, 32, 10, 32, 32, 32);
          grad.addColorStop(0, outer); grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad; ctx.fillRect(0, 0, 64, 64);
          ctx.fillStyle = inner; ctx.fillRect(13, 13, 38, 38); // square sun/moon
          if (paint) paint(ctx);
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({
            map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, fog: false,
          }));
          sp.renderOrder = 1; // 694 under clouds (2), over dome/stars
          scene.add(sp);
          return sp;
        };
        sunSprite = disc('rgba(255,236,170,1)', 'rgba(255,180,70,0.50)', ctx => {
          ctx.fillStyle = 'rgba(255,250,220,1)'; ctx.fillRect(19, 19, 26, 26);
        });
        sunSprite.scale.set(48, 48, 1);
        moonSprite = disc('rgba(226,234,248,1)', 'rgba(150,175,255,0.30)', ctx => {
          ctx.fillStyle = 'rgba(178,192,216,1)';
          for (const [x, y, s] of [[20,20,7],[36,17,5],[27,34,8],[42,36,6],[18,42,5]])
            ctx.fillRect(x, y, s, s); // craters
          ctx.fillStyle = 'rgba(140,158,190,0.55)'; ctx.fillRect(45, 13, 6, 38); // limb
        });
        moonSprite.scale.set(32, 32, 1);
      }
    } catch (e) { console.info('[VoxWorld] sky extras unavailable:', e && e.message); }
  }
  // 706 display-matched horizon colours: the shell dome shader
  // outputs its horizon uniform raw, so the sky the player sees
  // at the horizon is that uniform's linear components shown as
  // pixels. These are those displayed values encoded back to
  // linear (day horizon 0xd8f2ff, night 0x16283f, dusk blend),
  // so background/fog render to the same pixel as the dome.
  // The old values (night 0.13/0.18/0.36, sunset orange) were
  // read as linear by setRGB and displayed far brighter —
  // midnight fog was a glowing periwinkle disc, dusk a peach
  // slab, both silhouetting the chunk edge (probe708).
  const SKY = {
    day: [0.430, 0.770, 1.0], sunset: [0.106, 0.052, 0.046],
    night: [0.001, 0.002, 0.004],
  };
  let daylightCycle = true, frozenTime = null, worldBorder = null;
  function timeOfDay() {
    if (!daylightCycle && frozenTime !== null) return frozenTime;
    const now = Date.now() / 1000 + (timeOffset || 0);
    return cycleToFraction(now);
  }
  function setDaylightCycle(on) {
    if (!on && daylightCycle) frozenTime = timeOfDay();
    daylightCycle = !!on;
    if (on && frozenTime !== null) { setTimeOfDay(frozenTime); frozenTime = null; }
    return daylightCycle;
  }
  function setWorldBorder(size) {
    worldBorder = Number.isFinite(size) && size > 0 ? size / 2 : null;
    return worldBorder;
  }
  function setTimeOfDay(t) {
    if (t === null || t === undefined) { timeOffset = null; return timeOfDay(); }
    const target = ((t % 1) + 1) % 1;
    timeOffset = fractionToCycle(target) - (Date.now() / 1000 % DAY_LENGTH_S);
    if (!daylightCycle) frozenTime = target;
    return timeOfDay();
  }
  function updateSky() { fluidUniforms.uTime.value = performance.now() * 0.001; // fluid anim clock
    const t = timeOfDay();
    const ang = t * Math.PI * 2;              // 0 dawn, PI/2 noon, PI dusk
    const elev = Math.sin(ang);               // sun elevation -1..1
    const dayF = clamp((elev + 0.12) / 0.45, 0, 1);
    const duskF = clamp(1 - Math.abs(elev) / 0.28, 0, 1) * (elev > -0.25 ? 1 : 0);
    let r = lerp(SKY.night[0], SKY.day[0], dayF);
    let g = lerp(SKY.night[1], SKY.day[1], dayF);
    let b = lerp(SKY.night[2], SKY.day[2], dayF);
    r = lerp(r, SKY.sunset[0], duskF * 0.65);
    g = lerp(g, SKY.sunset[1], duskF * 0.65);
    b = lerp(b, SKY.sunset[2], duskF * 0.65);
    if (scene) {
      if (!scene.background || typeof scene.background.setRGB !== 'function') {
        scene.background = new THREE.Color(r, g, b);
      } else scene.background.setRGB(r, g, b);
      if (scene.fog && scene.fog.color) scene.fog.color.setRGB(r, g, b);
    }
    const p = playerPos();
    const sunDir = { x: Math.cos(ang), y: elev, z: 0.35 };
    const dl = Math.hypot(sunDir.x, sunDir.y, sunDir.z);
    sunDir.x /= dl; sunDir.y /= dl; sunDir.z /= dl;
    if (lights.sun) {
      lights.sun.intensity = 0.38 + dayF * 2.65; // 0.0.0.120 bright noon; moonlight floor keeps night navigable
      if (lights.sun.color) lights.sun.color.setRGB(lerp(0.62,1,dayF), lerp(0.72,0.97,dayF), lerp(1,0.9,dayF));
      // Snap to a 4-block cell + time bucket: shadow map refreshes only
      // when this changes (shell gates shadowMap.needsUpdate on same key).
      const sx = Math.round(p.x / 4) * 4, sz = Math.round(p.z / 4) * 4;
      lights.sun.position.set(sx + sunDir.x * 90, p.y + Math.max(sunDir.y, 0.06) * 90, sz + sunDir.z * 90);
      if (lights.sun.target) {
        lights.sun.target.position.set(sx, p.y, sz);
        if (scene && lights.sun.target.parent !== scene) { try { scene.add(lights.sun.target); } catch (e) {} }
        if (lights.sun.target.updateMatrixWorld) lights.sun.target.updateMatrixWorld();
      }
    }
    if (lights.hemi) {
      lights.hemi.intensity = 0.48 + dayF * 0.78; // 0.0.0.120
      if (lights.hemi.color) lights.hemi.color.setRGB(
        lerp(0.35, 0.75, dayF), lerp(0.42, 0.89, dayF), lerp(0.65, 1.0, dayF));
      if (lights.hemi.groundColor) lights.hemi.groundColor.setRGB(
        lerp(0.10, 0.42, dayF), lerp(0.12, 0.48, dayF), lerp(0.16, 0.30, dayF));
    }
    // 138: shell dome reads its own colours; scene.background/fog above
    // still track for anything the dome doesn't cover.
    // 635 fluid grading: day factor + storm grey + the scene fog the
    // shell lerped last frame (near/far/colour), so water darkens at
    // night, greys in rain, and both fluids fog into the horizon.
    fluidUniforms.uDay.value = dayF;
    fluidUniforms.uGrey.value =
      (typeof window !== 'undefined' && window.__voxSkyGrey) || 0;
    if (scene && scene.fog) {
      // 706 fluid shader outputs raw pixels: give it the
      // displayed fog colour, not the linear scene fog value,
      // or distant water fogs a gamma step darker than terrain.
      fluidUniforms.uFogColor.value.copy(scene.fog.color)
        .convertLinearToSRGB();
      fluidUniforms.uFogNear.value = scene.fog.near;
      fluidUniforms.uFogFar.value = scene.fog.far;
    }
    if (waterMaterial) waterMaterial.opacity = 0.68;
    // 707 wet ground: shell soak amount darkens/saturates terrain
    // (chunk material only; held items/mobs keep their own grade).
    if (material) { const wet707 =
        (typeof window !== 'undefined' && window.__voxWet) || 0;
      material.color.setRGB(1 - wet707 * 0.20, 1 - wet707 * 0.16,
        1 - wet707 * 0.07); }
    if (lavaMaterial) lavaMaterial.emissiveIntensity = 1.5 + Math.sin(Date.now()/300)*0.35;
    const uw695 = typeof window !== 'undefined' && window.__voxUnderwater;
    if (stars) {
      stars.position.set(p.x, p.y, p.z);
      const grey = (typeof window !== 'undefined' && window.__voxSkyGrey) || 0; // 138
      // 695 stars were crisp through the surface at midnight (probe695)
      stars.material.opacity = uw695 ? 0
        : clamp((-elev - 0.05) / 0.4, 0, 1) * 0.9 * (1 - grey);
      stars.visible = stars.material.opacity > 0.01;
    }
    const skyGrey = (typeof window !== 'undefined' && window.__voxSkyGrey) || 0;
    if (sunSprite) {
      sunSprite.position.set(p.x + sunDir.x * 165, p.y + sunDir.y * 165, p.z + sunDir.z * 165);
      // 707 fade through overcast instead of hard-hiding at
      // skyGrey>0.3 (probe709: opacity stayed 1 while visible
      // flipped in one frame mid-transition, both start and stop).
      sunSprite.material.opacity = clamp((elev + 0.12) / 0.22, 0, 1) *
        clamp(1 - skyGrey / 0.55, 0, 1);
      sunSprite.visible = elev > -0.12 && sunSprite.material.opacity > 0.01 && !uw695;
      const low = clamp(1 - Math.max(elev, 0) / 0.35, 0, 1);
      sunSprite.material.color.setRGB(1, lerp(1, 0.55, low), lerp(1, 0.30, low));
    }
    if (moonSprite) {
      moonSprite.position.set(p.x - sunDir.x * 165, p.y - sunDir.y * 165, p.z - sunDir.z * 165);
      moonSprite.material.opacity = clamp((0.12 - elev) / 0.22, 0, 1) *
        clamp(1 - skyGrey / 0.55, 0, 1); // 694/707 grey fade, no pop
      moonSprite.visible = elev < 0.12 && moonSprite.material.opacity > 0.01 && !uw695;
    }
    return t;
  }

  // ---- streaming -------------------------------------------------------------
  // 725: queue/mesh order was pure distance with west/north tie-breaks
  // (loop order), so after a teleport facing east every mirrored
  // behind chunk meshed before the chunk in view (probe727: 0/7
  // ahead-first pairs) and the hole you were staring at filled last
  // in its ring. Score = distance^2 minus a facing bias (camera
  // direction blended with travel velocity, so strafing/backpedalling
  // still streams where you are heading): the ahead chunk in a ring
  // goes first, the behind chunk last, ring order otherwise intact.
  const streamDir = new THREE.Vector3(0, 0, -1);
  let queueSortAt725 = 0;
  // 731 traversal: the wanted circle was centred on the player's
  // current chunk, so the ahead column only entered the queue
  // when the player crossed into the next chunk — probe733b at
  // true speeds (headless proxy) showed holes within 1 chunk
  // ahead at sprint (2), fly (4) and sprint-fly (7), and the
  // queue spent its budget on behind/side edge chunks first.
  // Estimate travel velocity from position deltas (works for
  // every movement mode, teleport-safe) and shift the wanted
  // circle one chunk toward travel at speed, so the ahead
  // column builds ~1.6s before it is needed. Unload stays
  // centred on the player. Also: unload was a Chebyshev square
  // (RD+1) around a circular wanted set, so diagonal traversal
  // and governor RD sheds left 12-29 meshed chunks beyond the
  // wanted circle drawn forever (probe733: 66 loaded vs 37
  // wanted after an RD shed, 79k extra tris; probe733b diag:
  // 52 vs 37). Unload is circular now, an RD shrink trims to
  // the new wanted circle at once, and a settled player
  // (queue empty, same chunk 6s) trims the hysteresis ring —
  // boundary oscillation keeps its anti-churn ring while moving.
  const streamVel731 = { x: 0, z: 0 };
  let streamPrev731 = null, streamPrevAt731 = 0;
  let streamOff731 = [0, 0], streamCentre731 = [0, 0];
  let trimOnRefresh731 = false, lastChunkAt731 = 0, lastTrimAt731 = 0;
  let trimmed731 = 0;
  function unloadChunk731(k, c) {
    if (meshJob && meshJob.chunk === c) meshJob = null;
    if (_gbChunk === c) { _gbChunk = null; _gbCx = _gbCz = 1e9; }
    if (c.mesh) { scene && scene.remove(c.mesh); c.mesh.geometry.dispose(); }
    if (c.waterMesh) { scene && scene.remove(c.waterMesh); c.waterMesh.geometry.dispose(); }
    if (c.lavaMesh) { scene && scene.remove(c.lavaMesh); c.lavaMesh.geometry.dispose(); }
    chunks.delete(k); trimmed731++;
  }
  function streamOffset731() {
    const sp = Math.hypot(streamVel731.x, streamVel731.z);
    if (sp <= 5) return [0, 0];
    const cl = (v) => Math.max(-1, Math.min(1, Math.round(v * 1.6 / CHUNK_SIZE)));
    return [cl(streamVel731.x), cl(streamVel731.z)];
  }
  function streamFacing725() { // computed once per sort, not per compare
    let fx = 0, fz = -1;
    if (opts.camera) { opts.camera.getWorldDirection(streamDir);
      fx = streamDir.x; fz = streamDir.z; }
    const v = playerVel(), sp = Math.hypot(v.x, v.z);
    if (sp > 1.5) { fx += (v.x / sp) * 0.75; fz += (v.z / sp) * 0.75; }
    const fl = Math.hypot(fx, fz) || 1;
    return [fx / fl, fz / fl];
  }
  function streamScore725(dx, dz, f) {
    const d2 = dx * dx + dz * dz;
    if (!d2) return 0;
    return d2 - 0.9 * ((dx * f[0] + dz * f[1]) / Math.sqrt(d2));
  }
  function refreshChunkQueue(pcx, pcz) {
    buildQueue.length = 0; queued.clear();
    const facing725 = streamFacing725();
    // 731 wanted circle shifted toward travel (see above)
    streamOff731 = streamOffset731();
    const qcx = pcx + streamOff731[0], qcz = pcz + streamOff731[1];
    streamCentre731 = [qcx, qcz];
    const wanted = [];
    for (let dx = -renderDistance; dx <= renderDistance; dx++) {
      for (let dz = -renderDistance; dz <= renderDistance; dz++) {
        if (dx * dx + dz * dz > (renderDistance + 0.5) ** 2) continue; // circular
        const cx = qcx + dx, cz = qcz + dz;
        if (!chunks.has(chunkKey(cx, cz)))
          wanted.push([streamScore725(dx, dz, facing725), cx, cz]);
      }
    }
    wanted.sort((a, b) => a[0] - b[0]);
    for (const [, cx, cz] of wanted) { buildQueue.push([cx, cz]); queued.add(chunkKey(cx, cz)); }
    // Unload far chunks (edits overlay + procedural gen make this
    // lossless). 731 circular hysteresis ring (RD+1.5) around the
    // player — was a Chebyshev square that kept corner chunks
    // ~1.4x farther than the wanted edge. After an RD shrink,
    // trim straight to the new wanted circle: shedding distance
    // while keeping the old ring drawn defeats the governor.
    const unloadR2 = trimOnRefresh731
      ? (renderDistance + 0.5) ** 2 : (renderDistance + 1.5) ** 2;
    trimOnRefresh731 = false;
    for (const [k, c] of [...chunks]) {
      const dx = c.cx - pcx, dz = c.cz - pcz;
      if (dx * dx + dz * dz > unloadR2) unloadChunk731(k, c);
    }
  }

  function update(dt = 0) {
    if (disposed) return;
    const p = playerPos();
    const pcx = Math.floor(p.x / CHUNK_SIZE), pcz = Math.floor(p.z / CHUNK_SIZE);
    // 731 travel-velocity estimate from position deltas;
    // teleports (>32 blocks in a frame) reset it, never spike it
    { const now731 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (streamPrev731 && now731 > streamPrevAt731) {
        const dts = (now731 - streamPrevAt731) / 1000;
        const ddx = p.x - streamPrev731.x, ddz = p.z - streamPrev731.z;
        // implied speed >32 b/s is a jump (pearl/knockback/
        // boundary teleport), not travel — probe733c edge
        // oscillation flipped the lookahead offset every swing
        if (dts > 0.001 && dts < 0.5 && Math.hypot(ddx, ddz) < 32 &&
            Math.hypot(ddx, ddz) / dts <= 32) {
          const k731 = 1 - Math.exp(-dts * 3);
          streamVel731.x += (ddx / dts - streamVel731.x) * k731;
          streamVel731.z += (ddz / dts - streamVel731.z) * k731;
        } else if (Math.hypot(ddx, ddz) >= 32 ||
            (dts > 0.001 && Math.hypot(ddx, ddz) / dts > 32)) {
          streamVel731.x = 0; streamVel731.z = 0;
        }
      }
      streamPrev731 = { x: p.x, z: p.z }; streamPrevAt731 = now731;
    }
    const off731 = streamOffset731();
    const pk = pcx + ',' + pcz + ',' + off731[0] + ',' + off731[1];
    if (pk !== lastPlayerChunk) {
      const chunkChanged731 = !lastPlayerChunk ||
        lastPlayerChunk.split(',').slice(0, 2).join(',') !== pcx + ',' + pcz;
      lastPlayerChunk = pk;
      if (chunkChanged731) lastChunkAt731 =
        (typeof performance !== 'undefined' ? performance.now() : Date.now());
      refreshChunkQueue(pcx, pcz);
      ensureRegionsAround(pcx, pcz);
    } else if (regionRetryAt.size &&
        Date.now() - (update._retryCheckAt || 0) > 5000) { // 648
      update._retryCheckAt = Date.now();
      for (const at of regionRetryAt.values())
        if (at <= Date.now()) { ensureRegionsAround(pcx, pcz); break; }
    }
    const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const budgetMs = Math.max(2.5, Math.min(10, (dt || 0.016) * 250));
    // 131: budget scales with frame interval (60fps~4ms, 30fps~8ms,
    // crowd low-FPS up to 10ms) — fixed 2.5ms starved streaming at
    // low FPS, which is when holes hurt most.
    const elapsed = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    // 130 scheduler: dirty chunks nearest-first (edited chunks with
    // a live mesh before brand-new terrain at the same distance),
    // as many as fit the budget instead of a flat one-per-frame —
    // at crowd FPS one/frame starved streaming into visible holes,
    // then the catch-up burst spiked. At least one always runs so
    // edits feel instant; a single dense village chunk can still
    // exceed the budget on its own (meshing is not sliced), but it
    // no longer queues behind far chunks or stacks with fluid sim.
    const dirtyList = [];
    for (const c of chunks.values()) if (c.dirty) dirtyList.push(c);
    { const f725 = streamFacing725(); // 725 facing bias, as build queue
      // 731 score from the lookahead centre so the prefetch
      // column meshes before the behind edge it replaces
      const qx731 = streamCentre731[0], qz731 = streamCentre731[1];
      dirtyList.sort((a, b) =>
        (streamScore725(a.cx - qx731, a.cz - qz731, f725) + (a.mesh ? 0 : 0.5)) -
        (streamScore725(b.cx - qx731, b.cz - qz731, f725) + (b.mesh ? 0 : 0.5))); }
    // 131 sliced meshing: drive one generator job per chunk inside
    // the budget (hole chunks get a bigger slice so terrain appears
    // fast; remeshes of visible chunks slice thin so edits never
    // spike a frame). The active job always continues first — its
    // scratch buffers are the shared ones, so jobs never interleave.
    let rebuilt = 0;
    if (meshJob && chunks.get(chunkKey(meshJob.chunk.cx, meshJob.chunk.cz)) !== meshJob.chunk)
      meshJob = null; // chunk unloaded mid-slice: abandon, no orphan mesh
    // Drive the ACTIVE job first regardless of this frame's sort
    // order (player movement re-sorts dirtyList; gating the active
    // job on being first deadlocked streaming — 131 test catch).
    // Only when no job is active do we pick the nearest dirty chunk.
    while (true) {
      if (!meshJob) {
        const c = dirtyList.find((d) => d.dirty);
        if (!c) break;
        c._meshGen = c.dirtyGen || 0;
        meshJob = { chunk: c, gen: meshChunk(c), t0: elapsed() };
      }
      const c = meshJob.chunk;
      const sliceBudget = c.mesh ? budgetMs : budgetMs * 1.6;
      let done = false;
      while (!done) {
        const s0 = elapsed();
        done = meshJob.gen.next().done;
        meshSlices++;
        meshSliceMaxMs = Math.max(meshSliceMaxMs * 0.98, elapsed() - s0);
        if (!done && elapsed() > sliceBudget) break;
      }
      if (!done) break; // resume next frame, still first in line
      meshMsEma = meshMsEma * 0.8 + (elapsed() - meshJob.t0) * 0.2;
      meshJob = null;
      rebuilt++;
      if (elapsed() > budgetMs) break;
    }
    // Fluid-only remeshes, only inside leftover budget.
    let fluidRebuilt = 0;
    if (elapsed() <= budgetMs + 2) for (const c of chunks.values()) {
      if (!c.fluidDirty || (meshJob && meshJob.chunk === c)) continue; // 132
      if (fluidRebuilt >= 1 && elapsed() > budgetMs) break;
      c.fluidDirty = false;
      meshWater(c, 16, 17, waterMaterial, 'waterMesh', waterThrough, waterLevels, 8);
      meshWater(c, 20, 21, lavaMaterial, 'lavaMesh', lavaThrough, lavaLevels, 4);
      if (++fluidRebuilt >= 2) break;
    }
    // 130 pipeline: build next chunk's data in the same frame when
    // meshing left budget (127 separated them unconditionally,
    // halving streaming throughput at low FPS). A heavy mesh frame
    // still defers data-build to the next frame.
    // 167: the build itself is sliced (buildChunkDataGen) inside
    // the same budget — it used to run whole and spike the frame
    // no matter how thin meshing sliced. At least one slice runs
    // when meshing left any budget, so streaming never stalls.
    if (buildJob && (Math.abs(buildJob.cx - streamCentre731[0]) > renderDistance + 1 ||
        Math.abs(buildJob.cz - streamCentre731[1]) > renderDistance + 1 ||
        chunks.has(chunkKey(buildJob.cx, buildJob.cz)))) {
      queued.delete(chunkKey(buildJob.cx, buildJob.cz));
      buildJob = null; // walked away / chunk appeared: abandon
    }
    // 723 build starvation: remesh slices overshoot the budget on
    // most loaded frames (probe725: queued stuck at 28 for 75s at
    // forest/hut while grass-spread edits kept chunks dirty), so
    // the elapsed gate below could defer chunk-data builds
    // indefinitely and streaming holes never filled. After 8
    // starved frames one cheap build slice runs regardless.
    // 725: re-sort pending builds toward the current facing about
    // once a second while streaming (cheap: <= ~113 keys).
    if (buildQueue.length > 1 &&
        t0 - queueSortAt725 > 1000) { queueSortAt725 = t0;
      const f725 = streamFacing725();
      buildQueue.sort((a, b) =>
        streamScore725(a[0] - streamCentre731[0], a[1] - streamCentre731[1], f725) -
        streamScore725(b[0] - streamCentre731[0], b[1] - streamCentre731[1], f725)); }
    const buildStarved723 = buildStarve723 > 8;
    if (!buildJob && buildQueue.length &&
        (elapsed() <= budgetMs || buildStarved723)) {
      const [cx, cz] = buildQueue.shift();
      if (!chunks.has(chunkKey(cx, cz)))
        buildJob = { cx, cz, gen: buildChunkDataGen(cx, cz) };
      else queued.delete(chunkKey(cx, cz));
    }
    if (buildJob && (elapsed() <= budgetMs + 2 || buildStarved723)) {
      let done = false, builtData = null;
      while (!done) {
        const s0 = elapsed();
        const step = buildJob.gen.next();
        done = step.done; builtData = step.value;
        buildSlices++;
        buildSliceMaxMs = Math.max(buildSliceMaxMs * 0.98, elapsed() - s0);
        if (!done && elapsed() > budgetMs) break;
      }
      buildStarve723 = 0; // 723 a slice ran: starvation clock resets
      if (done) {
        const { cx, cz } = buildJob;
        buildJob = null;
        queued.delete(chunkKey(cx, cz));
        if (builtData && !chunks.has(chunkKey(cx, cz)))
          chunks.set(chunkKey(cx, cz),
            { cx, cz, data: builtData.data, maxY: builtData.maxY, mesh: null, dirty: true });
      }
    }
    if ((buildJob || buildQueue.length) && !buildStarved723 &&
        elapsed() > budgetMs + 2) buildStarve723++; // 723
    else if (!buildJob && !buildQueue.length) buildStarve723 = 0;
    // 731 settled trim: queue drained, no jobs, same chunk for
    // 6s — drop the hysteresis ring beyond the wanted circle
    // (it exists for boundary oscillation while moving, not as
    // permanent extra draw/tris once stopped; probe733b diag
    // settle kept 15 beyond-wanted chunks / 47k tris forever).
    { const now731 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (!buildQueue.length && !buildJob && !meshJob &&
          now731 - lastChunkAt731 > 6000 && now731 - lastTrimAt731 > 1000) {
        lastTrimAt731 = now731;
        const keepR2 = (renderDistance + 0.5) ** 2;
        for (const [k, c] of [...chunks]) {
          const dx = c.cx - pcx, dz = c.cz - pcz;
          if (dx * dx + dz * dz > keepR2) unloadChunk731(k, c);
        }
      }
    }
    // 560 occlusion/direction gate: chunks outside the always
    // radius (2 chunks) and well behind the camera skip draw +
    // shadow entirely (frustum culling alone still walks them).
    // Shadow casting only within 40 blocks (shadow camera is ±24).
    if (opts.camera && nowMsGate()) {
      const cam = opts.camera;
      cam.getWorldDirection(gateDir);
      culledChunks = 0;
      for (const c of chunks.values()) {
        if (!c.mesh) continue;
        const ccx = c.cx * CHUNK_SIZE + 8, ccz = c.cz * CHUNK_SIZE + 8;
        const dx = ccx - cam.position.x, dz = ccz - cam.position.z;
        const dist = Math.hypot(dx, dz);
        const behind = dist > 34 &&
          (dx * gateDir.x + dz * gateDir.z) / (dist || 1) < -0.45;
        const vis = !behind;
        if (!vis) culledChunks++;
        c.mesh.visible = vis;
        if (c.waterMesh) c.waterMesh.visible = vis;
        if (c.lavaMesh) c.lavaMesh.visible = vis;
        c.mesh.castShadow = dist <= 40;
      }
    }
    updateSky();
    // 130: never stack the fluid BFS sim on a heavy mesh frame.
    // 132: but guarantee it runs at least every 0.6s — at crowd
    // FPS the mesh budget was always spent, so placed water never
    // flowed (Azure: water super broken, online 11).
    const nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (elapsed() <= budgetMs + 2 || nowMs - (update._fluidAt || 0) > 600) {
      update._fluidAt = nowMs; updateWater(dt);
    } else streamDeferred++;
  }

  function loadedRadius() {
    const p = playerPos();
    const pcx = Math.floor(p.x / CHUNK_SIZE), pcz = Math.floor(p.z / CHUNK_SIZE);
    for (let r = 0; r <= renderDistance; r++) {
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++)
          if (dx * dx + dz * dz <= (r + 0.5) ** 2 && !chunks.has(chunkKey(pcx + dx, pcz + dz))) return r - 1;
    }
    return renderDistance;
  }
  const isReadyAtSpawn = () => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        if (!chunks.has(chunkKey(dx, dz))) return false;
    return true;
  };

  function dispose() {
    disposed = true;
    if (flushTimer) clearTimeout(flushTimer);
    if (lsTimer) clearTimeout(lsTimer);
    for (const c of chunks.values()) {
      if (c.mesh) { scene && scene.remove(c.mesh); c.mesh.geometry.dispose(); } if (c.waterMesh) { scene && scene.remove(c.waterMesh); c.waterMesh.geometry.dispose(); } if (c.lavaMesh) { scene && scene.remove(c.lavaMesh); c.lavaMesh.geometry.dispose(); }
    }
    chunks.clear(); buildQueue.length = 0; listeners.clear();
    for (const o of [stars, sunSprite, moonSprite]) {
      if (o) {
        scene && scene.remove(o);
        if (o.geometry) o.geometry.dispose();
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
      }
    }
    if (material) material.dispose();
    if (atlasTexture) atlasTexture.dispose();
  }

  // ---- /resetworld (0.0.0.144) -------------------------------------------
  // Switch seed (or keep it), drop EVERY edit (overlay, localStorage,
  // pending/dirty DB queues, revs), dispose all chunk meshes so the
  // streamer regenerates fresh terrain, and forget fetched DB
  // regions so post-epoch rows refetch. The shell clears entities /
  // chests / drops and respawns the player; DB row deletion is the
  // shell's job too (it owns auth state). Returns the new spawn.
  function resetWorld(seed, epoch) {
    const clearedEdits = edits.size;
    currentSeed = (Number.isFinite(seed) ? seed : currentSeed) | 0;
    resetEpoch = Math.max(resetEpoch, Number.isFinite(epoch) ? epoch : Date.now());
    persistSeed();
    edits.clear(); editsByChunk.clear(); editsByColumn.clear();
    groundCache.clear(); // 157 new seed, new column tops
    editAt.clear(); editRev.clear(); dirtyDb.clear();
    localOnlyEdits.clear(); pendingDb.clear();
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (lsTimer) { clearTimeout(lsTimer); lsTimer = null; }
    try { localStorage.setItem(LS_KEY, '{}');
      localStorage.setItem('voxemere-local-only-edits-v1', '[]'); } catch {}
    waterSources.clear(); waterFlowing.clear();
    lavaSources.clear(); lavaFlowing.clear(); fluidDirty();
    heightCache.clear();
    treeCandCache.clear(); treeKindCache.clear(); // 688 seed-keyed
    springCache.clear(); fallCache.clear(); // 689 seed-keyed
    for (const c of chunks.values()) {
      if (c.mesh) { scene && scene.remove(c.mesh); c.mesh.geometry.dispose(); }
      if (c.waterMesh) { scene && scene.remove(c.waterMesh); c.waterMesh.geometry.dispose(); }
      if (c.lavaMesh) { scene && scene.remove(c.lavaMesh); c.lavaMesh.geometry.dispose(); }
    }
    chunks.clear(); buildQueue.length = 0; queued.clear();
    meshJob = null; lastPlayerChunk = null;
    _gbCx = 1e9; _gbCz = 1e9; _gbChunk = null;
    fetchedRegions.clear(); fetchingRegions.clear(); regionRetryAt.clear();
    fireEdit({ reset: true, seed: currentSeed, epoch: resetEpoch, source: 'reset' });
    // Refetch any post-epoch DB edits around spawn (join-sync race:
    // rows written after the reset but before we heard about it).
    const sp = spawnPoint();
    ensureRegionsAround(Math.floor(sp.x / CHUNK_SIZE), Math.floor(sp.z / CHUNK_SIZE));
    return { seed: currentSeed, epoch: resetEpoch, clearedEdits, spawn: sp };
  }

  const world = {
    BLOCKS,
    get seed() { return currentSeed; },
    get resetEpoch() { return resetEpoch; },
    resetWorld,
    getBlock, topBlockAt, setBlock, fill, setBlocks, applyRemoteEdit, applyRemoteFill, applyRemoteBlocks, isSolid, isWater, isLava, updateWater, flowAt, fluidLevel, fluidHeight,
    waterStats: () => ({ sources: waterSources.size, flowing: waterFlowing.size, lavaSources: lavaSources.size, lavaFlowing: lavaFlowing.size, waterSims, lavaSims, radius: (renderDistance + 1) * CHUNK_SIZE }),
    groundHeight, floorHeight, spawnPoint, safeSpawnNear, isSpawnSafe,
    editsSnapshot, applyEditsSnapshot, // 153 join sync
    biomeAt, structureNear, SEA_LEVEL,
    // 162 distant placeholder: sample the same deterministic
    // generation the chunks will use, so ungenerated land reads
    // as land (height/biome/surface) and only true sea reads as
    // water — was a flat water sheet over everything / void.
    distantSample: (x, z) => { const h = terrainHeight(x, z);
      // Colour-grade surface only (exact height/sea boundary):
      // full surfaceBlock costs several extra fbm per cell and
      // gravel/lava-pool speckle is invisible at placeholder range.
      // 528 match surfaceBlock grade (522 snow line): stale 33/38
      // thresholds made distant hills a grey/white checkerboard
      // where real terrain is green. 130 = rocky-snow blend.
      const biome = biomeAt(x, z);
      const eco = h >= 14 && h < 28 ? ecotoneSurf(x, z, h, false) : null;
      const surf = lavaPoolAt(x, z, h) ? 20 // 541 distant lava no longer pops in
        : h < SEA_LEVEL ? 7 : h <= 13 ? 7 : h >= 52 ? 130
        : h >= 44 ? 13
        : biome === 'desert' && h >= 28 ? 14 // 689 dry highland rock
        : eco !== null ? eco // 690 ecotone patches at range too
        : biome === 'desert' ? 7 // 542 distant desert is sand (was olive grass)
        : 1;
      return { h, surf, biome }; },
    renderDistanceValue: () => renderDistance,
    // 162 placeholder fills only where no real chunk is loaded
    isChunkLoaded: (x, z) => chunks.has(chunkKey(
      Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE))),
    oceanAt, oceanTop, OCEAN_SURFACE,
    raycastBlock, pointInShape, pickBoxes, resolveMovement, markDirtyAround,
    collide: resolveMovement, // alias
    playerPos, playerVel,
    onBlockEdit(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    update, timeOfDay, setTimeOfDay, setAtlasUrl, setDaylightCycle, setWorldBorder,
    setRenderDistance: (r) => { const v = Math.max(1, Math.min(6, Math.floor(r) || 1));
      if (v === renderDistance) return renderDistance;
      if (v < renderDistance) trimOnRefresh731 = true; // 731 shed trims ring
      renderDistance = v; lastPlayerChunk = null; return renderDistance; },
    loadedRadius, isReadyAtSpawn,
    flushEdits: () => flushDb(),
    editRevAt: (x, y, z) => editRev.get(key3(Math.floor(x), Math.floor(y), Math.floor(z))) || null,
    resync,
    stats: () => ({
      chunksLoaded: chunks.size, chunksQueued: buildQueue.length,
      edits: edits.size, pendingDb: pendingDb.size, dirtyDb: dirtyDb.size, localOnly: localOnlyEdits.size,
      regionsFetched: fetchedRegions.size, renderDistance,
      meshMs: Math.round(meshMsEma * 10) / 10, streamDeferred,
      meshSlices, meshSliceMaxMs: Math.round(meshSliceMaxMs * 10) / 10,
      meshActive: Boolean(meshJob),
      buildSlices, buildSliceMaxMs: Math.round(buildSliceMaxMs * 10) / 10,
      buildActive: Boolean(buildJob), // 167
      dirtyChunks: [...chunks.values()].filter((c) => c.dirty).length,
      culledChunks, // 560
      stream731: { vx: Math.round(streamVel731.x * 10) / 10,
        vz: Math.round(streamVel731.z * 10) / 10,
        off: streamOff731, centre: streamCentre731, trimmed: trimmed731 },
      chunkTris: [...chunks.values()].reduce((a, c) => a +
        (c.mesh?.geometry?.index ? c.mesh.geometry.index.count / 3 : 0), 0),
    }),
    dispose,
  };
  if (typeof window !== 'undefined') window.VoxWorld = world;
  update(0); // start streaming + sky immediately; shell calls update(dt) per frame
  return world;
}
