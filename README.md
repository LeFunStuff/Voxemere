# Voxemere

![Voxemere title card reading 'VOXEMERE — A tiny Alpha-style block world' over pixel hills, trees and flowers under a blue sky.](og.png)

A simple browser voxel game inspired by early Alpha-era block games.
Working title and game :P

**Version 0.0.0.695**

Batches since 0.0.0.148 are logged in
[UPDATE-REPORT.md](UPDATE-REPORT.md).

## Play

Play it in a browser at
[lefunstuff.github.io/Voxemere](https://lefunstuff.github.io/Voxemere/)
— no install, no account needed.

To run a local copy, serve this folder over HTTP first (for
example `python3 -m http.server` in the repo root, then open
`http://localhost:8000/`). Opening `index.html` directly from
disk (`file://`) hangs on the loading screen: browsers block
the game's module scripts from a `file://` origin.

Guests join multiplayer too — no account needed. Guest block edits
are saved to the shared world like everyone else's (0.0.0.655), but
guest location, inventory and other player data are not saved to an
account — they live on that device only, and Settings →
Export/Import save (JSON) is how a guest moves player data to
another device or browser. Log in to save your avatar/profile and
player data across devices.

## What's new in 0.0.0.148

World generation + entity spawning. The ocean is real water now:
seas, lakes and carved rivers fill to sea level with actual water
blocks over sand/gravel seabeds, shores are sand, and sugar cane
lines the banks. Volcanic fields have surface lava pools and deep
caves hide lava pockets — mine carefully. Terrain has biomes
(desert sand, wetland, rocky snow peaks), underground cave tunnels
with ores, and generated structures: plank huts (bed, furnace,
chest, crafting table, torch), crumbling mossy ruins with a glow
heart and chest, and cobble wells — one candidate per large region,
deterministic from the world seed, never at spawn. Spawn is an island: ocean is guaranteed within ~70 blocks, not
lightyears away. The bow/hand viewmodel is smaller with calmer
placement, rotation and swing/bob/sway animation. Entity spawning
is biome/structure-aware: animals arrive in packs, villagers live
at huts, desert is sparse, squid swim the open water (drop cod,
suffocate ashore), and hostiles spawn in dark caves even by day.

## Previously in 0.0.0.147

Presence, spawn, bow/hand and PvP polish (Azure playtest feedback).
You are **not in the world until you press Play / Play as Guest** —
tapping the menu, pressing Space/Enter or hitting HUD buttons no
longer joins multiplayer, quitting to the menu removes you (and
everyone else) immediately, and reconnects can't resurrect you.
Spawning validates the cell: no more materialising inside blocks,
on fences/leaves, over lava, at a block corner, or stacked inside
the other player — the nearest legal cell wins, and /setworldspawn
is respected by respawn. The first-person fist has knuckles,
fingers and a thumb; the drawn bow sits lower in profile with a
readable nocked arrow (dark shaft, steel tip, red/white fletching)
and smaller hands clear of the crosshair. Particles are round/
textured crumbs instead of giant squares, dropped pale blocks
(white wool!) have real faces + outlines instead of reading as a
blank white cube, arrows spawn clear of walls/mobs, stick by the
tip, and fall when you mine their block out. PvP: hitmarker on
landed hits, sprint/falling-crit knockback vs players, knockback
only when damage actually lands, damage-direction indicator fixed,
remote bow-draw animation, shorter spawn protection that ends when
you attack.

## Previously in 0.0.0.146

Account save fix (Azure: "account save failed whenever I log into
account"). Root cause, verified against the live database: the
`player_state` table's position column is called `pos`, but the game
was saving to a `position` column that doesn't exist there — so
Postgres rejected every signed-in save, every time, while guest
(local-only) saves worked fine. The game now saves to `pos` (with a
backup copy inside the inventory data), retries failed saves with
backoff instead of hammering, shows the real error code if a save
ever fails again, and no longer risks overwriting your account row
if loading it hiccups. No action needed — just update and log in;
your device-local progress will sync up on the next save.

## What's new in 0.0.0.145

Brewing + potions deep batch. Craft 3 glass bottles from 3 glass, use
one on water to fill it, and brew at a brewing stand (3 cobblestone +
1 blaze powder; powder crafts 2-from-1 from a glow block until there's
a Nether). Each brew spends 1 ingredient + 1 blaze powder fuel and
transforms up to 3 matching bottles at once. The chain is Minecraft's:
water bottle + nether wart (clerics sell it; fishing treasure too) =
awkward potion, then sugar = Speed (3:00), feather = Leaping (jump
boost), carrot = Night Vision, spider eye = Poison, apple = Healing
(+4 HP), golden apple = Regeneration, glow block = Absorption.
Brew again with redstone dust to extend (Speed 8:00) or a glow block
to enhance to level II (shorter, stronger) — never both. A fermented
spider eye (spider eye + sugar + wheat) corrupts: Speed becomes
Slowness, Healing/Poison becomes Harming. Drink with use and keep the
empty bottle; milk clears effects. Documented substitutes until the
Nether exists: feather for rabbit foot, carrot for golden carrot,
apple for glistering melon, golden apple for ghast tear, wheat for
mushroom. No splash/lingering potions yet, and brewing is instant
like this game's furnace.

## What's new in 0.0.0.144

- **`/resetworld [seed]`** — reset the whole world for everyone.
  `/resetworld` = same seed, fresh terrain; `/resetworld 12345`,
  `/resetworld anyword` or `/resetworld random` = a new world from
  that seed. It always asks first: retype with `confirm` within
  30 seconds (`/resetworld 12345 confirm`) or nothing happens.
  Clears every edit, chest, drop, mob and boat on all clients,
  respawns everyone at spawn, and keeps inventories/XP/ender chest.
  The seed persists across reloads and syncs to players who were
  offline when it happened; `/seed` shows the current seed.

## What's new in 0.0.0.143

Pistons + repeaters deep batch. Pistons (3 planks + 4 cobblestone +
1 iron + 1 redstone dust) face you when placed and push up to 12
blocks when powered — fragile redstone and crops break and drop,
bedrock, obsidian, chests and doors refuse to move, and anyone
standing in the way gets shoved. Sticky pistons (piston + slimeball;
slimeballs fish up as junk for now) pull one block back when the
power stops, unless the pulse was very short. Repeaters (3 stone +
2 torches + 1 dust) sit on a floor and only read the signal behind
them: after a short delay they refresh it to full strength in the
direction their arrow points, so chained repeaters carry a signal
further than 15 wire. Pistons face sideways only for now, and the
repeater delay is fixed.

## What's new in 0.0.0.142

Redstone circuitry deep batch. Redstone dust is finally wire: place it
on a solid block and power it with a block of redstone, a lever
(stick + cobblestone, use to flip), a stone button (1 stone, a
1-second pulse) or a stone pressure plate (2 stone, live while anyone
stands on it). Power starts at 15 and fades 1 per wire step, stepping
up and down blocks. Wire lights redstone lamps (4 dust + a glow
block — a real light source), opens and closes doors, trapdoors and
fence gates, and primes TNT. Levers, buttons and plates mount on
floors for now, and there are no repeaters or pistons yet.

## What's new in 0.0.0.141

Trees/XP deep batch. Leaves now drop oak saplings (5%): plant one on
grass or dirt and it grows into a full oak over time, or use bone
meal on it for a 45% instant grow. Fell a tree and its unsupported
canopy decays away over a few seconds, dropping saplings/apples/
sticks/string (leaves you place yourself never decay). Grass spreads
onto neighbouring dirt. XP from ores, mobs, furnaces, trading and
breeding now drops as glowing green orbs that drift toward you and
pop with a rising chime when collected — Mending still repairs your
gear from them.

## What's new in 0.0.0.140

Lightning/fire/anvil/effects deep batch. Thunderstorms now strike
for real: a bolt lands near you (both players see the same strike),
thunder rumbles in delayed by distance with a crack when it's close,
and a strike within 3 blocks deals 5 HP and sets you alight — a roof
shelters you. Lightning ignites flammable blocks and primes TNT.
Flint & steel now sets wood, leaves, wool, crops and other flammable
blocks alight too: fire spreads (faster upward and through leaves),
burns blocks away over material burn times, ignites mobs and players
standing in it, lights nearby TNT, and is put out by rain and water.
Anvils charge Minecraft's prior-work penalty (+1, +3, +7… levels per
previous repair/combine, shown in the panel, refused at 40+ as
"Too Expensive!"; renaming doesn't raise it and a grindstone resets
it — the count survives saves, chests and death drops). Active status
effects (Speed, Regeneration, Poison…) finally show as chips in the
top-right of the HUD. New strike-crack and fire-crackle sounds.

## What's new in 0.0.0.139

Mining/mobs/enchanting/sleep/perf deep batch. Mining now ticks with
material dig sounds (stone clink, wood thunk, dirt scrape, sand hiss,
glass tap) instead of the UI click, mining while airborne is 5x
slower like Minecraft (pillaring while mining overhead no longer
works at full speed), stone tools mine at proper speed 4, and
torches/crops/cane cost no tool durability. Strong enchanting-table
offers can carry a second compatible enchantment (tier 3, or tier 2
with 15 bookshelves), shown in the panel before you pay. Mending now
keeps repairing every damaged Mending piece you have equipped until
the XP runs out. Mobs take fall damage (chickens flap, babies take
half, water landings are safe), wild mobs only despawn when far from
every player (not just their owner), and hostile mobs no longer
spawn inside torch/glow light — a lit base is safe at night. A
chest or barrel caught in an explosion spills its contents instead
of silently eating them. Creative/spectator players no longer block
the night-skip sleep vote. Perf: the farm growth scan is sliced
(~12.5k block checks per tick instead of ~41k, same growth rate).

## What's new in 0.0.0.138

World/lighting/audio/menus/combat/perf deep batch. Holding a torch,
glow block or lava bucket now lights the cave around you, lava and
ender chests bake warm/purple light into nearby rock (an unlit
furnace no longer glows), and rain stops at your roof — with a real
rain loop that muffles indoors, proper thunder after the lightning
flash (it used to beep), and distance/pan on mob voices, creeper
fuses and explosions. Melee swings whoosh and thud instead of
clicking like a UI button; falling crits hit 1.5x, a full-charge
grounded sword swing sweeps neighbours, sprint hits launch, and
mobs get Minecraft i-frames. Settings gained Sound volume and FOV
sliders (both saved with your profile). Perf: a duplicate full-
screen sky dome that was drawn then covered every frame is gone,
block lookups use a chunk cache, and avatar thumbnails no longer
leak a character's geometry per skin.

## What's new in 0.0.0.137

Models/animations/mobs/inventory/crafting/perf deep batch.
Inventory is Minecraft-style now: tap picks the whole stack onto
your cursor, right-click/long-press picks half and places one,
double-click gathers every matching stack, shift-click quick-moves,
and there's a Sort button (merges + orders the pack, hotbar
untouched). Held cursor stacks survive closing the panel and
reloading. Crafting: shift-click a recipe to craft the max that
fits, a Craftable-only filter, plain ingredients are spent before
named/enchanted ones, and crafting no longer grants XP (Minecraft —
smelting does, per item). Smelting plans fuel properly: coal and
charcoal first, a coal block only for big batches, everything the
fuel covers in one click. Chests: right-click moves half, Take all /
Put all buttons. Mobs look at you when idle, wag tails, ease their
stride in and out, separate instead of stacking inside each other,
sheep eat grass and regrow wool, spider legs keep their splay,
remote mobs animate at their real speed, and dropped swords/tools
are real models instead of cubes. Perf: inventory renders use one
counts snapshot (was ~500 re-syncs), crafting saves once per batch,
the hotbar updates in place, and drop merging/floor scans are
throttled.

## What's new in 0.0.0.135

Quality/perf batch (no new content): torch/glow light scan is cached —
it no longer rescans 4,410 blocks every 600ms while you stand still
(rescans when you move a few blocks, place/mine a glow block nearby,
or every 5s as a safety sweep); menu panorama caches its spawn and
ground-height lookups instead of scanning a terrain column every
frame, and holds a still framing if your device asks for reduced
motion; per-frame allocations removed from the animation state,
armour check, third-person camera boom, sky/cloud/fog colours
(recomputed only when the time-of-day bucket changes) and the perf
diagnostics object; compass/clock and held-map overlays cache their
DOM nodes and only write when something changes, and pause while the
tab is hidden; the update banner countdown is now a real 10 seconds
(it used to tick once per 15-second check while claiming 10s), with
version checks throttled; the account panel fits short landscape
screens and scrolls internally instead of clipping the Avatar button.

## What's new in 0.0.0.134

Quality/perf batch (village reports tail; Azure phone retest of
fps/water/fullscreen still pending, village finished only when Azure
says so): fast pixel-ratio governor — severity-scaled cadence/step so
6-17fps crowd play reaches the quality floor in ~2s instead of ~12s,
recovery unchanged; crowd-mode entry pre-caps render scale at 0.9
(governor restores it if the phone has headroom); shadows refresh
(debounced) when blocks are placed/mined near you instead of waiting
for the sun-cell bucket, so village building shadows land promptly;
glow-light scan throttle aligned to the crowd threshold (>=4 remotes);
mesh-count diagnostic traverse 1s -> 5s; owned-mob animation LOD
beyond 25 blocks (position still synced every frame). Menu panorama now sits at world spawn with no player entity spawned there: model/blob hidden and physics/survival/entity updates frozen until Play.

## What's new in 0.0.0.133
- Frame-by-frame fixes from Azure's two videos (online 5-10, 6-17fps, ping in seconds, half-blue fullscreen, blue tint flickering on land): canvas size watchdog + settle-polling so fullscreen/rotation can never leave half the screen blue; underwater tint follows your head, not the third-person camera boom; ping is now first-pong/EMA (it was literally the slowest peer's round trip plus a random delay — hence seconds); crowd quality mode now engages at 4 remotes (online 5) instead of 6, with 512px shadows and a deeper pixel-ratio floor under sustained severe load. Water invisibility in the videos was the placed-fluid shader bug fixed in 0.0.0.132.

## What's new in 0.0.0.132

Water visible again + no 1x1 trapping: placed water/lava had
been invisible since 0.0.0.121 — the fluid shader inserted the
literal text of its noise chunk instead of the chunk itself, so
both materials failed to compile (the ocean plane, a separate
shader, still worked). Fixed, plus ocean surface visible from
underwater, fluid simulation guaranteed every 0.6s even under
crowd mesh load, and fluid remeshes no longer starved by the
sliced-meshing queue. Water never forces crawl: deep water
swims, shallow wades, crouch is sneak-wading; swimmers float
at the surface instead of constantly sinking. Building is
entity-aware: solid blocks, doors, trapdoors and gates cannot
be placed/closed intersecting any player or animal, and
collision push-out ejects entities from solid blocks that fall,
close or are placed into them — 1x1 trapping should now need
trapdoors/moving blocks, as in Minecraft.

## What's new in 0.0.0.131

Sliced meshing, Education-referenced poses, creative polish:
chunk meshing is now a sliced job driven inside a frame budget
that scales with frame interval, so a dense village chunk no
longer lands as one atomic spike and streaming throughput no
longer collapses at low FPS; edits landing mid-slice keep the
chunk dirty via a generation counter. Dry chunks skip the fluid
mesh scan. Character poses now use Minecraft Education vanilla
animation values: holding arm -18deg with halved swing, sneak
28deg torso with counter-rotated legs, shield arm -20deg, bow
both arms -90deg, eat/use arm -60deg, attack chop formula,
riding legs -72deg, swim legs 17.2deg, fuller head pitch.
Creative: catalogue categories (All/Blocks/Tools/Food/Items),
destroy-held slot, touch pick-block button, 0.15s creative
break-repeat delay, faster place repeat, toggle feedback on
the action bar instead of chat. Quality governor recovers
faster (2s up-steps) and degrades slower.

## What's new in 0.0.0.130

Streaming spikes + village building: chunk meshing no longer
loops every face over up to 96 torch/glow points (spatial grid),
column noise is cached, interior column tops scan chunk data
directly, dirty chunks remesh nearest-first (edited before new
terrain) as many as fit the frame budget instead of one per
frame, chunk data builds pipeline into leftover budget, and the
fluid sim never stacks on a heavy mesh frame. Fresh guests get
a village/descent starter kit — dirt, planks, stairs, slabs,
ladders, torches, wooden pickaxe + axe and apples in the hotbar,
crafting table/chest/door/bed/water bucket in the pack (existing
saves untouched). Crafting rows gain a ×10 bulk button (capped
by materials), counts refresh immediately after crafting, and
the result goes to the action bar instead of chat. Sneaking at
an edge looking steeply down and placing a solid block now lays
a scaffold step at feet level ahead when no face is in reach —
tower/roof descent and bridging; aimed placement is unchanged.
Headless proxy in loop130/test130.js; phone verdict needed.

## What's new in 0.0.0.129

Crowd perf root cause: each character limb was a 6-material box
(~36 draw calls per player; 12 guests ≈ 430+ draws before mobs or
terrain). Face textures now pack into one atlas per character —
one draw per limb, accessories merged, flat boxes Lambert not PBR.
Crowd shadow casters gate beyond 14 blocks (blob shadows carry
distance, near shadows stay real; pixel-ratio floor unchanged, no
potato mode). Multiplayer state sends on wall clock (capped-dt
timer stretched to seconds at low FPS) at ~7/s in a crowd with
snappier interpolation. Tap-to-place beats tap-to-punch when
holding a block and aiming at a block (crowd building punched
guests/sheep, stack never moved), placement failures now say why
on the action bar, and respawn grace is 12s so spawn-tower
descents stop killing. Remote LOD near/med/far, merged clouds, crowd mode (render
distance 2, fewer lights/particles) and F3 diagnostics included.
Headless proxy in loop129/test129.js; phone verdict needed.

## What's new in 0.0.0.128

World-rule sync fixed: /alwaysday on|off, /weather and /time now broadcast the full world settings atomically to everyone (alwaysday used to send an empty payload peers rejected, so only the sender froze and night returned minutes later for everyone else). Weather and the frozen/anchored time of day persist locally and restore on reload; every peer answers a late joiner's settings request and the newest copy wins, so guests joining late or reloading get always-day + weather instead of night. Temporary commands only — the repo default is still a normal daylight cycle. Sleep-skip thunder-clearing syncs too.

## What's new in 0.0.0.127

Perf + poses: quality governor no longer destroys visuals (0.8 floor, slow steps, recovers; canvas realloc churn removed), fewer point lights, tighter chunk-mesh budget, crowd animation budget, frame bottleneck readout. Animation poses redone Minecraft-close: upright walk/run, alternating swim crawl, upright creative flight, bow draw-to-cheek, eat hand-to-mouth, sneak, attack wind-up/chop; skeleton bow pose.

## What's new in 0.0.0.126

Chat + saving fixed: chat queues/retries while reconnecting instead of dropping silently, history persists across reloads and syncs to late joiners (deduped); fractional health no longer breaks the signed-in player_state upsert (integer column); gamemode/flying and settings (sensitivity/volume/camera/toggles) now save locally and sync via your account; guest saves persist across browser restarts; slow auth no longer leaves multiplayer/chat dead.

## What's new in 0.0.0.125

Multiplayer churn fix (Azure videos): background tabs no longer
announce join/leave — heartbeat runs on a timer independent of
animation frames, presence/state loss gets a 20s grace, reconnects
of a recently-seen id are silent, reconnect is single-flight with
the old channel removed (no duplicate presence/broadcasts), and
signed-in tabs get per-tab net ids. Broadcast storms cut: one
world-sync responder per join, ping 15s, crowd state 4/s with
avatar/meta only on change. Crowd render: faster/deeper adaptive
pixel-ratio on touch.

## Previously in 0.0.0.124

Creative/spectator HUD fixed (Azure screenshot): no hearts/hunger/
armour/air/XP in creative or spectator (locator bar stays in
multiplayer), fly/instant-break/infinite/no-damage unchanged.
Crowd performance for 10+ players: distant remote players/mobs
animate at reduced rate and cull past range, avatar sent every
4s not every state packet, state broadcast 5/s in a crowd,
shadow map 512 and 3 glow lights on touch in a crowd, faster
adaptive pixel-ratio with a deeper floor.

## Previously in 0.0.0.123

Wow/UI pass, no menu pause and night stays dark (Azure): Bedrock-close
GUI (hotbar/hearts/hunger/XP, inventory with always-visible hotbar row,
crafting cards with icons + have/need chips + search, chest/help/chat/
settings panels, 44px touch targets, no portrait/landscape clipping);
chat notifications removed — routine info goes to a 2.5s action bar,
chat keeps player chat/errors/death; slim skin-coloured hand with
seated held items (leaves/seeds/egg/buckets modelled), visible swing/
bob, FOV counter-scale; animals get faces/muzzles/wool puffs/tails,
blob shadows, distance-tied leg swing, death tip-over, pack refresh
keeps baby/sheared/nameplate, no walking through cows; camera boom
floor 0.15 with sphere check (no wall/trunk clipping, model hides
under 0.6); Minecraft-close physics (walk 4.32, sprint 5.61, sneak
1.31, gravity 32) and arrows (full draw ~52 b/s, ~10 HP, no wire
trails); skeleton keeps distance/strafe/lead, creeper point-blank
fuse, zombie wall steering; death keeps inventory/hotbar and is
announced once, controls hidden under death screen, damage-direction
indicator; particles capped at 24, pack-aware, hearts float up;
creative chest no longer spills, dirt drops seeds 4% (grass 12.5%);
hunger/regen actually move (sprint exhaustion, fast regen when full);
quieter UI click, music ducks in menus; honest FPS readout and
adaptive pixel-ratio safety. No Mojang assets; everything recreated.

## What's new in 0.0.0.121

Procedural animated water/lava, animal pack styles, eat animation,
torch point lights (see UPDATE-REPORT.md history).

## What's new in 0.0.0.120

Hand visible again: first-person arm raised/enlarged back into clear
view lower-right (0.0.0.119 slimmed it behind the hotbar). Proper
day/night: day lasts 20 minutes, night 10 minutes (30-minute cycle,
sunrise/sunset transitions included; `/time`, sleep, gamerules and
shared time sync unchanged in meaning). Daytime lighting brightened
substantially — bright Minecraft noon instead of dusk; night stays
dark but navigable.

## What's new in 0.0.0.119

Azure/Violet fix batch: mob hostility clears on death (enderman
stare-aggro included, short respawn grace); mobs use swept AABB
collision — no phasing through walls/doors/fences, and 1-block
steps are jumped with a real arc instead of snapping up; mobs no
longer push the camera inside themselves; own player model never
renders in first person after death/respawn; slimmer lower hand;
Online panel fully on-screen below the camera button; hearts and
hunger no longer overlap; creative palette scrolls inside the
viewport; item/tool/armour icons show their own glyph instead of a
wrong atlas tile; creative flight double-tap window widened and
hold-to-rise works on touch + Space; hint dismiss clickable;
"You were slain by an enderman" grammar.

## What's new in 0.0.0.118

- **Loading screen fixed (Azure's phone screenshot).** The brown
  polka-dot backdrop is now pixel-square dirt tiles with a vignette
  and a proper loading card. The stray ✕ beside the tip is gone —
  loading isn't dismissible. The progress bar starts moving as soon
  as the page paints (it used to sit near-empty until every script
  had loaded, then jump on fake timers): it advances through real
  stages — page, game code/textures, terrain, menu — shows a
  percentage, and if loading stalls it says so with elapsed time
  instead of freezing.

## What's new in 0.0.0.117

- **Signed-in menu fixed (Azure's phone screenshot).** Logged-in
  players no longer get the Account & avatar login panel open over
  the menu: it starts collapsed behind an Account button, and
  email/password/Create account/Log in stay hidden while signed in
  (username, avatar and Log out only). The "Logged in as…" line no
  longer overlaps Settings in portrait, the FPS meter no longer
  covers the VOXEMERE title in the menu, and the account panel
  title isn't clipped.

## What's new in 0.0.0.116

- **Guests are local-only (Azure's call).** No anonymous sign-in
  any more: guests join multiplayer over plain broadcast/presence,
  their player/inventory/stores stay in identity-keyed localStorage
  on their device, and guest block edits broadcast live and persist
  in the local edits overlay only — an account receiver never queues
  a guest's edit to the database, and the resync repair path won't
  write one either. Export/Import save in Settings is how guests
  move data between devices. A restored anonymous session from an
  older version is still treated as a guest and writes nothing.
  (Supersedes the 0.0.0.33 anonymous-auth guest path below.)

## What's new in 0.0.0.115

- **Enchantment expansion (Minecraft, no new item ids).** Seventeen
  new enchantments join the original eight: **Smite** and **Bane of
  Arthropods** (+2.5 damage per level vs undead/spiders),
  **Knockback** and bow **Punch** (launch further — mob and player
  knockback caps raised so it actually shows), **Looting** (common
  mob drops +0..level, rare chances up; threaded through remote-mob
  damage packets and arrow snapshots), **Silk Touch** (grass, stone,
  ore blocks, glass, leaves, snow and gravel drop themselves; no
  ore XP, no grass seed rolls), bow **Flame** (mobs burn 5s and
  drop cooked meat, players ignite, TNT lights) and **Infinity**
  (one arrow carried, never consumed, can't be picked back up),
  **Feather Falling** (boots; 3 EPF per level vs falls, boots wear
  on hard landings), **Fire/Blast/Projectile Protection** (2 EPF
  per level vs their damage kind — damage now carries a kind
  through local, remote and explosion paths), **Respiration**
  (+15s air per level), **Aqua Affinity** (with the Minecraft
  underwater-mining penalty it removes: head submerged mines 5x
  slower without it), **Depth Strider** (swim speed closes on land
  speed; lava unaffected), **Thorns** (15%/level to reflect 1-4 on
  a direct attacker, mob or player, never ping-ponging), and
  **Mending** — treasure-only, never on the table: XP you earn
  repairs a random worn/held Mending item at 2 durability per
  point before any of it levels you. Conflicting enchantments
  can't share an item (Fortune/Silk Touch, Infinity/Mending, the
  Protection family, Sharpness/Smite/Bane): the anvil drops the
  sacrifice's conflicting part, `/enchant` replaces conflicts, and
  saved/remote metadata is cleaned the same way. Armour
  enchantments are slot-aware (Feather Falling is boots-only,
  Respiration/Aqua Affinity helmet-only). Fishing treasure bows
  can now roll Punch/Flame/Infinity; random enchanted books are
  weighted (Mending and high levels rarer). **Both players should
  update together** — a 0.0.0.114 client strips unknown
  enchantments from chest/drop/book metadata it receives.
- **Audit fixes (0.0.0.114).** Protection no longer reduces poison
  or `/damage` (armour doesn't either); enchanting-table offers
  are three different enchantments again — the bookshelf "reach"
  filter had collapsed all three offers to one name at 15 shelves;
  `invAdd` no longer consumes broken gear into an empty slot;
  oversized enchanted/named drops split instead of losing items
  on reload, and drop durability is clamped; dead fall-polling
  code removed.

## What's new in 0.0.0.114

- **Cartography table + map zoom/clone (Minecraft).** 4 planks + 2
  paper crafts a **cartography table**. Hold a filled map (either
  hand) and use the table: **zoom out** with 1 paper — 128×128 →
  256 → 512 → 1024 → 2048, centre re-snapped to the bigger grid so
  the old area stays inside, like Minecraft — or **clone** with 1
  empty map, same centre, scale and name, so both players can carry
  the same map. The held-map panel shows the size, off-map markers
  clamp to the border instead of vanishing, and a compass/clock in
  the other hand no longer hides under the map. Map scale rides in
  the slot metadata (`map:{cx,cz,scale}`, omitted at scale 0), so a
  zoomed map on a 0.0.0.113 client degrades to a valid 128 map
  rather than being deleted; the table itself (id 207) does need
  both players updated. Simplifications, documented: no map
  locking (that needs glass panes — not in yet), no exploration
  fog or markers/banners, sampling stays 64×64 so a zoomed map is
  coarser per pixel.
- **Audit fixes (0.0.0.113).** Map sampling no longer scans every
  edit in a chunk per pixel (a column index in the edit overlay —
  holding a map of a built area you're not standing in could hitch
  every resample); replacing the surface block at its own height
  (grass → planks floor) now shows on distant maps, and distant
  trees sample green canopy instead of brown log; ocean pixels pay
  one surface lookup instead of two; a filled map lands in the hand
  that used the empty map; mapless "filled" maps from remote drops
  or legacy saves normalise to empty instead of persisting as dead
  items; stairs/slabs/crops/doors have real map colours instead of
  grey; `/give filled_map` works.

## What's new in 0.0.0.113

- **Maps (Minecraft).** 8 paper + a compass crafts an **empty
  map**; use it (right-click / tap, either hand) and it fills with
  the fixed 128×128 area you are standing in, snapped to the map
  grid like Minecraft. Hold the filled map and that area shows
  top-down in the corner — terrain colours, ocean, height shading,
  north up — with you as a white arrow pointing where you face and
  your partner as their locator-colour dot. The map remembers its
  own area through saves, chests, drops and death, can be renamed
  on an anvil, and `/give map` gives one filled for where you
  stand. Simplifications, documented: 1 pixel = 2 blocks (64×64
  samples, re-sampled every 2 seconds while held so new builds
  appear), no zooming out with paper, no map markers/banners, and
  the whole area is drawn even where you haven't walked (no
  exploration fog). Both players should update together: a
  0.0.0.112 client doesn't know ids 205–206 and will delete those
  stacks on save.
- **Audit fixes (0.0.0.112).** Exporting a save from the menu no
  longer overwrites your inventory with the starter kit (menu
  export is read-only now); death sequence numbers are
  session-unique, so dying again after a reload still credits the
  killer and hides the corpse; a `/fill` or remote edit that
  matches the current blocks still records them, so a stale
  database row can't flip them back next session; world-settings
  timestamps from a fast clock are clamped like the registry's;
  bare-name commands refuse when two players share the name
  instead of silently hitting the first, and command effects
  target by id only; and a full device storage now warns in chat
  instead of silently dropping saves.

## What's new in 0.0.0.112

- **Recovery compass (Minecraft).** A compass + 8 lapis lazuli
  crafts a **recovery compass** (lapis stands in for echo shards —
  no ancient cities yet): hold it in either hand and the teal
  needle — HUD dial and the item in your hand — points at where
  you last died, with the distance shown. It spins if you have
  never died, like Minecraft. Death location is per-identity and
  device-local (export/import carries it with your other stores);
  every death records it, including `/kill`, and a death saved
  before a reload still points at the corpse. `/give recovery_compass`
  works too. Both players should update together: a 0.0.0.111
  client doesn't know id 204 and will delete those stacks on save.
- **Convergence fixes (audit of 0.0.0.111).** Bulk edits now stamp
  one symmetric revision on both screens (a clamped future rev in
  a `/fill` volume used to inflate the whole volume on the
  receiver only, so the sender's next edit there lost); an edit or
  fill that changes nothing claims nothing instead of silently
  raising a revision nobody else heard about; death/respawn/emote
  packets with an id match only that id (no username fallback for
  a just-disconnected namesake) and stale death packets can no
  longer stick a respawned body invisible; a guest receiver no
  longer queues database writes for a guest sender; and the idle
  save only marks itself clean once the write actually landed, so
  a failed write retries instead of staying stale until you move.
  Honest limits, unchanged: ordering is clock-based — a phone
  clock minutes fast doesn't just win unfairly, your edits to a
  cell it touched can lose on its screen for minutes — and edits
  from a pre-0.0.0.111 client carry no revision and apply
  unconditionally, so update together for edits as well as loot.

## What's new in 0.0.0.111

- **Concurrent edits converge.** Every block edit (single, `/fill`,
  `/clone`) now carries a per-cell revision. If both players edit
  the same cell at once, both screens settle on the same winner
  instead of swapping and staying diverged; a stale or redelivered
  edit can no longer overwrite a newer one or cancel its pending
  database write, and a guest's winning edit is queued for the
  database by an account player who receives it. Database rows are
  ordered by their edit time on join/resync, and a row that lost
  the race gets repaired. Simplifications, documented: ordering is
  clock-based (a phone clock minutes fast can win unfairly, clamped
  to 60s of slack), and revisions are not stored on-device, so
  join-time ordering against the database is approximate.
- **Namesakes can't steal each other's state.** Death, respawn,
  damage, emote and sleep packets now match by player id first; a
  bare username only matches when it's unique. Two players who type
  the same name no longer hide/revive/sleep each other's bodies or
  stall the night skip.
- **Mob loot can't dupe on redelivery.** Loot packets carry a
  sequence id; repeats are dropped before drops/XP/kill-count are
  granted. (Packets from a 0.0.0.110 client have no sequence and
  still can't dedupe — update together.)
- **Idle saves stop writing.** The 5-second player save now skips
  the localStorage write and the Supabase upsert when nothing
  changed; hiding/closing/quitting/exporting always flushes.
  Re-setting a block to the value it already has is also a no-op
  instead of a re-mesh/re-save/re-broadcast.

## What's new in 0.0.0.110

- **Compass + clock (Minecraft).** Redstone ore generates deep
  underground (iron pickaxe or better, drops 4–5 redstone dust,
  1–5 XP; Fortune boosts it, smelting the ore gives 1 dust, and a
  journeyman cleric sells 2 dust per emerald). 4 iron ingots + 1
  dust crafts a **compass**: hold it (either hand) and the needle —
  on the HUD dial and on the item in your hand — points at world
  spawn (the `/setworldspawn` point when set), with the distance
  shown. 4 gold ingots + 1 dust crafts a **clock**: the dial tracks
  the sun (up at noon, down at midnight) and labels dawn/day/dusk/
  night. 9 dust compacts into a block of redstone and back.
  Simplification, documented: no redstone circuitry yet — dust is a
  crafting ingredient for now. Both players should update together:
  a 0.0.0.109 client doesn't know ids 199–203 and will delete those
  stacks on save.
- **Audit fixes.** Save export no longer leaks other identities'
  player/inventory stores (only yours, identity scrubbed); a slow
  Supabase restore can't revert progress made while it loaded;
  `/give` overflow drops split into stack-sized drops instead of
  vanishing on reload; died-before-reload respawns at your bed/world
  spawn; removed-objective scores are pruned on sync and ghost
  remote scores refused; chest revisions from a fast-clock peer are
  clamped; pick-block on water/lava gives the bucket; `schema.sql`
  no longer rejects modern edits on a fresh setup.

## What's new in 0.0.0.109

- **Scoreboard criteria are real (Minecraft).** Objectives can be
  `dummy`, `deathCount`, `playerKillCount`, `totalKillCount` or
  `health` (`/scoreboard objectives add deaths deathCount`). Health
  objectives track HP automatically and refuse manual edits; kill
  counts credit only real kills — `/kill` and `/damage` never count,
  and kill credit is now authoritative (the victim's death reports
  the killer) instead of predicted from stale health.
- **All three display slots + team colours.** `setdisplay` accepts
  `sidebar`, `list` (tab/online list) and `belowName` (under the
  nameplate, hearts for health objectives). `/team modify <team>
  color <colour>` colours nameplates, the sidebar and player lists;
  nameplates also redraw when a player renames.
- **Remote commands tell the truth.** Effects on another player say
  "Sent …" (broadcast is unacked), a disconnected channel says
  "Couldn't reach …", and healing/killing an already-dead partner
  says so instead of claiming success.
- **Save export carries the scoreboard.** Objective/team definitions,
  display slots and your tags/team/scores now travel in
  export/import (identity-scrubbed like other stores); dying before
  a reload no longer wipes your kill/death score. Selector
  validation tightened (`@a[]`, `5..3`, objective named `limit`).

## What's new in 0.0.0.108

- **Selectors tell the truth (Minecraft).** Unknown or malformed
  selector arguments used to be silently ignored — `@a[tag=red]`
  matched everyone and returned just you, so `/kill @a[tag=red]`
  killed the author. Arguments are now validated (`name`, `type`,
  `distance`, `limit`, `sort`, `gamemode`, `level`, `tag`, `team`,
  `scores={…}`, `x/y/z/dx/dy/dz`, with `!` negation), errors say
  what's wrong, and filtered selectors hit exactly who matched.
- **Scoreboard, tags and teams are real.** Objectives, per-player
  scores, a sidebar display, tags and teams persist, sync between
  players, and can be filtered on (`@a[team=blue]`,
  `@a[scores={points=5..}]`). Definitions and the sidebar choice are
  world data; tags/team/scores are yours and survive reloads.
  Simplifications: dummy objectives only, sidebar slot only, team
  removal doesn't kick members on other clients until they leave.
- **`/playsound` is honest.** Unknown sounds say so and list the
  real ones instead of claiming success.

## What's new in 0.0.0.107

- **Streams no longer pop in at 48 blocks.** Fluid simulation used
  a fixed 48-block radius while terrain renders further, so a
  waterfall appeared whole as you approached, and fluid near your
  partner was a dry channel on your screen. The sim radius now
  covers everything rendered.
- **Minecraft fluid ticking.** Water updates every 0.25s and lava
  every 1.5s (lava used to reroute at water speed). A stream's full
  extent still appears in one step rather than creeping block by
  block — documented simplification — but lava now genuinely lags.
  An unchanged world costs nothing: the old code recomputed all
  fluid three times a second forever, a hitch with big pools.
- **Water + lava in a doorway react.** Both fluids arriving at the
  same open door/ladder cell used to coexist indefinitely; they
  now make cobblestone like anywhere else.
- **Saturation and kill/death score survive reload** (they were
  exported by the game but never actually saved by the shell).

## What's new in 0.0.0.106

- **Streams slope downhill (Minecraft).** Flowing water and lava
  used to render as flat-topped full blocks no matter how thin the
  flow was. The surface now follows the flow level — a source sits
  at the usual rim, each step downstream sits lower, and the far
  end is a thin sheet — with corners averaged between neighbouring
  cells so the surface is continuous, including across chunk
  borders. Pools stay flat, waterfall columns stay full height,
  and a stream thinning after its source is scooped re-slopes
  instead of keeping a stale surface.

## What's new in 0.0.0.105

- **Guest saves survive renaming.** Guest inventory, position,
  boats, villagers, named mobs, drops and bed spawn used to key by
  the name you typed — rename yourself, or just tap "Play as guest"
  without typing it next session, and everything silently started
  fresh. Guests now key by their persistent guest id, and existing
  name-keyed stores migrate automatically on first play. (Stores
  under other old guest names on a shared device can't be told
  apart from another person's, so only your current name's migrate.
  Creating an account still starts fresh on the account.)
- **Anonymous guest sessions no longer pose as accounts.** If the
  multiplayer service signed you in anonymously for guest play, a
  reload could restore that session as "Logged in as X (undefined)"
  and Play would switch you to a fresh identity. Anonymous
  sessions are treated as guests everywhere now.
- **Save exports no longer leak your identity.** Exported files
  used to carry your account/guest id in the store keys; it's
  scrubbed to a constant now, and import still remaps everything
  onto this device.
- **Honest `/scoreboard`, `/tag`, `/team`.** These are local-only
  for now (not saved, not shared, selectors can't filter by them)
  and now say so, validate their arguments, and refuse targeting
  another player instead of silently tagging yourself.

## What's new in 0.0.0.104

- **Your stuff stays yours on a shared device.** Villagers (with
  their profession and level), name-tagged mobs, dropped items
  (including death gear), boats and your bed spawn are now saved
  per identity — account or guest name — like your inventory
  already was. Switching account or playing as guest on the same
  device no longer adopts (and then overwrites) the other
  identity's levelled librarian, named sheep or death drops.
  Existing saves migrate automatically: the first identity to
  play after updating claims the old shared store. Save
  export/import carries only your identity's stores and leaves
  other identities' stores on the device untouched.
- **Opening the page no longer erases anything.** Closing the tab
  from the menu (or tapping the update banner there) used to wipe
  saved drops, boats and villagers, because the unload save ran
  before Play was tapped. It doesn't any more. Falling sand/anvils
  saved mid-fall also can't duplicate on a quick quit.
- **Thrown eggs and ender pearls are visible to your partner** —
  they see the flight and the splat; you still own the hatch roll
  and the teleport. Eggs also stop tunnelling through walls on
  low-FPS phones.
- **Honest `/execute`.** It used to silently ignore its target and
  run the command as you (`/execute as Gold run give @s diamond`
  gave *you* the diamond). Now only self execution runs; targeting
  another player refuses with a message instead.

## What's new in 0.0.0.103

- **Shared boats (Minecraft).** Boats are real world entities now,
  not device-local props: your partner sees your boat (no more
  sitting on air), either player can ride it — mounting someone
  else's empty boat transfers it to the rider, who simulates and
  keeps it — and boats persist where you left them across reloads
  (identity-keyed, up to 16 per player). Punch an empty boat to
  pick it back up as an item. A late joiner receives parked boats
  in the join snapshot; a boat whose owner is offline waits on
  their device, like villagers and drops. Both players should
  update together — a 0.0.0.102 client doesn't see boats at all.
- **Fixed librarian book offers (Minecraft).** A librarian's
  enchanted-book trade is now one fixed enchantment per villager,
  shown in the trading panel before you pay — no more blind
  purchase re-rolled on every buy. Existing librarians roll theirs
  once and keep it across reloads.

## What's new in 0.0.0.102

- **Fluid currents (Minecraft).** Flowing water now pushes things
  downstream: players swimming in a stream are carried along (and a
  waterfall drags you down — jumping barely holds you), animals are
  swept along and bob/swim instead of walking the pool floor
  (zombies and skeletons still sink and walk, as in Minecraft),
  dropped items float downstream, boats drift with the current
  ridden or not, and a fishing bobber drifts too. Lava currents
  push more slowly. Still pools, source blocks and the sea have no
  current, so they don't push. Both players should update together
  — a 0.0.0.101 client feels no current, so streams behave
  differently on each screen until both are on 0.0.0.102.

## What's new in 0.0.0.101

- **Dry caves + honest buckets (Minecraft).** The sea is a visual
  plane at y=12.82 over lowlands, but the water now only exists in
  the column above the seabed: a cave dug under the ocean floor no
  longer makes you swim, drown, see underwater fog, float dropped
  items, float boats, or scoop a bucket full of water out of dry
  air. An empty bucket scoops the sea only when you aim at its
  surface within reach or are swimming in it. Pouring a bucket
  respects your aim too: pouring into a source of the same fluid
  just empties the bucket (no second source dumped at your feet),
  aiming at a solid face fails and keeps the bucket, and standing
  on the ground aiming at the sky does nothing — only the falling
  MLG fallback still pours at your feet. Buckets can pour onto
  torches, crops and sugar cane, washing them away as the stream
  would. A lava bucket emptied into the sea makes obsidian, a boat
  placed in a seabed cave sits on the cave floor, and creative-mode
  scooping/milking fills the bucket like Minecraft. Simplification: a submerged roof dams the fake sea below
  it (placed water still behaves normally). Both players should
  update together — a 0.0.0.100 client still swims and scoops in
  seabed caves.

## What's new in 0.0.0.100

- **Sand + gravel gravity (Minecraft).** Mine the block under a
  sand/gravel column — or place sand in mid-air, `/fill` it, or
  blow its support away — and it falls as a block, stacking where
  it lands. It falls through water and lava, lands on slabs and
  stairs, and landing on a torch, ladder or crop breaks it back
  into an item (the classic torch trick). The player who made the
  edit simulates the fall and the other player sees the same
  falling blocks; if they disconnect mid-fall the remaining client
  lands them. Gravity only triggers on a real block update, never
  on terrain generation or joining, so beaches and cliffs don't
  collapse on load. Standing under falling sand can bury you —
  **suffocation** is real now (head in a full block, 1 HP per
  half second, mobs included; leaves and glass don't suffocate).
  Audit fixes folded in: sugar cane stacks no longer float when
  their ground is removed, a door whose top half is blasted away
  no longer orphans its bottom half, and explosions drop one door
  per door destroyed (was one per blast). Both players
  should update together — a 0.0.0.99 client neither sends nor
  sees falling blocks, and sand it places floats.

## What's new in 0.0.0.99

- **Fluid rules (Minecraft).** Water now forms infinite sources: a
  flowing block touching two or more horizontally adjacent sources,
  with a solid block or source underneath, becomes a source itself —
  a 2×2 pool never runs dry. Lava never does this. Water and lava
  also flow **through** open doors, fence gates and trapdoors,
  ladders and fences (you swim/burn in the doorway; the block itself
  stays, since a cell holds one block id — no waterlogging), and
  **wash away** torches, crops and sugar cane they reach. Closed
  doors/gates/trapdoors and solid blocks still dam fluid. Washed-away
  blocks drop nothing, wooden doors/ladders don't burn in a lava
  stream (no fire spread yet), and open doors letting water through
  is a deliberate divergence from Java Minecraft (simplifications). Both players should update
  together — a 0.0.0.98 client dams fluid at open doors and won't
  form infinite sources.

## What's new in 0.0.0.98

- **Ender chest (Minecraft, id 198).** 8 obsidian + 1 ender pearl
  craft an ender chest (the pearl stands in for Minecraft's eye of
  ender — no blaze powder yet). Every ender chest opens the same
  personal 27 slots: only you see your contents, they follow you
  between ender chests anywhere, mining the block never spills
  them, and they persist with your player state (local, account
  save and export/import). Pickaxe needed for the drop; blast
  resistance 600. `/give ender_chest`, `/setblock`/`/fill
  ender_chest` work. Both players should update together — a
  0.0.0.97 client won't know id 198.
- **Audit fixes.** Kept villagers/named mobs beyond the flock cap
  are queued and spawn as space frees instead of being permanently
  erased from the save; guest anonymous sign-in re-owns kept mobs
  (not just drops) so they no longer expire as "remote" and get
  wiped by the periodic save.

## What's new in 0.0.0.97

- **Shared dropped items (Minecraft).** Drops are no longer
  device-local: your partner can see your dropped stacks — mined
  blocks, Q-throws, chest spills and death gear — walk over them
  and pick them up, and you theirs. The drop's owner simulates it
  and grants pickup, so a stack can only be taken once; late
  joiners get a snapshot of drops already on the ground. Drops
  whose owner is offline wait on their device (like villagers and
  chests). Both players should update together — a 0.0.0.96
  client neither sends nor sees shared drops.
- **Audit fixes.** Chicken eggs no longer spawn on both clients;
  merging drops keeps the longer life/pickup delay; spectators
  can't pick up drops; sneak-place repeats while held and
  empty-hand sneak still opens chests/doors; a barrel or chest on
  top of a chest blocks its lid.

## What's new in 0.0.0.96

- **Barrel (Minecraft, id 197).** 6 planks + 2 oak slabs craft a
  barrel: the same 27 storage slots as a chest, with the same
  sync/persistence — but no lid, so it opens even with a solid
  block on top and barrels can stack floor-to-ceiling (a chest
  still needs air above its lid). Axes chop it fastest; mining
  it spills the contents. `/give barrel`, `/setblock`/`/fill
  barrel` work. Both players should update together — a
  0.0.0.95 client won't know id 197.
- **Sneak-place (Minecraft).** Sneak (Shift) + use now places a
  block against a chest/barrel/door/bed/table face instead of
  opening/toggling it — storage walls can be built flush.

## What's new in 0.0.0.95

- **Name tags (Minecraft, id 196).** Fishing treasure can now be a
  name tag (alongside bows and enchanted books), and a master
  librarian sells one for 20 emeralds. Rename a tag on an anvil
  (1 XP level; renaming splits one off a stack), then use it on
  any mob: it gets a nameplate and never despawns — even a
  zombie. Named mobs persist across reloads on their owner's
  device (villagers included). Both players should update
  together — a 0.0.0.94 client won't know id 196.
- **Audit fixes.** A denied villager trade only refunds once the
  goods are actually reclaimed (no item + refund dupe); one
  elected client ticks crop growth (two players by one field no
  longer double it, and sugar cane can't cascade in one tick);
  mineral blocks need the right pickaxe tier (gold/diamond/emerald
  iron+, iron/lapis stone+); a coal block is furnace fuel for up
  to 64 items; chests won't open with a solid block on the lid;
  milk buckets land in the hand that milked.

## What's new in 0.0.0.94

- **Mineral storage blocks (Minecraft, ids 191–195).** Gold,
  diamond, emerald, lapis and coal now compact 9-to-1 into blocks
  (and craft back into 9), like the iron block — no XP either way,
  pickaxe-mined. `/give gold_block` etc. work.
- **Book + book on the anvil.** Hold an enchanted book and combine
  another: enchantments merge, equal levels level up, and the
  result can be renamed (names survive saves/chests/drops).
- **Librarians sell enchanted books** (Journeyman, 8 emeralds,
  random enchantment), and **fishing treasure bows** now come
  enchanted (Power/Unbreaking) and worn, as in Minecraft. Both
  players should update together — a 0.0.0.93 client won't know
  ids 191–195.

## What's new in 0.0.0.93

- **Enchanted books (Minecraft, id 190).** Enchant a plain book at
  the enchanting table (same 1/2/3 lapis + XP-level offers, any
  enchantment, bookshelves boost it too) to make an enchanted
  book, then hold gear and use an **anvil** to apply it — equal
  levels combine into level+1, and it's how shields, shears and
  flint & steel finally get Unbreaking in survival. Fishing
  treasure is now split between bows and enchanted books (Luck of
  the Sea raises both), a grindstone strips a book back to plain
  for XP, and `/give enchanted_book` + `/enchant` on a held book
  work. Both players should update together — a 0.0.0.92 client
  won't know id 190.

## What's new in 0.0.0.92

- **Lure + Luck of the Sea (Minecraft).** Fishing rods now enchant
  properly at the table (they only rolled Unbreaking before):
  **Lure** cuts the bite wait by about 3 seconds per level (1s
  floor, rain still helps), **Luck of the Sea** shifts junk into
  treasure — at level III the bow chance rises from 4% to 10%.
  `/enchant @s lure|luck_of_the_sea` works too. Like all gear, the
  table enchants unenchanted rods only, so combine duplicate rods
  on an anvil to stack Lure + Luck + Unbreaking. Swapping to a
  different rod mid-cast cancels the cast.
- **Anvil/grindstone duplicate choice.** Combining no longer eats
  the first duplicate it finds unidentified: every candidate is
  listed with its durability, enchantments, name and where it sits
  (hotbar/inventory/offhand), least-loss first, and you pick which
  one is consumed. The grindstone also stops offering combines
  that are strictly worse than its free disenchant button.
- **Fortune crop yields (Minecraft).** Harvesting mature wheat,
  carrots or potatoes with a Fortune tool (a Fortune hoe is the
  classic) rolls extra seeds/produce per level. Explosions and
  support-pops don't get the bonus.

## What's new in 0.0.0.91

- **Offhand torch / block / food (Minecraft).** The offhand is no
  longer shield-only: with a sword, tool or empty hand in your main
  hand, right-click (or R / tap on touch) places the **offhand
  torch or block** — holding keeps placing — or eats the **offhand
  food**. Buckets, seeds, eggs, ender pearls, hoe, shears and flint
  & steel work from the offhand too. Your main hand still wins when
  it has a use of its own (a block/food/bow in the main hand is
  used first), and the offhand shield still blocks as before.
  Offhand items now show in your left hand in first and third
  person. Bow, fishing rod and armour stay main-hand items.
- **Mossy + cracked stone bricks (Minecraft, ids 188–189).**
  **Mossy stone bricks** craft from 1 stone bricks + 1 leaves
  (leaves stand in for Minecraft's vine, which Voxemere doesn't
  have yet); **cracked stone bricks** smelt from stone bricks
  beside a furnace. Pickaxe-mined (needed for drops), blast
  resistance 6. `/give mossy_stone_bricks / cracked_stone_bricks`,
  `/setblock` and `/fill` work; both are in the creative
  catalogue. Both players should update together — a 0.0.0.90
  client won't know ids 188–189.

## What's new in 0.0.0.90

- **Brick stairs + brick slab (Minecraft).** 6 brick blocks craft
  4 **brick stairs**, 3 craft 6 **brick slabs** — same shape
  collision, facing, top/double-slab and walk-up behaviour as the
  oak/stone sets, pickaxe-mined (needed for drops), blast
  resistance 6. `/give brick_stairs / brick_slab`, `/setblock` and
  `/fill` work; both are in the creative catalogue. Both players
  should update together — a 0.0.0.89 client won't know ids
  181–187.
- **Save import hardening (audit).** Export/import now use an
  allowlist: guest id, last username/email, auth and the
  update-dismissed flag never travel, so importing someone else's
  save can't impersonate their guest identity or hide update
  banners. Every value is validated before your current save is
  touched (a garbage file changes nothing), player/inventory are
  remapped onto your own identity keys, future chest/world
  timestamps are clamped so they can't poison shared-state sync,
  imported villager ids are reminted, and a failed import rolls
  back to your previous save instead of leaving a partial one.
- **Chest + villager sync fixes (audit).** Concurrent same-slot
  chest transfers now resolve deterministically — if both players
  withdraw the same stack at once, only one keeps it (the other
  hands it back) instead of duplicating it; per-slot revisions
  stop stale deltas overwriting newer moves, and a delta for a
  chest whose block hasn't loaded yet is held instead of dropped.
  Non-owner villager trades can't be spammed past stock by flock
  rollback, and losing the last-stock race hands your items/XP
  back. A villager whose restock deadline passed while you were
  offline restocks instead of staying out of stock forever.

## What's new in 0.0.0.89

- **Villager professions + levels (Minecraft).** Every villager
  now has a profession — farmer, fletcher, librarian, toolsmith,
  butcher or cleric — shown by robe colour and hat/apron, each
  with its own trade list (a butcher buys meat, a fletcher buys
  sticks/flint/string/feathers and sells arrows and bows, a
  cleric buys rotten flesh and gold...). Trading earns the
  villager XP: it levels Novice → Apprentice → Journeyman →
  Expert → Master (thresholds compressed from Minecraft's
  10/70/150/250 to 10/30/60/100 so a two-player world reaches
  Master), unlocking better trades — the toolsmith's diamond
  pickaxe and the cleric's ender pearl are Master trades, shown
  locked in the panel until then. Profession, villager XP and
  stock sync from the villager's owner like before, and
  `/summon villager [farmer|fletcher|librarian|toolsmith|butcher|cleric]`
  picks a profession. A villager you've traded with (or
  summoned) now persists on its owner's device across reloads —
  profession, level, stock and restock timer included. Audit
  fixes: owner validates trade level/stock before accepting a
  remote trade, trade range is true 3D distance, remote offhand
  clears when swapped away, restock display no longer lies for
  the non-owner. Simplifications: no job-site blocks,
  gossip, price demand or villages yet; profession is assigned
  at spawn. Both players should update together — a 0.0.0.88
  client sees one mixed trade list and won't know professions.

## What's new in 0.0.0.88

- **Villagers + emerald trading (Minecraft).** Villagers wander by
  day (and `/summon villager` works): brown robe, big nose, arms
  folded, nasal "hmm", flee when hurt, drop nothing. **Use one
  (right-click / tap — tapping trades, it doesn't punch)** to open
  trading: sell 20 wheat, 22 carrots, 15 coal or 4 iron ingots for
  an **emerald**; buy 6 bread or 16 arrows for 1 emerald, a book
  for 7, or a diamond pickaxe for 12. Each trade has limited stock
  that restocks ~3 minutes after first use, trading earns XP, and
  a villager you've traded with (or summoned) stays put. Stock is
  shared: it lives on the villager owner's client and syncs, so
  both players draw from the same stock. **Emerald ore** also
  generates deep and rare (iron pickaxe or better, 3–7 XP, Fortune
  can double it). `/give emerald / emerald_ore`, `/setblock` and
  `/fill emerald_ore` work; both are in the creative catalogue.
  Simplifications: one fixed trade list (no professions/levels/
  gossip/price demand yet), no villages — villagers spawn like
  animals. Both players should update together — a 0.0.0.87
  client renders villagers as sheep and won't know ids 179–180.
- **Ender pearl fix (audit).** Pearl flight is now substepped, so
  it can't tunnel through doors/trapdoors/walls at low FPS, and
  landing validates the player's 0.6×1.8 body actually fits —
  no more embedding in a wall or popping onto a roof; if nowhere
  safe fits, the pearl fizzles instead of teleporting you into
  blocks. Also: calm spiders no longer block sleeping, daytime
  spawns check headroom, and the trade panel owns keyboard/mouse
  like the other station panels.

## What's new in 0.0.0.87

- **Stone building set (Minecraft).** 4 stone craft 4 **stone
  bricks**; 6 stone bricks craft 4 **stone brick stairs** and
  3 craft 6 **stone brick slabs**; 3 stone craft 6 **stone slabs**;
  cobblestone makes **cobblestone stairs** (6 → 4) and
  **cobblestone slabs** (3 → 6). Stairs face you and you walk up
  them without jumping; slabs are half blocks (underside/top-half
  click for a top slab, stack two for a double slab that drops
  both) — same shape collision as oak. A pickaxe mines the whole
  set fastest (and is needed for drops, like stone), blast
  resistance 6. `/give stone_bricks / stone_brick_stairs /
  stone_brick_slab / stone_slab / cobblestone_stairs /
  cobblestone_slab`, `/setblock` and `/fill` work; all are in the
  creative catalogue. The **grindstone recipe now uses a stone
  slab** (2 sticks + 1 stone slab + 2 planks), as in Minecraft —
  the oak-slab stand-in is gone. Both players should update
  together — a 0.0.0.86 client won't know ids 161–178.
- **Audit fixes.** Environmental damage no longer aggros mobs:
  a zombie/skeleton burning in daylight, anything in lava, and a
  wet enderman (which also teleported twice) no longer turn on
  the nearest player. `/fill`/`/setblock` with an ender pearl now
  honestly refuse it as an item instead of reporting a fill that
  placed nothing, and spectators no longer consume ender pearls.

## What's new in 0.0.0.86

- **Enderman + ender pearl (Minecraft).** Tall black neutral mob
  (40 HP) in the night spawn mix and via `/summon enderman`. It
  ignores you until you look straight at its face (or hit it) —
  then it screams, teleports around you and hits for 4/7/10 by
  difficulty. Being hurt makes it blink away; water and rain hurt
  it and make it teleport. Killing one can drop an **ender pearl**
  (stacks to 16): throw it to teleport where it lands, taking
  5 HP on arrival. Simplifications: no block-carrying, no pumpkin
  disguise, stare-aggro is owner-simulated (the other player's
  stare doesn't aggro your enderman yet). Both players should
  update together — a 0.0.0.85 client renders endermen as sheep
  and deletes pearl stacks.
- **Chest sync + panel input (audit).** Chest transfers now
  broadcast per-slot deltas (before/after per changed slot) instead
  of the whole 27-slot array, so both players using the same chest
  at once no longer erase each other's unrelated moves. Station
  panels (chest/enchanting/anvil/grindstone) now own the keyboard:
  digits/Q/F/R/wheel/WASD no longer leak behind them and change or
  drop the held item mid-transfer. Touch tap now uses eggs and
  ender pearls instead of punching. `/clear gold` clears gold items
  (it used to target a player named Gold and wipe his inventory),
  a slow account restore can no longer overwrite the saved row
  with starter state, and an offhand shield now raises behind any
  inert main-hand item (diamond, ingot, paper…).

## What's new in 0.0.0.85

- **Grindstone (Minecraft).** Craft one from 2 sticks + 1 oak slab +
  2 planks (the oak slab stands in for Minecraft's stone slab, which
  Voxemere doesn't have yet) — a shaped block with wooden supports
  and a stone wheel, mined with a pickaxe. Hold enchanted gear and
  use it to **strip the enchantments (and custom name) back off for
  an XP refund** (5 XP points per total enchantment level — always
  less than the table charged, so it can't farm XP), freeing the
  item to re-enchant. **Combining a duplicate** on the grindstone
  repairs it (durabilities add with Minecraft's 5% bonus) but strips
  enchantments from both pieces, refunding their XP. Unlike the
  anvil there is no XP cost — the anvil is the one that keeps
  enchantments. Both players should update together — a 0.0.0.84
  client will not know the grindstone.
- **Audit fixes.** Reversible crafting (log ↔ planks, iron block ↔
  ingots) no longer grants XP, and creative mode earns no XP to
  spend back in survival. Death, chest transfers and quitting to the
  menu now flush your saved state immediately, closing a
  quit-and-restart window that could duplicate death drops or chest
  items. Panels (chest/enchanting/anvil/grindstone) no longer leak
  clicks into mining/placing behind them and close on death/quit;
  anvil material repair really fills in 4 units; restored drops are
  validated (count/durability/lifetime) and picking up the last drop
  is saved too.

## What's new in 0.0.0.84

- **Anvil + iron block (Minecraft).** Nine iron ingots craft an
  **iron block** (craft it back into 9 ingots), and 3 iron blocks +
  4 ingots craft an **anvil** — a shaped iron block (base, waist,
  top plate) you mine with a pickaxe. Hold gear and use the anvil:
  **repair** it with its material (planks/cobblestone/iron/diamond/
  gold/leather; each unit restores 25% durability for 1 XP level),
  **combine** a duplicate from your inventory or offhand
  (durabilities add with Minecraft's 12% bonus, enchantments merge
  keeping the higher level), or **rename** it for 1 level. Renamed
  gear shows its name in the hotbar, inventory, chest and tooltips,
  and keeps it through saves, export/import, chests, the offhand,
  Q-drops and death drops; named gear never merges into a plain
  stack. Honest simplifications: no prior-work penalty, no anvil
  damage stages or falling, renaming is gear-only, and bows/rods/
  shears/flint & steel combine-only (no repair material, as in
  Minecraft). Both players should update together — a 0.0.0.83
  client will not know the anvil/iron block or item names.
- **Audit fixes.** Death drops now persist on this device across
  reload/quit (the 5-minute despawn still runs while away; drops are
  not yet broadcast to the other player), axes can roll
  Efficiency/Fortune, creative pick-block never deletes held gear,
  `/enchant` reports the level actually applied, and obsidian/
  cobblestone formation is stamped like any other edit.

## What's new in 0.0.0.83

- **Bookshelves boost enchanting (Minecraft).** Craft a bookshelf
  from 6 planks + 3 books and ring your enchanting table with them
  — 2 blocks away with an air gap, same level or one block up, up
  to the Minecraft cap of 15. Five shelves raise every offer by 1
  level; a full 15-shelf ring raises them by 2, so the top offer
  reaches **level V** (Sharpness V, Efficiency V, Power V;
  Fortune/Protection/Unbreaking cap at their Minecraft maxima).
  A shelf blocked by a solid block in the gap gives no power, as
  in Minecraft. The table panel shows your shelf count and boost.
  Cost is unchanged (1/2/3 lapis + 1/2/3 XP levels). Also fixed:
  `/setblock`/`/fill` autocomplete was missing the 0.0.0.82 blocks
  (lapis ore, obsidian, sugar cane, enchanting table). Audit fixes:
  the table no longer re-enchants already-enchanted gear (Minecraft
  — tier-1 offers could climb everything to max) and shields/
  shears/flint & steel are anvil-only; `/clear` no longer strips
  enchantments/durability from stacks past its cap; sugar cane pops
  without support on every edit path (no floating cane farms);
  spending XP levels keeps your progress fraction instead of
  refunding levels; the enchanting table is blast-proof like
  obsidian; the creative catalogue can't overwrite enchanted gear;
  Fortune still counts if the pick breaks on the ore; Protection
  now reduces fall damage.

## What's new in 0.0.0.82

- **Enchanting (Minecraft).** Lapis lazuli ore generates deep
  underground — mine it with a stone pickaxe or better for 4–8 lapis
  lazuli plus XP. Water poured onto a lava **source** now makes
  **obsidian** (flowing lava still makes cobblestone); obsidian is
  blast-proof and only a diamond pickaxe harvests it. Sugar cane
  grows on shores and up to 3 tall: 3 cane crafts 3 paper, and
  3 paper + 1 leather crafts a book. The **enchanting table**
  (4 obsidian + 2 diamonds + 1 book) is used while holding a tool,
  bow or armour piece: three seeded offers costing 1/2/3 lapis and
  1/2/3 XP levels, rerolled after each enchant, exactly like
  Minecraft. Enchantments: **Sharpness** (swords/axes), **Efficiency**
  and **Fortune** (pickaxe/shovel/hoe — Fortune boosts lapis/coal/
  diamond drops), **Power** (bow), **Protection** (armour) and
  **Unbreaking** (everything). Enchanted gear keeps its enchantments
  through saves, export/import, chests, death drops and the offhand,
  shows them in item tooltips, and never merges into a plain stack.
  `/enchant <target> <enchantment> [level]` works too. Honest
  simplifications: no enchanted books, and Protection uses
  the simplified 4%-per-level formula.

## What's new in 0.0.0.81

- **Offhand slot (Minecraft).** Press **F** to swap your main hand
  with your offhand, or shift-click / drag an item onto the OFFHAND
  slot in your inventory. A shield in the offhand blocks frontal
  melee and arrows while your sword (or pickaxe/axe/shovel, or an
  empty hand) stays out: hold right-click / R on desktop, or
  press-and-hold the offhand slot beside the hotbar on touch.
  Blocks, food, bows and buckets in the main hand still win the
  right-click, as in Minecraft. The offhand shows in the HUD, in
  first person (left shield board that squares up when raised), in
  third person and to the other player; it persists in saves and
  export/import, drops on death, and /clear clears it. Any item can
  sit there, but only a shield acts from the offhand for now.
  Note: F used to toggle creative flight / mine — flight is
  double-tap Jump now, as in Minecraft.

## What's new in 0.0.0.80

Multiplayer state you can trust — the two players' worlds no longer
silently diverge:

- **Block-edit resync.** A region fetch whose database snapshot
  predated a just-made edit could overwrite it (the protection
  evaporated when the edit flushed or arrived remotely mid-fetch).
  Every edit is now timestamped and fetches skip anything edited
  while they were in flight; edits whose database write failed are
  marked local-only and never overwritten either. Region paging is
  ordered, so big regions can't duplicate or skip rows.
- **Reconnect recovery.** A dropped multiplayer socket now rejoins
  (previously only a never-joined client retried, and a closed
  channel was ignored), then refetches block edits missed while
  offline and re-asks for shared settings/chests. Coming back
  online or returning to the tab also resyncs. DB-loaded changes
  reconcile chests/supports, so a chest mined while you were
  offline can't resurrect its contents.
- **Weather ends together.** Rain/thunder carry a shared expiry
  time: a late joiner no longer restarts a full five minutes of
  rain, and both players' weather clears at the same moment.
- **Primed TNT lands where it explodes.** The primer's hop velocity
  and fuse end time are synced, so the flashing TNT rests in the
  same place on both screens (and a takeover detonation after a
  disconnect happens at the right spot). The stale flashing mesh
  clears when the blast arrives.
- **Chest revisions can't collide.** Revisions are timestamps now,
  so both players editing the same chest can't produce the same
  revision with different contents; and a join snapshot is held
  even if the chest block itself hasn't loaded yet, instead of
  being dropped.

## What's new in 0.0.0.79

- **World settings are shared now.** /difficulty, /gamerule, /time
  and /weather used to be per-client — one player on peaceful and
  the other on hard meant hostiles obeyed whoever spawned them, and
  a late joiner saw a different time of day. Changes now broadcast
  to everyone, and when you join, your game asks the other player
  for the current difficulty, gamerules, weather and time of day
  (newest change wins, so nobody's stale defaults clobber the world).
- **Chests sync on join.** Chest contents carry a revision number;
  joining players receive a snapshot of every known chest, and a
  stale empty copy can no longer wipe a filled chest by putting one
  item in it. (Contents still live on players' devices rather than
  in Supabase, so a chest filled while everyone was offline syncs
  when its owner next joins.)

## What's new in 0.0.0.78

- **Explosions are occluded like Minecraft.** The crater is carved by
  rays that lose strength to each block's blast resistance (stone 6,
  wood 3, dirt 0.5, glass 0.3, bedrock unbreakable), so tough blocks
  shield softer ones behind them instead of a plain sphere deleting
  everything in radius. Entity damage is scaled by exposure — the
  fraction of your body with a clear line to the blast — so standing
  behind a solid wall now genuinely protects you from a creeper/TNT.
- **Water absorbs blasts:** fluids have blast resistance 100, so TNT
  lit underwater still hurts nearby players/mobs but does not crater
  the terrain, as in Minecraft. Chain-priming, ~30% block drops,
  mobGriefing and the damage cap are unchanged. Creepers also need
  line of sight to start their fuse, and losing sight defuses them.

## What's new in 0.0.0.77

- TNT + flint & steel (Minecraft): TNT crafts from 5 gunpowder
  (creeper drops) + 4 sand; flint & steel crafts from 1 iron
  ingot + 1 flint (64 durability). Place TNT and use flint &
  steel on it: it hops, flashes white and hisses for 4 seconds,
  then detonates with power 4 — a bigger crater and blast than a
  creeper (bedrock and fluids survive, ~30% of destroyed blocks
  drop, armour/shield/resistance/absorption/spawn protection all
  work). TNT caught in any blast primes itself with a short
  random fuse, so chains ripple block to block. Mining unlit TNT
  picks it back up. Player-lit TNT craters even with
  /gamerule mobGriefing false (that rule only stops mobs, like
  Minecraft). /give tnt and /give flint_and_steel work;
  /setblock and /fill place TNT but refuse flint & steel as an
  item. Multiplayer: the primer's client simulates and detonates
  the primed TNT; the other player sees the synced flashing fuse
  entity and the blast. Simplifications: no redstone ignition,
  fire arrows or lava ignition yet, and flint & steel only lights
  TNT (no placing fire).

## What's new in 0.0.0.76

- Creepers (Minecraft): the fourth hostile. They spawn on the
  surface at night alongside zombies, skeletons and spiders
  (never on peaceful — peaceful clears them too), 20 HP, silent
  and armless, and they don't burn in daylight. A creeper walks
  straight up to you; within 3 blocks it stops, hisses, flashes
  white and swells for 1.5s, then explodes — crater in the
  terrain (bedrock and fluids survive, stone-like blocks resist
  the rim, ~30% of destroyed blocks drop), falloff damage out
  to ~7 blocks, and a big knockback. Armour, a raised shield
  (facing it), resistance, absorption and spawn protection all
  work; other mobs caught in the blast take damage too.
  Outrunning it past ~7 blocks defuses it. Killing one before
  it blows drops 0-2 gunpowder (+5 XP); one that explodes drops
  nothing. /gamerule mobGriefing false stops the block damage
  while keeping the hurt. /summon creeper works (refused on
  peaceful), sleeping is refused with one nearby, and the fuse
  flash/hiss and the blast itself sync to the other player (the
  spawning client simulates its creepers, like the other mobs).
  Simplifications: no charged creepers, no music-disc drops,
  explosion shape is a sphere with a tougher rim rather than
  Minecraft's ray model, and difficulty/mobGriefing are the
  creeper owner's per-client settings (like the other hostiles)
  until they get synced.

## What's new in 0.0.0.75

- Spiders (Minecraft): the third hostile. They spawn on the
  surface at night alongside zombies and skeletons (never on
  peaceful — peaceful clears them too), are fast, wide and low
  (16 HP), leap at you from a few blocks away, and climb straight
  up walls, so a tower or a 2-block wall won't keep them out.
  Bites do 2/2/3 damage on easy/normal/hard; armour, a raised
  shield, resistance, absorption and spawn protection all work.
  In daylight spiders are neutral unless you hit them (then they
  stay hostile for a while), and unlike zombies/skeletons they
  don't burn. Killing one drops 0-2 string (+5 XP) and sometimes
  a spider eye: edible for +2 hunger, but it poisons you for 4s.
  Poison is a real status effect now (/effect give @s poison):
  1 HP every 1.25s bypassing armour, but it never reduces you
  below 1 HP — milk clears it. /summon spider works (refused on
  peaceful), and sleeping is refused with a spider nearby too.
  Multiplayer: the spawning client simulates its spiders, like
  the other mobs. Simplifications: no cave spiders, no cobweb
  drops, daylight neutrality is by time of day rather than exact
  light level.
- Audit fixes folded in: presence/state now broadcast your real
  gamemode (spectators were sent as survival, so the other
  player's zombies chased them), remote damage respects the 5s
  spawn protection and no longer launches creative/spectator
  players with knockback, melee cooldown counts whiffed swings
  too, baby/already-shorn sheep can't be sheared via a remote
  request, and daylight burning is only sheltered by opaque
  blocks overhead (leaves/glass no longer count).

## What's new in 0.0.0.74

- Skeletons (Minecraft): the ranged hostile. They spawn on the
  surface at night alongside zombies (never on peaceful — peaceful
  clears them too), keep 6-14 blocks away, strafe sideways, and
  shoot arrows every ~2.4s on normal (3.2s easy, 1.8s hard) for
  3/4/6 damage when they can see you within 18 blocks — a raised
  shield, armour, resistance, absorption and spawn protection all
  work, and walls break their line of sight. They burn in daylight
  unless sheltered or raining, rattle, and can't be fed/bred/
  sheared/milked. Killing one drops 0-2 bones and 0-2 arrows
  (+5 XP), rarely its bow. /summon skeleton works (refused on
  peaceful), and sleeping is refused with any hostile within
  8 blocks. Bones craft into 3 bone meal; use bone meal on a
  growing crop to advance it one stage instantly (mature crops
  refuse without consuming it). Skeleton arrows can also hit
  other mobs. Multiplayer: the spawning client simulates its
  skeletons and their arrows; other clients see the flight, and
  a hit on a remote player sends the usual damage broadcast
  attributed to "a skeleton". Simplifications: no wither
  skeletons/strays, no helmet spawns, difficulty is the owner's
  setting.
- Melee attack cooldown (Minecraft Java): swinging again before
  your weapon recovers scales damage down (20%-100% by charge),
  so click-spam no longer melts mobs/players. Swords recover in
  0.625s, axes ~1-1.25s, pickaxes 0.833s, shovels 1s, fist 0.25s;
  timed swings still hit for full damage.
- Audit fixes folded in: zombies can't hit through walls
  (line-of-sight check), spectators can't melee, kill credit/XP
  can't duplicate from click-spam on a stale health snapshot,
  mob state/death packets are only accepted from the mob's
  owner, and the inventory panel no longer rebuilds its DOM on
  every item change while closed (phone jank).

## What's new in 0.0.0.73

- Zombies (Minecraft): the first hostile mob. They spawn on the
  surface at night (never on peaceful — peaceful also clears
  existing ones), chase the nearest survival/adventure player and
  hit for 3/4/6 damage on easy/normal/hard about once a second;
  armour, resistance, absorption and a raised shield all work
  against them, and spawn protection covers their hits. They burn
  in daylight unless sheltered overhead or raining, groan, and
  can't be fed, bred, sheared or milked. Killing one drops 0-2
  rotten flesh (+5 XP) and rarely a carrot, potato or iron ingot —
  so carrots/potatoes now have a Minecraft source too. Rotten
  flesh eats for +4 hunger but usually gives the Hunger effect.
  /summon zombie works (refused on peaceful), and you can't sleep
  with a zombie within 8 blocks ("monsters nearby", Minecraft).
  Multiplayer: the spawning client simulates its zombies; a zombie
  chasing another player sends them the same damage broadcast as
  PvP melee. Simplifications: no baby zombies, no door-breaking,
  no light-level spawn suppression (distance only), difficulty is
  the zombie owner's setting. Audit fixes folded in: remote damage
  amounts capped, respawning grants spawn protection, natural
  regeneration no longer fires instantly after a hit.

## What's new in 0.0.0.72

- Carrots + potatoes (Minecraft): plant a carrot or potato itself
  on farmland (no separate seed); crops grow young -> growing ->
  mature like wheat, and a mature harvest drops 2-5. Carrots eat
  for +3 hunger and pigs now breed with carrots or potatoes (and
  follow you when you hold one); fed/bred animals no longer
  despawn when you walk away; potatoes eat for +1, or bake one beside a furnace
  for a baked potato (+5). /give carrot / potato / baked_potato;
  crop stages are world-only and /setblock + /fill accept them,
  while /give refuses them like wheat crops. Simplifications:
  the first carrot/potato comes
  from mining grass blocks (rare, alongside wheat seeds) or zombie rare drops; no
  poisonous potatoes, golden carrots or carrot-on-a-stick yet.

## What's new in 0.0.0.71

- Breeding (Minecraft): feed wheat to sheep/cows or seeds to
  chickens (use the food on the animal) — adults enter love mode
  with hearts for 30 seconds and seek a mate of the same type; a
  pair makes a baby, both parents cool down for 5 minutes, and you
  gain 1-7 XP. Babies are half size, grow up in about 5 minutes
  (compressed from Minecraft's 20; feeding a baby speeds it up),
  drop no loot, and baby chickens don't lay eggs. Thrown eggs now
  hatch baby chicks. Animals also follow you while you hold their
  breeding food, stopping a couple of blocks away. Multiplayer:
  feeding routes to the animal's owner like shearing, babies and
  love mode sync to everyone, and a pair owned by two different
  players can still breed. Simplifications: pigs need carrots
  to breed and carrots aren't in Voxemere yet, so pigs can't breed
  for now; temptation only follows the simulating player's held
  food; breeding XP goes to the simulating player.

## What's new in 0.0.0.70

- Shape-aware aiming (Minecraft): the crosshair ray now tests the
  actual shape of slabs, stairs, doors, trapdoors, fences/gates, beds,
  ladders, torches and crops — aiming through the empty half of a slab
  or stair, past a door's edge, or over a bed hits what's behind it
  instead. The block outline and crack overlay hug the real shape.
  Slab side-placement (bottom vs top) uses the exact hit height, in
  third person too.
- Melee/mob wall checks use the physical shape: a torch, ladder or
  crop in front of a wall no longer lets punches/shearing reach
  through the wall, and punches pass through empty shape margins.
- Arrows test their flight segment against block shapes: they fly
  through empty slab/door margins, stick in the real shape, and can't
  hit a player or animal behind a wall inside one step. Thrown eggs,
  the fishing bobber and the third-person camera use shapes too.
  (Simplification: a ray in the cell above a fence doesn't feel its
  1.5-block collision height.)

## What's new in 0.0.0.69

- Chickens (Minecraft): the fourth passive animal — chickens spawn
  on grass in the daytime with sheep/pigs/cows, peck at the ground,
  cluck, flee when hurt, and flap-fall slowly instead of plummeting.
  /summon chicken works; melee and arrows hit them (4 HP). Killing
  one drops 0-2 feathers and raw chicken (cook it beside a furnace,
  +6 hunger). Chickens lay eggs every minute or two; eggs stack to
  16, and using one throws it — on impact it splats, with a 1-in-8
  chance to hatch a chicken. Arrows now craft the Minecraft way:
  flint + stick + feather = 4 (the string substitute from before
  feathers existed is gone). /give feather / egg / raw_chicken /
  cooked_chicken; /setblock and /fill refuse them as items; they're
  in the creative catalogue. Multiplayer follows the other animals:
  the spawning client simulates, egg drops sync to everyone, loot
  routes to the killer. Simplifications: egg timer is compressed (hatched chicks are babies since 0.0.0.71).

## What's new in 0.0.0.68

- Pigs and cows (Minecraft): passive animals now graze together —
  sheep, pigs and cows spawn on grass in the daytime, wander, graze,
  flee when hurt, and each has its own voice (baa/oink/moo).
  /summon sheep|pig|cow works for all three, and melee and arrows
  hit them all. Pigs drop 1-3 porkchops, cows drop 1-3 beef and
  0-2 leather (a steadier leather source for armour); cook pork
  and beef beside a furnace (+8 hunger). Use an empty bucket on a
  cow for a milk bucket — drinking it clears status effects and
  gives the empty bucket back. /give porkchop / cooked_porkchop /
  beef / cooked_beef / milk_bucket; /setblock and /fill refuse
  them as items; they're in the creative catalogue. In multiplayer
  each animal is simulated by its spawning player's client and
  synced like sheep, with loot routed to whoever killed it.
  Simplifications: no breeding, carrot/wheat following, saddles
  or dyeing yet, and animals despawn when far away.
- Audit fixes: animals no longer teleport onto platforms placed
  overhead (floor snap is step-only), pig/cow hitboxes match their
  bodies, malformed mob packets (NaN yaw/hp/knockback, junk loot
  entries) are ignored, shearing routes through the animal's owner
  and only works on sheep, and the chest panel re-checks distance,
  death and that the chest still exists on every transfer (no
  looting a chest you teleported away from, no ghost panel after
  the chest is mined).

## What's new in 0.0.0.67

- Leather armour (Minecraft): sheep leather now crafts the weakest
  armour tier — leather cap, tunic, pants and boots (5/8/7/4
  leather), 7 armour points for the full set (28% damage
  reduction), Minecraft durability (55/80/75/65). Equips, wears,
  breaks, drops on death, shows on other players and in the HUD
  armour row exactly like iron/golden/diamond. /give leather_cap /
  leather_tunic / leather_pants / leather_boots (helmet/chestplate/
  leggings aliases work too); /setblock and /fill refuse them as
  items; they're in the creative catalogue. Armour colours are now
  keyed by material instead of id ranges, so future tiers slot in
  cleanly.
- Audit fixes: /setblock and /fill now refuse shears, leather and
  mutton as items too (they slipped through the deny list in
  0.0.0.66 and only failed later with a confusing message). Sheep
  loot, XP and the kill/shear message now go to the player who
  killed or sheared the sheep, not the sheep's owner (drops are
  client-local, so the owner routes them to the actor). Sheep
  state sync is one batched flock message twice a second instead
  of one message per sheep, sheep in lava burn on a tick instead
  of every frame, and malformed mob packets are ignored.

## What's new in 0.0.0.66

- Sheep (Minecraft): the first passive mob. Sheep graze and wander
  on grass in the daytime (and /summon sheep works), flee when hurt,
  and baa. Craft shears from 2 iron ingots (238 durability) and use
  them on a sheep to harvest 1-3 wool without killing it — the wool
  regrows after a while. Killing a sheep drops 1-2 mutton (smelt it
  beside a furnace for cooked mutton, +6 hunger), sometimes leather,
  its wool if unshorn, and a little XP. Melee and arrows both hit
  sheep. In multiplayer the spawning player's client simulates each
  sheep and syncs it to everyone else; damage/shear requests route
  to that owner. Simplifications: sheep don't breed, follow wheat,
  or get dyed yet, and they despawn when far away.

## What's new in 0.0.0.65

- Oak stairs + oak slab (Minecraft): 6 planks craft 4 stairs,
  3 planks craft 6 slabs. Stairs face you when placed (the high
  half is on the far side) and you walk up them — and onto slabs —
  without jumping, thanks to real shape collision (each stair/slab
  collides as its actual half-block boxes) plus a half-block
  step-up assist. Slabs are half blocks: click an underside, or
  the top half of a side face, for a top slab; clicking a slab's
  exposed face with another slab fills the cell into a double slab
  (mining it drops both). Axes chop stairs/slabs fastest
  (hardness 2). /give oak_stairs / oak_slab (or stairs / slab),
  /setblock and /fill work; both are in the creative catalogue.
  Rotated stair and top/double slab states are world-only, like
  doors. Known simplification: no corner or upside-down stairs.
- Audit fix: /clone is now a bulk edit — diff-only, a single
  multiplayer broadcast instead of up to 32,768 individual ones,
  support/chest reconciliation runs once on the finished clone,
  the whole destination region is bounds-checked (no silently
  missing top layers), flowing fluid clones as air, and the
  message reports the blocks actually changed.

## What's new in 0.0.0.64

- Oak trapdoor (Minecraft): 6 planks craft 2 trapdoors. Place one
  over a hole or against a wall (it needs a solid block beside or
  under it, hinge faces you), right-click / tap it to swing it open
  or closed — it won't close into you standing in the hole. Closed
  it is a 3/16 slab you can stand on; axes chop trapdoors fastest
  (hardness 3). /give oak_trapdoor (or trapdoor), /setblock and
  /fill work; trapdoors are in the creative catalogue.
  Open/rotated trapdoor states are world-only, like doors.
- Audit fixes: chest contents and block supports are now reconciled
  on every edit path — removing a chest with /fill, /setblock,
  /clone or a remote edit spills/deletes its contents instead of
  leaving them to resurrect in the next chest placed there (and an
  open chest panel closes); torches, ladders, crops and doors whose
  support is removed that way pop off instead of floating. A stale
  chest broadcast can't resurrect contents where no chest exists.
  Bed respawn is validated: if your bed is gone or the spawn space
  is blocked you respawn at world spawn with a message (Minecraft),
  instead of inside solid blocks. Command autocomplete for
  /setblock and /fill now suggests only placeable blocks plus air,
  deduped.

## What's new in 0.0.0.63

- Oak door (Minecraft): 6 planks craft 3 doors. A door is 2 blocks
  tall, faces you when placed, and needs solid ground under it and
  both doorway blocks clear. Right-click / tap it (any held item) to
  open or close it — it swings flat against the hinge edge and won't
  close into you. Mining either half drops one door; mining the
  ground under it pops it off as a drop. Axes chop doors fastest
  (hardness 3). /give oak_door (or door), /setblock and /fill work;
  doors are in the creative catalogue. Open/rotated door states are
  world-only, like the open fence gate.

## What's new in 0.0.0.62

- Chest + storage (Minecraft): 8 planks crafts a chest with 27
  storage slots. Use it (right-click / tap, any held item) and tap a
  stack to move it between the chest and your inventory; stacks merge
  where they can and damaged tools keep their durability. Contents
  persist on your device (Export/Import save carries them), sync to
  the other player whenever they change, and spill as drops when the
  chest is mined. Axes chop chests fastest. /give chest, /setblock
  and /fill chest all work; chests are in the creative catalogue.
  Known simplification: contents live on players' devices, not in
  the shared database, so a chest filled while you were offline only
  syncs when its owner next changes it.
- Audit fixes: remote /fill and block edits are bounded to the
  ±100,000 world border (a fill at x=10^16 could hang every client);
  /tell, /msg and /w whispers are actually delivered now (the shell
  never listened for them); legacy save restoration and remote /give
  can no longer smuggle fluid sources, open gates, crops or
  fractional stacks into an inventory.

## What's new in 0.0.0.61

- Wool + bed + sleep (Minecraft): 4 string crafts white wool (no
  sheep yet — string comes from leaves/fishing), 3 wool + 3 planks
  crafts a red bed. Place it and use it (right-click / tap, any
  held item) to set your respawn point beside it. At night, or
  during a thunderstorm, using it lies you down; when every online
  player is sleeping the night skips to dawn for everyone (thunder
  clears too). Moving, dying or daylight wakes you; using the bed
  again gets you up. Beds are one block (Voxemere has no per-cell
  metadata for Minecraft's 2-block bed), 0.5625 blocks tall, and
  chop fastest with an axe; wool cuts fastest with a sword. /give
  wool and bed, /setblock and /fill both work; both are in the
  creative catalogue.
- Audit fixes: bed/gate use now wins over a held bow/shield/rod/
  armour; sleeping rechecks every second (a sleeper disconnecting
  or dying no longer soft-locks the night) and wakes you if you
  move, take damage, or the bed is mined; shell /fill accepts
  every placeable block again (fences, gates, ladders, farmland,
  crops, wool, beds, water/lava sources — it had a stale whitelist
  from before those blocks existed); /give wool and /give bed
  resolve to white wool / red bed.

## What's new in 0.0.0.60

- Farming (Minecraft): mine grass blocks for wheat seeds (1-in-8,
  the tall-grass rate), craft a hoe (wooden/stone/iron/golden/diamond,
  2 material + 2 sticks, normal tool durability) and use it on grass
  or dirt to till farmland. Plant seeds on farmland; the crop grows
  young → growing → mature (green to golden), faster with water
  within 4 blocks of the farmland and in rain. Harvesting mature
  wheat drops 1 wheat + seeds; immature crops give the seed back.
  3 wheat crafts bread (+5 hunger). Landing hard on farmland
  tramples it back to dirt and pops the crop off. /give farmland,
  wheat_seeds, wheat, bread and the hoes all work; /setblock and
  /fill accept farmland and wheat crops but reject the items; all
  are in the creative catalogue (crops themselves are world-only,
  like the open fence gate).
- Audit fixes: a malformed remote block edit can no longer delete a
  block; legacy saves can't inject fluids/crops into the inventory
  (or lose an item to the water-bucket grant); crafting re-checks
  ingredients on click; breaking progress resets if the block or
  held tool changes; dropped tools no longer merge into one stack
  and drop meshes are disposed on pickup; pick-block on wheat gives
  seeds and on farmland gives dirt; /setblock and /fill accept
  water/lava sources like Minecraft (flowing fluid still refused);
  /give autocomplete no longer suggests fluids or crops.

## What's new in 0.0.0.59

- Fishing (Minecraft): craft a fishing rod from 3 sticks + 2 string
  (64 durability). Right-click / R / tap to cast a bobber onto placed
  water or the ocean; wait for the splash and bobber dip (rain makes
  fish bite faster), then use the rod again quickly to reel in loot
  and 1-6 XP. Mostly cod and salmon, sometimes string/stick junk, a
  rare bow. Reeling early just retrieves the bobber; switching item,
  opening the inventory or walking too far snaps the line.
- Fish as food: raw cod/salmon eat for +2 hunger; smelt them beside
  a furnace into cooked cod (+5) / cooked salmon (+6). /give
  fishing_rod, cod, cooked_cod, salmon, cooked_salmon all work;
  /setblock and /fill reject them as items; all are in the creative
  catalogue.
- Audit fixes: holding right-click no longer chain-eats food, places
  boat armies or flaps gates (only plain block placement repeats); a
  pickaxe breaking on the final hit still drops its block; adventure
  mode can eat/fish/use items (only placing is blocked); dropped
  items float on the ocean instead of sinking; touch taps with food
  or a rod use the item instead of punching; R/F no longer act
  behind the inventory; dry caves below sea level no longer get the
  underwater overlay; peaceful hunger refills at the right rate.

## What's new in 0.0.0.58

- Shield (Minecraft): craft from 6 planks + 1 iron ingot (336
  durability). Hold right-click / R / press-and-hold on touch with
  the shield in hand to raise it — after a short raise, frontal
  melee and arrow damage is negated and knockback becomes a shove,
  but you move slowly and can't sprint or swing while blocking.
  Hits from behind still land, and an axe hit disables the shield
  for 5 seconds, as in Minecraft. Other players see the raised
  shield. Simplification: Voxemere has no offhand yet, so the
  shield blocks from the main hand. /give shield works; /setblock
  and /fill reject it as an item; it's in the creative catalogue.
- Audit fixes: melee punches no longer hit through walls or target
  dead players, mining with a shield doesn't wear it out, melee
  kill credit now fires (and can't fire on unknown health), and
  armour points no longer reduce fall damage (Minecraft).

## What's new in 0.0.0.57

- Oak fence + fence gate (Minecraft): craft 3 fences from 4 planks +
  2 sticks, and a gate from 2 planks + 4 sticks. Fences render as a
  post with rails connecting to neighbouring fences, gates and solid
  blocks, and — like Minecraft — their collision is 1.5 blocks tall,
  so you can't jump over them (auto-jump won't try either). Right-click
  / tap a gate to swing it open or closed; an open gate lets you walk
  through and drops as a closed gate when mined. Axes chop fences and
  gates fastest. /give oak_fence, /give oak_fence_gate, /setblock and
  /fill fence/gate all work, and both are in the creative catalogue.
- Audit: ladders now have a real hardness (they mined at the generic
  fallback speed before).

## What's new in 0.0.0.56

- Ladders (Minecraft): craft 3 from 7 sticks and place them against a
  solid wall (they render as rails + rungs flat against the wall, on
  whichever side supports them). Hold W / joystick forward — or Jump —
  to climb at Minecraft speed, Crouch to hold on still, and let go to
  slide down slowly; climbing negates fall damage, and holding forward
  at the top carries you up over the ledge. Mining the supporting wall
  pops the ladder off as a drop, like a torch. /give ladder,
  /setblock and /fill ladder all work, and ladders are in the creative
  catalogue.
- Audit fix — smelting now needs a furnace: the Crafting-tab smelt
  rows used to work anywhere, furnace or not. They now enable only
  while you stand beside a placed furnace (within reach), and say so
  when you don't. Fuel maths is unchanged (1 coal/charcoal smelts up
  to 8 items).

## What's new in 0.0.0.55

- Armour (Minecraft): iron, golden and diamond helmet / chestplate /
  leggings / boots. Craft with 5/8/7/4 of the material (iron ingots,
  gold ingots, diamonds); no leather set yet — nothing in the game
  drops leather. Armour points are Minecraft's (iron 2/6/5/2 = 15,
  gold 2/5/3/1 = 11, diamond 3/8/6/3 = 20) and each point cuts
  damage by 4% (points/25, capped at 80%). That covers PvP melee,
  arrows, fire, lava and falls; drowning, starvation, the void and
  /kill bypass armour, as in Minecraft.
- Wearing it: four armour slots in the inventory (tap/drag a piece
  in, shift-click to equip/unequip), or right-click / tap while
  holding a piece to equip-swap it. Worn armour shows as shield
  icons above your hearts (half icon for an odd point), renders on
  your character for other players, persists in saves (including
  export/import and guest local saves), and drops on death unless
  keepInventory is on. Pieces wear as they absorb hits
  (Minecraft durability: iron 165/240/225/195, gold 77/112/105/91,
  diamond 363/528/495/429) and break with a message.
  /give iron_helmet … golden_chestplate … diamond_boots all work;
  /setblock and /fill reject armour as items.
- Golden apple Absorption: eating one now also grants +4 absorption
  HP (2 gold hearts) for 2 minutes, shown beside your hearts and
  soaked up before real health. /effect give @s absorption works too.
- Audit: kill credit now accounts for the target's armour, and /clear
  also removes worn armour.

## What's new in 0.0.0.54

- Bow + arrows + string + flint (Minecraft): leaves drop string (4%,
  alongside apple/stick 2% each) and gravel drops flint instead of
  gravel 10% of the time. Craft a bow from 3 sticks + 3 string
  (384 durability) and 4 arrows from 1 flint + 1 stick + 1 string —
  string stands in for the feather, since there are no chickens yet.
- Shooting: hold right-click (or press-and-hold on touch, drag to
  aim) to draw — power builds over ~1s, movement slows and the view
  tightens while drawing, release to fire (a bare tap doesn't shoot).
  Arrows fly with gravity and drag (full draw ~30 blocks/s, up to
  9 HP by impact speed), stick into blocks for 10s and can be picked
  back up, slow in water and burn in lava. Creative shoots free.
  Other players see your arrows fly; hits use the same damage,
  knockback and kill-attribution path as melee ("slain by X's arrow").
  /give string, bow, arrow and flint all work; /setblock and /fill
  reject them as items.
- Audit: other players' hurt flashes now show even when you are in
  creative (self-damage was already guarded separately).

## What's new in 0.0.0.53

- Gold (Minecraft): gold ore generates deep (y≤8); mine it with an
  iron-or-better pickaxe for raw gold, smelt raw gold (or gold ore)
  into gold ingots, then craft golden pickaxe/axe/shovel/sword —
  the fastest mining tools in the game, but only 32 durability and
  wood-tier damage, and a golden pickaxe cannot harvest iron, gold
  or diamond ore. /give gold_ore, raw_gold, gold_ingot, golden_*
  tools and golden_apple all work; /setblock and /fill gold_ore too.
- Golden apple: 8 gold ingots + 1 apple. Always edible, even on a
  full hunger bar; restores 4 hunger with high saturation and
  grants 5s of Regeneration II. (Absorption hearts not yet modelled.)

## What's new in 0.0.0.52

- Diamonds (Minecraft): diamond ore generates very deep (y≤5) and rare;
  mine it with an iron-or-better pickaxe to get a diamond directly
  (stone/wood/fist drop nothing), then craft diamond pickaxe/axe/
  shovel/sword (1561 durability, fastest mining, hardest hits).
  /give diamond_ore, diamond and diamond tools all work; /setblock
  and /fill diamond_ore too.
- Ore XP (Minecraft): mining coal ore grants 2 XP and diamond ore
  7 XP when it actually drops.
- Audit: iron tools can now mine iron ore drops correctly alongside
  the new diamond tier (tier gates list every qualifying tier).

## What's new in 0.0.0.51

- Iron (Minecraft): iron ore generates deep underground (below y=12);
  mine it with a stone-or-better pickaxe to get raw iron (fist and
  wooden pickaxe drop nothing), smelt raw iron into iron ingots, and
  craft iron pickaxe/axe/shovel/sword (250 durability, faster mining,
  harder hits) plus an iron bucket recipe. /give iron_ore, raw_iron,
  iron_ingot and iron tools all work; /setblock and /fill iron_ore too.
- Audit fixes: coal ore (and iron ore) can actually be placed by hand;
  held coal/furnace/torch/ore no longer render as swords in first or
  third person; placing at the top of the world no longer eats the
  item/bucket; side-supported torches pop off when their wall is mined
  (and stay when other support remains); pick-block gives the block
  itself; item/fluid ids can no longer enter the world as invisible
  ghost blocks via remote edits, DB rows, imports or /clone, and fluids
  can't be smuggled into inventories for infinite sources.

## What's new in 0.0.0.50

- Torches (Minecraft): craft 4 from 1 coal or charcoal + 1 stick.
  Place on or against a solid block; they cast warm light like glow
  blocks, break instantly, and pop off (dropping themselves) if
  their support is mined. /give torch and /setblock torch work.
- Bug fix: coal ore and furnace blocks were invisible in the world
  (the chunk mesher skipped every block id ≥ 16) — they now render
  with their stone/brick tints. Same fix enables torch rendering.
- Audit fixes: the desktop hint bar no longer overlaps the chat
  log, the mobile update banner stays clear of the chat toggle,
  low-FPS time dilation is reduced (physics catch-up 0.20s → 0.25s),
  and the duplicated "V camera" hint was removed from the hint bar
  (it remains on the start card and camera toast).

## What's new in 0.0.0.49

- Coal ore generates underground (Minecraft): mine it with a pickaxe
  to get coal (fist-mining drops nothing, like stone). Coal and
  charcoal are furnace fuel.
- Furnace: craft from 8 cobblestone, placeable, and smelting lives
  at the top of the Crafting tab — 1 coal/charcoal smelts up to 8
  items (cobblestone→stone, sand→glass, log→charcoal, coal
  ore→coal), with XP. /give coal, furnace, charcoal and coal_ore
  all work; coal/charcoal can't be setblock-placed (they're items).
- Audit fixes: switching creative→adventure/spectator no longer
  leaves creative privileges stuck on (and spectator flight actually
  engages); /fill can't place items/fluids or run while dead, and
  /gamemode while dead no longer flips creative on behind the death
  screen; reloading after death respawns you at spawn instead of
  reviving at 1 HP on your corpse; the log↔planks crafting loop no
  longer farms infinite XP; an empty bucket only scoops real ocean,
  not any cave below sea level; death closes the inventory and
  clears effects/burning/air; the locator bar sits above the
  hearts/hunger row instead of underneath it.

## What's new in 0.0.0.48

- Save import can no longer wipe a good save: empty/garbage files are
  refused before anything is deleted, and imported state is validated
  (real item ids only, durability clamped, selected slot 0-8, position
  in world bounds, pitch clamped, XP never negative). Export flushes
  live state first, so it never exports a stale position.
- Tool durability survives Q-drop, death-drop and shift-click moves
  (it used to reset to full on pickup).
- The void is a real Minecraft death now: drops, XP loss and
  keepInventory apply, death screen shows — no more free teleport
  home keeping everything.
- Commands while dead: chat/help/list still work, but /give,
  /gamemode, /spawn and other mutating commands wait for respawn.
- Stone/brick/cobblestone/glow only drop when mined with a pickaxe
  (Minecraft); fluids can't be /give'n or setblock/fill-placed.
- Creative catalogue clicks swap your old stack into a free slot
  instead of silently deleting it; portrait touch buttons lift clear
  of the hotbar.

## What's new in 0.0.0.47

- Tools, Minecraft-style: sticks plus wooden and stone pickaxe, axe,
  shovel and sword, all craftable (sticks from planks; stone tools
  from cobblestone + sticks) and in the creative catalogue and
  /give (try /give wooden_pickaxe).
- Right tool, right block: pickaxes tear through stone/brick/
  cobblestone/glow, axes through wood, shovels through dirt/sand/
  gravel/snow, swords through leaves — wooden tools mine 2x faster,
  stone 3.5x. Stone now drops cobblestone like Minecraft (the brick
  recipe uses cobblestone), and leaves sometimes drop a stick.
- Swords hit hardest in PvP (wooden 6-7, stone 7-8), axes next;
  tools have real durability (wood 59, stone 131) with a Minecraft
  green-to-red bar under the slot, wear on mining and fighting, and
  break with a message. Durability persists in saves/export.
- Held tools render as a handle + head/blade in first person and
  long in other players' hands; right-clicking with a tool swings
  instead of trying to place it as a block.

## What's new in 0.0.0.46

- Chat toasts are back on screen: a close-button CSS rule had quietly
  switched the chat box to relative positioning, so messages rendered
  off the top of the screen on desktop and floated mid-screen on touch.
  Toasts now sit bottom-left above the hearts on desktop and top-left
  under the buttons on touch; the open-chat input sits just above the
  hearts row and the hint hides while chat is open.
- Enter opens chat, like Minecraft (the help panel already said so;
  T and / still work too).
- Hint bar trimmed (no more duplicated sprint/camera entries), capped
  in width and raised clear of the hearts/hunger/hotbar row.
- Inventory search focuses itself when you open the inventory on
  desktop, so you can just type; reopening never keeps a stale query
  dimming your slots.
- Character body bob/lean now eases like the limbs instead of snapping
  when you start or stop moving.

## What's new in 0.0.0.45

- Hunger is real (Minecraft survival core): drumstick bar mirrors the
  hearts, sprinting/moving/attacking exhausts you, saturation drains
  before hunger, hunger ≥ 18 slowly heals (naturalRegeneration
  gamerule), empty hunger starves you (floored by difficulty:
  easy 5 hearts, normal half a heart, hard can kill), peaceful refills
  hunger, and you can't sprint at 3 drumsticks or less. Hunger and
  saturation persist in saves/export and reset on respawn.
- Food: apples — 3 in the starter kit, leaves sometimes drop one,
  /give apple and the creative catalogue have them. Hold one and
  right-click / tap to eat (+4 hunger); eating on a full bar is
  refused, like Minecraft. /feed [@target] restores hunger.
- Audit fixes: Esc opens the pause/settings menu in game (Minecraft);
  /clear [target] [item] [maxCount] really caps removal and reports
  how many items were cleared (maxCount 0 just counts); /title accepts
  the Minecraft title|subtitle|actionbar keyword and JSON text
  components ({"text":"Hi"}); crafting list no longer clips its last
  recipe half-hidden; air bubbles sit above the hunger bar.

## What's new in 0.0.0.44

- Inventory search now gives feedback in survival too: matches get a
  green outline (even on the selected slot), non-matches dim hard, and
  the hint line says how many matches (or "No matches").
- Chat autocomplete no longer stays on screen covering the HUD after
  chat is closed.
- Update banner no longer touches/overlaps the chat toggle in
  landscape: it sits centred below the top button row and hides while
  chat or inventory is open.
- Minecraft damage gamerules: /gamerule fallDamage, drowningDamage and
  fireDamage (all default true, persisted like the others).
- Command validation: /tp, /spawnpoint and /setworldspawn reject
  positions outside the world instead of stranding you in the void
  (and bad saved spawns from before self-heal on load); /fill,
  /setblock and /clone reject out-of-build-height positions;
  /xp set rejects negative amounts; /give counts and /xp amounts must
  be whole numbers; /effect and /weather reject invalid durations;
  /time set with negative ticks wraps around the day; empty /say and
  /me show usage instead of broadcasting nothing.

## What's new in 0.0.0.43

- Weather is real: /weather clear|rain|thunder [seconds] with rain
  streaks, greyed sky/fog, lightning flashes in thunder, rain puts out
  burning players, doWeatherCycle gamerule, auto-clear timer.
- Status effects are real: /effect give <target> <speed|slowness|
  jump_boost|regeneration|resistance|night_vision> [seconds]
  [amplifier] and /effect clear — speed/jump actually move you,
  regeneration heals, resistance reduces damage, night vision brightens.
- All four gamemodes: /gamemode adventure (no mine/place) and
  spectator (fly + noclip + invulnerable, no building) join survival
  and creative.
- /locate spawn|water|lava|tree|glow|sand|snow really scans the world;
  /title shows a big centre-screen title; /emote clap works (animation
  existed, command list didn't); /me includes your name.
- Audit fixes: unknown selectors say "No player matches" in /give
  /clear /xp /title (was "Unknown block: @nobody"); /give rejects
  zero/negative counts; /xp negative amounts really deduct; negative
  heal can no longer drain health; /kill and /damage on a dead player
  say so; /tp while dead asks you to respawn; remote /xp set levels
  now sets instead of adding; gamerules + difficulty persist;
  peaceful difficulty regenerates; Minecraft death messages
  ("fell from a high place", "tried to swim in lava"…); chat
  autocomplete fixed for /fill (blocks only at the block argument),
  /give counts, /weather, /effect, /locate and all gamemodes.

## What's new in 0.0.0.42

- Audit fixes: dropped items land on the floor below them (no longer
  teleport onto tree canopies/roofs), blob shadow and sneak edge-stop
  use the real floor, no backwards sprint, glass shatters without a
  drop, plain mining no longer grants XP, water meeting lava makes
  cobblestone, held item shows in third person (you and other players),
  inventory Respawn only works when dead, chat/help buttons hide behind
  the inventory, touch look sensitivity calmed.
- Commands, Minecraft-faithful: minecraft: prefixes and Java ids
  (grass_block, oak_log, glowstone…) work in /give /fill /setblock;
  /help <command> shows usage; /time query|add and true Minecraft
  ticks (day 1000, noon 6000, night 13000, midnight 18000);
  /clear [target] [item]; /xp add|set|query [target] <amount> [levels];
  /gamerule doDaylightCycle and /worldborder actually take effect;
  /difficulty validates (peaceful heals); /spawnpoint [x y z] and
  /setworldspawn are distinct and persist; /give up to 640, no air;
  item-only ids rejected by /fill and /setblock; chat /gamemode with a
  target no longer silently applies to yourself.
- UI/perf: player-list usernames escaped, Tab list is hold-to-view and
  never hijacks typing, settings (sensitivity/volume/mute) persist,
  particle/drop meshes disposed instead of leaking.

## What's new in 0.0.0.40

- Violet guest-playtest fixes: tapping Space to rise no longer toggles
  creative flight off; /tp supports <target> <x y z> and <target>
  <destination> with selectors; /help prints in chunks; online panel
  sits below the top-right buttons instead of clipping; drag-look
  sensitivity matches pointer lock; inventory search clears per tab;
  file pickers (texture pack / save import / skin upload) open reliably
  and say what to choose; export toast names the .json file; glow
  blocks light a wider area; settings Respawn only works when dead.

## What's new in 0.0.0.39

- Audit fixes: void fall broadcasts death+respawn (body no longer stays
  invisible to others); save import can't be clobbered by the reload it
  triggers and replaces rather than merges; flowing water/lava is never
  persisted and /fill + DB-fetched fluid sources flow immediately.
- Commands: /damage works on other players, @a heal/give/damage/gamemode
  include the sender, @p/@n include you (Minecraft). Respawn is no
  longer a free heal/teleport while alive; death drops inventory + XP
  unless keepInventory is on. Crafting/give overflow drops at your feet
  instead of vanishing.
- Multiplayer state broadcast truly capped at 8/sec moving (was every
  frame) and now carries swimming/sitting/pitch/held item.
- Boats: mount only when looking at the boat; /tp, respawn and death
  dismount instead of snapping you back aboard.
- UI: inventory icons lose the grass-tile border, HUD hides behind the
  inventory, creative catalogue drops raw water/lava items and shows
  bucket/boat badges, settings title readable, menu no longer shows
  setup instructions when the multiplayer service is unreachable.

## What's new in 0.0.0.38

- Audit P0 fixes: lava renders with the lava material (was blue
  water), fall damage uses the shell's exact Minecraft distance
  (safe 3, then 1 HP/block ceil — was recomputed wrongly), death
  stops movement/mining/placing and releases pointer lock so the
  Respawn button is clickable, respawn lands at world spawn.

## What's new in 0.0.0.37

- Fluids affect dropped items: lava burns drops up, water buoys them
  to the surface with drag (Minecraft behaviour).
- Typing in chat/search no longer drives the game (E/Q/WASD in a
  text field used to toggle inventory/drop/move).
- Minecraft chat keys: T opens chat, / opens chat with the slash
  ready for commands. F3 toggles a debug overlay (XYZ, facing,
  mode, targeted block).

## What's new in 0.0.0.36

- Survival inventory search works: matching stacks (inventory + hotbar)
  highlight green, the rest dim in place so slots stay movable.
- Chat overlay clears the hotbar; mobile update banner no longer sits
  over the chat toggle; avatar/skin labels wrap instead of truncating.
- Low-FPS timing: physics now tracks up to 0.2s of real time per frame
  (was 0.1s slow-motion) with backlog shedding, no death spiral.
- Hint bar de-duplicated (V camera appeared twice).

## What's new in 0.0.0.35

- Minecraft controls: Q drops one held item, Ctrl+Q drops the stack
  (thrown with look velocity, 1.2s pickup delay so it doesn't bounce
  straight back), double-tap W sprints (Ctrl still works).
- Shift-click quick-moves stacks between hotbar and inventory,
  merging into existing stacks first, capped at 64.
- Item drops: thrown items arc with drag; update loop no longer
  allocates vectors per drop per frame (phone perf).

## What's new in 0.0.0.34

- Version labels fixed everywhere (title/menu/footer were stuck on
  0.0.0.25); update banner only prompts for strictly newer versions.
- Command suggestions advance by argument position (/give target ->
  block -> count, /time set -> value, etc).
- Half hearts render as half hearts; bucket badge fits its slot;
  camera toast only on actual mode change; empty-hand held state clear.

## What's new in 0.0.0.33

- Guests join multiplayer without an account (anonymous auth when
  available, anon-key Realtime broadcast otherwise): presence, chat,
  blocks, damage/death all sync. Guest names get a short suffix.
- Hyperreal textures are the new default pack (original art);
  Cartoon/Education still selectable, custom packs still device-only.
- Updates self-heal: a stale cached page detects the new version and
  reloads itself once; banner shows the version, checks every minute.
- Gradient sky dome, brighter readable night, water/lava shimmer.
- Animation: stride tied to distance (Minecraft-like), snappier swing.
- Hand: bucket/boat seated in hand, tapered bucket shape.
- Export/Import save JSON in Settings (inventory/player/edits/settings;
  never auth tokens).

## What's new in 0.0.0.31

- Camera front/back fixed: model faces look direction, third-back shows
  the back, third-front shows the face.
- Chat toasts sit above the hotbar/hearts on the left, never over them.
- Hearts visible again (stray CSS hid them); low-health pulse.
- Red damage flash reliable on every health drop (fall/lava/PvP/fire).
- Knockback tuned Minecraft-style: fixed impulse, no sprint stacking.
- Remote death sync authoritative (deathSeq): no corpse reappearing
  alive at the death spot; respawn snaps to the respawn point.
- Boats: craft from 5 planks, place on water, tap to ride, W thrust,
  A/D steer, S brake, Jump to get off. Sitting animation while riding.
- Drowning: 15s air with bubble HUD, then damage. Burning: lava sets
  you on fire with a fire overlay, water extinguishes instantly.
- Buckets verified: water/lava place and empty-bucket pickup swap.

## What's new in 0.0.0.30

- Update banner tap reload fixed: clears caches/service workers,
  cache-bust reload with fallback, banner always tappable on top.

## What's new in 0.0.0.29

- Inventory restore fixed: empty slots grey/empty, only owned items,
  stacks capped at 64 (player-state restore no longer overwrites slots).
- Movement/animation Minecraft feel: walk 4.3, sprint 5.6, jump 1.25,
  ground/air accel, calmer walk swing and jump pose.
- Update banner uses running version (no stale banner).

## What's new in 0.0.0.28

- Inventory: 36 real slots, freely movable (tap/drag swap anywhere),
  empty slots truly empty (no icon/name), proper stacking to 64.
- Block drops: item entities bob/spin, merge nearby stacks to 64,
  pickup radius with magnet feel. Creative inventory search + infinite.
- Lava bucket: glowing lava flow (slower, spreads 3), lava damage.

## What's new in 0.0.0.27

- Command suggestions restored: shell chat reads Jade's 39-command
  metadata, with argument suggestions (selectors, players, blocks,
  gamemodes, emotes, times). Tab/arrows/tap to complete.
- Game/UI (Jade's slice, done by Crimson while Gold asleep): selector
  args (distance ranges, sort, limit, name), gamemode aliases/target/
  change hooks, grey Ore settings/player panels with X close and
  three camera modes.

## What's new in 0.0.0.26

- Water bucket (starter kit + craftable bucket): place water sources,
  Minecraft-like flow (falls down, spreads 7), pickup with empty bucket.
- Swimming: buoyancy, drag, Jump swims up, Crouch dives; landing in
  water negates fall damage — MLG off the spawn tower works.
- Camera: V cycles first / third-back / third-front, hold C or pinch
  zooms, third-person collision boom + near-plane fix (no see-through
  blocks), pointer-lock spike clamp.

## What's new in 0.0.0.25

- Real 3D hand/viewmodel: Minecraft-proportioned arm with your skin
  texture holding the selected block, swing/equip/bob/look-sway.
- Education-style inventory: beveled slots, 27-slot grid + hotbar,
  drag-and-drop with ghost (tap still works), counts, avatar preview, X.
- Playtest fixes: remote bodies no longer rebuild every state packet
  (duplicate death body, merged limbs, no walk/punch), catalogue preview
  aspect, desktop mine/place input, player health/ping, online panel
  overflow, update banner dismiss persists, join/leave notices.

## What's new in 0.0.0.23

- Animations overhaul: unified character animation (local/remote/catalogue)
  walk/run, jump/fall, crouch, fly, swim, punch/mine swing, hurt flinch,
  emotes, viewmodel bob/sway, block pops, menu transitions.
- Death body disappears immediately (poof), local + remote.
- Skin selection fixed: applies, persists device+profile, presence sync.
- Auth persistence across updates: stable session storage + restore.

## What's new in 0.0.0.22

- Polish/bug fixes from screenshot review: crosshair no longer shows on
  the main menu (subtler in third person), menu panorama is daytime-lit
  even at real midnight, water fades out at the horizon instead of a
  hard striped plane edge, held-block viewmodel slightly smaller and
  clear of the touch buttons, dark block-target outline readable on
  bright grass, speckled flower heads, slightly translucent clouds.
- Block-break particles are capped (14 bursts), use typed-array
  velocities, spawn spread through the block, and dispose their
  geometry/material instead of leaking on every mined block.

## What's new in 0.0.0.21

- Lighting: blue moonlight + brighter hemisphere floor so nights stay
  readable on a phone, brighter cave/canopy sky-exposure floor, wider
  and stronger glow-block light pools, tighter shadow frustum with
  grid-snapped shadow camera (less shimmer, sharper shadows).
- Performance: chunk mesher no longer allocates per visible face
  (precomputed tangents, scratch AO/glow/column buffers), no per-frame
  colour allocations, ambient motes update at half rate and are smaller,
  underwater overlay only touches the DOM on change.

## What's new in 0.0.0.20

- Terrain variety: winding worn-dirt paths with dry edges, wet-to-pale
  shore sand gradient with reeds at the waterline, pebble clusters on
  grass/sand/gravel, flower-meadow patches, varied/tall grass tufts,
  pine and wide-round tree shapes with taller trunks, rare blossom
  canopies, cliff strata bands and snow sparkle tint. Decoration is
  capped per chunk for phone performance.

## What's new in 0.0.0.19

- Featured Azure skin: detailed magic/ocean design — wave hair with cyan
  streak, glowing rune circle, deep-ocean cloak with wave foam, coral crown
  with glowing gem.

## What's new in 0.0.0.18

- Graphics: de-neoned Cartoon texture grade, Education pack detail pass
  (grass blades, stone cracks, plank grain, dirt pebbles, leaf highlights),
  soft vignette, underwater tint + fog when the camera dips below water,
  orange sunset sun glow.

## What's new in 0.0.0.17

- Graphics: grass tufts and flowers scattered on grass, autumn leaf
  patches and pale birch-like trunks, warm baked light pools around glow
  blocks, ambient pollen by day / fireflies at night, chunkier block-break
  particles.

## What's new in 0.0.0.16

- Graphics: terrain now casts/receives sun shadows; sky-exposure shading
  (caves/canopy darken, beaches/terraces stay bright); per-block tint and
  grass/leaves biome patch colour; blocky flat clouds tinted by time of
  day; square sun/moon; animated translucent water in the lowlands;
  retuned sun/hemisphere light and fog.

## What's new in 0.0.0.15

- Every menu/panel/modal has a clear ✕ close button top-right (catalogue, inventory, settings, pause/help panels, chat, account, player list, hint, loading tip, update banner) plus Esc to close the topmost menu and H for help.

## What's new in 0.0.0.14

- Skin catalogue: 50 Normal + 50 different Cartoon skins (100 total),
  original detailed pixel-art skins (hair, faces, layered hoodies/jackets,
  shaded pants, shoes), real 3D preview you can drag to rotate with idle
  spin, and 3D-rendered thumbnails. Custom skin upload still supported.
- Minecraft player shape/size: 1.8 tall, 0.6 wide hitbox, 0.5 head,
  eye height 1.62 (crouch 1.5 / eye 1.27), block reach 4.5, entity
  reach 3 with exact ray-vs-hitbox punching.

## What's new in 0.0.0.12

- Creative mode: flying (double-tap Jump or press F; Space/Jump up,
  Shift/Crouch down), invincibility, instant mine, infinite blocks.
  Switch with `/gamemode creative|survival` or the Creative toggle in
  settings.
- Inventory/position/health/XP now restore reliably on rejoin
  (per-account keys, restore-before-save race fixed); zero-count items
  no longer linger in the inventory.
- Hold Jump to keep jumping; day/night cycle lengthened to 20 minutes.
- Desktop drag-look fallback when pointer lock doesn't engage,
  Respawn button, full chat history in the chat overlay, brief spawn
  protection, and a fix for slow-motion falling stuck to block edges.

## What's in the game

- Chunked procedural voxel terrain with hills, trees, sand, snow and an
  underground — generated deterministically on your device, so the world
  is effectively endless
- Break and place blocks, synced live in multiplayer and saved between
  sessions (only your edits are stored, never the generated terrain)
- Hotbar, inventory and crafting (try turning a log into planks)
- Day / night cycle that everyone sees at the same time
- Synthesised sound effects and gentle generative music (no audio files)
- First-person and third-person cameras (press **V**, or the
  CAMERA button on touch devices; hold **C** to zoom)
- Email accounts, saved avatar customisation, nameplates, online list
  and chat

## Controls

- **Desktop:** WASD / arrows to move, mouse to look, Space to jump,
  Ctrl / double-tap W to sprint, Shift to crouch, left-click to mine,
  right-click / hold **R** to place (or block with an offhand shield), 1–9 / scroll for hotbar, **E** inventory, **F** swap hands (offhand),
  **V** camera, **Enter** / **T** chat, **/** command, **Q** drop (**Ctrl+Q** stack),
  hold **C** zoom, **,** **.** turn, **;** **'** pitch, **H** help,
  **Esc** pause / close menu, **F3** debug
- **Mobile / tablet:** dynamic joystick, drag to look, tap to place,
  tap-and-hold to mine, pinch to zoom, press-and-hold the offhand slot to block with a shield, on-screen jump/sprint/crouch/camera buttons

## Multiplayer, accounts and avatars

Voxemere uses [Supabase](https://supabase.com) for accounts (email +
password; passwords are handled only by Supabase Auth and never stored
by Voxemere), saved avatar profiles, realtime multiplayer, and storing
block edits.

## Roadmap

- [x] Voxel terrain (grass, dirt, stone, wood, leaves, sand…)
- [x] Break and place blocks (synced + saved)
- [x] Hotbar / inventory / crafting
- [x] Trees and hills
- [x] Day / night cycle
- [x] Health, combat and fall damage
- [x] Water/lava, swimming, boats
- [x] Mobs, weather
- [ ] Friends list and private worlds
