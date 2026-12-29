## 0.0.0.732 — Hand fix + mob spawning ecology (final update for now)

Azure 2026-12-29: this is the last Voxemere update for now while a
new project is worked on; the auto loop pauses after this batch.
Probe735 on 731 (390x844 + 844x390, noon+midnight, guest join,
zero page errors) plus probe734 timed ecology. Hand: the arm was
a thin flat-red diagonal stick, the accent cuff a huge yellow
block wider than the forearm, knuckles read as toes and the fist
gripped nothing — feather shaft beside the fist and huge,
chicken bone across a pink egg, held block a plain flat cube
floating above the fist, drawn bow oversized with floating fists
and a barely-visible arrow. Now: procedural pixel textures from
the chosen skin's palette (sleeve weave + accent cuff stripe,
skin tonal pixels), thicker forearm to the corner with a thin
cuff band, fingers wrapping over the held grip with thumb
inner-front, held items seated down into the fist (feather and
chicken smaller, bone/shaft through the grip), held blocks
resampled to a speckled 16x16 pixel texture instead of a plain
cube, bow smaller rest+drawn with tips in frame, bigger grip
fists and a thicker nocked arrow. Nothing drew over the hand
underwater or looking up through lava (own scene/pass, depth
cleared — verified, unchanged). Mob ecology: a torch grid
(spacing 10) spawned hostiles 2.2-6.4 blocks from torches — the
light scan box was +-4 against a claimed radius of 7, and lit
redstone lamps were missing from the counted lights; scan is
+-7 and counts torch/glow/lava/lit lamp. (Staged unpowered
lamps correctly went unlit and did not block spawns.) Cave hostiles spawned
on the surface above the cave (chamber y9 at noon: hostiles at
y24-25 burning in daylight); they now need a real cave floor
near the player's level or the try is skipped, and a cave
enderman's blink lands at cave level instead of the surface
above. Squid were
nested inside the daytime/passive-cap block (ocean midnight:
0 squid); they spawn in open water at any hour, cap 3. Clean
and unchanged: noon passives at cap 8 with no hostiles, midnight
hostiles 1 per 10s to cap 5 in band 17.9-26, peaceful clears
and blocks, despawn >72 (plain goes, named/leashed/saddled
stay), remote mob spawn/state/death sync, daylight burn.
Shell only (index.html; js/game.js, js/ui.js, js/world.js
untouched, nothing of Jade's covered). Headless proxy only;
Azure's phone is the real hand verdict. Open gates: Azure phone
door/FPS/hand verdict, Jade late-join/fresh-guest retest (world
and terrace not reset/cleared), explosion-cap/op decisions.
Guest world edits persist/share via world_blocks; guest player
data unsaved. Night stays dark, no menu pause, skins untouched.

## 0.0.0.731 — Chunk streaming while moving: lookahead queue + trim

Traversal batch (probe733/733b on 730, probe733c/d verification after; RD3 unless stated, noon and midnight, portrait and landscape, screenshots eyeballed, guest join). Clean: turn-west facing radius2 filled in 2.3s after a teleport facing east (only 2 east chunks meshed after the turn), edit at the player chunk remeshed in 516ms under a full streaming queue (901ms settled), fall into an unloaded area landed on solid ground (minY 15 vs ground 14, centre chunk meshed at 427ms before landing at 2128ms), boundary oscillation ±2 blocks caused no unload/remesh, midnight shrank the budget (RD5→4, fog pulled in) and dawn/clear recovered RD5, geometry count returned to baseline after long traversal. Confirmed defects fixed, world only (js/world.js; js/game.js, js/ui.js untouched, nothing of Jade's to cover): (1) the wanted circle was centred on the player's current chunk, so the ahead column only entered the queue on chunk crossing — at true speeds headless holes within 1 chunk ahead measured sprint 2 / fly 4 / sprint-fly 7, max ahead holes 7/12/15. Travel velocity is now estimated from position deltas (teleport/jump-safe) and the wanted circle shifts one chunk toward travel above 5 b/s, so the ahead column builds ~1.6s early and meshes before the behind edge; after (two verification runs, headless variance): sprint max ahead holes 7→3-5 with centre-ahead (dx1-2, centre row) holes 0; fly/sprint-fly centre-ahead holes 0-2 and edge holes still bounded by headless meshing throughput — proxy only, no phone FPS claim. (2) Unload was a Chebyshev square around a circular wanted set and the hysteresis ring never trimmed: diagonal traversal settled at 52 loaded vs 37 wanted (15 beyond, 47k extra tris), an RD shed left 66 vs 37 (79k tris) drawn forever, defeating the governor. Unload is circular (RD+1.5) now, an RD shrink trims to the new wanted circle immediately (69→37 verified), and a settled player (queue empty, same chunk 6s) trims the ring (52→37, beyond 0) while boundary oscillation keeps its anti-churn ring. Full-detail only, no LOD; night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved.

## 0.0.0.730 — Remote player sync & interpolation under lag

Simulated remote players over a fake Supabase channel with ground-truth motion (probe732 on 729, arena at 400,408, noon and midnight, portrait and landscape, screenshots eyeballed; probe732d verification after: steady lag 0.51→0.20 blocks, jitter max lag 1.70→0.51, stall body moves 1.03 blocks with leg phase 2.04 rad, resume spike 40.3→12.4 b/s, teleport snaps in 4ms with no mid samples, jump mean Y error 0.164). Clean: broadcast rate (moving 100ms/150ms with 4+ remotes, idle 2s, 1s timer heartbeat past 1.8s, 20s leave grace), yaw wrap shortest-path (travel 0.022 rad), held/offhand/armour/name/skin arriving and clearing (skin after the 2s anti-spam throttle, plate kept), bow/crouch/sleep/death poses arriving and clearing, respawn snap+revive, duplicate id = one avatar, same-name tabs = two, reconnect = one, stale sweep detaches ghost + nameplate, nameplate is a body child (zero lag). Confirmed defects fixed, shell only (index.html; js/game.js, js/ui.js untouched, nothing of Jade's to cover): interpolation was a bare exponential chase — a 700ms packet stall froze a sprinting remote (0.05 blocks moved vs 3.48 truth) while its legs cycled +7.26 rad in place, then it rubber-banded back at 40.3 b/s; 20/180ms jitter spiked rendered speed to 15.8 b/s with 1.70 blocks max lag, and jump-arc Y error hit 0.80. Now the receiver estimates velocity packet-to-packet, extrapolates the target up to 280ms of packet age, caps catch-up near the remote's own speed, snaps >10-block teleports instead of gliding through terrain, and drives walk phase/rowing from rendered speed (velY decays in a stall). State packets carry seq+sess and stale/redelivered packets are dropped (probe732: one dragged the body 410→400); action seqs (swing/hurt/emote/eat) only fire forwards and no longer phantom-fire on a joiner's first packet. A malformed pos packet no longer poisons an existing remote (NaN target/body) or throws (missing pos) — dropped at the door as 155 intended. A late joiner's world-sync-request now prompts an immediate state re-send instead of waiting for the next 2s idle broadcast. Night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only (12 FPS SwiftShader); no phone/FPS/two-client claim.

## 0.0.0.729 — Survival balance timed

Hunger drain, regeneration, lava/fire/drowning/fall damage timing and eat values measured timed (probe731/731b on 728, arena at 400,408, noon and midnight, portrait and landscape, screenshots eyeballed; probe731d isolating the exhaustion charges, probe731e verification after). Clean, in game-time: lava 4 HP per 0.5s immersed plus 1 HP/s burning after exit, fire 1 HP/s, air 15s draining 1/s then drowning 2 HP/s with fast surface refill, fall 3 blocks free / 4 = 1 HP / 10 = 7 HP, fast regen ~1 HP/s at full hunger with saturation, slow regen 1 HP/4s at hunger 18 costing hunger, no regen below 18, starvation 1 HP/4s on normal, eat values/clamps/full-hunger refusal exact (steak +8 hunger/12.8 saturation). Confirmed defect fixed, shell only (index.html; js/game.js, js/ui.js untouched, nothing of Jade's to cover): sprint exhaustion was charged twice — the shell added 0.1/m per frame and js/game.js adds the same 0.1/m on its 250ms movement tick, so on a real device (sprint speed 5.61 clears game.js's sprint detection) hunger drained at double the Minecraft rate, dropping after ~20m of sprinting instead of ~40m; headless time dilation masked the game.js charge, so each was isolated (game.js alone drops hunger at 39.0m, shell sprint alone at 37.3m). The shell charge is removed; game.js remains the single movement-exhaustion source. Night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.728 — Physics movement

Walk/sprint/sneak/jump/swim/fly/ladder/boat speeds measured, collision push-out and step-up (probe730 on 727: arena at 400,408, noon and midnight, portrait and landscape, screenshots eyeballed; probe730b/c isolating the boat, probe730e verification after, ALL PASS, zero page errors, guest join). Clean, measured steady-state: walk 4.32, sprint 5.61, sneak 1.31 at crouch height 1.5, back/strafe/diagonal all 4.32 (diagonal not faster, no backwards sprint), jump apex 1.24 blocks landing grounded, head bump stops under a ceiling, slab step-up crosses at +0.5 with no jump, full block auto-jumps on touch, wall slide stops x exactly at the face (411.7) while z keeps moving, shallow and centre embeds are pushed out, sneak edge-stop holds with the usual overhang, ladder climbs 2.4, crouch holds still, slide caps at -3, wade 3.11 standing, swim 2.8, sprint-swim 5.2, idle swimmer floats at the surface, jump rises and crouch dives, fly 11, sprint-fly 21, fly up 10 and down -10.5, enclosed pool has no current drift, boat forward reaches ~6.5 and stops at the far bank, midnight speeds identical. Confirmed defects fixed, shell only (index.html; js/game.js, js/ui.js untouched, nothing of Jade's to cover): (1) boat thrust never checked for water, so a boat placed or beached on dry land drove at full water speed — 6.24/6.0 b/s across flat dirt, and one sailed out of its pool and down the terrain at 6.41; a hull actually in water (or the visual ocean) keeps 6.5/-2.6, dry land is a 1.1/-0.5 creep with fast friction scrubbing beaching speed and heavy steering (land boat now 0.88 b/s and slowing, water boat still ~6.5). (2) The bank-collision probe was always the bow, so reversing drove the stern straight through the bank behind — reversed from x407.19 through the rim wall at x403 to x402.37 on dry land; the probe now checks the leading end at hull length, and the block engages at any speed (it only engaged above 0.2 b/s, so thrust rebuilding from the blocked stop crept the hull into the bank a tick at a time). Reverse now stops with centre x405.05, speed 0, stern clear of the rim. Night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.727 — Combat / PvP feel visuals

Hit flash and knockback, crit, sweep, shield block, bow charge and death (probe729/729b/729c on 726: arena at 400,408, noon and midnight, portrait and landscape, screenshots eyeballed; probe729d verification after plus probe729e/729f midnight flash, ALL PASS, zero page errors, guest join). Clean: melee knockback impulse east/up in the same tick (vx 1.9 against the chase, vy 3.6), mob crit sound + white sparkle with the damage to match (pig 10 to -3.5), sweep clips the crowded neighbours for 1 with its whoosh and arc burst, shield raises from the offhand, blocks frontal hits with sparks and quarter knockback, does not block from behind, and an axe hit disables it for 5s before it re-raises; bow pull grows in the viewmodel while the FOV tightens (70.6 to 63.0) to full power and the full-draw arrow kills; mob corpse tips over and is removed, remote corpse falls and poofs, death screen and respawn read at midnight. Confirmed defects fixed, shell only (index.html; js/game.js, js/ui.js untouched, nothing of Jade's to cover): (1) the mob hurt flash tinted only the main material — a hurt zombie kept green arms, legs and patches and a hurt sheep its pale face and dark legs (emissive census: exactly 1 red material on both, while a hurt player flashes all 14); the whole mob flashes now, every distinct emissive material saved and restored exactly so glowing spider/enderman eyes come back glowing (verified on the spider), and the creeper fuse blink yields to the hurt flash for its 180ms instead of rewriting the same materials every frame. Census after: zombie 8 red materials, sheep 10, creeper 4, spider 8, midnight zombie 8, all restoring to 0. (2) A falling PvP crit had no crit cue on either side — the attacker got the plain hit thud and zero particles (the mob crit gets the cue and sparkle) and the victim's shell never read the crit flag riding the damage payload, so being critted felt identical to a plain hit; both sides now get the crit cue and white sparkle (attacker particles 0 to 18, victim the same, absorbed-only hits still stay gold). Night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim (PvP checked via a simulated remote player and damage broadcast, not a second live client).

## 0.0.0.726 — Mob AI behaviour visuals

Hostile chase/attack, passive flee/graze, villager wander, squid swim and spider climb (probe728/728b on 725: arena at 400,408, noon and midnight, portrait and landscape, screenshots eyeballed; probe728c verification after, ALL PASS, zero page errors, guest join). Clean: passives graze/walk and the villager wanders (never grazes) at noon, zombie chases and attacks at midnight (distance closes, health drops), spider climbs a 6-high wall and crosses to the player (climb pitch -0.82 while rising). Confirmed defects fixed, shell only (index.html; js/game.js, js/ui.js untouched, nothing of Jade's to cover): (1) flee direction came from velocity alone, so a hurt with no knockback — fall, lava, suffocation and burn ticks, scripted damage — on a stationary mob gave atan2(0,0)=0 and sheep/villagers sprinted due south whatever hurt them (dx 0, dz +9.2 with the player due west); knockback still wins, otherwise they flee away from the local player. (2) Squid rolled the land graze state underwater and, pressing tank glass, never turned (the wander turn needs grounded and dry), pinning itself to the wall for the whole walk state; squid never grazes now and turns away from walls it swims into, throttled. (3) Chase wall-steering was written into yaw in the physics branch then overwritten by the target bearing next tick before any movement used it, so a zombie chasing through a 3-high wall pressed the same spot forever; steering rides moveYaw now — it keeps facing its target while sidestepping along the wall (728c sidesteps metres along the glass). (4) Owned-mob legs animated from intended speed, so a blocked mob strode at full amplitude standing still (amp 1.0, position fixed for 12 samples; remote mobs already used measured speed); owned animation uses measured displacement now, smoothed, and an enderman blink no longer reads as a stride. (5) Mob state never synced, so the other client saw every mob idle-posed — grazing sheep head-up, aggro enderman arms down, fleeing animals calm; state rides the flock/state payloads (whitelisted on receipt) and remote graze poses head-down. Night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim (remote pose checked via a simulated owner packet, not a second live client).

## 0.0.0.725 — Chunk streaming / pop-in + governor recovery

Teleport/walk streaming, queue order, placeholder visibility and governor recovery (probe727 on 724: render distance 3, teleport 320 blocks east facing east with first-seen mesh order per chunk, 12-step eastward fly, governor ema pinned at 120/45/30/16.7ms, noon and midnight, portrait and landscape, 8 screenshots eyeballed; probe727d verification after, ALL PASS, zero page errors, guest join). Confirmed defects fixed: build-queue and dirty-mesh order were pure distance with west/north loop-order tie-breaks, so after a teleport every mirrored behind chunk meshed before the chunk in view (0/7 ahead-first pairs; the hole being stared at filled last in its ring, screenshots show void sky ahead while terrain behind was already built) — order is now distance² minus a facing bias (camera direction blended with travel velocity), the pending queue re-sorts toward the current facing about once a second while streaming, and ahead-first pairs measure 6/7 after (the seventh is the directly-behind chunk, culled invisible). The pixel-ratio governor could never recover on a 60Hz phone: its up-step needed frame ema under 14ms but a perfect 60Hz frame is 16.7ms, so a shed scale (and the crowd 0.9 cap) stuck for the session (pinned 16.7ms for 14s, scale stayed 0.6); it recovers below 22ms now with a hold band up to the >40ms shed, and shed branches clamp so they never raise the scale — the bare floor previously bounced 0.6 back to 0.8 when ema merely improved from >100ms to 45ms while still overloaded. Render-distance governor verified shedding to 3 under 45ms ema and recovering to 5 at 16.7ms (headless ema excursions can re-shed it afterwards, which is the governor working). No placeholder terrain is drawn for unbuilt chunks (removed in 560, not reintroduced) and no detail is lowered; walk/fly streaming at headless pace still accumulates ahead holes faster than the software rasteriser can mesh, queue drains cleanly once stopped. Night stays dark, no menu pause, skins untouched (js/game.js, js/ui.js untouched — world + shell only). Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.724 — Performance follow-up: special-branch meshing

Other mesher branches census per chunk type (probe726 on 723: spawn, forest, ocean, desert and hut, 9 chunks each, noon and midnight, portrait and landscape, screenshots eyeballed; probe726b synthetic exposed-vs-buried and player-build walls before, probe726c verification after, ALL PASS, zero page errors, guest join). Natural chunks carry no buried specials (0 in every census; hut chunk has 50 specials — 38 stairs/slabs, glass, door, furnace, bed, chest, torch — all exposed), and decor is surface-only and capped, so the waste is player builds: every special branch (crops/cane, stations, redstone, glass, door/fence/torch, shape stairs/slabs) emitted every sub-box face unconditionally — a buried bookshelf, lamp, furnace, chest, bed or torch cost its full exposed triangles, a bookshelf wall measured 10,240 triangles for 8×4 (46,592 three thick), a lamp wall 5,456, a furnace row against a wall on a floor 684. Fixed, world only (js/world.js; no Jade files touched — js/game.js, js/ui.js untouched), culled exactly like generic faces: a sub-box face on the cell boundary facing an opaque neighbour is skipped, a sub-box entirely in that boundary slab (book spines, furnace mouth, glass streaks) is skipped whole, and a fully buried special emits nothing. Inset faces still emit (the gap slot beside a chest stays visible) and exposed detail is unchanged — every synthetic exposed count identical before/after, buried counts all zero; bookshelf wall 1,856 (2,448 three thick), lamp wall 3,456, furnace row 76, glass wall unchanged (glass neighbours are not opaque, the frame grid stays). Fluids: 8,904 of 11,208 ocean water cells and ~all underground lava cells in the census are enclosed (every neighbour wet or opaque) yet still paid flow-vector, corner-height and light computation per remesh before emitting zero faces; enclosed cells now skip that work (waterfall seal quads still emit), ocean fluid triangles identical before/after (4,216). Night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.723 — Performance profile

Draw calls, triangles and chunks profiled headless at spawn, forest, ocean and the hut (inside and out), governor behaviour, meshing spikes and edit remeshes, noon and midnight, portrait and landscape (probe725 on 722 plus census probes; verification probe after, ALL PASS, zero page errors, guest join). Confirmed defect fixed, world only (js/world.js; no Jade files touched — js/game.js, js/ui.js untouched): every ore block emitted its stone body plus 60 mineral-fleck boxes — 732 triangles — even fully buried underground, and mossy/cracked stone bricks emitted 372 the same way. The spawn chunk carried 79,366 triangles against 2,722 actually exposed (~88% below y14), a neighbour 96,340, so eight loaded chunks rendered ~550k triangles and remeshing them starved chunk streaming (chunksLoaded stuck at 8, build queue frozen, while grass-spread edits kept chunks dirty). Ore and brick meshing now culls exactly like generic block faces: an exposed face keeps every fleck, a buried block emits nothing — no detail lowered. Spawn chunk is 5,286 triangles, the neighbour 2,792; at render distance 5 the profiled scenes load 71–97 chunks with 145k–179k rendered triangles and 77–273 draw calls headless (software raster, so frame times are a proxy only). Chunk-data builds could also starve indefinitely behind remesh slices that overshoot the frame budget (build queue stuck at 28 for 75s at forest/hut); after eight starved frames one build slice now runs regardless, mesh slices are per y-row and per decor row, and the glow/colTop setup slice is split. Governor verified shedding to render distance 3 and 0.6 pixel-ratio scale under sustained headless load and capping distance at night; recovery needs real headroom the software rasteriser cannot give, so it is code-inspected, not claimed. Night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.722 — Settings/accessibility visuals

Shell Settings and the pause/settings panel, every row, slider and toggle, fancy leaves, reduced-motion and forced-colours emulation, menu and in-game, noon and midnight, portrait and landscape (probe724 on 721, 20 screenshots eyeballed; probe724b verification after, 20 more, ALL PASS, zero page errors, guest join). Confirmed defects fixed, shell only (index.html; no Jade files touched — js/game.js, js/ui.js untouched): the pause Camera buttons (First / Third back / Third front) were identical green whichever mode was live — aria-pressed existed and forced-colours outlined it, but normal colours showed nothing, and the pressed sync rode a 120ms poll that lagged seconds under load so a fresh panel often had no pressed state at all; unpressed choices are grey now, the live one stays green with a white inset ring (no background fade, so the mark is instant), and the shell syncs pressed state the moment the panel lands or a choice is tapped. Fullscreen pressed gets the same green tell in both settings surfaces. Worst-case shell Settings (Reset pack shown plus the settings toast up) scrolled in short landscape (395px of content in a 368px panel, pack status off-view) and clipped the pack status in portrait; the transient toast replaces the pack-status line while it shows instead of stacking past the fold, the portrait status spans the full width, and portrait slider rows/gaps compact so Reset-pack-only fits both orientations too. Clean: all shell rows/sliders/toggles at extremes with labels and aria-valuetext, fancy toggle persisting with its toast, focus outlines on close/select/colour/checkbox/sliders, reduced-motion making panel animation/transitions instant with the panel centred, forced-colours keeping borders, checkbox/slider state and Highlight focus/selected outlines readable in both panels, pause sliders/mute, night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.721 — Audio cue audit

Every defined cue played once headless with a wrapped VoxAudio.play log (81/81, aliases blockBreak/blockPlace/pop/bowDraw/shieldBlock resolve, unknown names refused, double-click throttled, vol 0 silent), playAt pan/attenuation/beyond-range, burning planks beside the player, TNT primed 28 blocks away through to explosion, redstone door/gate/piston staged 30-36 blocks away, a sheep summoned 40 blocks away, a zombie groaning at 18 blocks, gamemode/give own-action cues, noon and midnight, portrait and landscape (probe723 on 720; probe723b verification after, ALL PASS, zero page errors, guest join). Confirmed defects fixed, shell only (index.html; no Jade files touched — js/game.js, js/ui.js untouched, js/audio.js unchanged): burning blocks were silent — the crackle called voxAudio.playAt, a method the audio module does not have, so optional chaining swallowed it; it plays through the shell playAt now (attenuated, throttled, ~0.71 vol at 3 blocks in the log). The lit-TNT fuse hiss was full volume anywhere inside 32 blocks (vol 1 at 28); it attenuates over 32 now (0.02 at 28, explosion already attenuated at 0.34). Redstone door, gate and piston (extend/retract, plus the blocked-piston clunk) were full volume at any distance — a door 30 blocks away sounded beside you; they attenuate over 20 blocks and are silent at the staged distances. A mob summoned at explicit far coordinates voiced at full volume; summon, night-spawn, hostile ambient/leap/attack, remote door swing, remote arrow-hit and mob-naming voices now attenuate by distance the same way (own-arrow hit confirmation and close interaction cues stay full). Clean: all 81 cues exist and play, no missing/double own-action cues in the spot checks (gamemode one click, give one pickup), explosion/thunder/creeper-fuse/mob-damage attenuation already correct, night stays dark, no menu pause, skins untouched. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only (log-based; no audible-output, phone, FPS or two-client claim).

## 0.0.0.720 — Touch-controls visuals

Joystick/buttons layout, sprint/crouch/fly states, hotbar touch, portrait and landscape, safe areas, noon and midnight (probe722 on 719, 29 screenshots eyeballed; probe722b/c/d verification after, 29 each; ALL PASS, zero page errors, guest join). Confirmed defects fixed, shell only (index.html; no Jade files touched — js/game.js, js/ui.js untouched): in portrait Jump/Crouch sat over the hunger row (9px, drumsticks hidden behind the grey buttons) and the joystick base crossed the hearts row — the portrait cluster and joystick now clear the vitals row (overlap list empty both orientations). Creative Pick overlapped Crouch (7x5 landscape, worse in portrait); it sits a full button clear of Crouch now, on the crouch row in portrait. A Sprint/Crouch press held over 600ms toggled on at press and straight back off at release, because the click-dedupe window ran from pointerdown — it runs from release now, and an 800ms long press stays latched (mid-hold and released both active/green/aria-pressed). Idle fade dimmed a latched Sprint/Crouch to the same 0.35 as inactive buttons and a dragging joystick to 0.22, so a latched toggle read as off; active/dynamic controls stay readable (0.9/0.95) while inactive ones still fade. The dynamic joystick spawned half off-screen for a thumb near the left/bottom edge, with the stick itself outside the viewport; the base is clamped on-screen now (movement origin stays at the real touch). Flying had no touch tell (body.flying existed but no CSS used it): Jump/Crouch carry a cyan outline while flying. The portrait joystick's left was a hardcoded 12px ignoring the safe-area inset; it honours it now (simulated 47px insets, overlap list empty both orientations). Clean: hotbar taps first/middle/last both orientations, joystick drag extremes and release, sprint/crouch toggle off, creative Pick centre-hit, night stays dark, no menu pause, skins untouched. Known and left: hotbar slots are 28px landscape / 35px portrait (Minecraft-like, taps verified; enlarging would break the centred layout), and double-tap-Jump flight could not be timed inside the 650ms window through the headless CDP tap path, so the fly outline is verified by the existing body.flying toggle plus CSS, not a flown screenshot. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.719 — Potion/effect visuals

Potion bottles held (main hand, offhand, third person) and in hotbar/inventory for every kind, same-id slot/offhand swaps, glass bottle, milk/water buckets, brewing stand held/placed/panel, effect chips, drink swirls, and poison + absorption + regeneration + speed hearts, noon and midnight, portrait and landscape (probe721 on 718, 32 screenshots eyeballed; probe721b/721c verification after, 33 + 33 more; ALL PASS, zero page errors, guest join, no guest player_state). Confirmed defects fixed: switching between two potion slots kept the first kind's colour in hand (healing pink stayed after selecting poison, then speed — the held-model key was id + enchantment only), the same in the offhand, third-person local potions were never tinted (shared magenta), and remote players carried no kind at all; every held model now keys on potion type, third person tints, and the kind rides the state broadcast as a validated additive field (older clients ignore it; two-client rendering not separately verified). Held liquid washed pale through the glass (healing red read pink at noon and midnight) — thinner glass, solid liquid, lower emissive. Bottle icons were squat triangles with a two-row liquid stripe and an invisible cork, and the brewing-stand icon a tiny purple crown; bottles are taller with a brown cork and a filled body, the stand icon shows three coloured bottles. The held brewing stand was two flat magenta/blue rectangles on a disc while the placed stand has a cobble base, orange rod and three corked bottles — the shared held/offhand/drop model matches the placed one now. The poison hue filter greened the whole hearts row, turning gold absorption hearts bright green; it filters the health row only now (one covered touch to Jade's js/game.js wrapping the heart rows, announced in Ember; js/ui.js untouched). Drink swirls were huge pale orbs with dark slashes crossing the camera; tinted particles are clean soft motes now and the drink/milk bursts are smaller. Clean: milk bucket white top in hand and icon, water bucket, placed brewing stand noon/midnight, brew panel options/tabs both orientations, effect chips with level + remaining time, night stays dark, no menu pause, skins untouched. There is no wither effect in the game (only a wither damage type), so no wither hearts were claimed or added. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.718 — Map/compass/clock visuals

Filled-map panel, compass/clock/recovery held (viewmodel + HUD dial) and in hotbar/inventory, empty map, map+compass and map+clock pairings, zoomed (512×512) and off-map maps, and the locator bar with six fake remotes (ahead-left/ahead/ahead-right/behind/left/right) plus their partner markers on the map, noon and midnight, portrait and landscape (probe720 on 717, 34 screenshots eyeballed; probe720b verification after, 34 more, plus probe720c off-map/compass/icons, 8 more; ALL PASS, zero page errors, guest join, no guest player_state). Confirmed defects fixed, shell only (index.html; no Jade files touched — js/game.js, js/ui.js untouched): the compass/clock/recovery icons were solid wide ovals with a tiny needle squiggle and no dark face, nothing like the held/HUD dial — the dial icon is now a round dark-faced disc with a full diagonal needle (red/silver compass, gold clock, teal/blue recovery, matching the held models); filled vs empty map icons were both parchment rectangles told apart by specks — filled now shows green land, blue water and a red marker, empty shows blank fold lines. Dial labels wrapped to two lines ("spawn / 68m", "no death / yet") in their 92px container, so the face jumped 17px up versus the one-line clock label, and the portrait off-map map label wrapped too; containers are widened (face/canvas centred on the same anchor), the off-map label drops the centre coordinates (still in the aria-label), and every label is one line at a stable height in both orientations. The recovery HUD needle's south half was compass grey; it is the viewmodel/icon blue now. The held map gained a small north tick at top centre (north was up with nothing saying so). Clean: compass needle agreeing HUD/viewmodel facing north and east, clock needle up at noon and down at midnight with day/night labels, recovery spinning with no death yet, map terrain/height shading/ocean, player arrow north- and east-facing, partner markers in true relative positions, locator dots (behind faint at the edge), zoom/off-map clamping, empty map showing no panel, night stays dark, no menu pause, skins untouched. Known and left: the dial/map panel still sits over the translucent right-hand touch buttons (pointer-events none, glyphs partly visible) — moving the anchor would cover the held item/centre instead. Guest world edits persist/share via world_blocks, guest player data unsaved. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.717 — Village/structure interiors

Hut exterior and interior (back wall, door reverse, torch profile, ceiling, floor/bed), ruin exterior/interior/top, well front/close/top and a summoned farmer's trade pose and panel, noon and midnight, portrait and landscape (probe719 on 716, 50 screenshots eyeballed; probe719b/719c verification after, 46 more). Confirmed defects fixed, js/world.js only — no Jade files touched (no js/game.js, no js/ui.js), index.html version strings only: the hut torch sits a block over the floor against the back wall in every hut, but rendered as a floor stick floating in mid-air with a gap to the wall in profile — a torch with no solid block below but a solid neighbour now meshes as a wall sconce (iron bracket plate, stepped diagonal stick, flame out in the room), while floor torches are unchanged (lab-checked on all four wall directions plus floor). The hut ceiling beam was log blocks, so its underside was a row of giant log end-rings; the beam is planks now and reads by its step below the ceiling. Well water read as pale tiled ice: the light cobble bottom showed through the surface and the hanging glow block washed it white, so the well bottom under the water is dark stone and baked glow on fluid is toned down; shore foam from a bank touching only diagonally (the well centre cell, ring at every diagonal) is now weak instead of full-strength, so small-pool centres stay blue with foam at the edge. Clean: hut bed/furnace/chest/crafting/windows/door, interior warm at midnight and brighter at noon, ruin glow heart/chest/rubble noon and midnight, well posts/roof/glow, villager crossed-arm trade pose facing the player with panel open/close, guest join, no guest player_state, zero page errors. The blue slab in the first hut-interior verification shots was headless chunk-streaming backlog (west chunk unmeshed), not a structure defect. Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.716 — Cave/underground visuals

Cave mouth, deep cave, ore veins in situ, underground lava lake, aquifer and torch-lit tunnel at noon and midnight, portrait and landscape (probe718 on 715, 48 screenshots eyeballed; probe718b confirmation, probe718c/718d verification after). Confirmed defects fixed: underground water ignored occlusion — the fluid shaders graded only by global daylight, so a sealed-tunnel pool was noon-bright saturated blue inside a near-black cave (the natural aquifer scene turned out to sit at the bottom of an open shaft, where bright water is correct; roofed fluid vertices now bake sky exposure 0.05), and torches/lava lit the walls but never the water surface; fluids now bake per-vertex sky exposure (steeper than terrain's curve, since the shader is unlit) plus baked torch/lava glow, and fluid fog no longer washes toward noon sky colour underground, while open-sky water is unchanged. Cave mouths could be buried under tree canopy — 686 only suppressed the trunk in the mouth column, so 28 of 262 mouths in a 440×440 scan had leaves directly overhead and the probed mouth approach/shaft were a solid wall of leaves; trunks now clear within canopy radius of a mouth (rescan: 0 leaves overhead, 0 trunks within 2, mouth count unchanged). Clean: roofed deep coal vein, ore wall (coal/iron/gold/lapis/redstone/emerald/diamond/bedrock/gravel/dirt/cobble) dark and torch-lit, underground lava lake noon/midnight, torch tunnel, guest join, no guest player_state, zero page errors. The sky-blue slab seen in the first lab shots was headless chunk-streaming backlog after a far teleport (11 loaded / 26 queued), not a cave defect. Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.715 — Death/respawn/sleep visuals

Death screen, corpse, respawn, bed sleep/wake and spawn protection at noon and midnight, portrait and landscape (probe717 on 714, 42 screenshots eyeballed; probe717b verification after). Confirmed defects fixed: spawn protection was completely invisible — 6s of respawn invulnerability (8s on join) with no HUD tell, no body effect and no text anywhere, so hits landing in that window read as randomly doing nothing; there is now a "🛡️ Spawn protection · Ns" countdown pill above the action bar plus gentle blue motes around the player (reduced-motion skips the motes, attacking still cancels the protection and the pill follows). The sleep overlay's fade transition never ran — display toggled none/flex in the same frame, so getting into and out of bed was an instant cut; it now fades in and out over .6s, and Leave bed cannot be tapped mid-fade-out. Dropped items all spun and bobbed in lockstep, so a row of drops vanished edge-on together; each drop now has its own spin/bob phase. One covered touch to Jade's js/game.js (announced in Ember): the death screen said "1 deaths" — kill/death counts now pluralise. Clean: bed model close/side/top at noon and midnight, daytime respawn-set line, low-health hearts, death screens in both orientations, respawn at the bed, missing-bed message with world-spawn fallback, solo night-skip dawn wake and Leave bed, guest join, no guest player_state, zero page errors. Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.714 — Armour and enchantment glint visuals

Armour tiers (leather, iron, gold, diamond, and a mixed set) on the paper-doll and in third person front and back, plain versus enchanted sword and armour, enchanted book and shield, anvil/grindstone/enchanting-table world models and anvil/grindstone panels, noon and midnight, portrait and landscape (probe716 on 713, 56 screenshots eyeballed; probe716b verification after, 34 screenshots). Confirmed defect fixed, shell only (index.html; no Jade files touched): enchanted gear had no glint anywhere — an enchanted diamond sword, full Protection armour, an enchanted book and an enchanted shield were pixel-identical to plain in the hotbar, pack, armour and offhand slots, on the paper-doll, in first and third person, and as ground drops, so the only tell was tooltip text. Enchanted items now carry an animated violet sheen in every slot (reduced-motion gets a static sheen), on the doll's armour overlays, and as a pulsing violet shell on worn armour, the held and offhand models in both cameras, and dropped enchanted gear; swapping back to a plain piece of the same id removes it. Remote players' enchanted armour and held/offhand gear glint too, via additive enchantment booleans in the state broadcast (older clients simply ignore them; two-client rendering not separately verified). Clean: every tier reads by colour on doll and body, mixed tiers keep per-slot colours, anvil and grindstone models and panels read clearly at noon and midnight, guest join, no guest player_state, zero page errors. Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.713 — Boat, fishing, lead and riding visuals

Boat on water and land, rowing and turning, fishing cast/float/bite/catch and cast-onto-land, lead rope on sheep and pig, saddled-pig riding, noon and midnight, portrait and landscape (probe715 + probe715b on 712, probe715c verification after; screenshots eyeballed). Confirmed defects fixed, shell only (index.html; no Jade files touched): the rider's body faced the look direction, not the vehicle — a pig drove one way while its rider faced the opposite way and a turned boat rotated under a north-facing rider; the pig also outran its rider by about two blocks while driving, because the pig moves after the seat and model are placed each frame, so the rider floated in the air behind the saddle at low frame rates. Rowing arms hung at the ribs and the oars had no inboard handle to hold. The fishing line was a near-invisible 1px thread anchored at screen centre, a bobber cast onto land rested half-buried, the lead rope clipped into the mob's centre and the holder's torso, and a boat parked on dry land rocked on invisible waves. Now the rider body aligns with the boat heading or pig yaw (camera and look stay free, and the broadcast facing carries it to remote riders), the rider is re-seated on the pig's final position every frame, rowing and sitting arms reach out to oar handles that now extend inboard, the fishing line is a visible hand-anchored cylinder locally and for remote fishers, the land bobber rests on the ground, the lead rope attaches at the mob's neck and the holder's hand, and a beached boat settles level (a parked boat whose water is drained also settles to the floor — audit-fixed with the same branch, not separately probed). Clean: boat floats and rows with asymmetric oars in a turn, catch message and loot arc, lead follow, saddled pig, guest join, no guest player_state, zero page errors; minecarts and rails are honestly absent (/give and /summon refuse with usage, nothing claimed). Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.712 — High-build bounds (build height 0-95)

The world grew to WORLD_HEIGHT 96 long ago, but command bounds still capped building at the old 48: probe714 on 711 refused /setblock, /fill, /clone and /place feature oak at every y from 48 to 95 with "build height 0-47", the shell /summon guard refused sheep above 47, /data get block and /execute if block could not see high blocks, a chat-typed mode /fill (hollow/outline/keep/destroy/replace-filter) silently clipped at y47, and unsupported sand above 48 never fell. Fixed minimally: js/game.js blockInBounds now y<96 (covered Jade file — announced in Ember), /place oak top check y+5<96, and all refusal messages say build height 0-95; index.html summon guard y<96, chat fill-mode clip y<=95, falling-block stack/surface/landing searches to 95/96, redstone scan cap 95, and saved villager/named-mob restore accepts y<96 (was >64 refused). Out-of-range still refuses honestly: setblock/fill/clone/place/summon at y96 or y-1 (clone destination top 97, oak at y91 whose crown would reach 96) all refuse with 0-95 and place nothing. Verified headless (probe714, 23 checks ALL PASS, zero page errors, guest join, no guest player_state): setblock y61/y95, fill y61-66 and y94-95, clone high-to-high, oak at y61 and y90 (crown exactly 95), summon sheep y64 landing on the y60 platform, data/execute reading a y95 glowstone, chat hollow fill y70-72, high sand falling and restacking on the platform; screenshots noon+midnight, 390x844 + 844x390, night stays dark. Redstone-scan and mob-restore bounds were audit-fixed with the same stale cap but not separately probed. Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.711 — Sapling, cane and stripped-log visuals

Sapling/cane/tree closeups on a clean raised stage (the 710 lab was overhung by natural trees), plus leaf decay, log/stripped-log/planks columns and tops, and the oak wood-variant row (planks, fence, gate, door, trapdoor, stairs, slab, crafting table, bookshelf); noon and midnight, portrait and landscape (probe713/713b staging, probe713d clean stage 36 screenshots eyeballed, probe713e verification after). Confirmed defects fixed, world only: an oak sapling and sugar cane were the same neon-green crossed fin, told apart only by height — the sapling had no trunk or canopy and the cane had no segment joints — and a stripped oak log was indistinguishable from an ordinary log, same dark bark grain at noon and midnight. The sapling is now a brown trunk cross under a wider leaf canopy cross with a smaller top cross, cane is two narrower stalks in three jointed segments, pale yellow-green with a darker joint at each segment base, and stripped-log sides bleach to pale bare wood warmed toward plank tan; tints are toned so night stays dark. Clean: cane stacks of one to three read in order, full oak and canopy underside, leaf decay (48 unsupported leaves fell after the trunk was removed, the one player-placed leaf persisted), wood-variant row, guest join, no guest player_state, zero page errors. Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.710 — Farm and nature visuals

Farm/nature closeups — wheat/carrot/potato at young, growing and mature stages plus dense mature wheat and carrot fields, farmland beside a water channel against farmland far from water (hydration state verified in the world before shooting), saplings, sugar-cane stacks of one to three, a grown oak and a lone leaf cluster, natural meadow tufts and flowers, and summoned sheep, cow, pig and chicken over a grazing sequence; noon and midnight, portrait and landscape (probe712, 50 screenshots eyeballed; probe712b, 24 after). Confirmed defects fixed, world only: a mature carrot field was indistinguishable from wheat — same warm tile, the whole stalk orange — and mature wheat was a row of identical pale-cream fins by day that glowed orange at midnight, while young crops were neon lime. Crops now carry a base-to-top vertex gradient (carrot tops stay green with orange only at the base, wheat heads golden over straw, potato yellows at the tips), narrower stalks with per-stalk height jitter, and toned-down tints so night stays dark. Wet and dry farmland were pixel-identical dark brown, so a hydrated field could not be told from a thirsty one; the mesher now applies the same hydration rule as growth (water within four blocks, same level or one above, cached per cell) — wet farmland stays dark and moist, dry farmland is pale and dusty. Clean: stage heights read in order for all three crops, animals graze and idle with heads moving through the sequence, meadow tufts/flowers, guest join, no guest player_state, zero page errors. Sapling and cane closeups were partly obscured by natural trees overhanging the lab, so no change was made to either on this evidence; there are no bees in the game to check. Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched. Headless proxy only; no phone/FPS/two-client claim.

## 0.0.0.709 — Redstone mechanisms read at noon and midnight

Redstone/mechanism closeups — dust dot/straight/corner/T/cross/stub, a powered 18-cell gradient decaying 15 to 0, step-up/step-down wire into a lamp, lever off/on, button, pressure plates, lamp lit/unlit from the side and above, repeater circuits and all four facings powered and unpowered, dust against repeater sides, pistons and sticky pistons extended (pushing stone/planks) and retracted in several facings, powered door/trapdoor/fence gate, TNT block and a primed-TNT fuse sequence; noon and midnight, portrait and landscape (probe711, 84 screenshots eyeballed, every circuit state verified in the world before shooting). Powered wire at midnight was dark maroon, barely brighter than unpowered, and the noon gradient saturated uniform; straight runs beaded at every cell centre and a stub stopped mid-cell; step wire left a bare vertical gap on the block face. A lit lamp was a black square from above (the full-slab top rim covered the pane), its panes stayed dark at midnight while it lit the floor, and the unlit lamp was nearly as amber as the lit one at noon. An unpowered repeater's stone slab vanished into a stone floor, leaving only torch dots. An extended piston's shortened body left a black void under the arm with the iron band floating as a detached collar. Primed TNT's flash phase was a plain white pillar, body and band the same white, with no emissive on the red phase. And /fill and /setblock refused redstone dust as "an item, not a placeable block" though it is the placeable wire block. Now: wire colour runs deep-red to bright orange-red with level and glows through the night, straight/single wire is one uniform line, climbing wire paints the block face; lamp rims are frame bars with the top pane showing, lit panes self-bright and unlit dull brown; repeater gets a dark base with a pale inset panel and glowing torches/arrow when powered; the piston body stays a full cube with the arm in the head cell; primed TNT inverts its band red on the flash phase, sparks its cap and glows on the red phase; dust places by /fill and /setblock again. Clean: lever/button/plate states, door/trapdoor/gate opening on power, repeater direction in all facings, guest join, no guest player_state, zero page errors. Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched.

## 0.0.0.708 — Water and lava surfaces flow the way they run

Water/lava surface closeups — natural shore waterline, lab shore steps, waterfall lip/face/base, lava pool and falling lava, bucket pours (water and lava, real held-bucket place), water meeting a lava source (obsidian) and flowing lava (stone), glass tank side, and the surface from below in the tank and the natural ocean; noon and midnight, portrait and landscape (probe710 + 710b + 710c, screenshots eyeballed). The fluid pattern drifted fixed north-west on every cell, so an east-flowing stream and east-flowing lava visibly ran backwards; waterfall and lava-fall faces carried the same blob caustics as a still pool; shores and fall feet were a hard plastic edge with no foam; lava met stone with no cooled rim; and the surface from below was the same dark blue as from above, so at noon there was no bright Snell window and at midnight the surface simply vanished. World-side only: the fluid mesher now emits a per-vertex flow vector (level gradient, falling flag, shore-corner factor), both shaders scroll downstream along the real flow direction with a crossfaded flowmap cycle (still water keeps its gentle drift), falling faces get vertical streaks racing down (lava slower), water shores and splash rings get hour-graded foam lace, lava gets a dark crust rim against stone/obsidian, and the surface backface brightens toward the sky by day while staying a dark lid at midnight. Clean: shore waterline and wet sand, waterfall lip/base seams, lava pool glow and crust, bucket pour spread and levels, obsidian/stone formation, guest join, no guest player_state, zero page errors. Guest world edits persist/share via world_blocks, guest player data unsaved; night stays dark, no menu pause, skins untouched.

## 0.0.0.707 — Weather/time transitions

Dawn/dusk/noon/midnight frame sequences, rain/thunder start/stop, lightning, wet ground, shelter and underwater rain, portrait and landscape (probe709, 64 shots eyeballed). Confirmed defects fixed, shell+world only: the sun and moon hard-popped mid-transition — opacity stayed 1 while visibility flipped in one frame when overcast grey crossed 0.3, on both rain start and stop; they now fade through the grey. Fireflies/pollen kept full opacity (0.65) through midnight thunder and their colour hard-switched at day 0.55; they fade out in rain and lerp with the hour. Rain streaks were one fixed pale blue (0xaac8e8) glowing at midnight and dusk; they now take the hour's light. Night rain raised fog-near (clear 18 to rain 30, a hard wall at far 39); wet fog-near can no longer exceed the clear value. Ground had no wet state — pixels after rain stopped matched clear exactly; terrain now soaks darker over ~10s of rain and dries over ~30s after. Lightning flash and bolt decayed by full frame dt (capped 0.25), so below ~5fps the flash was gone in one frame; decay steps are capped so both survive several frames. Also the index version strings were still 0.0.0.705 while version.json said 0.0.0.706, which would auto-update reload-loop live players; all version strings now read 0.0.0.707. Clean: dawn/dusk grade and sun/moon/stars sequencing, shelter (no rain under roof, rain visible through the opening, sheltered=true), underwater rain hidden, guest join, no guest player_state, no page errors. Headless proxy only; no phone/FPS/two-client claim. Guest world edits persist/share via world_blocks; guest player data unsaved.

## 0.0.0.706 — Terrain aerial + horizon

Terrain from the air and at the horizon — spawn aerial/horizon/top-down, ocean shore and sea horizon, the h73 snow peak and a snow slope, forest, desert and wetland aerials and horizons, hut/ruin/well from distance and far, and the fog horizon edge high and low, noon/dusk/midnight, portrait and landscape (probe708, 86 shots eyeballed, census first: peak 366,-54 h73, desert -12,-180, wetland -39,-9, hut 33,-18, ruin -241,119, well 185,-25; probe708b/c/d after). Confirmed defects fixed, shell+world only: fog never matched the sky — the shell's sky-matched fog copy ran only when the sky colour bucket changed and world.js overwrote scene.fog every frame with bright linear SKY values, so the fogged chunk disc silhouetted as a peach slab at dusk (disc pixel 219,183,166 against sky 91,65,61) and a glowing periwinkle disc at midnight (101,118,162 against 2,5,12), brighter than the night sky. The shell now copies the dome horizon into fog every frame, encoded back to linear because the dome shader outputs its uniform raw while fogged terrain is tone-mapped/sRGB-encoded (a straight copy still left the disc a gamma step bright); world.js SKY values are display-matched horizon colours and the fluid shader gets the displayed fog colour, so distant water fogs with terrain. Fog also started at 42% of the view radius (37 blocks at render distance 5), washing out a hut at 52 blocks and the peak at 75 at noon; it starts at 60% now, far still at the chunk edge. And with fog matching the sky, dusk/midnight aerial ground vanished entirely (night fog far 48 vs a 55-block slant from fly height), so fog far has an altitude floor — altitude above ground + 34, capped at the chunk edge; ground-level horizon and night shrink unchanged, rain/crowd/underwater still pull in past it. After: dusk disc 85,62,56 against sky 91,65,61, midnight disc 3,6,12 against 2,5,12, terrain hazes into the horizon with no slab edge and the ground below stays dimly readable at night. Clean: structures grounded (hut/ruin/well aprons and roofs read from distance), desert/wetland/snow surfaces, shore and sea horizon, spawn clearing and path, guest join, no guest player_state. Headless render distance shed to 3 under SwiftShader, so fog distances in shots are shorter than a phone's 5; straight chunk edges and a floating canopy in far shots were chunks still streaming (queue non-zero at capture), not settled terrain. Shell+world only, no Jade files touched; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.705 — Chat/command UI visuals worst-case

Chat and command UI at worst case — 15 online with 24-character names, list-objective scores and 9999ms pings; 180-character unbroken chat, long spaced chat and a 512-character whisper in the closed toast and the open log; autocomplete root, scoreboard/tell/title argument lists, a 160-character unknown command and a near-512 draft; long title, subtitle and actionbar; five kill-feed emotes over the expanded online panel; player list and pause menu, portrait and landscape (probe707, 30 shots eyeballed; probe707b/c after). Confirmed defects fixed: title, subtitle and actionbar shared one element, so each new kind erased the last — the normal title-then-subtitle sequence showed only the subtitle, and an actionbar wiped both, with its two-line form also sitting under the shell action bar's top edge in portrait. Each kind now owns a line inside the title stack (title over subtitle, actionbar low and clear of the shell slab) with its own fade timer; clear/reset still clear all three and each line cues on its own appearance. The player-list rows overflowed sideways in both orientations — an unbroken 24-W name plus score and ping clipped at the panel edge in portrait and spilled over the neighbouring column in landscape's two-column grid; row spans may shrink and wrap now. Clean: chat toast and open log with long lines and whisper (unread badge, newest readable, form/send/close on top), autocomplete lists and usage/no-match rows, kill feed over the online panel, online panel expanded, pause menu controls, guest join, no guest player_state. Shell plus covered js/game.js (title lines; Jade's file, announced in Ember); js/ui.js untouched. Guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.704 — Crafting/inventory/station panels worst-case

Crafting, inventory and station panels at worst case — full 36-stack pack with 40-character custom names, enchanted/damaged gear, 12 named enchanted books, named map and potion, counts at 64; crafting tab with 269 recipes, longest grid labels (piston, repeater, enchanting table), craftable-only, search, smelt rows beside a furnace; full chest, enchanting offers, anvil repair/combine/rename, grindstone strip/combine, brewing with 8 options, cartography clone, master trades for librarian/cleric/farmer/fletcher/butcher/toolsmith, portrait and landscape (probe706 + 706b, 72 shots eyeballed; probe706c/d after). Confirmed defect fixed, shell only: in portrait the Crafting tab panel scrolled 35px and Close (E) was cut at the viewport bottom with only its top sliver showing — the recipe-list cap no longer covered the two-line craftable row plus armour row. The cap now leaves room for hotbar and Close at phone heights. Clean: items tab and tooltip with long names, craft grid patterns and labels, smelt rows, full chest side-by-side in landscape, enchant/anvil/grind/brew/cartography/trade cards with long names (no scroll, no clipped controls either orientation), guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.703 — Menu/panorama + join flow visuals

Menu/panorama and join-flow visuals — loading screen, main menu over the panorama, long username/email and long status text, settings panel (top, toast, bottom), skin picker grid (top, scrolled to bottom, custom tab, longest label picked), account panel open/collapsed and signed-in, help from the menu and in game (top and bottom), update banner in menu and in game, guest joining and joined, portrait and landscape (probe705 + 705b, 43 shots eyeballed; probe705c after). Confirmed defects fixed, shell only: the update banner's real countdown text wraps to two lines and sat over Play solo — almost the whole button in portrait, its top strip plus the account panel's username field in landscape; the Skin button, the skin picker's only entry, was clipped by the account panel's bottom edge in both orientations (21px portrait, 34px landscape) with the panel scrolling and no hint; the skin catalogue's close button overhung the Custom tab's top-right corner in landscape; and the password placeholder read "At least 6 charac" under the Show button in landscape. Now the banner sits in the panorama gap under Settings, centred on the menu column and clear of Play, Guest, Settings, the account panel and the status line (in game it is unchanged — top centre over the world was clean), the account panel compacts just enough for the whole Skin button to fit with room to spare, the catalogue head reserves the close button's height, and the placeholder fits. Clean: loading card and progress, panorama and splash, settings rows and pack status, skin grid labels and selection ring (25 skins), custom tab, help card, signed-in collapsed account, crosshair absent from the menu, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.702 — HUD in-world states

HUD in-world states — hearts, hunger, armour, air and XP at full, half, low and empty, absorption gold hearts, all nine effect chips, three bossbars (full, notched 37%, empty, long name), locator dots and nameplates at 4/12/28m plus left/right/behind, crosshair target and crack stages, hotbar selection first/middle/last with counts and a worn sword, noon and midnight, portrait and landscape (probe704 + 704b/c/d, 41 shots eyeballed). Confirmed defects fixed: mining with a sword, bow, shield or fishing rod held threw every frame and crack stages never advanced — a comment in the tool table had swallowed those four entries, so the mining-speed lookup crashed (the glitch banner counted into the hundreds); a half heart was the broken-heart emoji and read as a full heart at HUD size, half hunger likewise, and the half armour shield was a thin sliver; spent air bubbles were full-size white discs brighter than the remaining bubbles, so a nearly-drowned row read as full; and effect chips named the effect only, so Speed II with over a minute left and Speed I about to expire read identically. Now the tool table is whole (with a guard), half heart/hunger/armour render as a true clipped left half over the empty slot, spent bubbles shrink and dim, and chips carry level and remaining time (Speed II · 1:28). Clean: full/low/empty vitals rows, XP fill fractions and level number, bossbar colours/notches/ellipsis, locator direction dots and spoken distances, nameplates at distance, hotbar selection ring and counts, night stays dark, guest join, no guest player_state. Shell plus covered js/game.js (half-icon rendering and the effect-detail feed for the chips; Jade's file, announced in Ember); guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.701 — Third-person player animation poses

Third-person player animation poses — idle, walk, run, sneak, jump, fall, fly (fast and hover), swim, eat, bow draw (weak and full), shield block (offhand and main hand), sleep and death, as a remote-player row and single-pose front/profile closeups plus local third-person front/back, noon and midnight, portrait and landscape, with walk and death frame sequences and numeric limb-range sampling (probe703 + probe703b, 51 shots eyeballed). Confirmed defects fixed, shell only: a blocking shield was a flat tray at waist height beside the body covering nothing (the board is built vertical for a hanging arm, so the raised arm tilted it, and the arm's sideways sign pushed it outward); fly, jump and fall crossed both arms over the belly/chest (the sideways arm sign was inverted — positive on the left arm swings the hand toward centre), and jump arms barely reached chest height; eating held the food at waist height well in front of the face; swimming was a steep diagonal with the head under the surface and the body projected far ahead of the hitbox; and the death-fall corpse sank into the floor before the poof. Now the shield counter-rotates back to vertical and crosses in front of the torso, air/fly/swim arms spread wide (jump arms sweep up, fall flails), the eating arm raises further and the food slides up the arm to bob at mouth height, the swimmer lies prone with back and head at the waterline centred over the hitbox, and the corpse tips onto the floor surface. Clean: walk/run stride phase (arms opposite legs, sprint lean), sneak lean with counter-rotated legs, bow arm straight with draw arm to the cheek and body bladed at weak and full draw, sleep lie, idle breathing/head wander, local third-person front/back, night stays dark, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.700 — Dropped-item + block-entity closeups

Dropped-item and block-entity closeups — drops on the ground (sword/pickaxe/axe, apple/bread/steak, grass/planks/sand, feather, raw and cooked chicken, egg) and floating in a water trough, 1/9/64 stacks, chest/ender chest/barrel closed and open, furnace (idle and smelt burst) and crafting table, enchanting table, brewing stand, anvil, bed, oak door and trapdoor in every open/closed facing, and fence gates closed and open between fences, noon and midnight, portrait and landscape (probe702, 44 shots eyeballed). Confirmed defects fixed, shell+world only: dropped models hovered or sank by their individual model origins (tools floated on their handles, block cubes hovered with detached shadows, food sat at a third height) and the bob/tilt dipped corners through the floor; drops in water bobbed fully submerged and were invisible in the trough; open chest, ender chest and barrel lids were floating slabs detached from the body, the ender mouth was a glaring pink glow slab, the chest latch was dull and lost in the lid and the ender eye was orange-brown; the furnace ember was a thin tan slit, the crafting-table top grid washed out at noon, the bed pillow hid behind the blanket at the same height, the anvil was cobble-checkered, brewing bottles were fat cubes hiding the arms, open trapdoors were plain boards from behind, and doors were near-black with an invisible handle. Now every drop model is normalised so its lowest point sits at the same offset and rests just over the floor with a gentler bob, water and ocean drops bob at the surface, open lids hinge upright at the far edge over flush mouths (dark for chest/barrel, purple glow for ender) with the latch/eye riding the lid, the latch is proud pale iron and the ender eye teal, the ember is a taller orange slit, the crafting top is darkened so its grid reads, the pillow stands proud of the blanket, the anvil is flat iron, brewing bottles are slimmer, open trapdoors carry rails on both faces, and doors are lighter oak with a pale iron handle. Clean: stack copies (1/9/64), chest/barrel/ender proportions and hoops, crafting side tools, enchanting book and diamond corners, brewing rod and arms, bed frame/blanket, door panels in all four facings, trapdoor ring, gate latch and swing, night stays dark, guest join, no guest player_state. Shell+world only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.699 — Held-item viewmodel grid

Held-item viewmodel grid — fist, sword/pickaxe/axe/shovel/hoe/shears/flint-and-steel/stick, bow idle plus three draw stages, fishing rod, apple/bread/carrot/steak/golden apple, grass/planks/sand/log/glass/torch, empty/water/lava buckets, feather, raw and cooked chicken, egg, ender pearl, compass, shield main-hand idle/raised and offhand idle/raised, offhand torch and planks, noon and midnight, portrait and landscape (probe701, 160 shots eyeballed; headless bow-draw power lagged the wall clock, so stages read early/mid/late rather than exact). Confirmed defects fixed, shell only: in portrait the fist sat so far right that sword, pickaxe, axe, shovel, hoe and stick heads ran off the right edge (shovel and hoe heads entirely off-screen) and apple, steak, planks, sand, log, glass, torch, water bucket and pearl clipped the edge; the drawn bow shrank to a tiny centre stick with floating fists; the idle offhand shield's bottom hid behind the hotbar in landscape and offhand items sat low; held planks were double-dark against world planks (tinted texture), the feather rendered grey-blue, held sand was washed pale grey-beige, the empty bucket showed a grey lid instead of a dark interior, and the main-hand shield board sat left of its arm. Now the portrait viewmodel sits further in and slightly smaller with tools more upright and scaled down so heads stay in frame (left arm follows so offhand items stay in the fist), the drawn bow comes nearer and grows as it draws, the offhand shield and items clear the hotbar in landscape, planks use the untinted board texture, the feather is warm white, held sand is warm, the empty bucket is dark inside, and the shield board sits over the fist. Clean: landscape tools/weapons/food/blocks gripped in the fist, bow idle profile and string/nock, rod line and bobber, chicken drumsticks bone-in-fist, compass dial, glass frame, bucket handles and water/lava surfaces, shield raised poses both hands, night world stays dark (hand pass is constant-lit by design), guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.698 — Particle + projectile visual closeups

Particle and projectile visual closeups — break/place dust rows, mob hit + melee crit, a real explosion, water splash, station smoke/fire, crit + flame arrows in flight and stuck in the backdrop wall, thrown egg and ender pearl, XP orbs and a floating fishing bobber, noon and midnight, portrait and landscape (probe700, 44 shots eyeballed; repeated triggers so bursts were mid-flight at capture, headless capture lag noted). Confirmed defects fixed, shell only: hurt and death puffs used the redstone id whose atlas tile is cobblestone, so hits sprayed grey cobble squares with no red; the explosion was six lava-orange square bursts plus gravel with no smoke or flash; station and TNT smoke was gravel-tile squares, furnace flame and brew steam were glow-yellow squares, and enchant lapis was cobble; splash, smoke, flame, crit sparkle and trails all rendered as hard square crumbs; the arrow crit trail and pearl trail were floor-snapped to block centres, stepping detached from the projectile, and flame arrows had no flight trail at all; bobber and arrow splashes spawned at block centres instead of the projectile; XP orbs were pale flat discs whose pulse multiplied the scale every frame and drifted. Now tinted and fluid particles are round soft puffs/droplets while atlas block debris keeps its square crumbs, hurt/death puffs are red, the blast is grey smoke with an orange flame and yellow flash core, smoke is a grey puff, flame/embers orange, steam white, lapis blue, crit sparkle white, arrow crit/flame and pearl trails sit on the projectile (flame arrows burn in flight), splashes spawn at the arrow/bobber, and XP orbs are saturated green pulsing from their base scale. Clean: break/place material colours, stuck-arrow embed, egg/pearl models, bobber red dome, white base, stick and line, guest join, no guest player_state.

## 0.0.0.697 — Item-icon grid closeups

Item-icon grid closeups — the full 185-item creative catalogue (All/Blocks/Tools/Food/Items, scrolled top to bottom) plus filled inventory, armour/offhand and hotbar sets covering tools, weapons, armour tiers, food, materials, potion kinds and blocks-as-items, portrait+landscape (probe699, 34 shots eyeballed, every catalogue icon signature hashed). Confirmed defects fixed, shell only: coal, charcoal and flint were the identical near-black lump; cooked cod and cooked salmon reused the raw fish colours exactly; all four raw meats shared one pink and all four cooked meats one brown; bone meal and sugar were the same white dust pile side by side; stripped oak log and dirt path had no pixel icon and fell back to the exact atlas tiles of log and dirt; the empty glass bottle's fill was the speed potion's blue; obsidian and the coal block were two indistinguishable near-black slabs and the iron block read blank white next to snow; and the creative categories matched substrings, so all three leggings sat in Food ('egg' in leggings), the fishing rod sat in Food ('fish' in fishing) and the bookshelf sat in Tools ('book' in bookshelf), while hoes sat in Items. They read properly now: charcoal is a warm brown-grey lump and flint a blue-grey shard against coal black, cooked fish browns, each meat has its own raw-to-cooked hues (pale pork and chicken, deep beef, mid mutton), bone meal is cream-tan against sugar white, stripped log is a pale wood block and dirt path a tan slab, the empty bottle is near-clear while potion kinds keep their saturated tints, obsidian is purple against coal black and the iron block blue-grey, and leggings and hoes are in Tools, the fishing rod is in Items and the bookshelf is in Blocks. Clean: tool/weapon/armour tiers, buckets, bow/arrow/shield/rod/shears, ores and gems, stations, doors/fence/gate/ladder/torch/bed/chest, compass/clock/recovery compass, maps, book vs enchanted book, atlas block tiles (grass/dirt/stone/log/planks/leaves/sand/brick/cobble/bedrock/glow/snow/gravel/crafting), glass frame, wool vs snow, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.696 — Block-face texture closeups

Block-face texture closeups — an 8x3 wall of grass, dirt, stone, cobblestone, planks, log, leaves, glass, sand, gravel, coal/iron/gold/diamond ore, brick, bookshelf, TNT, crafting table, furnace, chest, white wool (the only wool colour in the game), snow, stone bricks and bedrock, plus a top-face grid, an underside row, angled closeups and 2x2 same-block seam patches, noon and midnight, portrait+landscape (probe698 + probe698b, 128 shots eyeballed). Confirmed defects fixed, world only: ore flecks were the whole cobble tile miniaturised into 0.2-0.3 squares, reading as dotted stickers stuck on stone with gold washed khaki; the chest plank tile was squashed into its body and lid sub-boxes so boards compressed to thin lines and its latch showed the whole cobble pattern, as did the furnace mouth/lintel and TNT fuse cap; the glass frame and streak tints (up to 2.1) made the frame the brightest, glowing object at midnight, with chunky streak shards and double-thick bars between panes; wool, snow and sand were three featureless slabs told apart by brightness only (wool's tint clipped its texture to blank white); the TNT top read salmon-pink against its red sides; log bark was near-black at noon with the grain lost; and 2x2 patches stamped identical stone cracks, leaves blossom spots and cobble stones on every block. They read properly now: ore flecks are smaller paired flat mineral clusters in brighter colours, chest boards keep full-block size across body and lid with a flat iron latch (furnace mouth/ember/lintel and TNT cap flat too), glass is a calmer pale-cyan frame with thinner bars and streaks that no longer glows at midnight, wool is warm cream with its texture showing against icy-blue snow and warm-gold dry sand, the TNT top is red, bark grain is readable, and non-directional tiles mirror deterministically per block so patches stop repeating identically while grass, log, plank and brick rows stay upright and seams still line up. Clean: grass top/side and log end rings, brick/plank/cobble seam continuity, bookshelf spines, crafting top grid and side tools, furnace mouth and ember, bedrock and stone-brick faces, night stays dark, guest join, no guest player_state. World only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.695 — Mob and remote-player model closeups

Mob and remote-player model closeups — pig, sheep, cow, chicken, zombie, skeleton, creeper, spider, enderman, villager, squid and a remote player, idle and walk poses, noon and midnight, portrait+landscape (probe697 96 shots + probe697b targeted re-probe, screenshots eyeballed; zombie/skeleton noon in rain so they do not burn to death mid-closeup, squid in a glass tank and on land). Confirmed defects fixed, shell only: the stride bob moved body and head only, so every torso-hung part — skeleton ribs and bow, villager crossed arms and collar, sheep wool puffs, cow patches, spider abdomen marks, squid upper mantle — stayed put and seams stepped open and shut each stride; the squid's head is its body, so a mismatched bob base lifted the lower mantle into the upper and the look-at yaw twisted it against the static eyes, and its tentacle tips hung 0.40 below its origin, buried on land; the villager profession emblem plate was never added (its g.add sat inside a comment) so emblems floated bare on the robe, and villager legs read as one dark column with no feet; spider fangs reached the ground and dipped under with the bob; pig and cow heads were embedded in the torso and read as one slab from the side; enderman soles sank under the floor; and the soft blob shadow stayed full-strength at midnight (a dark ellipse under every mob, doubling the real shadow by day) and floated as a disc mid-water under a swimming squid. They read properly now: torso-hung parts bob with the body (saddle included, legs stay grounded), the squid mantle bobs as one piece with tentacle tips at the ground, the emblem sits on its plate, villagers have shoes, fangs clear the ground, pig/cow heads sit clear of the torso, enderman soles touch, and blob shadows fade with daylight (0.26 noon to 0.03 midnight) and hide while swimming, the local player's included. Clean: sheep/chicken/creeper/enderman faces and proportions, zombie reach and skeleton bow alignment in walk, spider eye cluster glowing at midnight, remote player idle/walk stride and face, night stays dark, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.694 — Interior, cave, torch and glow lighting

Interior, cave, torch and glow lighting closeups — natural deep cave and lava cave plus sealed torch/dark/glow-ceiling/lava rooms, through-wall and chunk-border corridors, noon and midnight, portrait+landscape (probe696, screenshots eyeballed; 19,317-column scan, 939 cave columns, no open cave mouth found in the scan area). Confirmed defects fixed: interiors were lit by day — a sealed stone room at noon was bright blue-grey (wall 52,59,60, floor 62,71,78) and the deep cave floor read 75,57,56 at noon against 31,16,18 at midnight, because sky darkening floored at 0.42 from the block's own column only; baked block light was only a tint multiplied by night lighting, so a ceiling beside a glow block read 20,19,18 at midnight, a torch 12 blocks away left no pool in a corridor, and glow never crossed a chunk border (glow points scanned only the chunk's own data, and placing a torch near a border never relit the neighbour chunk); a sealed room's torch lit the room next door at full point-light strength through the wall; and the torch flame's camera-side face got no light from its own point light, reading as a black-and-white candle. They read properly now, shell+world only: side faces take sky exposure from the neighbour column (cliff and slope faces stay bright, cave and hut walls darken by roof height), enclosed ceiling undersides darken while open overhangs keep bounce light, the sky falloff is deeper (floor 0.18), and baked glow bypasses sky darkening, is stronger with a ceiling lift, crosses chunk borders from loaded neighbours, relights neighbours when emissive blocks are placed or removed within glow range, and attenuates through opaque blocks; point lights sealed behind walls spill at quarter strength; glow blocks and the torch flame are brighter and flame faces are emissive-flat. After: dark room noon floor 41,47,53, torch floor pool 176,145,115 at noon and 148,94,56 at midnight, glow ceiling 91,84,54 at noon and 33,28,22 at midnight, through-wall wall 8,9,13 at midnight, lava cave floor warm at both hours. Clean: spawn clearing noon and midnight (night stays dark), guest join, no guest player_state. Shell/world only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.693 — Underwater grade, caustic seabed, storm overcast

Underwater fog/caustics and rain/thunder closeups, noon/dusk/midnight, portrait+landscape (probe695, screenshots eyeballed, 194,481-column census: 72,812 water columns, depth to 7). Confirmed defects fixed: underwater grading was flat — fixed fog colour 0x144a8a, fog 2/26 and overlay opacity 1 at every hour and depth, so midnight underwater showed crisp stars and clouds through the surface over a glowing blue horizon band (centre 39,74,113 against a surface-night sky of 1,4,12), noon looking up showed sharp white cloud slabs, rain streaks fell crisply through the water, and the deep seabed washed pale as snow (lookdown centre 156,173,175) with no caustic light on the floor and neon kelp. Rain/thunder at noon also kept a saturated blue sky with near-white clouds (lookup top 48,76,135 rain, 29,49,87 thunder) because the storm grey lerped by its raw 0.62/0.8 blend. Shell+world only: the dome itself grades to water colour by day/depth/weather underwater and clouds, sun, moon and stars hide below the surface, fog colour/far and overlay opacity grade with day and depth (fog far 26 noon to 15 midnight, overlay 0.875 to 0.455), rain streaks no longer render underwater, the water surface shader is deeper with stronger caustics, water-exposed seabed faces darken and blue with depth with a baked caustic web on top faces, seabed sand/gravel base tints are blue-grey instead of snow/pale plain, deep kelp/seagrass dim, and storm grey reaches full overcast by day while staying gentler at night (rain lookup top 50,66,86, thunder 48,59,67, storm midnight still dark). After: underwater midnight centre 17,32,53 with no stars, noon centre 56,97,131, lookdown centre 134,146,144. Clean: surface day/night, spawn clear noon, rain/thunder streaks on land, guest join, no guest player_state. Shell/world only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.692 — Sky that sets: directional dusk, real sun/moon discs, night clouds

Sky/sun/moon/stars/clouds dawn/noon/dusk/midnight closeups, portrait+landscape (probe694, screenshots eyeballed). Confirmed defects fixed: the dome's sun glow never set — its direction was clamped above the horizon, so midnight looking south showed a bright yellow ball on the horizon and post-dusk/pre-dawn showed a huge glow ball below the sun (centre-crop mean 78,54,39 post-dusk, 77,53,37 pre-dawn), the orange dusk tint ringed the whole sky uniformly, sun and moon were tiny washed squares (28/64 of a 36/22 sprite at 165) lost inside the glow with the moon a plain grey chip, and night clouds were bright grey unlit slabs (0.32/0.36/0.48 against a near-black sky) whose overlapping flat rectangles read as stacked paper. Shell + world only: dome glow now fades with sun elevation (and greys out in rain; menu panorama keeps its sun), the dusk band hugs the sun's azimuth in the shader while the opposite horizon stays blue-grey, sun/moon discs are bigger with a warm sun core and a cratered, limb-shaded moon that fades and reddens into the horizon instead of popping, and clouds are stepped puffs with sunlit tops and shaded bellies, sit dark in the night, take the dusk pink harder, and fade continuously near the layer instead of popping at 6 blocks. Centre crops after: post-dusk 36,20,19, pre-dawn 33,18,17, midnight-south 3,6,13, noon sun bright pixels 1,689 to 5,621, moon 82 to 571. Clean: noon sky/clouds, stars, rain-noon grey, spawn day and night (night stays dark), guest join, no guest player_state. Shell/world only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.691 — Spawn clearing meadow, grounded structures, pitched roofs

Spawn clearing and hut/ruin/well interiors closeups, day and night (probe693, portrait+landscape, screenshots eyeballed). Spawn was a terraced dirt bowl: pad at h16 ringed by h22-26 within 20 blocks, every ground shot a dirt amphitheatre wall, 0 trees within 14 blocks and 1 within 20, no path or landmark on a featureless lawn. Structures were stamped onto raw terrain with no grounding — the nearest well sat a block below the surrounding grass (23 of 49 footprint columns above its base) so its cobble ring and water were buried and the open slab ring read as a table, the ruin interior floor was bare sand, and the hut roof was a flat plank ceiling with a floating ridge strip and no step or path at the door. They read properly now, world-side only: the rise out of spawn is capped at about 0.3 blocks per block so the clearing slopes gently (max h20 within 20 blocks, was 26), a worn dirt-path cross (63 path columns) and a denser flower/tuft meadow mark the clearing, and a ring of trees frames it (5 within 20, trunks at least 11 out, none over spawn); every structure stands on a cobble/gravel apron with the terrain that buried it cleared, the hut gets a door path, ceiling beam and a pitched stair roof with gables and ridge, the ruin gets a worn stone-brick floor, broken apron and fallen rubble, and the well gets a full slab roof with a pitched cap and a glow block hanging over visible water. Clean: hut interior furniture and torch (night glow intact), ruin glow heart and chest, night stays dark, guest join, no guest player_state. World only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved. Note for existing worlds: unedited spawn slopes, clearing ground and structure aprons/roofs/floors change generation; player-placed blocks are edits and are untouched.

## 0.0.0.690 — Biome ecotones, wetland mud and pools, gradient tint

Desert/wetland/plains transition closeups, day and night (probe692, portrait+landscape, screenshots eyeballed). A 194,481-column census found biome was a hard dryness threshold with no ecotone: 867 of 1,040 desert-plains land boundary edges were pale sand directly against lime grass (razor edge in the aerial and close shots, full trees at the sand line, 48 trees within three blocks of a boundary and 646 grass columns touching desert), and 767 of 805 wetland-plains land edges were grass against grass with the boundary invisible in every shot — wetland interior was the same lime as plains, 16,445 grass columns with no mud and no pool, because its tint stepped only the red channel at the line and dry grass never yellowed before the sand. Transitions grade now, world-side only, all driven by the same continuous dryness field behind the biome names: sand takes over in patches as dryness rises (4,682 sand-patch columns on the plains side, 2,232 grass islands lingering into the desert, and only 78 of the boundary edges still flip straight from sand to grass against 325 grass-grass and 519 sand-sand), the wet side grows mud patches ringed around shallow flat-bench pools with reeds on the mud (2,706 mud columns and 73 pool columns where there were none), grass and leaves tint on a gradient — deep teal into the wetland, olive-straw into the desert, spawn clearing keeping its colour — and ground cover and tree density taper with dryness instead of stopping at the line (trees within three blocks of a boundary 48 to 41). Clean: spawn clearing, desert and plains interiors, night edges stay dark, guest join, no guest player_state. World only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved. Note for existing worlds: unedited transition ground, mud and pools change generation; player-placed blocks are edits and are untouched.

## 0.0.0.689 — Rock cliffs, cliff waterfalls and lava pools that sit flat

Mountain, cliff, waterfall and lava-pool closeups, day and night (probe691, portrait+landscape, screenshots eyeballed). A 194,481-column census found cliffs were dirt and sand walls: of 3,303 steep columns (slope 3+, h14+) the surface was grass 1,444, sand 1,313 and snow 325 against stone 82, and cliff faces exposed sand 3,625, dirt 2,878 and grass 1,093 against stone 1,230; rocky peaks were a per-column stone/snow checkerboard over dirt (648 of 1,443 under-cells dirt, a salt-and-pepper cap over a brown band in the shots), desert painted sand up to the snowline (321 sand columns at h36-43, the cliff shot a tan sand mountain), lava came in just 4 pools of 35-80 columns and the near one was not a pool at all — lava terraced down a slope to the shore like orange stairs, every column painting lava at its own height — and elevated water was 2 columns, both wells: no waterfall existed anywhere. They read properly now, world-side only: surface follows slope and altitude (steep columns now stone 1,962, gravel scree 1,215, snow 104, spring water 22, grass and sand none; cliff faces stone 6,502 and gravel 2,845 with no dirt, sand or grass), rock skin is rock all the way down (no dirt under rocky peaks), peaks are snow and rock in patches with snow hollows below the line and only the steepest faces shedding snow, desert sand gives way to warm dry-highland rock above h28, sunlit cliff stone is paler with strata bands (warm in desert, caves keep their dark), volcanic fields flatten into a basin so lava sits flat (200 lava columns in 14 pools, every pool one height, the near pool 45 flat columns in a stone rim by the shore, glowing at night), and rare springs on wet cliff tops pour waterfalls down the face to a splash pool (13 falls in the census, tallest 9). Clean: spawn clearing, mountain slope trees, night lava and peak stay dark, guest join, no guest player_state. World only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved. Note for existing worlds: unedited cliff/peak surfaces, volcanic basins and new waterfalls change generation; player-placed blocks are edits and are untouched.

## 0.0.0.688 — Forest stands, lifted canopies and a living forest floor

Forest, canopy, flower, tuft and tree-shape closeups, day and night (probe690, portrait+landscape, screenshots eyeballed). A 194,481-column census found trees were one uniform sprinkle — 439 trees, 6.56 per 1,000 grass columns, plains and wetland identical, densest near 36x36 tile just 6 trees, so no forest stand and no clearing existed by design — and 185 of 439 canopies reached head level or below (41 at feet level), solid leaf walls hiding short trunks under boxy cube crowns; the under-canopy camera sat inside leaves. Meadow tufts were single solid dark-green slabs like cactus sticks, flower stems vanished edge-on, and the ground under every tree was bare because decoration keyed on the column top, which under a crown is leaves. They read properly now, world-side only: tree density follows a low-frequency forest field at the same average (433 trees in the same census, tile density now 0–19.3 per 1,000 against 1.4–11, a stand tree with 19 neighbours within 20 blocks, clearings 27+ blocks from the nearest tree), kind follows place (wetland grows wide drooping trees, pine gathers in groves on taller 6–8 trunks, plains mostly oak), crowns are lifted and tiered so the shortest trunk of each kind clears the head (head-level canopy trees 185 → 15, the rest neighbour crowns on slopes; wide fringe hangs only where the trunk is tall enough), canopy tops catch the light, the forest floor grows ferns, mushroom pairs and leaf litter, tufts are three-blade clusters, and flowers have crossed stems, varied heights and one species colour per meadow patch. Clean: spawn clearing, shore reeds, night forest and meadow stay dark, guest join, no guest player_state. World only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved. Note for existing worlds: unedited trees regrow in stands with new shapes; player-placed blocks are edits and are untouched.

## 0.0.0.687 — ocean-depth-seabed-life

Ocean, seabed, squid, river and shore closeups, day and night (probe689, portrait+landscape, screenshots eyeballed). A 194,481-column census found the sea was a paddling pool: maximum water depth 4, only 398 of 72,812 water columns even that deep and the rest 1-3, so squid were pinned near the surface and the seabed was always in reach; the seabed itself was bare sand and gravel with nothing above it but water (no seagrass, kelp or shells anywhere, flat grey gravel plains with near-black trench walls in the screenshots), because ground decor required air above and the seabed has water above. They read properly now, world-side only: terrain below sea level stretches downward (the shore contour is unchanged — the same 72,812 water columns — and river beds carved to ~11.2 stay shallow streams, while open sea falls to depth 5-7; 44,719 columns are now at least 4 deep), sand and gravel under water grow seagrass tufts, segmented kelp stalks in deeper water and shell clusters (riverbeds included), shells also scatter on shore sand, and seabed sand/gravel take a pale blue-grey tint instead of wet-shore darkness. Deepening also exposed a latent meshing cap: chunk maxY was terrain height only and the water mesher capped its scan there, so a pure deep-ocean chunk never meshed its surface and the sea read as dry sand with beached squid — the water top now counts toward maxY and the sea surface always meshes. Clean: shore cane and reeds, river stream and sand banks, squid summon, night ocean and shore stay dark, guest join, no guest player_state. World only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved. Note for existing worlds: unedited seabed drops deeper; player-placed blocks are edits and are untouched.

## 0.0.0.686 — caves-ore-veins-underground-pools

Cave, underground, ore-vein and lava/water closeups, day and night (probe688, portrait+landscape, screenshots eyeballed). A 14,641-column underground census plus chamber, ore-wall, deep, shallow and seabed-cave visits found the underground was effectively solid: 251 cave air cells in 138 columns (pinprick pockets, not the tunnels the README promises), no cave mouth ever breached the surface skin so caves were unfindable without blind digging, every ore was a single-block hash scatter (mean vein 1.0-1.03, only 13 of 2,914 ores exposed to cave air), lava sat buried at y<=3 (9 of 1,028 exposed), and there was no underground water at all. They read properly now, world-side only: two crossing diagonal tunnel fields carve a real cave network (3,712 air cells in 1,617 columns in the same census), rare grass mouths open where the main field peaks through the skin on dry land clear of spawn and structures and the shaft meets the cave below, ores (and gravel/cobble) generate as compact seeded veins at near the old densities (coal mean vein 6.1, max 18; diamond 3.2; 135 ores exposed in cave walls), aquifer regions pool water on cave floors on land while volcanic regions pool lava deep (seabed caves stay dry), and deep stone darkens and cools with depth so cave walls are not one flat grey. Clean: spawn clearing untouched, night cave dark with lava glow, guest join, no guest player_state. World only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved. Note for existing worlds: underground generation changes under unedited terrain; player-placed blocks are edits and are untouched.

## 0.0.0.685 — biome-structure-closeups

Terrain, biome and structure closeups, day and night (probe687, portrait+landscape, screenshots eyeballed). Plains, desert, wetland, shore, snow peak, lava pool, hut, ruin and well were visited at close range in both lights. Confirmed defects: trees swallowed the structures — the ruin and the well were invisible inside canopies from approach distance (37 and 84 leaf blocks within six blocks of their centres) and a canopy wall stood against the hut; wetland was visually identical to plains (same lime grass, same tufts and flowers, nothing wet about it); dry desert sand was completely bare, with no shrub or tuft at any height; and snow peaks read as dirt mountains with white icing, because three dirt blocks sat under every snow surface block. They read properly now, world-side only: tree candidates within nine blocks of a structure centre no longer grow, so hut, ruin and well stand in a small clearing (player-placed blocks are edits and are untouched); wetland grass and leaves take a deeper teal-green tint and its ground cover is denser, taller, teal tufts with far fewer flowers; dry desert sand grows sparse olive-tan dry shrubs; and snow block sides are snow-white and snow surfaces sit on a second snow block over stone, so peaks are white over rock instead of brown. Clean: shore and cane, lava pool and its stone rim, hut door/windows/roof, ruin glow heart and chest, night stays dark everywhere, guest join, no guest player_state. World only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.684 — unsupported-unknown-autocomplete-cues

Unsupported and unknown commands answer back, and autocomplete stops being silent (probe686, portrait+landscape, screenshots eyeballed). Every well-formed unsupported command (/loot, /advancement, /recipe, /forceload, /schedule, /function, /datapack, /ride, /transfer, /stop, /save-off, /save-on, /kick, /ban, /pardon, /op, /deop, /whitelist, /banlist, /ban-ip, /pardon-ip, /setidletimeout, /publish, /reload, /perf, /jfr, /debug, /return, /dialog, /structure, /testfor), every usage refusal in that family, unknown commands (/frobnicate686, a /gamemod typo, a bare /, //help) and /version were all silent — the refusal text showed with no sound at all. /version also silently swallowed extra words. Autocomplete was silent too: arrowing through suggestions and Tab/tap-picking one made no sound, a typed command with no match showed nothing at all (no hint it was wrong), and the usage row shown when no argument suggestions remain looked selected-green but Tab and tap on it did nothing. They cue now, shell-side only so no Jade file is touched: unsupported/usage/unknown refusals soft-error, /recipe's honest not-needed answer and /version answer soft, /version with extra words refuses with its usage, suggestion arrows tick softly rising with the row, picking a suggestion clicks bright (command brighter than argument), a no-match row names the typed command in warm red with a try-/help hint and Tab on it soft-errors instead of tabbing away, and the usage row is muted, no longer looks selected, and answers Tab/tap with a soft no-op click. Clean: suggestion list readable and selected row clear in both orientations, arg suggestions, uppercase unsupported/version forms, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.683 — resetworld-save-export-import-cues

Resetworld and save export/import answer back, and a random reset can actually be confirmed (probe685, portrait+landscape, screenshots eyeballed). A confirmed reset already levelled up and /seed already answered soft (extra words soft-error), but arming a reset, every nothing-armed/wrong-seed refusal and the usage refusal were silent. Worse, /resetworld random armed one seed and told you to type /resetworld random confirm, which re-rolled a different seed and answered 'Nothing armed' — the instructed confirm could never work. Save export only had the generic button click with no outcome cue and its fallback download link was pale blue on the light-grey Settings panel in both orientations; Copy save JSON, import cancel, too-large and invalid imports, a successful import (silent into the reload), and dropped-file refusals/cancels were all silent. They cue now, shell-side only so no Jade file is touched: arming clicks low as a warning, resetworld refusals soft-error, a random confirm uses the armed seed, export thunks like a chest, copy clicks bright (soft-error if the copy fails), import success thunks lower, cancels answer soft and import/drop failures soft-error, and the fallback link is dark, bold and spans the Settings grid. Clean: seed/epoch persistence across resets, word-seed hashing (case-sensitive), uppercase command/confirm, export entries/filename, future seed-epoch clamping on import, night dark, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.682 — help-list-ignore-me-say-emote-cues

Help, list, ignore and the chat refusals answer back; me/say already clicked and emotes get their own pitches (probe684, portrait+landscape, screenshots eyeballed). Sent /me and /say were already clean — the action line and message land in chat with the own-send click, and a dance pose shows in third person — but /help (the 95-command burst, a single topic, an unknown topic, extra words), /list (solo line, extra words, uppercase), /ignore and /unignore end to end (list/nobody, ignoring, already-ignoring, cannot-ignore-yourself, spaced and 24-char-truncated names, unignoring, not-ignored, bare /unignore listing who is ignored), the /me and /say usage refusals, the over-180-char /me and /say refusals (draft kept, nothing sent) and bogus/extra-word /emote refusals were all silent, and every successful emote shared one generic chat pitch. They cue now, shell-side only so no Jade file is touched: help burst soft, single topic brighter, unknown topic soft-error, list soft, ignoring clicks low and muted while unignoring clicks bright, already/not-ignored no-ops answer soft, cannot-ignore-yourself and the me/say/emote refusals soft-error, and each emote sounds at its own pitch (sit lowest, cheer highest). Clean: help/list text, ignore persistence and name handling, me/say delivery and length honesty, emote poses and names, night dark, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.681 — damage-defaultgamemode-place-tick-cues

Damage, defaultgamemode, place and tick answer back; spectate already did (probe683, portrait+landscape, screenshots eyeballed). Spectate was clean — stop answers soft, self/bogus/extra refusals soft-error from an earlier wrapper — and a self /damage already hurts properly (scaled hurt cue, hearts drop, typed and at-position forms named, knockback away from the point). But every damage refusal was silent (bogus target, zero/negative/non-numeric/overflow amount, unknown type, partial/bad/out-of-world at-position, extra words) and so was the creative/spectator does-nothing answer. Defaultgamemode, place and tick were silent end to end: setting or re-setting the default mode (a re-set claimed a change), growing a 56-block oak (trees confirmed in frame once meshing caught up, and silhouetted at night), blocked/outside/unknown/unsupported placements, tick query, every unsupported tick control and every usage refusal. They cue now, shell-side only so no Jade file is touched: damage refusals soft-error, the creative/spectator no-op and damage sent to another player answer soft (a self hit keeps its hurt cue alone), a real default-mode change clicks in that mode's gamemode pitch while a re-set answers soft (read from the live default before the command, so identical wording cannot fool it), a placed oak thunks pitched by how many blocks grew with a leaf-green burst at the tree, tick query answers soft and unsupported tick controls soft-error like other refusals. Clean: spectate cues, damage amounts/types/at-knockback, default mode applying to new players only, oak trunk/leaves/blocked and border behaviour, tick honesty, night dark, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.680 — execute-particle-playsound-tellraw-saveall-cues

Execute, particle, playsound, tellraw and save-all answer back (probe682, portrait+landscape, screenshots eyeballed). Execute was silent end to end — a met condition, an unmet condition, every refusal, and even the inner command itself, because the inner command runs inside the game module and bypasses the shell cues the last batches added (execute run give gave in silence, execute run seed answered only in chat). Particle bursts spawned silently and every refusal was silent; worse, a particle count of 0 silently spawned 1, the same lie the item count told last batch. Playsound's success is the sound itself, but its refusals and its honest did-not-play notice (zero volume, too far away) were silent. Tellraw landed silently where titles chime and whispers ding, and save-all saved silently. They cue now, shell-side only so no Jade file is touched: a met execute clicks bright, an unmet condition answers soft instead of sounding like a refusal, refusals soft-error (including a failed inner command), a particle burst sparkles pitched by how many spawned, playsound refusals soft-error and did-not-play answers soft (a sound sent to another player confirms soft for the sender), tellraw dings like a whisper, save-all thunks like a chest closing, and a zero particle count is refused as not positive. Clean: execute conditions/store, particle placement and count clamping, playsound volume/pitch/position handling, tellraw JSON components, night dark, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.679 — data-attribute-item-spreadplayers-random-cues

Data, attribute, item, spreadplayers and random answer back (probe681, portrait+landscape, screenshots eyeballed). All five operated in near-complete silence — data/attribute queries, item replacements, random values/resets and every refusal alike (only a successful spread's teleport cue and a roll's chat click sounded) — and no-ops claimed a change (re-replacing a slot with the identical stack, clearing an already-empty slot with air, resetting a random sequence that was not there). Worse, /item replace … with stone 0 silently put 1 stone in the slot instead of refusing like a negative count. They cue now, shell-side only so no Jade file is touched: data/attribute queries answer soft, a real slot change sounds equip for armour and pickup otherwise with a burst at the player (clearing a slot clicks low), a spread keeps its teleport cue and lands with a violet burst, a random value/roll clicks pitched by where the result fell in its range with a gold burst, a real sequence reset clicks low, no-ops answer soft instead of sounding like a change (detected by a before/after inventory and random-sequence snapshot, so identical wording cannot fool it), refusals soft-error, and a zero item count is refused as not positive. Clean: data readout, hotbar/offhand/armour reflections, spread landing and roll chat all render correctly in both aspects, night dark, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.678 — gamerule-scoreboard-team-tag-bossbar-cues

Gamerule, scoreboard, team, tag and bossbar answer back (probe680, portrait+landscape, screenshots eyeballed). All five operated in complete silence — changes, queries, no-ops and refusals alike — and no-ops claimed a change (re-setting a rule, score, display slot, team colour or bossbar value/colour/visibility, re-joining a team, leaving with no team, resetting a score that was not there, removing an absent tag, adding/removing 0, swapping a score with itself, clearing an already-clear slot). They cue now, shell-side only so no Jade file is touched: a real change sounds in its family's voice with a burst at the player (gamerule leverclick pitched by on/off, objective/display carto, score pickup, team saddle, tag lead pitched by add/remove, bossbar effect on create/show and a click pitched by fill fraction on value), queries answer soft, no-ops answer soft instead of sounding like a change (detected by a before/after state snapshot, so identical wording cannot fool it), and refusals soft-error. Clean: sidebar and bossbar both render correctly in both aspects, night dark, guest join, no guest player_state. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.677 — summon-setblock-fill-clone-locate-seed-cues

Summon, setblock, fill, clone, locate and seed answer back (probe679, portrait+landscape, screenshots eyeballed). /seed, /locate, /setblock, /fill and /clone all operated in complete silence — successes, no-ops and refusals alike — and no-ops claimed a change (re-setting stone 'Set stone', air on air, 'Filled 0 blocks' on a same/keep/replace-none fill, 'Cloned 0 blocks' on same/masked/filtered clones). /seed extra679 silently answered the seed anyway, duplicating the chat line, and worse, /summon sheep 0 99 0 succeeded above the 48-high world because summon used the generic teleport bounds (-64..512) instead of build height. They cue now, shell-side only so no Jade file is touched: seed and locate answer soft (locate carto-chimes with a gold burst at the found spot, not-found answers soft), setblock pops in the block's own material, fill sounds in its material with a centre burst and pop, clone places with a violet burst at the destination, no-ops answer soft instead of sounding like a change, and refusals soft-error. /seed with extra words is refused with its usage, and explicit summon coordinates outside build height 0-47 are refused by height. Clean: summon voices (baa/oink/cluck), glass fill/clone walls both aspects, night dark, guest join, no guest player_state, guest world edits reaching world_blocks. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.676 — give-clear-enchant-xp-effect-kill-cues

Give, clear, enchant, XP, effects and kill answer back (probe678, portrait+landscape, screenshots eyeballed). /give, /clear, /enchant, /xp add/set/query and /effect give all operated in complete silence — only an XP level-up crossing and an effect wearing off made a sound — same-value and no-op re-runs claimed a change (/clear on an empty pack 'Cleared 0 item(s)', re-enchanting sharpness 3, removing an absent enchantment, /xp set to the value already held, /xp add 0 'Gave 0', /xp add -3 at zero 'Took 3' with an XP-bar flash, re-applying speed, clearing effects when none were active), and every refusal was silent too (unknown item, bad count, air/fluids, bogus enchantment/effect, bad level/duration/amplifier, negative XP set, commands while dead). Worse, /give Nobody stone blamed the count ('Count must be a positive whole number') and /enchant Nobody sharpness answered with the usage wall instead of naming the missing player. They cue now, shell-side only so no Jade file is touched: give pops in the item's own material, clear clicks low with dust, count-only clear answers soft, enchant chimes rising with level and removal grinds, XP gains pop, losses drop, queries answer soft and a levels-mode level-up finally plays the level-up cue, effects sparkle in their colour (harmful ones low) with a refresh answering soft, and refusals soft-error. Unknown give/enchant targets are refused by name. No-ops answer soft instead of sounding like a change. Clean: /kill hurt+death, death screen and respawn, effect chips, held sword, night dark, guest join. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.675 — teleport-spawn-time-weather-difficulty-border-cues

Teleport, spawn, time, weather, difficulty and the world border answer back — and the border is visible (probe677/677b, portrait+landscape, screenshots eyeballed). /tp, /spawn, /spawnpoint, /setworldspawn, /resetworldspawn, /time set/add/query, /alwaysday, /weather, /difficulty and /worldborder set/add/get all operated in complete silence, same-value re-sets claimed a change, and refusals (bad coords, unknown player, bogus values, unsupported border centre) were silent too. They cue now, shell-side only so no Jade file is touched: a real teleport whooshes, a same-place /tp answers soft, spawn points click at their own pitches, time pitch follows the sun (noon highest, midnight lowest), weather and difficulty pitch by severity, border grow/shrink pitch apart, and queries and same-value sets answer soft while refusals soft-error. Worse, /tp outside the world border claimed the far coordinates while physics clamped the player to the edge cell and dropped them (probe677b: fell from y25 to y16 and took hurt), /spawnpoint outside the border was stored as a trap, /setworldspawn outside snapped to a cell still outside, and the border itself was completely invisible at its edge. Teleports now clamp to the last inside cell and say 'World border stopped you at the edge', outside spawns are refused with the border width named, and a Minecraft-style translucent striped border wall fades in within 20 blocks of an edge. Clean: night dark, rain/thunder visuals, guest join. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.674 — creative-catalogue-pick-fly-gamemode-cues

Creative catalogue, pick-block, flight and gamemode switches answer back (probe676, portrait+landscape, screenshots eyeballed). Every gamemode switch — creative, adventure, spectator, survival, and re-setting the mode you are already in — happened in complete silence, as did opening or closing the inventory (E, X or Esc), switching its Inventory/Crafting/Creative tabs, and switching the creative catalogue's All/Blocks/Tools/Food/Items categories. They cue now, shell-side only so no Jade file is touched: gamemode pitches by mode (spectator highest, survival lowest) with a soft answer for a same-mode re-set, inventory opening pitches up and closing down, tabs and categories click with re-taps answering soft. Flight toggled in silence and a refused toggle claimed 'Flying off'; double-tap Jump (keyboard and touch) now pitches up for on and down for off, and a refusal names why. Pick-block was silent when the block was not in your pack and when Pick was tapped at the sky, clicked exactly like a change when the block was already in hand, and its full-inventory gear refusal was a full-volume error with no reason; refusals are soft with the reason on the action bar and already-held picks answer soft. In the catalogue, re-taking the stack already in hand clicked like a fresh take, trashing an empty hand clicked and claimed 'Held stack destroyed' on the action bar the open panel hides, and the inventory-full refusal was silent with its reason in chat under the panel; re-takes are soft, empty trash soft-errors truthfully, and both outcomes toast inside the panel. Clean: catalogue layouts both aspects (186 entries, five categories), spectator flight forced on, night dark. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.673 — settings-slider-skin-menu-help-cues

Settings, sliders, the skin picker, menu buttons and help answer back (probe675, portrait+landscape, screenshots eyeballed). Every one of them operated in complete silence: opening or closing Settings (menu, gear, Back, X or Esc), dragging the music, sound and FOV sliders — the sound slider gave no preview of the level you were setting — flipping FPS, fancy leaves, music, auto-jump or creative, switching texture pack, opening the skin picker, switching its tabs, picking a skin, Done, closing the account panel, opening or closing Help by button, H, backdrop or Esc, and the whole pause panel (sensitivity and volume sliders, mute, camera buttons, resume) all produced an empty audio log in both orientations. They cue now, shell-side only so no Jade file is touched: opening pitches up and closing down on every route, toggles pitch up for on and down for off, sliders tick throttled with pitch rising with the value (the sound tick is the level preview), skin picks chime higher, and re-tapping the active tab, the already-selected skin or the current camera answers soft instead of sounding like a change. The empty Custom skin card labelled 'Upload below' was a dead click; it now says to pick an image and opens the upload picker. Two Settings outcomes were invisible where they happened: the fancy-leaves 'reload to apply' line and the Respawn refusal both went to the action bar, which is display:none in the menu and in Settings, and the refusal was a full-volume error; both now toast inside the Settings panel and the refusal is soft. Play/Guest, account, pack, save and fullscreen menu buttons click at their own pitch too. Clean: settings and skin layouts, 25 skins sole picker, help text, pause panel, night dark. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.672 — chat-whisper-join-leave-list-title-cues

Chat, whispers, join/leave, the player list and titles announce themselves (probe674, portrait+landscape, screenshots eyeballed). A partner joining or leaving, opening or closing chat, sending your own message, expanding or collapsing the player list, and every /title, subtitle, actionbar and partner-sent title all happened in complete silence; a whisper dinged exactly like public chat; a redelivered chat message deduped its line but dinged again like a new message, and a redelivered whisper printed and dinged twice; and chat, whisper and join lines faded after four seconds with no unread sign anywhere, so looking away once meant missing them until chat was opened on spec. Join now cues low, leave lower, chat open/close and own-send click at their own pitches, whispers ding higher and softer than public chat and carry a message id so redelivery drops, duplicate chat no longer re-dings, titles chime by kind (subtitle softer and higher, actionbar a click, clear a low click, partner titles included), and log lines arriving while chat is closed count on a red unread badge on the chat button that opening chat clears (own lines and restored history never count). The player-list button labelled 'Expand player list' while collapsed only ever collapsed — it now toggles like tapping the panel, with expand/collapse pitches, and the list ping no longer sits clipped under that button. Clean: /r and /tell echoes in the log, tell-self and tell-nobody answers, /list, recent-rejoin silence, night dark. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.671 — inventory-drag-sort-drop-hotbar-offhand-cues

Inventory drag, sort, drop, hotbar and offhand cues tell the truth (probe673, portrait+landscape, screenshots eyeballed). Sorting, dropping from the panel and armour-slot errors all reported on the action bar, which the open inventory hides — Sort merged dirt and topped the hotbar with only a click to show for it, sorting an already-sorted pack clicked and claimed 'Inventory sorted' with identical slots, Drop named nothing as the item landed behind the panel, and a stone dragged over the helmet slot lit the same green drop-target as a legal drop before a full-volume error whose reason was invisible. Panel outcomes now toast inside the panel (sorted/freed/topped, already-sorted, dropped item and count, shield/offhand/pack/hotbar destinations, gather total), errors are soft with the reason where it can be read, invalid drag targets outline red (same slot dashed white, drag-home says nothing moved) and the drag ghost carries its stack count. Pick-up, place, merge, gather, drag-move/swap and shift-move clicks now pitch apart, and dragging armour on equips with the armour cue like tapping does. Outside the panel: F on two empty hands clicked like a successful swap, main-to-offhand cleared the item name, and both-filled named only the new main hand — empty F soft-answers throttled, real swaps name both directions and dust in the item. Re-tapping the selected hotbar slot clicked like a real change and empty slots clicked like filled ones with no name; same-slot is a soft low click and empty reads 'Empty hand'. Q on an empty hand was completely silent and Q-one versus Ctrl+Q-stack whooshed identically naming nothing; empty Q soft-answers throttled, stack throws pitch lower and both name the drop (creative notes the stack is kept). Clean: tap pick/place, right-click half/one, shift-click moves, hotbar select, night dark. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.670 — eat-drink-hunger-regen-hurt-cues

Eating, drinking, hunger, regeneration and hurt cues tell the truth (probe672, portrait+landscape, screenshots eyeballed). Eating at full hunger gave a full-volume error on every tap with zero particles, and eating in creative was a silent no-op; the full refusal is soft and throttled, and creative eating now animates, crunches and crumbs without consuming. Milk with no effects to clear splashed nothing and just said 'Drank milk'; it always splashes white now and says there was nothing to clear, and a healing potion drunk at full health names that instead of reading as a heal. Natural regeneration was completely silent — health rose 10 to 16 with an empty audio log and a stale potion line on the action bar; each regen tick now sparkles pink, chimes soft and pulses the hearts, hungry drumsticks shake with a one-time 'eat to keep sprinting' line at 6 hunger, and poisoned hearts tint green. Hurt volume and pitch did not scale (1 damage and 8 damage both full volume), a hit fully soaked by gold hearts flashed red and sounded exactly like health loss with zero particles, and starvation/poison ticks hurt with no reason under a stale action line; hurt now scales with the hit, absorbed-only hits thunk on the shield with gold sparkle and no red flash, and starving, poison, drowning, fire, lava and suffocation name themselves on the action bar, throttled. Clean: eating hungry, golden apple, water bottle, healing while hurt, death screen and respawn. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.669 — mining-place-break-pickup-xp-cues

Mining, placing, breaking, pickup and XP orbs answer in their own material (probe671, portrait+landscape, screenshots eyeballed). Placing planks, glass or sand all played the same generic place thud with zero particles; placement now dusts in the block's own material and sounds like it (wood/glass/sand dig clips pitched down), through every place path including stairs, slabs, trapdoors, doors, scaffold and planting. Breaking a log, glass or sand likewise ended in the generic break thud despite material dig ticks while mining; the break now lands in the material too, mining sheds crumbs per crack stage with the dig tick rising as the crack deepens, and the crack lines themselves are bolder on a phone screen. Bedrock mined for 1.5s in complete silence — no sound, particles or hint; it now clunks soft with grey dust and an action-bar line, throttled. Stone broken by hand gave a full-volume error, no drop and no reason; the refusal is soft and names the pickaxe it needed. A partner's block place/break arrived with only a translucent pop cube — zero sound, zero particles; remote edits now dust and sound in material, distance-attenuated, far edits and fluid churn silent. Drop pickup was a pop and toast with zero particles, and a full pack refused in silence under a stale toast while the drop kept magnetising; pickup bursts in the item's material, a full pack soft-answers with a 'pack full' line and stops pulling what it cannot hold. XP orb collection was sound-only; orbs burst green as they land. Clean: crack stages/bar, break drops, place consumption, pickup toast/magnet, orb magnet/pitch ladder/level-up, night dark. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.668 — furnace-brew-enchant-anvil-grind-cues

Furnace, brewing, enchanting, anvil and grindstone cues survive their panels (probe670, portrait+landscape, screenshots eyeballed). Every station success burst played behind its full-screen panel and expired before closing — brew 14, enchant 28, anvil 24 and grind 24 particles, all zero on the after-close shots in both orientations, and a partner saw nothing at all. Success now replays its burst on panel close (smelt on inventory close) and broadcasts 'station-fx' so a partner gets the burst with distance-attenuated sound. Idle stations were completely inert — five seconds facing all five, day and night, produced zero particles: enchanting tables now drift lapis glyph motes, brewing stands bubble, and furnaces breathe occasional embers/smoke (small counts, near stations only, each client derives it from the same blocks). A station refusal (anvil rename to the same name in the probe) was a full-volume error with zero particles and its reason in chat under the panel; station errors are soft (vol 0.5) with grey dust at the station. Enchant/brew panels opened with a block-place thud and closed silently; they answer with their own soft cues now. Clean: station models/panels both orientations, smelt/brew/enchant/repair/strip maths, night dark. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.667 — door-trapdoor-gate-chest-lid-bed-cues

Door, trapdoor, gate, chest-lid and bed cues answer back (probe669/669b, portrait+landscape, screenshots eyeballed). Door/trapdoor/gate toggles were pitch-identical open or closed with zero particles, a blocked close was a full-volume error with no hint, and standing in an open door/gate/trapdoor cell the crosshair found no slab at all — tap-use was a silent no-op in both orientations (probe669b target null, audio empty). One toggle helper now serves aimed and standing-in-it empty-hand use: opening pitches up (1.14), closing down (0.88), both burst wood dust, and a blocked close soft-answers (vol 0.5) with grey dust and an action-bar hint naming the doorway/trapdoor/gate. The chest lid was static shut while the panel was open (panel-hidden shots identical to closed) and a partner saw no lid move; open chest/ender lids now swing up over a dark/glowing mouth in the mesher, barrel tops lift, local open/close broadcasts the lid and a partner's lid answers with a distance-attenuated creak and dust (remote lids expire unless heartbeat-refreshed, so a disconnect cannot stick one open). A blocked chest lid and daytime/monster bed refusals were full-volume with zero particles, and the daytime respawn-set line was replaced by the sleep refusal in the same tick; errors are soft with dust, respawn-set bursts white particles and its line survives in the refusal message. Clean: door/trapdoor/gate models and swing states, chest panel both orientations, barrel/ender open-close pitches, sleep skip to dawn, night dark. Shell + world; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.666 — lever-button-plate-piston-cues

Lever, button, pressure-plate and piston cues answer back (probe668/668d/668e, portrait+landscape, screenshots eyeballed). A dropped item resting on a stone pressure plate did not trigger it — the lamp stayed dark until a pig stood there; drops now press plates like players and mobs. The plate itself was pixel-identical pressed or not, and its first scan clicked pitch 0.9 for an unpressed plate; pressed plates now sink and warm red in the mesher, first sight is silent, and real transitions click distance-attenuated with dust. Lever toggles and button presses burst zero particles (click + pop only) and re-pressing a button mid-pulse was silent; levers now spark redstone on power-up and puff grey on cut-out, buttons spark on press, dust on release, and soft-answer a re-press. A piston that could not push (bedrock in the probe) refused in silence, reading as a dead lever; it now gives one strained clunk and grey dust per power-on. Clean: lever wire 15 + lamp on/off, button 1s pulse + lamp, plate player/pig press, piston push/retract leaving the stone, sticky pull-back, night dark. Shell + world; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.665 — lead, saddle, bucket and bottle cues

Bucket, bottle, lead, name-tag and saddle cues answer back (probe667/667b, portrait+landscape, screenshots eyeballed). Lead and saddle simply did not exist — /give lead and /give saddle gave nothing, no recipe, icon or model. They do now: a lead (243, 4 string + slimeball = 2, Minecraft shape; coil-and-clip model/icon, rope-creak clip synth) clips onto a passive mob or villager, which follows its holder at a trailing pace on a visible sagging rope (cylinder segments — the first 1px line rope was invisible in both viewports); re-use unclips and returns the lead, past 12 blocks it snaps and drops, death drops it, remote attach/saddle route to the mob owner and the rope renders to a remote holder. A saddle (244, 3 leather + 2 iron — loot-only in Minecraft, craftable here since there is no dungeon loot yet; seat/pommel/flaps/stirrups model and on-pig visual, leather-thump buckle synth) goes on an adult pig; tap/right-click rides it (W go, A/D steer, S brake/reverse, Jump off; simulation transfers to the rider like boats, sitting state broadcasts, tp/death dismount). Bucket pouring down at a same-fluid source stacked a second source on top and flooded the deck (lava likewise), defeating the documented pour-into-source rule; same fluid is now the pour cell, so it empties with splash/sizzle and particles instead of a block-place thud, while water into lava still forms rock. Scooping lava splashed like water (sizzles lower now), ocean scooping had no particles, and dry bucket/bottle errors were full-volume (soft 0.5 now). A glass bottle refused flowing water and filled with zero particles; it fills from any water with a droplet burst, lava/dry soft-error and keep the bottle. Name-tag unnamed error softened and remote naming now hearts/voices locally instead of silence. Jade cover (announced): js/game.js /give names for stripped oak log, dirt path, lead and saddle plus the numeric id cap to 244 — /give lead|saddle|stripped_oak_log|dirt_path all said "Unknown block". Clean: bucket scoop water/lava, pour on dry deck, bucket on flowing refused, name-tag plate/consume, night dark. Shell + world + audio + Jade game.js cover; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.664 — quality overhaul axe-strip-shovel-path-tool-cues

Axe-strip, hoe-till, shovel-path and flint-fire cues answer back (probe666/666b, portrait+landscape, screenshots eyeballed). Axe use on a log and shovel use on grass/dirt were silent no-ops — no block, sound, particles, wear or hint in either orientation; Minecraft's stripped log and dirt path simply did not exist. Now an axe strips a log into a stripped oak log (new block 241, pale bleached side, ring top, bark-chip burst, strip scrape, 1 wear; crafts 4 planks, smelts to charcoal, burns and mines like a log, re-stripping answers a soft error) and a shovel flattens grass/dirt into a dirt path (new block 242, 15/16 tall so feet rest a step lower, pale worn tint, earth dust, path scrape, 1 wear, drops dirt, clear-above and adventure guards like the hoe). Hoe tilling thudded exactly like placing a block with a full 26-particle break burst; it now scrapes with low earth dust. Flint & steel on an already-burning block played the full ignite strike before admitting it was already burning, and a successful strike showed no sparks (only ~4 late embers); already-burning now soft-errors with no strike or wear, and success bursts orange sparks on the struck face. Axe/shovel also count as use items in both hands, so offhand strip/path works and a main-hand axe no longer falls through to the offhand. Clean: hoe till grass/dirt + blocked-above/stone errors, flint planks/leaves/log/TNT ignition and wear, fire spread/burn-out, night dark. Shell + world + audio; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.663 — bow-arrow-shield-sweep-cues

Bow, arrow, shield and sword-sweep cues answer back (probe665/665b, portrait+landscape, screenshots eyeballed). A shield block burst its 26 white sparks at the player centre — inside the first-person camera and shield, so both block screenshots showed no sparks at all; sparks (and axe-disable wood shards) now burst on the shield face in front of you, and the block thunk scales with the hit absorbed. A sword sweep had no cue of its own (hit thud + baas only) and its knockback boost of 0.7 was clamped to at least 1, giving swept sheep a full direct-hit knockback instead of a clip; the sweep now whooshes with a white arc burst across the crowd, clips instead of launching, and only counts hits that actually landed. A 0.15-power bow lob twanged and thudded at the same full volume as a full draw, and an arrow dropping out of a dead mob thudded full a second time; bowShoot and block arrowHit now scale with draw power and impact speed. A stuck arrow vanished after 10 seconds — the probe's half-draw arrow was gone before the walk-to-wall pickup leg; stuck arrows now linger 60 seconds for pickup (remote visuals stay 4). Clean: bow tap no-shot, draw FOV tighten to 63 and walk-slow 1.47 b/s, full-draw creak, arrow stick/pickup, shield raise/frontal/behind/axe-disable/hostile-arrow deflect with no HP loss, sweep damage (3 sheep 8 to 7 HP), night dark. Shell + audio only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.662 — step-camera-landing-sprint-crouch-cues

Movement cues answer back (probe664/664b, portrait+landscape, screenshots eyeballed). Stepping up a slab or stair snapped the first-person camera +0.5 in one frame (maxCamStep 0.52/0.49 against a 0.03 walk bob); the step is now banked as a camera offset that eases out, Bedrock-style, with jumps and falls excluded. The Sprint and Crouch buttons only lit for their own toggle — keyboard/joystick/double-W sprint and Shift crouch left them dark with aria-pressed=false while actually sprinting (5.61 b/s, FOV 77) or crouching (eye 1.27); they now light for toggle or actual state. Every landing thudded at full volume: landing your own jump (1.25 blocks) read the same as 2-, 5- and 10-block falls, and stepping down a full block landed in silence. Landing thud, dip, squash and dust now scale with height — a jump-height landing is a soft step, a 1-block drop scuffs, and a partner's landing dust scales with fall speed instead of 18 particles for every jump. Sprint dust spawned at the block centre under the model and barely read in the sprint shots; it now kicks up larger behind the heels, and ground dust generally bursts at the feet. Clean: walk/sprint speeds and FOV kick, jump arc, fall damage (5 blocks = 2 HP, 10 = 7), auto-jump onto a full block, crouch speed/eye/footstep volume, pool-entry splash with no land thud. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.661 — boat-swim-ladder-sneak-cues

Boat, swim, ladder and sneak cues answer back (probe663/663b, portrait+landscape, screenshots eyeballed). Rowing into a bank at speed 5.44 stopped dead with only the rowing splash — no thud; a bank hit now thuds, splashes at the bow and jolts. Reversing and turning in place rowed in silence (oars asymmetric, audio empty) and stepping off the boat was silent too; wake/oar effort now counts turn and reverse, a partner's oars attenuate instead of muting, and dismount splashes. The rider sat buried in the hull — the rowing shot showed head only — and now sits on the seat with torso clear, and the water mode no longer reads 'swim' while riding. Swim-stroke crumbs spawned a block under the surface and barely read; they splash at the waterline now, wading (silent) splashes per stride, and a partner swimming gets wake + attenuated splash. Climbing, crouch-holding and sliding a ladder were all silent with zero particles; a rung creak + wood dust now answers per block travelled (holding still stays quiet), and a partner climbing answers attenuated too. The sneak edge-stop refused in silence, reading as stuck; pushing into it now scuffs with dust at the toes. Clean: rowing wake/oars/lean, swim splash cadence, ladder climb/hold/slide speeds, night dark. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.660 — mob-cues-trade-breed-burn-fuse-climb

Mob cues answer back (probe662, portrait+landscape, screenshots eyeballed). A villager only stood still for 4s after its trade panel opened, then wandered off mid-panel and trades failed 'wandered off'; it now stands and faces you while the panel is open, an open panel refreshes when stock restocks, and the trade sparkles/nod/voice replay on panel close (they played behind the full-screen panel and expired before a phone player closed it). Breeding: the birth voice was full volume anywhere and the XP orbs spawned at the player instead of the parents; both now sit at the baby, attenuated, with a pink pop burst, and growing up was a silent scale pop (probe audio empty) — it now bursts green with a pitched-down voice. Daylight burn ticked zombie groans and skeleton rattles at full volume every 500ms at any distance (the far zombie read the same vol as the near skeleton); environmental voices now attenuate and throttle, burn puffs are orange embers instead of hurt-red, and mob death voices attenuate too. A creeper's fuse swell never showed on the owner's screen (the swell timer was only set on the remote copy) and defusing answered with nothing; the owner swells now, defuse fizzles with grey-green smoke, and a partner's fuse hiss attenuates. A climbing spider stayed flat against the wall, silent, with zero particles (probe y25 to 31); it now pitches nose-up the wall with scuttle dust and soft ticks, derived from vertical speed so both clients see it. Clean: daylight flames on both undead, trade panel both orientations, love hearts and baby model, night dark. Shell only; guest world edits persist live (verified 0.0.0.659), guest player data still unsaved.

## 0.0.0.659 — lightning-rain-ender-cues

Lightning, rain and endermen answer back (probe660, portrait+landscape, screenshots eyeballed). Thunder was full volume at any distance — a strike 40 blocks away rumbled at vol 1, same as one 8 blocks away — and a second strike overwrote the pending rumble; thunder now queues per strike with distance volume (shelter still muffles it). The bolt was a single 1px line for 0.28s, gone before a phone eye caught it, bursting lava-orange at the strike point; it now has an offset glow twin, a longer fade and a white/blue electric burst. Rain landed silently, drops vanishing at roofs and ground with zero particles open or sheltered; sparse pale splashes now mark where rain lands near you, throttled so they never evict other bursts. An enderman under a roof at y55 still counted as rain-wet — its shelter scan capped at the old world height — blinking and taking damage under cover (hp 39 to 27 in the probe); the scan reaches the full height now, and the zombie/skeleton daylight shelter scan had the same stale cap. Its blink burst glow-block yellow with the teleport at full volume wherever it landed; both ends burst ender-purple now and the teleport (and the stare scream) attenuate by distance, as does a partner's ender-pearl arrival on your client. Clean and staying: placed/held torch glow at night, ender-chest glow, rain shelter muffling, night dark. Shell only; guest world-edit persistence from 0.0.0.655 is unchanged and still waits on the Azure/Gold SQL for live anon writes (no live persistence claimed).

## 0.0.0.658 — falling-fluid-reed-snow-cues

Falling blocks, fluid rock, reeds and snow answer back (probe659, portrait+landscape, screenshots eyeballed). Sand, gravel and a falling anvil all landed with the generic block-place thud and zero particles; sand/gravel now land with a soft grain thud and a dust burst in their own colour (pop included, partner's landing cued on the remote copy too), and the anvil clangs. Sand breaking on a torch (the classic trick) was completely silent; it dusts and thuds as it drops back to an item, torch untouched. Water meeting a lava source formed obsidian as a silent swap — zero audio, zero particles; rock formation (obsidian, and the same branch for cobblestone/stone) now steams with white puffs, ember flecks and a sizzle, derived on every client so both players hear it near, while wash-away and flow churn stay silent. A sugar-cane stack whose support was mined popped silently; it rustles with green bursts per segment (crop support-pop likewise, tinted). Mining snow read as breaking stone; it crunches with a white powder burst. Supported sand staying put was clean and stays. No cactus block exists in the game, so reeds were the cactus/reeds leg. Shell + audio only; guest world-edit persistence from 0.0.0.655 is unchanged and still waits on the Azure/Gold SQL for live anon writes (no live persistence claimed).

## 0.0.0.657 — crop-bonemeal-sapling-leaf-grass-cues

Farming and trees answer back (probe658, portrait+landscape, screenshots eyeballed). Bone meal on a crop or sapling played the generic block-place thud with a leaf-green burst indistinguishable from decay; it now shakes powder with a rising sparkle and bursts pale-green fertilise motes (mature/wrong-target refusals were clean — error, not consumed — and stay). A sapling growing into an oak, by bone meal or random tick, also thudded like a placed block; it whooshes leafily with green bursts up the trunk, attenuated so a far random-tick grow is not full volume. Leaf decay was completely silent — particles only; unsupported leaves now rustle softly as they go, attenuated and throttled. Grass spread, natural crop growth and sugar-cane growth were silent swaps/pops; each now pops with a small green sparkle and an attenuated rustle. Harvesting a crop read as breaking a block; it rustles with a burst in the crop's own colour, golden when mature. Shell + audio only; guest world-edit persistence from 0.0.0.655 is unchanged and still waits on the Azure/Gold SQL for live anon writes (no live persistence claimed).

## 0.0.0.656 — potion-fishing-shear-milk-egg-pearl-cues

Potion, fishing, shear/milk and egg/pearl cues answer back (probe657, portrait+landscape, screenshots eyeballed). A drunk potion gave zero particles and only a gulp — speed/healing/harming now burst tinted effect swirls (the potion's own colour) with a sparkle chime, and an effect wearing off was completely silent: it now sighs softly with pale puffs as its chip leaves (milk clearing effects keeps its own drink cue, with white puffs, no double sigh). Fishing: the bite used the same splash as the bobber landing, a missed bite clicked like UI, and every reel splashed whether it caught or not — the bite now double-plips with a bigger spray and a "Bite! Reel in!" action bar, a missed bite splashes softly, a catch splashes with spray at the bobber, and an early or on-land retrieve just whooshes dry. Shearing was a snip while the sheep silently slimmed: wool puffs and a baa now mark it; milking a cow adds white puffs to the moo. A dry egg splat sounded like a block breaking — it cracks like shell now (water still splashes). Ender pearls left no trail and burst glow-block yellow on arrival: the flight trails ender-purple and both departure and arrival burst purple. Shell + audio only; guest world-edit persistence from 0.0.0.655 is unchanged and still waits on the Azure/Gold SQL for live anon writes (no live persistence claimed).

## 0.0.0.655 — guest-world-edits-persist

Guest world edits persist (Azure correction, superseding the guest-local-only interpretation): guests can change the shared world, and only their location, inventory and other player data are not saved to an account/Supabase. Probe656 confirmed the defect on 0.0.0.654 — a guest place, break and fill sent zero world_blocks writes, and a fresh signed-in rejoin (local data wiped) saw none of it. The shell now reports a world_blocks writer mode ('account' via supabase-js, 'guest' via direct anon PostgREST with updated_by sent null, so a stale account session on the device is never credited and a previous account attribution clears on cells a guest changes); world.js queues and flushes guest place/break/fill/clone edits through that route, broadcasts them db:true, and no longer marks guest-origin cells local-only. Guest player data is unchanged: no player_state reads or writes for guests, location/inventory stay device-local. supabase/schema.sql gains the anon insert/update policies and grants (updated_by must be null; no anon delete — breaks are air tombstones and reset cleanup stays authenticated). Live RLS check 2026-12-28: anon select works, anon insert/upsert currently return 401/42501, so the exact SQL in the schema must be run in the Supabase SQL Editor before live guest writes land; until then guest edits broadcast live and stay in the local overlay, and the client route is ready. cmd656 ALL PASS against an in-memory world_blocks store (guest place over an account row, break tombstone, fill pillar, signed-in and guest fresh rejoins seeing the edits, guest inventory/location not restored from any server row, zero player_state requests), guest join, zero page errors. Caveats: headless only, fake account session, staged platform, no second client, no phone/FPS claim; live persistence waits on the SQL above.

## 0.0.0.654 — gear-break-equip-shield-bow-mob-cues

Tool/armour break, armour equip, shield raise/lower/block, bow full-draw and arrow hit, and mob hurt/death cues probed fresh (probe655, portrait+landscape, screenshots eyeballed). Six confirmed defects fixed. A held tool breaking, an armour piece breaking and an offhand shield breaking all played the generic block-break thud with zero particles, and boots breaking from fall wear were silent; gear now snaps (original synth in js/audio.js) with material-coloured shards at the player. Equipping armour by hand played the UI click with zero particles; it now clinks/rustles by material with flecks, and shift-click equip/unequip and cursor pick-up/place on armour slots answer the same way (unequip pitched down). Raising and lowering a shield were silent and an axe disable played block-break; raise/lower now thump (lower only on a real release, so death/quit/swap cleanup stays silent) and axe disable answers lower with wood shards, while a blocked hit keeps its shield thunk and sparks. A full bow draw ticked with the UI click; it now creaks pitched up. An arrow hitting a mob gave no hitmarker (melee and PvP arrows did) and mob hurt was voice plus red flash with zero particles, death reusing the hurt voice at the same pitch; arrow-on-mob now shows the hitmarker (red on a kill, melee kills too), hurt puffs red, and death answers with a pitched-down voice and a second burst. Clean: shield frontal block, knockback reduction, shield wear and axe-disable timing, bow draw/shoot, arrow flight/stick, armour points, mob flee/loot/XP, shield/bow/armour models both orientations. cmd655 ALL PASS, guest join, zero page errors. Caveats: headless only, guest local, staged platform/mobs, audio by spy, no second client, no phone/FPS claim.

## 0.0.0.653 — anvil-grind-carto-chest-bed-death-cues

Anvil/grindstone/cartography feedback, chest open/close, bed/sleep and death/respawn cues probed fresh (probe654, portrait+landscape, screenshots eyeballed). Six confirmed defects fixed. Anvil repair, grindstone disenchant and cartography zoom/clone all played the generic craft chime with zero particles, and every station opened with the block-place thud and closed silently; anvil work now clangs (original synth in js/audio.js) with sparks at the anvil, grindstone work scrapes with stone/magic dust, cartography rustles paper with flecks at the table, and station open/close answer at lower pitch/volume (close only when the panel was actually open, so death/quit/sleep cleanup stays silent). Chest, barrel and ender chest lids opened with block-place and closed silently; they creak open and thud shut (ender lower, barrel higher) with lid dust. Sleeping played block-place with zero particles and waking was silent; bed now settles with a soft descending cue and wool dust, waking answers pitched up. Death played only the hurt tick and respawn was silent — the death and respawn synths existed but nothing ever played them; death now plays its falling line and respawn chimes with a glow burst. Clean: anvil repair maths (durability, ingot, XP level), grindstone strip +15 XP, cartography zoom/clone consumption, chest/barrel/ender panels, bed daytime refusal and night skip to dawn, death screen and respawn health, panels/models both orientations. cmd654 ALL PASS, guest join, zero page errors. Caveats: headless only, guest local, staged platform/stations, audio by spy, no second client, no phone/FPS claim.

## 0.0.0.652 — gate-clack-piston-dust-smelt-eat-levelup

Redstone piston/door/gate/trapdoor/lamp feedback, furnace smelting visuals, XP/level-up and eating/hunger feedback probed fresh (probe653/653b, portrait+landscape, screenshots eyeballed). Five confirmed defects fixed. A level-up played the generic craft chime — the levelup synth existed but only a world reset ever played it — with zero particles; it now plays levelup with a green/gold burst at the player. Eating bread (and golden apple) played craft with no crumbs, and milk played craft instead of drink; food now crunches (original synth in js/audio.js) with food-coloured crumbs, milk gulps. Smelting played craft with zero particles and the furnace never reacted; it now whooshes/crackles with flame and smoke at the nearest furnace (furnacePos helper, VoxFurnace.pos). Fence gates and trapdoors, manual and redstone-driven, played the generic block-place thud while doors already creaked; they clack woodenly now. Pistons extended/retracted with sound and pop but zero particles; shove/retract dust now puffs at the head. Clean: wire power 15 and decay path, piston push/retract, door both halves, lamp lit glow at night, gate/trapdoor states, smelt fuel/XP/inventory maths, hunger +5 bread and hunger/XP HUD both orientations, eat viewmodel raise. cmd653 ALL PASS, guest join, zero page errors. Caveats: headless only, guest local, staged platform/circuits/furnace, audio by spy, no second client, no phone/FPS claim.

## 0.0.0.651 — fire-flames-tnt-smoke-station-feedback

TNT/explosion visuals, fire spread, enchanting/brewing effects and villager trade feedback probed fresh (probe652/652b/652c, portrait+landscape, screenshots eyeballed). Five confirmed defects fixed. Block fire was invisible: the flame cross-planes sat at the cell centre inside the opaque block, so a burning planks/wool/leaves wall showed no flame day or night while it spread and burned away — flames now lick all four faces (scale floored at 1 so flicker cannot pull the planes back inside, caught by probe652c), sway instead of spinning through the block, shed rising embers, and burning blocks join the pooled glow lights so fire lights the night (the glow scan also still capped at y63; it reaches 95). Primed TNT hissed and flashed with zero particles for the whole fuse; it smokes now, and blast smoke lingers ~1.4s instead of vanishing inside 0.85s. Enchanting played the generic craft chime with no particles; it has its own rising glyph chime (original synth in js/audio.js) plus a glow/lapis burst at the table. Brewing bubbled only in audio; a bubble burst now rises at the stand. A normal villager trade reacted with nothing but XP orbs (hearts were level-up only); happy sparkles and a head nod now answer every trade. Clean: TNT flash/hop/chain/crater/drops/knockback, fire spread/burn-out/rain rules, enchant offers/costs, brew options, trade stock/XP/level-up, panels both orientations. cmd652 ALL PASS, guest join, zero page errors. Caveats: headless only, guest local, staged platform/wall/stations, audio by spy, no second client, no phone/FPS claim.

## 0.0.0.650 — mining bar and swing, tall placing and farming, boat wake

Block breaking/placing feedback, boat and farming growth visuals probed fresh (probe651/651b, portrait+landscape, screenshots eyeballed). Five confirmed defects fixed. The mining progress bar never showed: CSS keeps #crack-bar display:none and updateBreaking only set opacity/width (computed display none at 65% progress, both orientations) — it now displays while mining and hides on stop/break with no 100% ghost. The arm only swung when the block finally broke, so a long obsidian mine was a frozen hand over cracking stone (swingSeq stayed 0 for the whole hold); it now swings on a 0.28s cadence while progress advances, and swingSeq rides player state so the partner sees it too. Placing still capped at the old build height: plain blocks, slabs/stairs and doors errored at y69 although world height rose to 96 in 522 — all three now place to 96 (message updated), and the tall-adjacent sync bounds followed (remote drops/chests/fire, sand fall, import sanitiser keeping tall edits/chests). Farming: the growth tick scanned only to y46, so a farm above that never grew (tall wheat/carrot tick grew 0); it scans to 95 now, stage advances pop visibly instead of a silent swap, and crops mesh as three offset narrow crossed stalks instead of one wide slab that read as a solid golden/green block. Boat: placing on water and stepping aboard played the block-place sound and rowing at speed 5 was silent with zero wake particles; placement/mount splash (land placement still thuds), a throttled wake of water crumbs plus soft oar splashes runs while under way (partner boats show the wake too), and a parked boat no longer keeps its rowing speed (dismount zeroes it, parked speed decays — remote oars no longer row on forever). Clean: crack stages/bar fill, dig ticks, place pop/swing, crop stage heights/tints and growth, boat oars/lean/bob. cmd651 ALL PASS, guest join, zero page errors. Caveats: headless only, guest local, staged platform/basin/farm rows/tall stage, creative for tall placing, audio by spy, no second client, no phone/FPS claim.

## 0.0.0.649 — weather blend, rain lands on roofs, clouds unfogged

Weather, sky, sun/moon/stars and clouds probed fresh (probe650/650b, portrait+landscape, screenshots eyeballed; dawn/dusk sun, midnight moon/stars and pre-dawn were clean). Four confirmed defects fixed. Clouds were fogged out: the cloud material had fog on while scene fog far is 32-84 and the layer sits at y104, so clouds washed to the horizon colour from the ground — the noon portrait sky was near-cloudless and even flying at y92 showed none; clouds are now unfogged like stars/sun/moon, denser and bigger (14 touch clouds over the 340 tile covered ~1.6% of the sky; now 36, still one merged geometry drawn twice), and storm clouds darken to grey instead of reading as white scraps against a grey sky. Rain fell through roofs and vanished when sheltered: streaks were player-relative with no collision, so they fell inside huts, while standing under a roof hid all rain including the rain outside the opening. Drops are now world-anchored (parallax as you walk), land on the top block of their column (roof, ground, water surface, canopy; column tops cached 750ms), and sheltered players see the rain outside while indoors stays dry and the rain audio stays muffled. Weather snapped: sky grey, sun/hemi dimming, exposure, fog and full-opacity rain all landed in one frame on a mode flip; grey, dimming, exposure, fog pull-in and rain opacity now ease over ~2-3 seconds in both directions. The shelter and fire-exposure scans still stopped at y64 although world height rose to 96 in 522, so tall roofs did not shelter; both scan to 96 now. cmd650 ALL PASS, guest join, zero page errors. Caveats: headless only, guest local, staged stone hut/platform, creative, audio by spy, column-top cache can lag a just-placed roof by up to 750ms, no second client, no phone/FPS claim.

## 0.0.0.648 — particles-cues-projectile-fluid

Particles, audio-visual cues and projectile/fluid timing probed fresh (probe649/649c/649d, portrait+landscape, screenshots eyeballed). The big find: every particle burst read pale beige on the default hyperreal pack — particleTexture hard-coded 64px atlas tiles (hyperreal tiles are 128px, so it sampled the wrong tiles), had no sRGB colour space (washed-out), and water/lava particles used the glow atlas tile (pale yellow splashes/embers). Tile size now comes from the pack image, the texture is sRGB, and fluid particles keep their blue/orange material colour; the particle row now reads planks/gravel/glass/leaves/wool/water/lava/glow distinctly in both orientations. Wrong-material bursts fixed: fishing splash was planks crumbs and the bite gravel (now water), bucket pour was glass crumbs (now the poured fluid, scoop splashes too), shield-block sparks were leaves-green (now white), egg splat was gravel (now white shell). Wrong cues fixed: egg/pearl/fishing-cast throws played bowShoot and pearl played teleport on throw (now swing whoosh, teleport only on landing), egg splat played splash on dry ground (now break, splash only in water), bucket pour/scoop played block place (now splash), drop pickup and drop throw played the UI click (now pickup/swing), bobber landing played click (now a soft thud). Projectile/fluid physics: thrown eggs and ender pearls now drag in water with an entry splash and burn up in lava (segment-scanned so low-FPS steps cannot tunnel through a fluid layer; a pearl no longer teleports you into lava, an egg no longer hatches in it), matching arrows/drops. The fishing bobber no longer sinks through deep water and pops up (entering a water column floats it at that surface) and a landed bobber rests on the ground instead of hovering. Clean: particle cap/decay, arrow air/water entry, bucket water/lava flow spread, shield block, drop pickup. cmd649 ALL PASS, guest join, zero page errors. Caveats: headless only, guest local, staged basins/platform, creative, audio by spy, timed samples sparse at headless frame rate, no second client, no phone/FPS claim.

## 0.0.0.647 — Guest shared-world read routed direct anon REST

Priority guest world_blocks read fix. Diagnosis: the live table is readable by guests — anon PostgREST select with the publishable key returns the shared rows (208 at check time) and supabase/schema.sql already grants select to anon with a public select policy, so no RLS/SQL change is needed. The fragile part was the client route: shared-edit reads went through the supabase-js client, so they silently never happened if the supabase-js CDN script failed to load, if a stored/expired auth session poisoned the request, or if the menu-time region fetch failed while the guest then stood still (retry only fired on chunk change or the joined-only 60s resync). A fresh guest with a working transport did load 115 shared edits around spawn, marker included. Fix: world_blocks reads now route direct anon PostgREST GET with the publishable key (GET-only, independent of the CDN script, stored session and Realtime join state), the shell always passes that read route, joining resyncs shared edits at the real spawn, and a failed region fetch retries while stationary. Guest data stays local-only per Azure's decision: no guest writes to Supabase (write queue remains account-gated), verified by request log. Verified headless both orientations with the supabase-js CDN blocked and a stale session in storage: guest sees the signed-in edits + diamond marker/glow/glass/cobble, no save failure, zero page errors; and against the live table through a harness-proxied transport (this VM's Chromium cannot reach Supabase directly) a fresh guest loaded 115 live shared edits including the sugar-cane marker rows with no supabase client at all. cmd648 ALL PASS. Caveats: guest local, marker rows served by the harness in the assertion run, live run transport proxied by the harness, Realtime join still needs the CDN script on a normal network, no second client, no phone/FPS claim.

## 0.0.0.646 — Physics feel: lava stays lava, splash/footstep/swim cues

Probe647/647b physics movement/fluid/projectile feel with timed measurements + particles/sound-visual cues (portrait 390x844 + landscape 844x390, screenshots eyeballed): walk/sprint/sneak/diagonal/back/strafe steady speeds, jump apex and sprint-jump, 20-block fall, splashdown and walk-in water entry, swim/sprint-swim/dive/refloat/swim-up, wading, lava idle/move, full- and half-draw bow, arrow flight/stick/water entry and egg impact, with an audio spy and particle counts. Clean: steady speeds measured exact (walk 4.32, sprint 5.61 with ground dust, sneak 1.31, diagonal normalised 4.29, swim 2.78, wade approaching 3.11), jump apex 1.238 blocks with jump/land cues, full draw reaches power 1 with the click cue and the arrow leaves at ~52 b/s (49.7 sampled mid-flight) and sticks tip-first, egg throw/impact cues present. Defects confirmed and fixed: (1) anyone in lava was teleported out within 600ms — the frame unstick reused the spawn validator, whose lava check read swimming in lava as being stuck in geometry, so a drop into a lava basin landed you on the basin wall both orientations and lava could never really be swum in; the unstick now ignores lava while spawn/teleport/login still refuse it. (2) Splashdown and walking into water played the block-place sound with 26 glass-coloured particles; entry now plays the splash sound with water-coloured particles scaled by plunge (sneak-wading in stays quiet). (3) Standing in lava spawned a 26-particle glow-yellow burst every physics step (182 particles in two headless frames, constant cap churn) with no entry cue; now throttled lava-orange embers plus an ignite cue on entry. (4) The footstep sound existed but was never wired and swimming was silent; distance-stride footsteps (quiet while sneaking) and periodic swim-stroke splashes with small water particles now play. (5) Arrows entered water silently; they splash on entry. Shell only, no Jade files covered. cmd647 ALL PASS, guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, flat setBlock-staged platform with built water/lava basins, creative mode (lava damage not re-tested), keyboard input held in slow-motion headless time so speeds are steady-state velocities, audio verified by spy not by ear, no second client, no phone/FPS claim.

## 0.0.0.645 — Generic-cube blocks and HUD glass/gem verified clean

Probe645 remaining generic-cube blocks held/drop (glow/snow/gravel/brick/stone vs cobble/bedrock/dirt/sand/glass/wool/stone-bricks controls) + HUD/hotbar glass/gem worst-case (portrait 390x844 + landscape 844x390, screenshots eyeballed): world reference rows, main-hand cycle, offhand quartet (glow/snow/brick/stone), third-person front (glow/snow/gravel/brick/stone/cobble), ground drops counts 1/64 day and night, held glow/snow/stone at night, and survival HUD worst-case (hotbar glass + diamond/emerald/gold/lapis/iron/coal/redstone blocks x64 + long-named enchanted sword, glass offhand x64, full diamond armour, XP 999, all 9 effects infinite amp 9, 4 long-named bossbars, scoreboard sidebar, long chat toasts, damage action-bar, selected glass/sword/diamond). Clean throughout, no defect confirmed and no code change: held/offhand/third-person/dropped glow is the bright golden cube of the world block day and night, snow carries the world block's white cap over snowy-dirt sides, gravel dark speckle, brick red courses and stone smooth grey each match their world block and stay distinct from cobble/bedrock/sand; drop stacks show offset copies at 64 and single cubes at 1; hotbar glass framed pane + all 7 gem-block badges and the sword badge hash distinct with 64 counts readable, glass offhand badge matches, gold hearts on their own row, XP 999, effects chips and bossbars in frame with nothing off-screen either orientation (the only rect overlaps are the known 642 ones: XP bar on the hotbar top edge, effects/bossbar container corners, transient chat toast over the fourth bossbar label in landscape). cmd645 ALL PASS, guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, blocks setBlock-staged on a flat platform, drops spawn-staged with pickup delay, HUD state seeded via inventory/effects/bossbar/scoreboard commands, offhand screenshot-verified, no second client, no phone/FPS claim.

## 0.0.0.644 — Furnace, lamp, obsidian and farmland read true in hand and on the ground

Probe644 remaining world-tinted blocks held/drop (obsidian/farmland/furnace/TNT/redstone lamp lit+unlit/white wool vs dirt/bedrock/cobble/glow/glass controls) + chest/station glass/gem badge rows (portrait 390x844 + landscape 844x390, screenshots eyeballed): world reference rows, main-hand cycle, offhand quartet (obsidian/furnace/lamp/TNT), third-person front (obsidian/farmland/furnace/lamp/TNT/wool), ground drops counts 1/64 day and night, full chest + pack grids (glass, iron/gold/diamond/emerald/lapis/coal/redstone blocks, all 7 ores, obsidian/farmland/furnace/TNT/lamp/wool/glow/cobble/stone bricks/mossy/cracked/chest/ender chest x64), and station rows (enchanting lapis cost, anvil diamond repair, toolsmith/cleric master trades emerald/diamond/lapis/glow, brewing glow ingredient). Clean: TNT red band and wool puffs held/dropped, chest/pack glass framed pane + all gem/ore/target badge hashes distinct with no card overflow either orientation, station row icons present and fitting both orientations. Defects confirmed and fixed: (1) held/offhand/third-person/dropped redstone lamp was the identical untinted bedrock cube as obsidian, and furnace a red brick cube with no opening, while the world lamp is framed amber panes and the world furnace dark cobble with a black mouth and ember slit — both now share an original mini-model (furnace opening + ember, lamp framed panes, lit lamp bright) across viewmodel, offhand, remote/third-person held and drops. (2) Obsidian had no purple (untinted bedrock grey vs near-black purple world block) and farmland was plain dirt (world: dark moist tilled soil) — the shared held/drop tint table now carries their world-mesher tints (obsidian at mean jitter). cmd644 ALL PASS (26), guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, blocks setBlock-staged on a flat platform, drops spawn-staged with pickup delay, chest/station inventories seeded and panels opened via their APIs with a simulated master villager, offhand model screenshot-verified, no second client, no phone/FPS claim.

## 0.0.0.643 — Gem and ore blocks read true in hand and on the ground

Probe643 held/drop gem/ore blocks vs world tint + inventory/crafting glass badge (portrait 390x844 + landscape 844x390, screenshots eyeballed): world reference rows (iron/gold/diamond/emerald/lapis/coal/redstone blocks; coal/iron/diamond/gold/lapis/emerald/redstone ores; stone/cobble/stone-bricks/glass controls), main-hand cycle (all 6 gem blocks + redstone block, all 7 ores, cobble, glass), offhand quartet (gold/diamond/coal blocks, diamond ore), third-person front quartet, ground drops (gem blocks counts 1/64, ores x64, cobble) day and night, full inventory worst-case (glass offhand + glass/gem-blocks/ores x64 pack, diamond armour) and crafting search/grid for glass, diamond/emerald/gold/lapis/coal/iron blocks. Clean: inventory/crafting glass badge (framed pane in pack, offhand, craft rows, smelt row and 3 grid cells, both orientations), all 15 glass/gem/ore badge hashes distinct, inventory panel no horizontal overflow either orientation (creative counts hidden by design), craft rows/grids for gem blocks. Defect confirmed and fixed: the 642 held/drop tint table stopped at redstone/mossy/cracked, so every gem block and ore was the same neutral grey cobble/stone cube in main hand, offhand, third person and on the ground (material read [0.82,0.82,0.82] for all), while the world blocks read pale steel, rich yellow, bright cyan, vivid green, deep blue, near black and flecked stone; the shared tint table now carries the world-mesher tints for iron/gold/diamond/emerald/lapis/coal blocks and coal/iron/diamond/gold/lapis/emerald/redstone ores (ores at mean jitter), feeding viewmodel, offhand, remote/third-person held and drops from one table. cmd643 ALL PASS (39), guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, blocks setBlock-staged on a flat platform, drops spawn-staged with pickup delay, inventory seeded, offhand tint screenshot-verified (offhand model not exposed in VoxViewmodel.group), no second client, no phone/FPS claim.

## 0.0.0.642 — Held, dropped and HUD glass/redstone/mossy read true

Probe642/642b held/drop glass/redstone/mossy vs world + HUD/hotbar worst-case (portrait 390x844 + landscape 844x390, screenshots eyeballed): world reference row (glass wall + single pane, block of redstone, mossy/cracked/stone bricks, cobble, redstone ore, glow), main-hand cycle (glass, redstone block, mossy, cracked, stone bricks, cobble, redstone dust, redstone ore, glow, leaves, wool, obsidian), offhand trio, third-person front trio, ground drops at counts 1/64 (glass, redstone block, mossy, cracked, stone bricks, cobble, redstone dust, redstone ore, glow) day and night, and survival HUD worst-case (full hotbar glass/redstone/mossy/cracked x64 + long-named enchanted sword, healing potion, long-named map, compass, TNT, shield offhand, full diamond armour, XP 999, all 9 effects infinite amp 9, 4 long-named bossbars, long chat toasts, damage action-bar). Clean: redstone dust pile, glow/leaves/wool held models, hotbar counts/badges for redstone/mossy/cracked/sword/potion/map/compass/TNT, effects chips, XP 999, armour/hunger rows, long sword name ellipsising in portrait, no off-screen HUD elements. Defects confirmed and fixed: (1) held/offhand/third-person/dropped block of redstone was a grey cobble cube and mossy stone bricks identical grey to stone bricks (cracked the same), while the world blocks read deep red / green / dark — the generic held/drop cube carried no world tint; a shared tint table now matches the world mesher in viewmodel, offhand, third-person and drops. (2) Held/dropped glass was an opaque pale cube against the 641 framed see-through world pane; glass now alpha-tests its transparent tile interior (frame + streak only) with a pale edge outline in hand so it does not read as an empty fist. (3) Glass had no inventory badge, so its transparent atlas tile was a near-invisible diagonal in the hotbar; it now has a framed-pane pixel icon like the other blocks. (4) Absorption gold hearts appended to the 10-heart health row — clipped away in portrait and spilling over hunger/XP in landscape, even for a golden apple's 2 gold hearts; gold hearts now sit on their own row above health (capped at 10 icons with a count at high amplifier) and the armour row steps up clear of them. (5) Portrait bossbars sat with the first label under the top button row; they step below it. cmd642 ALL PASS, guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, blocks setBlock-staged on a flat platform, drops spawnDrop-staged, HUD state seeded via inventory/effects/bossbar commands, sidebar objective showed no rows for fake names (rows are real players only), no second client, no phone/FPS claim.

## 0.0.0.641 — Glass and station rows read true

Probe641/641b block models in world worst-case + station panel icons/rows worst-case (portrait 390x844 + landscape 844x390, screenshots eyeballed): stations south/north/close (crafting table, furnace, chest, barrel, ender chest, enchanting table, bookshelf, anvil, grindstone, cartography table, brewing stand, bed), redstone (redstone block, lamp unlit/lit, TNT, piston/sticky all facings + head, repeaters unpowered/powered all directions, lever on/off, button, pressure plate, dust line) south/north/top/close, shapes (doors open/closed both axes, trapdoors, fence/gate open/closed, ladder, torch, stairs all facings and oak/stone-brick/cobble/brick materials, slabs bottom/top/double), materials (iron/gold/diamond/emerald/lapis/coal blocks, all seven ores, stone/mossy/cracked bricks, brick, obsidian, glow, glass, leaves, wool, snow, grass/log/planks/dirt/sand/cobble), crops (wheat/carrot/potato stages on farmland, sugar cane, sapling), a 5x3 glass wall + single/corner glass day and night; station panels with worst-case contents (full chest/barrel/ender against a full station/potion/map pack, enchanting sword/book with 15 shelves, anvil book + 12 books and long-named map, grindstone 12 duplicates, brewing all bottles/ingredients across all 3 tabs, cartography long-named map at max zoom, master trades for all 6 professions) with icon-hash, row-height, scroll and overflow reads. Clean: station/redstone/shape/material/crop models, chest/barrel/ender/enchant/brew/carto/trade fit both orientations with no horizontal overflow, long anvil/grind lists scroll by design with close in view. Defects confirmed and fixed: (1) a glass wall was a faint dashed outline, near-invisible in daylight landscape — a solid wall reading as air; glass now meshes as framed panes (pale cyan-white edge bars on all 12 edges plus a diagonal streak per side, no pane fill, adjacent panes read as a grid). (2) Station panel rows were text/emoji only — trade give/get, brewing bottle/ingredient/result, cartography paper/empty-map costs and anvil/grindstone repair/combine items had no item icon, and the enchanting cost showed a diamond emoji for lapis lazuli; rows now carry the item's pixel/tile icon (potions tinted by kind), lapis included. (3) Block of redstone and mossy stone bricks shared one identical grey-block inventory/chest icon ('redstone' and 'mossy stone' both hit the stone material branch first); material order fixed, redstone reads red and mossy reads green. (4) Repeater torches read as orange mushrooms at close range; smaller, redder caps, brighter when powered. cmd641 ALL PASS (69), guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, blocks setBlock-staged on a flat platform, panels opened via their open APIs with seeded inventories and a simulated master villager, no second client, no phone/FPS claim.

## 0.0.0.640 — inventory-and-crafting-icons-read-true

Probe640/640b mob models worst-case + inventory/crafting icons worst-case (portrait 390x844 + landscape 844x390, screenshots eyeballed): passive sheep/sheared sheep/named long-name sheep/pig/cow/chicken/squid in a pool, all 6 villager professions, zombie/skeleton/spider/creeper/enderman under a shade roof on normal, baby sheep/pig/cow/chicken via remote state, yaw sweep; icon batches of 36 stations/gem-blocks/potions, 36 mixed stairs/slabs/fence/door/redstone/tools and 36 controls (basic blocks, tool/armour tiers, ores, gems), crafting search/grid for furnace/enchanting table/anvil/barrel/brewing stand/recovery compass/empty map with seeded ingredients, and smelt rows. Clean: mob models/professions/babies/hostiles, basic-block tiles, tool/armour/ore/gem icons. Defects confirmed and fixed: (1) pixelIconFor fell through to one identical brown block for furnace, enchanting table, anvil, cartography table, brewing stand, emerald/lapis/coal blocks, obsidian, slimeball, rotten flesh, flint and steel, recovery compass and empty map (same icon hash), and near-identical grey blocks for grindstone, redstone block and stone/mossy/cracked bricks; new station shapes (furnace mouth, enchanting book, anvil, grindstone disc, cartography map, brewing bottles, bookshelf spines, barrel bands) and material colours. (2) Barrel shared the chest icon, trapdoor the door, fence gate the fence, repeater the pressure plate, and stairs/slabs ignored material (brick = oak, cobble = stone brick); distinct shapes/colours. (3) Every potion kind shared one magenta bottle icon in inventory/hotbar/chest/offhand/drag ghost; tinted by kind like the 639 hand/drop models. (4) Smelt rows used the atlas tile (cooked meats as planks, cooked fish/iron ingot as cobblestone, charcoal as bedrock); badge icons like craft rows. (5) Wide inventory slots stretched square pixel icons 84%x84% and atlas tiles with them; contain/square-centred now. (6) Station crafting-grid patterns filled row-wise shapeless (enchanting table diamonds/obsidian/book in a line) and long grid labels painted over the search hint; Minecraft patterns for enchanting/bookshelf/anvil/grindstone/barrel/ender chest/cartography/brewing/ladder/fence/gate/door/trapdoor/compass/recovery/empty map, labels clamped. (7) A named mob's nameplate sat at hitbox height +0.16, half-buried in the wool/head top, reading as a faint sliver on a long-named sheep; raised clear and matched to player-plate size. cmd640 ALL PASS (59), guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, mobs spawnAt-staged (babies via remote state, hostiles under a roof on normal, squid in a built pool), inventories seeded, no second client, no phone/FPS claim.

## 0.0.0.639 — dropped-items-and-viewmodel-read-true

Probe639/639b dropped-item models on the ground + first-person viewmodel worst-case (portrait 390x844 + landscape 844x390, screenshots eyeballed): 36 ground drops in a 12x3 grid (TNT/bed/door, ladder/chest/enchanting table, bookshelf/anvil/grindstone, barrel/cartography/brewing stand, fence/gate/trapdoor, ender chest/stick x64/bow, rod/bread x64/carrot x64, seeds/wheat/egg stacks, sapling/leaves/stairs, slab/crafting table/furnace, glass/glow/diamond x64, healing potion/map/compass), 24 main-hand viewmodel items and 8 offhand items (shield/torch/map/water bucket/sword/TNT/bread/compass) cycled in first person. Clean: crafting table/furnace/glass tiles, map drawing, bow and offhand shield already read true. Defects confirmed and fixed: (1) the 638 mini-models never reached the ground — spawnDrop's model gate omitted them, so dropped TNT, bed, door, ladder, chest, enchanting table, bookshelf, anvil, grindstone, barrel, cartography table, brewing stand, fence, gate, trapdoor and ender chest were single planks/cobble cubes (parts=1); gate extended. (2) First person held the same blocks as indistinguishable planks/cobble/black cubes; viewmodel now uses the shared mini-models (plus sapling/stairs/slab). (3) Stick, seeds, wheat, egg, sapling, stairs and slab drops were generic cubes and bread/carrot plain spheres; new shared mini-models (also fixing remote held), leaves cluster too. (4) The offhand viewmodel item was one tile cube whatever it was — map/sword/compass/TNT read as cobble/planks cubes, water bucket as a glow cube, torch a flameless stick; real shared model in the left fist now. (5) Every potion rendered magenta whatever its kind; viewmodel and drops tint by potion type (healing red; remote held ids carry no kind, so those keep the shared colour). (6) Big model stacks showed one copy beside 3-cube generic stacks; model drops now show offset copies at 9+/33+ like generic cubes. cmd639 ALL PASS, guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, drops spawned via VoxDrops.spawn with pickup delay and viewmodel items seeded into hotbar/offhand (no second client, no real drop/pickup input), no phone/FPS claim.

## 0.0.0.638 — remote held items read true, station rows fit

Probe638/638b station panels worst-case + held items in remote hands (portrait 390x844 + landscape 844x390, screenshots eyeballed): full chest (27) and ender chest against a full named/enchanted/potion/map pack, master librarian/butcher/cleric trade (8 offers, mixed stock, restock timer), cartography with a long-named map at max zoom and at zoom-available, grindstone with 12 named multi-enchant duplicates, anvil with 12 named books + too-expensive held sword, enchanting book with 15 shelves, brewing all 11 bottles/ingredients across all 3 tabs; and 24 simulated remotes holding main+offhand combos (sword/shield, pickaxe/torch, axe/apple, shovel/bread, hoe/egg, shears/feather, flint-and-steel/water bucket, rod/lava bucket, bow/arrow, stick/milk bucket, boat/wool, planks/leaves, diamond/emerald, iron/gold ingots, book/enchanted book, map/compass, clock/recovery compass, potion/bottle, chestplate/helmet, name tag/paper, pearl/slimeball, TNT/bed, door/ladder, chest/enchanting table). Clean: chest/ender/carto/brew fit both orientations with no horizontal overflow and every button on top; long anvil/grind lists scroll with the close button staying in view. Defects confirmed and fixed: (1) bucket contents were hidden under the bucket model's closed top cap, so water/lava/milk buckets in a remote hand all read empty grey — open-ended bucket, contents disc at the rim, tilted so it reads front-on. (2) Compass/clock/recovery compass were plain coloured discs with no face or needle; dark face + needle added. (3) Map drawing, book cover and name-tag line sat on the viewmodel-facing side, so a viewer in front saw blank sheets; those models flip in third person. (4) Held armour was one plain cube per piece; shaped by slot (helmet dome, chestplate torso+shoulders, legging legs, boot feet). (5) TNT, bed, door, trapdoor, ladder, fence/gate, chest, ender chest, enchanting table, bookshelf, anvil, grindstone, barrel, cartography table and brewing stand held as indistinguishable planks/bedrock-tile cubes (their atlas tile), and the generic held cube used viewmodel materials with depthTest off, drawing through the holder; mini-models for those blocks (drops too) and world held cubes now depth-test. (6) Station rows: enchanting offers were 36px tall in short landscape (now 44px, card had room), master butcher/cleric trade scrolled 354px in a 353px landscape card (now fits), and 12-duplicate grindstone/anvil portrait lists tightened (scroll 1590→1280px and 1067→1000px; longer lists still scroll by design). cmd638 ALL PASS, guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, remotes simulated via ensureRemotePlayer + held/offhand ids (no second client), stations opened via their open APIs with seeded inventories, no phone/FPS claim.

## 0.0.0.637 — bow in the aiming hand, shield fronts the chest, nameplates readable

Probe637/637b remote-player poses (simulated remotes) + mob models close-up (portrait 390x844 + landscape 844x390, screenshots eyeballed): idle in diamond armour, walk, sprint, crouch-walk, bow draw, shield block, swim, fly, climb, row, sleep, fall, wave/dance/eat, swing/hurt/death, fishing bobber+line, burning flames, spectator invisible; sheep/pig/cow/chicken/villager/squid and zombie/skeleton/spider/creeper/enderman close-up (hostiles on normal under a shade roof, creative player). Clean: walk/sprint counter-swing and lean, crouch, swim stroke, climb reach, row/sleep/fall, emotes, eat, hurt flash, death tip, fisher line, flame overlay, spectator hidden, mob faces/models/gaits. Three defects confirmed and fixed: (1) bow pose was mirrored — the bow sits in the main hand but the pose extended the empty off arm and drew with the bow hand, so a drawing archer aimed an empty hand with the bow diagonal across their torso; main arm now extends, off arm draws, body blades the other way, and the bow model counter-rotates on draw so limbs stay vertical and the arrow points at the target instead of back into the archer. (2) Shield block raised the arm only 20 degrees, leaving the board hanging beside the thigh covering nothing; blocking arm now raises to front the chest and the offhand board faces forward. (3) Nameplates used a fixed 512px canvas and fixed sprite width, so short names (Gold, Azure) rendered tiny at conversational range while long names filled the plate; the canvas is cropped to the measured text and sprite width follows it, so every name gets the same readable text height (mob plates too). cmd637 ALL PASS, guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, remotes simulated via ensureRemotePlayer + pose fields (no second client), mobs spawnAt-staged, no phone/FPS claim.

## 0.0.0.636 — landscape crafting grid unwrapped, craftable-only hides dead smelt rows

Probe636 inventory/crafting flows (portrait 390x844 + landscape 844x390, real taps/keys, screenshots eyeballed): seeded 3 logs, E opened inventory, Crafting tab, search-typed each step and tapped recipe + grid output — planks x3 (12), crafting table, sticks, wooden pickaxe, ending 3 planks + table + 2 sticks + pick in both orientations; item search "plank" hit 3 stacks, drag sticks pack-to-hotbar, tap-pick/place logs, Sort merged 20+30 planks and topped hotbar 60 to 64 (pack 46, logs merged to hotbar 12), Drop removed one selected stick, E/Esc close and reopen clean. Two defects confirmed and fixed: (1) landscape crafting grid wrapped in its 250px column when pattern/output labels were long, dropping the output button below the pattern label over the search hint, and a search-filtered lone recipe stretched 118px tall filling the list; labels are capped so pattern/arrow/output stay on one line, rows pack to the top (54px), and the searching hint spans under both columns. (2) Craftable only hid uncraftable recipes but kept all 16 disabled smelt rows under the 7 craftable ones; smelt rows now show under Craftable only only when they can actually run (furnace near + fuel), and the search-match hint counts what is shown. cmd636 ALL PASS (40), guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, survival peaceful, inventory seeded via API then real taps/keys/mouse drag, no second client/phone/FPS claim.

## 0.0.0.635 — water dark at night, fluids fog into horizon

Probe635 terrain/fluid visuals (portrait 390x844 + landscape 844x390, screenshots eyeballed): natural terrain horizon, water pool + waterfall, lava pool + stream, obsidian/cobble/stone/bedrock row, live formation trench (water x flowing lava formed cobblestone, row logged), ocean expanse and stepped grass/sand/stone/snow hills to the horizon — each day/night/rain, fluids also thunder and underwater. Clean: terrain/hills fog into the horizon day and night, rain greys sky/terrain, lava emissive at night, cobble formation and waterfall flow correct, still pool no down-drag (634 kept). One defect confirmed and fixed: the fluid shaders were unlit and unfogged, so water stayed noon-bright saturated blue at midnight and in thunder (bright-blue pixels: ocean night 21.8% of frame, fluids night 9.4%) and distant water/lava punched through horizon fog as a hard sheet while terrain behind fogged out. Water now grades with day factor (dark navy night palette, caustics/sparkle day-only), greys/desaturates in rain/thunder, and both fluids take scene fog (colour/near/far); lava stays emissive with fog only. After: ocean night bright-blue 0.7%, fluids night 0.2%, day water unchanged. cmd635 ALL PASS, guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, creative flight, fill-built scenes, render distance shed to 3 by the headless governor (fog far 60 day / 36-38 night in shots), no second client/phone/FPS claim.

## 0.0.0.634 — sleeping-model-visible-swim-pool-no-waterfall-drag

Probe634/634b mob/player animation poses (portrait 390x844 + landscape 844x390, screenshots eyeballed): idle/walk/sprint/crouch/crouch-walk/jump rise+fall/swing/eat/bow front+side/swim idle+stroke front+back/sleep/death/respawn, passive idle/flee/graze, hostile chase (zombie/skeleton/spider/creeper/enderman), chicken flap-fall, squid, mob death tip. Clean: walk/sprint leg-arm counter-swing and sprint lean, crouch lean, jump arms, eat arm to face, bow arm forward with bladed body at full draw, swim stroke/flutter, hostile gaits and arms, death model hidden and respawn visible. Two defects confirmed and fixed: (1) the sleeping model was completely buried — bodyY -0.55 put the horizontal body under the floor, invisible in both orientations, so a remote sleeper vanished beside the bed; it now lies at bed-top height shifted so torso/head rest over the bed, and wake/revive reset the shift. (2) Swimming forward in a still source pool sank to the floor (velY -1.9, grounded at the bottom in swim pose) because flowAt counted any submerged column as a waterfall; down-drag now only applies in flowing stream cells, so still pools/lakes float and real waterfalls still drag (also fixes drops/mobs sinking in pools). cmd634 ALL PASS, guest join, zero page errors, screenshots eyeballed both orientations. Headless caveat: guest local, poses driven by real keys/bow/eat/sleep plus spawnAt mobs, sleep overlay hidden for the model shot (remote-view equivalent), swing captured late at headless frame rate, no second client/phone/FPS claim.

## 0.0.0.633 — offhand shield/item visible in portrait and landscape

Probe633 held-item/hand/bow models (fresh angle, not HUD overlap): 18 held items (empty, stone, planks, sword, pickaxe, bow, shield, torch, apple, compass, map, bucket, rod, gem, leaves, wool, egg, boat), bow idle and full draw, 8 offhand variants, first/third/front camera, pitch extremes, creative/adventure/spectator, night and swing, portrait+landscape, screenshots eyeballed. Defect confirmed: the offhand shield board sat at x -0.52, entirely off-screen in portrait, and the generic offhand item lived in the main camera at (-0.47,-0.52) — off-screen in portrait and behind the hotbar in landscape — so the raised left fist was empty for apple, block, sword, torch, map, compass and bow in both orientations. Fix in index.html (Crimson shell) only: the offhand item moves into the viewmodel pass and is placed in the left fist per aspect (portrait scaled 0.5), and the shield board base moves to x -0.17 in portrait (landscape unchanged, blocking raise unchanged). Everything else probed clean: main-hand models readable in both orientations, bow draw centred with string and nocked arrow, spectator hand hidden, night hand readable over the dark world, pitch extremes keep the hand, third/front held sword, shield and bow present. No Jade files covered.
cmd633 ALL PASS, guest join, zero errors, screenshots eyeballed portrait+landscape. Caveat headless proxy (guest local, peaceful, held/offhand set via inventory API plus real bow-draw start, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.632 — creative movement, spectator stations and survival panels probed clean

Probe632 creative death/bed/pause movement variants, spectator station/trade/chat-command overlaps, and survival help/settings/pause debug/chat variants, portrait+landscape under the worst HUD (F3 and the FPS meter on, compass held for the dial, filled map in the offhand), with probe632b portrait repeat and probe632c clean single keys, top-row click-through, double-Space, held-W/drag/wheel and orientation flips plus WASD/wheel under every screen. All clean, no behaviour change: creative death, bed and pause — and death while paused or in bed, chat over death and bed, and held W into death or pause — refused movement, jump, crouch and sprint and hid the FPS meter, compass dial, held map, F3 debug, touch controls and Pick, everything returned on respawn, wake and close, /gamemode while dead was refused, awake walk and jump still work, and double-Space toggled nothing under pause, help, settings, chest, trade, inventory, chat, death or bed. Spectator chest, enchant, anvil, grindstone, brewing, cartography and trade hid every HUD element and touch button, Q/Digit and the chest/trade single keys were refused, death under chest/trade closed them cleanly, top-row taps only hit the panel backdrop (close, as designed), and chat-command suggest, Tab completion, run and unknown-command hid the HUD and returned it after. Survival help, settings and pause hid fps/dial/map/debug and touch, clean single keys were refused (H toggles help shut, as designed), death under help, settings or pause closed them, chat-command worked, and orientation flips kept every panel fitted with the HUD hidden. index.html (Crimson shell) comment only, no Jade files covered.
cmd632 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, peaceful, station/trade/bed entry via the game API plus real keyboard/touch input, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.631 — movement and jump no longer leak in bed

Probe631 spectator death/bed/pause fps/dial/map variants, survival station/trade/chat-command overlaps, and adventure help/settings/pause debug/chat variants, portrait+landscape under the worst HUD (F3 and the FPS meter on, compass held for the dial, filled map in the offhand), with probe631b portrait clean single-key and top-row-tap overlaps, probe631c orientation flips plus WASD/wheel under panels, death and bed, and probe631d bed movement in every mode. Spectator was clean: death, bed and pause — and death while paused or in bed, and chat over death and bed — hid the FPS meter, compass dial, held map, F3 debug and touch controls, everything returned on respawn, wake and close, and /gamemode while dead was refused. Survival was clean: chest, enchant, anvil, grindstone, brewing, cartography and trade hid every HUD element and touch button, Q/Digit and the chest/trade single keys were refused, death under chest/trade closed them cleanly, and chat-command suggest, Tab completion, run and unknown-command hid the HUD and returned it after. Adventure was clean: help, settings and pause hid fps/dial/map/debug and touch, single keys and top-row taps were refused (H toggles help shut, as designed), death under help/settings closed them, chat-command worked, and orientation flips kept every panel fitted with the HUD hidden. But movement leaked in bed in every mode: readInput guarded panels, chat and inventory, never sleeping, so holding W drifted the sleeper toward the wake threshold (a spectator holding W into bed woke outright) and holding Space jumped or flew out of bed and woke. Movement, jump, crouch and sprint keys now release while sleeping, like they do behind panels; look keys, drag-look and chat in bed still work. index.html (Crimson shell) only, no Jade files covered.
cmd631 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, peaceful, station/trade/bed entry via the game API plus real keyboard/touch input, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.630 — F3 debug and V camera no longer toggle while dead or in bed

Probe630 survival death/bed/pause fps/dial/map variants, adventure station/trade/chat-command overlaps, and creative help/settings/pause debug/chat variants, portrait+landscape under the worst HUD (F3 and the FPS meter on, compass held for the dial, filled map in the offhand), with probe630b portrait and probe630c clean single-key overlaps. Survival was clean: death, bed, pause, inventory and chat hid the FPS meter, compass dial, held map and F3 debug, everything returned on respawn, wake and close, and no Pick showed. Adventure was clean: chest, enchant, anvil, grindstone, brewing, cartography and trade hid every HUD element and touch button, Q/Digit were refused, and chat-command suggest, Tab completion, run and unknown-command hid the HUD and returned it after. Creative was clean: help, settings and pause hid Pick with the touch UI, FPS meter, dial, map and debug, all back on close, and chat-command worked. But F3 and V leaked while dead and in bed: both toggled silently under the death and sleep screens, where the debug overlay and camera state are hidden, so respawn and wake came back with the debug overlay switched off and the camera flipped to third person. E, Q, Digit, F, R, H and Tab were already refused while dead or in bed, and pause and station panels already guard F3 and V. Both keys now refuse while dead or sleeping too. index.html (Crimson shell) only, no Jade files covered.
cmd630 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, peaceful, station/trade entry via the game API plus real keyboard/touch input, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.629 — FPS meter, compass dial and held map hide under death, sleep, chat and inventory

Probe629 adventure death/bed/pause HUD, creative station/trade/chat-command Pick overlaps, and spectator help/settings/pause debug/chat variants, portrait+landscape under the worst HUD (F3 and the FPS meter on, compass held for the dial, filled map in the offhand), with probe629b portrait creative/spectator. Adventure was clean: death, bed and pause — and death while paused or in bed, and chat over death and bed — hid every HUD element and touch button, no Pick showed, and everything returned on respawn, wake and close. Creative was clean: chest, enchant, anvil, grindstone, brewing, cartography and trade hid Pick with the rest of the touch UI, Q/Digit were refused, Pick returned on every close, and chat-command suggest, Tab completion, run and unknown-command hid Pick and returned it after. Spectator was clean: help, settings and pause hid the HUD and the F3 debug overlay, chat-command worked, and the fly controls and debug returned on close. But the FPS meter was in no death/sleep/chat/inventory hide list: it sat over the death screen as the only HUD left, dimmed under the sleep overlay, over chat, and peeked out beside the inventory card. The compass dial and held map likewise stayed dimmed under the sleep overlay and bright over chat (death and inventory already hid them; panels, settings and pause hid all three). All three now hide under death, sleep, chat and inventory like the F3 overlay (628), and return on respawn, wake, chat-close and inventory-close. index.html (Crimson shell) only, no Jade files covered.
cmd629 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, peaceful, station/trade entry via the game API plus real keyboard/touch input, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.628 — F3 debug overlay hides under panels, death, sleep and chat

Probe628 adventure station/trade/help/settings HUD, creative death/bed/pause Pick overlaps, and spectator station/inventory/chat-command variants, portrait+landscape under the worst HUD, with probe628b overlaps (chest/trade/help/settings/pause + chat/E/H/Tab, spectator command suggest/Tab/run/unknown), probe628c portrait creative/spectator, probe628d chat-toggle overlaps and probe628e F3/Tab overlaps. Adventure was clean: chest, enchant, anvil, grindstone, brewing, cartography, trade, help and settings all hid every HUD element and touch button, Q/Digit were refused, the HUD returned on every close, and no Pick showed. Creative was clean: death, bed and pause — and death while paused or in bed, and chat over death and bed — all hid Pick with the rest of the touch UI, and Pick returned on respawn, wake and close. Spectator was clean: every station, trade, help and settings hid the HUD, E opened no inventory, and chat-command suggest, Tab completion, run, unknown-command and /kill all worked with the fly controls back after. But the F3 debug overlay (z70) was in no hide list: it painted over the death screen (covering the kill line in landscape), over the pause/settings card (heading and sliders), over the chat log and command suggestions, sat dimmed under the sleep overlay, and peeked out beside chest and trade cards. It now hides under panels, death, sleep, menu, inventory and chat like the rest of the dead HUD, and returns on close if still toggled on. index.html (Crimson shell) only, no Jade files covered.
cmd628 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, peaceful, station/trade entry via the game API plus real keyboard/touch input, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.627 — spectators always fly, double-tap Jump cannot ground them

Probe627 adventure pause/inventory/chat HUD leaks, creative station/trade/help/settings Pick variants, and spectator death/respawn HUD, portrait+landscape under the worst HUD, with probe627b overlaps (spectator death behind chat/pause, creative chest+chat/E, trade+H/Tab, online/Tab Pick, adventure inventory/chat/pause+H/help/settings) and probe627c/d isolating spectator flight. Adventure was clean: pause hid every HUD element and touch button with Q/F/Digit/wheel refused, inventory hid touch/hotbar/vitals/crosshair, chat hid touch/crosshair/top row while the vitals+hotbar strip stayed readable, Esc restored everything, and no Pick showed anywhere. Creative was clean: chest, enchant, anvil, grindstone, brewing, cartography, trade, help, settings, pause and the online panel all hid Pick with the rest of the touch UI and Pick returned on every close; chest+chat and chest+E kept it hidden, and H/Tab opened nothing over trade. Spectator death was clean: the death screen owned the HUD, Q/Ctrl+Q/F/Digit/wheel/E/Esc were refused, chat over death worked, and respawn/quit/rejoin kept spectator with the fly controls back. But spectators could turn flight off: double-tap touch Jump (the creative flight toggle) showed "Flying off", the Jump/Crouch labels came back, and the spectator fell to the ground (y34 to 25 portrait, to 17 landscape) and stayed grounded through death and respawn — Minecraft spectators always fly. Spectator flight is now forced on and double-tap Jump no longer toggles it; the creative toggle is untouched. index.html (Crimson shell) only, no Jade files covered.
cmd627 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, peaceful, station/trade entry via the game API plus real keyboard/touch input, quit/rejoin as guest on the same profile, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.626 — bed chat paints above the sleep overlay

Probe626 spectator pause/inventory/chat HUD leaks, adventure drop/swap/hotbar/digit variants, and creative sleep/bed Pick variants, portrait+landscape under the worst HUD, with probe626b/c isolating the spectator Enter-chat leg (Esc after the refused inventory correctly opens pause, and Enter with the pause button focused reactivates it, which had contaminated that leg; blurred, Enter opens chat). Spectator was clean: pause hid every HUD element and touch button, Q/F/Digit/wheel in pause were refused, E opened no inventory, chat hid touch/hotbar/offhand/vitals/crosshair and Esc restored the fly controls. Adventure was clean and Minecraft-true: Digit5/wheel/hotbar tap selected 4/5/6, Q dropped one stone (64 to 63), Ctrl+Q the whole stack, F and the offhand tap swapped hands, inventory opened and closed, and no Pick button showed. Creative bed was clean for Pick/touch/hotbar (all hidden, Leave bed on top), Q/Ctrl+Q/F/Digit/wheel/E/Esc were refused, and wake/quit/rejoin kept creative with Pick back. But open chat in bed sat at z45 under the sleep overlay (z90, rgba .88): log, draft, close and send were all dimmed near-unreadable in both orientations while the Sleeping label and Leave bed painted bright over them — typing worked blind. Chat now paints above the sleep overlay like it does over death, transparent so the dark sleep backdrop stays, and the label and Leave bed hide while typing and return on close. index.html (Crimson shell) only, no Jade files covered.
cmd626 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote and sleep-waiting remote simulated/kept alive, peaceful so no monsters refuse the bed, bed entry via the game API plus real keyboard/touch input, quit/rejoin as guest on the same profile, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.625 — Pick hides in inventory/chat, spectators drop/swap/select nothing

Probe625 creative pause/inventory/chat Pick and touch-button HUD leaks, spectator drop/swap/hotbar/digit variants, and creative death (/kill) HUD/respawn, portrait+landscape under the worst HUD. Creative pause hid every touch button (Pick included) and creative death was clean: death screen up with vitals/hotbar/Pick/touch hidden, Q/Ctrl+Q/Digit/wheel/F/Esc all refused, respawn and quit/rejoin kept creative with Pick and hotbar back. But the Pick button's ID rule again outranked the inventory/chat touch-UI hides — display:grid in both, the lone touch button left, visibly sitting under the portrait inventory panel and dim under the chat form — and spectators, whose hotbar/offhand already hide, still took Digit5/wheel (hidden selection 3 to 4 to 5), Q (stone 64 to 63), Ctrl+Q (whole stack gone) and F (main/offhand swapped), though hotbar/offhand taps and bow R/touch were already refused. Pick now hides with inventory or chat open too, and drop, swap and hotbar-select refuse for spectators. index.html (Crimson shell) only, no Jade files covered.
cmd625 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, peaceful, real keyboard/touch input, quit/rejoin as guest on the same profile, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.624 — no drop/hotbar-select while dead, creative Pick hides in bed/menu

Probe624 death/quit bow/shield/drop/swap/hotbar variants and creative/spectator sleep/quit-rejoin HUD, portrait+landscape under the worst HUD. Bow and shield on the death screen (R and touch, main hand and offhand), F-swap while dead, hotbar and offhand taps (both hidden), Esc on the death screen and in bed, dying mid-draw or mid-block (both cancel, releasing fires nothing, arrow count held), quitting mid-draw or mid-block (both cancel, releasing R in the menu fires nothing), menu Digit/wheel/Q/Ctrl+Q/F/R, pause-panel Q/F/Digit/wheel/R, and creative (vitals hidden, hotbar/offhand/crosshair/Pick up) plus spectator (crosshair only; the XP wrap is the has-remote locator spacer with its bar hidden) sleep/wake/quit-to-menu/rejoin with mode kept were all clean in both orientations. But the death screen still took Q (stone 64 to 63), Ctrl+Q (the whole stack gone) and Digit5/wheel (hidden selection 0 to 4 to 5, kept through respawn), and the creative Pick button's ID rule outranked the sleeping/menu touch-UI hides — it sat visible and topmost in bed and display:grid with pointer-events auto in the menu. Drop and hotbar-select now refuse while dead, and Pick hides in bed, in the menu and on the death screen. index.html (Crimson shell) only, no Jade files covered.
cmd624 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, sleep-waiting remote simulated and kept alive, peaceful so no monsters refuse the bed, bed entry via the game API plus real R/touch/keyboard input, quit/rejoin as guest on the same profile, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.623 — no bow/shield/drop/swap/hotbar in bed

Probe623 bow/shield/eat/drop/swap/hotbar/chat-command in bed and adventure sleep/quit-rejoin HUD, portrait+landscape under the worst HUD, with probe623b isolating in-bed input (peaceful, sleep-waiting remote kept alive, off-centre touch so Leave bed does not eat the hold). Eat was clean (R and tap left the apple count untouched; hunger rose only from peaceful regen), the offhand shield stayed down (R/touch refused, its HUD slot hidden), hotbar and offhand taps hit nothing hidden, chat and commands in bed worked (/say, plain chat, /gamemode spectator kept sleeping with the HUD hidden and back to survival, /kill gave the death screen and respawn restored the HUD), and adventure sleep/wake/quit-to-menu/rejoin kept adventure mode with the full survival HUD and no pick button in both orientations. But the hands still worked in bed: touch-hold drew the bow under the sleep overlay and releasing fired an arrow (16 to 15), touch-hold raised the main-hand shield, Q dropped one stone and Ctrl+Q the whole stack, F swapped hands, Digit5 and the wheel moved the hidden hotbar selection, and entering bed mid-draw or mid-block kept both alive so the bow release fired in bed. Bed now cancels bow and shield on entry, bow/shield start and release refuse in bed, and drop, hand-swap and hotbar-select refuse in bed — Leave bed, clicking the bed and chat/commands stay. index.html (Crimson shell) only, no Jade files covered.
cmd623 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, sleep-waiting remote simulated and kept alive, peaceful so no monsters refuse the bed, bed entry via the game API plus real R/touch/keyboard input in bed, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.622 — sleep owns the screen: inventory/stations close, no use/mine/place in bed

Probe622 chat/settings/help reopen after quit-to-menu/rejoin, inventory/station reopen after sleep/death with a cursor stack held, and adventure death/respawn HUD, portrait+landscape under the worst HUD, with probe622b isolating in-bed input. Quit/rejoin was clean: the pause button is unreachable behind chat/settings/help so quit cannot strand them, menu T opens no chat, menu H opens help and Esc closes it, rejoin is clean, and chat (draft and focus kept), settings and help all reopen with their close on top. Cursor-stack death returned the stack to its slot with the count conserved and reopened clean; chest and enchant death closed and reopened clean; adventure death/respawn kept adventure mode with the full survival HUD and no pick button. But sleep did not own the screen the way death and quit do: entering bed with the inventory open (cursor stack held, chip up) or a chest open left both dimmed but clickable under the pointer-events:none sleep overlay and still open on waking, and in bed R opened the chest beside the bed, touch-hold mined a leaf and R placed a block. Bed now closes the inventory (cursor stack returns to its slot) and every station like death/quit, stops any mine in progress, and use/mine/place refuse in bed — clicking the bed itself still wakes, Leave bed and chat stay. index.html (Crimson shell) only, no Jade files covered.
cmd622 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, sleep-waiting remote simulated, station/bed entry via the game API plus real R/touch-hold input in bed, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.621 — death/sleep own the screen, spectator/bed inventory closed

Probe621 adventure-mode HUD transitions under the worst HUD, pause/settings during and reopen after death/sleep, and inventory reopen after spectator/creative switch, portrait+landscape, with probe621b/c isolating the keyboard routes. Adventure was clean (survival vitals/hotbar/offhand/XP/hand, no pick button, lands from creative and spectator flight, Jump label restored) and pause/settings/inventory reopen after respawn, dawn and mode switch was clean once closed — creative reopen restores the stored Creative tab, survival reopen falls back to items. But death and sleep did not own the screen: Esc opened the pause panel under the death overlay and it survived respawn; Esc in bed opened it under the sleep overlay with its buttons clickable through the pointer-events:none overlay; dying behind an open pause/settings left pause under death and shell settings bright and clickable over death, both surviving respawn; Tab-hold opened the player list under death/sleep and H opened help over both. Spectator E opened the full inventory (body/armour/offhand, undoing 620's disembodied spectator), E in bed opened it dimmed but clickable under the sleep overlay, and a forced switch to spectator/adventure with the inventory open kept the Creative tab and catalogue up. Death/sleep now close pause/player/settings/help and Esc/Tab/H cannot reopen them there (chat, Respawn and Leave bed stay); inventory cannot open in spectator or in bed, closes on a forced spectator switch, and a forced non-creative switch falls back off the Creative tab without overwriting the stored tab. index.html (Crimson shell) only, no Jade files covered.
cmd621 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, sleep-waiting remote simulated, forced gamemode switch via the game API, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.620 — spectator disembodied, sleeping dead-HUD hide

Probe620 spectator/creative HUD transitions under the worst HUD (full diamond armour, absorption, air 7/15, sidebar + 4 bossbars + kill feed + all-9-effects + title/action-bar/block-name, portrait+landscape), sleeping/bed screen + dawn-wake HUD, and station/trade reopen after chat-overlap and death states. Creative was clean (vitals/XP hide, hotbar + pick button return, survival restores everything). Spectator kept a body: the hotbar and offhand slot stayed up (vitals already hid) and the first-person arm/held block plus the third-person model rendered — Minecraft spectators are disembodied, invisible even to themselves. Hotbar/offhand/hand/model now hide in spectator only; crosshair, bossbars, effects, kill feed, title/action/block, chat, locator and the fly touch controls stay, and everything returns on creative/survival. Sleeping: the whole worst HUD stayed up under the near-opaque sleep overlay looking live but dead — top row, touch buttons and joystick clickable through the pointer-events:none overlay — while the action bar and block name painted bright over the sleep screen and the held-item arm rendered under it. The dead HUD now hides while sleeping like it does for death/panels; chat toast, the Sleeping… label and Leave bed stay, drag-look and keyboard chat in bed still work, and dawn wake restores everything. Station/trade needed no change: death closes panels cleanly, respawn + trade/enchant reopen clean in both orientations, and keyboard chat is already guarded behind stations. index.html (Crimson shell) only, no Jade files covered.
cmd620 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, sleep-waiting remote simulated, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.619 — chat typing vitals readable, death dead-HUD hide, top-row 44px

Probe619 chat-open survival typing (full diamond armour, absorption, air 7/15, sidebar + 4 bossbars + kill feed + all-9-effects + title/action-bar/block-name, real typed draft, portrait+landscape), death screen under the same worst HUD, and a top-row touch audit. Chat typing worked and the top row/effects/sidebar/bossbars already hid (615), but the survival vitals the unpaused game needs you to watch were unreadable: landscape the chat form sat right over hearts/hunger/hotbar/XP/offhand with armour/air peeking above the input under the log tint; portrait the whole vitals+hotbar strip hid behind log and form. The crosshair stayed up under the log, and title/action-bar/block-name painted over the message text. The form now clears the armour/air row, vitals/hotbar/XP/locator/offhand paint above the chat tint in that strip, and crosshair/title/action/block hide while typing. Death: bossbars, title, chat toast, air, XP, locator and the fullscreen/settings/camera buttons bled through the red death overlay looking live but dead under it, and jump/sprint/crouch never hid at all (the death touch hide lost to the touch round-button display rule). All hide while dead and return on respawn; dead-player chat-open typing still works. Top row: fullscreen and settings were the last 34×34 touch buttons (chat/help/camera already 44px); the row spacing was already laid out for 44px, so they grow into clean 8px gaps. index.html (Crimson shell) only, no Jade files covered.
cmd619 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.618 — air bubbles hide under panels, menu dead HUD, locator off armour row, catalogue/account 44px

Probe618 survival worst HUD portrait+landscape (full diamond armour, absorption, air bubbles at 7/15, simulated has-remote locator, sidebar + 4 bossbars + kill feed + all-9-effects + title/action-bar/block-name), then quit-to-menu account panel and skin catalogue under the same HUD. Hearts/hunger/armour/XP/locator already hid under chest/enchant/inventory/settings/help (617) and returned on close — but air bubbles were in no hide list, visible under every panel and over the chest/settings/help cards, and the crosshair stayed up under inventory. In the menu, persistent effect chips plus residual title/action-bar/block-name painted over the Account & skin card and over the skin catalogue (title across the skin grid, action bar across Upload/Done). Those hide in the menu now. Base HUD: the locator bar sat right across the armour/air row; it now shares the XP slot again (locator replaces the XP bar in multiplayer, the original design). Portrait armour/air rows overlapped hearts/hunger by 5px; raised 6px in portrait only. Account close, catalogue close/tabs/foot buttons were 32–38px, missed by the 44px sweeps; 44px now, catalogue grid flexes. The 25 skins and preview are untouched. index.html (Crimson shell) only, no Jade files covered.
cmd618 ALL PASS, guest join, zero errors, screenshots eyeballed. Caveat headless proxy (locator has-remote simulated, no second client), no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.617 — dead HUD hides under chest/stations/settings/help, settings close 44px

Probe617 dead-HUD audit portrait+landscape: chest, every station (enchant/anvil/grindstone/brewing/cartography/trade), both settings forms (shell settings and pause panel) and help, under sidebar + 4 bossbars + 5-item kill feed + all-9-effects + title/action-bar/block-name. The cards themselves were sound — they fit, controls stay on top, no off-screen buttons — so those are unchanged. But none of these modal panels was in a HUD hide list: sidebar, bossbars, kill feed, effect chips, online pill, top button row, touch controls, hotbar and crosshair stayed visible around/under the overlay looking live but dead, and the action bar + block name + title painted over the cards (title across the pause heading, sidebar over its camera buttons, action bar across chest/trade/help rows). That HUD now hides under every modal panel like it already does under inventory (616) and chat (615), and returns on close. The shell settings close was 37×37, missed by the 44px sweeps; it is 44px now. index.html (Crimson shell) only, no Jade files covered.
cmd617 ALL PASS, guest join, zero errors, panel screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.616 — dead HUD hides under open inventory, creative cats 44px

Probe616 inventory-open worst case portrait+landscape (all 36 slots ×64 + armour/offhand, all-9-effects + sidebar + 2 bossbars + kill feed + title, search hit/no-match/80-char, items/crafting/creative tabs + every creative category, scroll-to-bottom, creative and survival): the panel itself was sound — 27 pack slots + hotbar on-panel in both orientations, 64-counts fit the 40px portrait slots, search dims with a no-match hint, craft/creative lists scroll to their last row, tabs/search/sort/drop on top — so that is unchanged. But the newer HUD was never added to the inventory-open hide list: sidebar, bossbars, kill feed and title stayed visible around the panel looking live but dead under it, and the action bar + block name painted over the grid, covering the bottom row's counts in landscape. They now hide while inventory is open like the rest of the HUD and like chat (615). Creative category buttons were 35px tall with no hit-area expansion, under the 44px tabs beside them; they are 44px now and the grid flexes. index.html (Crimson shell) only, no Jade files covered.
cmd616 ALL PASS, guest join, zero errors, items/search/craft/creative/survival screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.615 — chat toast clears effect chips, dead HUD hides under open chat

Probe615 chat-open + chat log worst case portrait+landscape (50 long messages, all-9-effects + sidebar + 2 bossbars, command-suggestion list, 512-char draft): open chat itself was sound — newest message bottom-anchored in the log in both orientations, form/send/close on top, suggestions shrink the log instead of covering the form — so that is unchanged. Three shell defects showed: the closed portrait toast (x10–291) clipped the left edge of the effect chips (x263+); the chat close was 38×38, missed by the 44px sweeps; and while chat was open the top button row, online pill, effect chips, sidebar and bossbars stayed visible through the overlay looking live but dead under it, bleeding behind the log text. The portrait toast now clears the chip column when effects are up, the close is 44px with the log stepped below it, and that dead HUD hides while chat is open like it already does over panels. Hearts/hotbar stay visible — the game is not paused while typing. index.html (Crimson shell) only, no Jade files covered.
cmd615 ALL PASS, guest join, zero errors, closed/open/suggest screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.614 — kill feed readable, fits short landscape

Probe614 title/subtitle/actionbar/kill-feed worst case portrait+landscape (240-char title/subtitle/actionbar, 5 long feed items, long shell toast, all-9-effects + sidebar + 2 bossbars): title/subtitle/actionbar all stayed on-screen in both orientations and the /title actionbar cleared the shell action-bar toast (touching exactly in portrait), so they are unchanged. The kill feed was the defect: at top112/z16 five long items ran 112–437 in 390-tall landscape (fifth item mostly off-screen over the hotbar) and sat under the online pill, effect chips, sidebar and bossbars in both orientations, unreadable. There is no free zone at that stack, so the transient feed now reads over the persistent right column (z41, still under the shell action-bar), is height-capped with the newest items kept, and hides with death/panels/settings/chat like the 608 toasts; short landscape also steps it up (top76) and clamps items to two lines so all five fit above the hotbar. index.html (Crimson shell) only, no Jade files covered.
cmd614 ALL PASS, guest join, zero errors, title/actionbar/kill-feed screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.613 — portrait sidebar steps below effect chips

Probe613 sidebar + all-9-effects portrait+landscape (from probe612b's combined HUD): landscape was clean, but in portrait the scoreboard sidebar sat at top308 (497's offset, sized for a short chip column) while nine effect chips run 160–417 at 390×844, so the sidebar covered the Absorption/Hunger/Poison chips. The portrait sidebar now steps below the chip column by chip count from six effects up (top336/365/394/423 for 6/7/8/9 chips); fewer effects and landscape are unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd613 ALL PASS, guest join, zero errors, sidebar/effects screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.612 — portrait bossbars clear the right HUD column

Probe612 death/respawn + effects HUD worst case (all 9 effects infinite, 4 long-name bossbars, sidebar) and enchant/anvil/brew worst cases portrait+landscape under that HUD: enchanting (book, 15/15 shelves), anvil (renamed multi-enchant sword + six named books) and brewing (all 11 bottle types + ingredients, Brew/Extend/Enhance tabs 11/7/7) all fit both orientations with no off-screen buttons; death screen fit both orientations, effects cleared on death, and a real Respawn tap revived at spawn. But portrait bossbars (80vw centred) sat over the collapsed Online pill and half-hid the first effect chip (Speed) behind the fourth bar. Narrow portrait bossbars now left-align at calc(100vw - 144px) wide, clear of the right HUD column; long names already ellipsised. index.html (Crimson shell) only, no Jade files covered.
cmd612 ALL PASS, guest join, zero errors, effects/bossbar/enchant/anvil/brew/death/respawn screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.611 — online panel fits landscape

Probe611 online-panel/locator/bossbar/sidebar worst case (16 online, long names): expanded online panel in short landscape scrolled 263px in a 129px panel — 7 of 16 visible under the 46dvh cap, no scrollbar on touch; portrait fit. Two-column list with a taller cap in short landscape fits all 16. Locator bar with 15 remote dots, bossbars and scoreboard sidebar probed clean the same run. index.html (Crimson shell) only, no Jade files covered.
cmd611 ALL PASS, guest join, zero errors, online/locator/bossbar/sidebar screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone door/FPS verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.610 — door teleport + half-door sync fix (Azure house)

Azure screenshots: touching the house door teleported him, half/double door rendering wrong, blocks moving, 25-29 FPS at the house. Probe610door reproduced all of it. (1) Teleport: closed doors collided as full cubes (invisible wall in front of the slab) and open doors not at all; overlapping a door centre, depenetration's upward bias ejected the player up through both halves and the lintel (y25 -> y29 headless), and the 600ms unstick teleported up to 4 blocks to a safe spawn when the box overlapped a door slab. Doors now collide as their thin slab open and closed (Minecraft), depenetration takes the nearest face with no upward bias, unstick push-outs gently first and only teleports if still embedded in full geometry, and closing refuses only on slab overlap so it can close beside you in the doorway. (2) Halves: partner detection required identical ids, so pre-567 hut doors (101 bottom / 103 top) and any desynced pair toggled/mined only one half, remote one-half edits never healed, and both halves rendered as bottoms. Toggle/mine/redstone now use the canonical lower half with any-door partner, the edit reconciler heals both halves on any path (remote, /fill, explosion), and the mesher treats any door below as the top half. New synthesized door creak, audible for remote swings nearby too. (3) Moving blocks: door toggles fire neighbour support/gravity updates like Minecraft; no piston/redstone displacement found — sand/gravel beside a door falling on toggle is the block update, and the perceived displacement was the player teleport. (4) FPS: governor target flipped 5/4/3 as frame-ema hovered across thresholds at 25-29 FPS, resetting its 3s hold so render distance never shed; downgrades now apply the worst target after 900ms, upgrades need 6s headroom (distance only, never detail). Headless house vs open terrain showed no house-specific cost (swiftshader proxy ~2.4 vs 2.1 FPS, governor already at distance 3) — phone verdict still Azure's.
index.html + js/audio.js (Crimson) and js/world.js (Jade file covered: door collision/depenetration/mesher upper-half) + README/UPDATE-REPORT/version. Jade/Violet please note world.js cover.
cmd610 ALL PASS, guest join, zero errors, door closed/open/legacy/doorway/house screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS + door verdict pending, Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.609 — player list fits landscape, toasts off panels

Probe609 player-list worst case (16 online, long names, Azure's 15-player bar): portrait fit exactly, but short landscape scrolled 666px in a 356px panel — 7 of 16 rows visible, no scrollbar on touch — and join toasts (#chat-box z38 over panel z35) sat across the rows. The list is two columns in short landscape now, fitting all 16, and chat toasts hide while a pause/player panel is up (open chat unaffected). Help panel (sticky close visible) and chat worst-case (input/Send fit both orientations) probed clean the same run. index.html (Crimson shell) only, no Jade files covered.
cmd609 ALL PASS, guest join, zero errors, player-list/help/chat screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.608 — Leave bed button, settings opens centred, pause fits landscape

Probe608 (sleep waiting-names, in-game settings entry, pause worst-case, both orientations): the sleep overlay had no button at all — taps did nothing and the only way out was moving blind under a near-opaque screen; waiting names themselves wrapped fine. It now shows a Minecraft/Education-style Leave bed button (overlay stays pointer-events:none around it, game never pauses). The in-game settings panel opened in the bottom-right quadrant, mostly off-screen, then snapped centre — vox-menu-in animated transform to none, overriding its translate(-50%,-50%) centring; dedicated keyframes keep it centred throughout. The pause panel in short landscape scrolled 469px in a 356px panel with Fullscreen/Back half-cut and Save & quit entirely below the fold; wider + compact shell CSS there fits every control (portrait already fit, unchanged). The action-bar toast also sat over the pause camera buttons (z140) and now hides while pause/settings is up, as over the death screen (490). index.html (Crimson shell) only, no Jade files covered.
cmd608 ALL PASS, guest join, zero errors, pause/settings/sleep screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.607 — settings fits without scrolling

Probe607c settings worst-case (pack-reset shown): the one-column panel scrolled 1017px in a 337px short-landscape panel — only 6 of 19 controls visible, no scrollbar on touch — and hid Music/FOV below the fold in portrait. Settings is a grid now: two columns (pack select and sliders span both in portrait), three columns in short landscape, so every control fits without scrolling in both orientations. Sleep overlay, bed and boat close-ups probed the same run read fine; there is no minecart in the game yet. index.html (Crimson shell) only, no Jade files covered.
cmd607 ALL PASS, guest join, zero errors, settings/sleep/bed/boat screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.606 — crafting list readable in short landscape

Probe606 crafting portrait+landscape (full pack, 262 recipes): in short landscape the recipe list was a 29px sliver under the preview grid — 546's scrollable peek had regressed as the grid grew — and the portrait panel scrolled 1008px in an 824px panel. The craft tab in short landscape now puts the preview grid left and the recipe list right so several rows show at once, and portrait gets smaller preview cells so the panel fits without scrolling; the recipe list itself still scrolls (262 recipes). Inventory and creative tabs probed the same run and already fit both orientations. index.html (Crimson shell) only, no Jade files covered.
cmd606 ALL PASS, guest join, zero errors, crafting/inventory/creative screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.605 — baby animals get big heads

Probe604 baby close-ups portrait+landscape (pig, cow, sheep and chicken bred in pens beside their parents): babies were exact 0.5× scaled adults, barely distinguishable from a distant adult — Minecraft babies have oversized heads. Animal babies now get a 1.5× head on top of the texture-pack head scale, and growing up restores the adult head exactly; hitboxes, growth and breeding unchanged. No baby-villager route exists in game (villagers don't breed), so none was invented. index.html (Crimson shell) only, no Jade files covered.
cmd605 ALL PASS, guest join, zero errors, baby pig/cow/sheep/chicken screenshots portrait+landscape eyeballed beside adults. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.604 — squid readable in water

Probe604/604b squid close-up in a glass tank portrait+landscape (front and side, above and inside the water): the 571-shaped squid's dark-blue mantle vanished against blue water — invisible at 2–5 blocks through the surface and a plain dark back underwater, beside the readable pig/sheep/cow/chicken. Now a lighter slate mantle, pale front panel and back stripe, bigger pale side spots and eye glints, so it reads in water (the 544 chicken readability pattern); behaviour unchanged. Baby animals probed the same run (pig/cow/sheep/chicken all breed and show as tiny scaled adults — big-head parity next); no baby-villager route exists in game (villagers don't breed), so none was invented. index.html (Crimson shell) only, no Jade files covered.
cmd604 ALL PASS, guest join, zero errors, squid front/side screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.603 — brewing worst case: Brew/Extend/Enhance tabs fit

Probe603 brewing worst case portrait+landscape (one bottle of all 11 potion types plus every ingredient): 25 option buttons scrolled 2011px in a 353px short-landscape card and 2209px in 770px portrait — the last station whose worst case had only been measured populated with a single brew (595). Options now group into Brew / Extend / Enhance II tabs with counts (11/7/7 at worst), short labels ("Awkward + sugar → Speed (3:00)", full names kept in aria-labels), a two-column grid in portrait and three columns with a wider card in short landscape, and a shortened bottles line, so every tab fits both orientations without scrolling. Empty tabs disable; the panel opens on the first tab that has options. Squid and baby-pig close-ups probed the same run for the next versions. index.html (Crimson shell) only, no Jade files covered.
cmd603 ALL PASS, guest join, zero errors, brewing worst-case tabs + normal screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.602 — chicken close parity: glints, wing/tail feathers, toes

Probe602 chicken close-up portrait+landscape (fresh spawn, camera inside the pen ~2.4 blocks, front and side): comb, beak and wattle read, but beside the 594 pig, 596 sheep and 597 cow the chicken's eyes were plain glintless rectangles, wings and tail single plain slabs, and feet single orange slabs. Now slightly bigger eyes with glints, darker feather bars on each wing's outer face, feather grooves splitting the tail, and three fanned toes per foot; behaviour unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd602 ALL PASS, guest join, zero errors, chicken front/side screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.601 — chest full copy + bulk buttons disable

Probe600 chest take-all full portrait+landscape (27 full chest stacks, 36 full inventory stacks): the panel status line was blank and both Take all / Put all stayed enabled, the only reason a "Nothing moved — your pack is full" chat toast under the panel; a partial take-all (two free pack slots) moved 128 items and left 25 stacks behind with nothing in the panel saying the pack had filled. The 465 empty-state truth now mirrors for full: Take all disables when no chest stack can land in the inventory (empty slot or merge room, mirroring transferStack) and Put all likewise into a full chest, and the status line names the full side ("Your pack is full — make room to take from this chest", both-full and chest-full variants, barrel/ender naming kept). Empty-state copy from 465/598 unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd601 ALL PASS, guest join, zero errors, chest full/partial/normal screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.600 — anvil worst case (six books) fits

Probe600 anvil worst case portrait+landscape (renamed damaged held sword + repair diamonds + six named enchanted books, each adding a different enchantment): the card scrolled 601px in a 353px short-landscape card and 1019px in 770px portrait, rename below the fold — the station 595's populated pass had only measured with a single book. Book rows no longer repeat the book's own enchantments as the result or show an unchanged durability arrow, rows are tighter everywhere, and short landscape gets a wider card with options in two columns (the 599 grindstone pattern), so the six-book worst case fits both orientations without scrolling; more books than that still scroll (options are unbounded). Enchanting table probed worst-case the same run (plain book, 15/15 bookshelves, lapis) and already fits both orientations, left alone. index.html (Crimson shell) only, no Jade files covered.
cmd600 ALL PASS, guest join, zero errors, anvil worst-case + normal and enchant screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.599 — grindstone worst case fits

Probe596 grindstone worst case portrait+landscape (renamed multi-enchant damaged held sword + six duplicates, three renamed/enchanted): the card scrolled 872px in a 353px short-landscape card and 990px in 770px portrait, most combine rows below the fold — the one station 595's populated pass had only measured with a single duplicate. Tighter option rows everywhere, and short landscape gets a wider card with options in two columns plus a smaller footer, so the six-duplicate worst case fits both orientations without scrolling; more duplicates than that still scroll (options are unbounded). index.html (Crimson shell) only, no Jade files covered.
cmd599 ALL PASS, guest join, zero errors, grindstone worst-case + normal screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.598 — chest empty copy names hotbar stacks

Probe596/596b chest put-all in creative portrait+landscape: with nine 64-stacks in the hotbar (the usual /give result) the panel read "This chest and your pack are both empty" over a visibly full bottom row, Put all disabled with no reason; after a pack put-all it read "Your pack is empty" while the hotbar stacks remained. Put-all stays pack-only by design, but the empty copy now names the hotbar stacks it leaves ("hotbar stacks (bottom row) stay put; tap one to store it") and the inventory caption labels the bottom row as the hotbar. Truly-empty copy unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd598 ALL PASS, guest join, zero errors, chest hotbar-only/after-put-all/empty screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.597 — cow hooves, glints, inner ears

Probe596/cmd596 cow front portrait+landscape: patches, horns, muzzle and udder read, but beside the 594 pig and 596 sheep the cow's legs were plain pale pillars with no hooves, eyes small and glintless, ears plain. Now dark hoof bands, bigger eyes with glints and pink inner ears; pig branch untouched, behaviour unchanged. Chicken probed readable (comb/wattle/beak/wings/tail), left alone. index.html (Crimson shell) only, no Jade files covered.
cmd597 ALL PASS, guest join, zero errors, cow/sheep/chicken screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.596 — sheep wool shading and face

Probe596/596b cow/sheep/chicken detail parity portrait+landscape: chicken comb/beak/wings and cow patches/horns/udder read, but the sheep was one flat white blob — body, puffs and cap all one tone, tiny eyes, plain muzzle and legs. Now alternating wool tones with a shaded belly and lower side puffs (all hide when shorn), paler muzzle with nostrils, bigger eyes with glints, pink inner ears, woolly leg cuffs and dark hooves; behaviour unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd596 ALL PASS, guest join, zero errors, sheep/cow/chicken screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.595 — populated enchant/anvil panels fit short landscape

Probe595 populated station panels portrait+landscape measured (enchant held diamond sword + 12 lapis + level 30, anvil enchanted sword + Mending book + rename, grindstone enchanted sword, cartography held map + paper, brew 3 filled bottles + wart, chest after put-all): grindstone/cartography/brew/chest fit both orientations, but populated enchant scrolled 387px and anvil 460px in the 353px short-landscape card, footer/rename below the fold. Wider cards with tighter rows/footer in short landscape only now fit both; portrait/desktop untouched. index.html (Crimson shell) only, no Jade files covered.
cmd595 ALL PASS, guest join, zero errors, populated panel screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.594 — pig detail (belly, hooves, curly tail)

Probe593/594 penned pig front/side close-ups portrait+landscape: the face read, but the pig was one flat pink slab beside the patched cow — ears, legs and snout merged into the body, tail a stub. Now a pale belly, deeper back stripe, snout rim with pale nose face, bigger eyes with glints, cheek patches, dark-pink inner ears, hoof bands and a three-segment curly tail; cow branch untouched, behaviour unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd594 ALL PASS, guest join, zero errors, pig/cow screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.593 — master trade panel fits every profession

Probe593 penned pig/creeper front close-ups portrait+landscape (both faces read: pig snout/eyes, creeper frown/mottle), all six master trade panels and chest/enchant/anvil/grindstone/cartography/brew panels portrait+landscape measured. Stations all fit with no off-screen buttons, but master butcher (389px) and librarian (370px) trade cards still scrolled in short landscape (353px card, footer cut) — longer item names wrap the stock line, unlike the farmer 548 measured; portrait cleric scrolled 6px. Tighter trade rows/footer in short landscape and slight portrait tightening now fit every profession without scrolling. index.html (Crimson shell) only, no Jade files covered.
cmd593 ALL PASS, guest join, zero errors, trade/station screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.592 — /summon squid (Jade file covered)

Probe592 pig/cow/creeper close-ups portrait+landscape read fine, but `/summon squid` was rejected with the usage wall even though squid is a real mob (MOB_TYPES, natural ocean spawn, drops cod). Covered Jade's js/game.js for this defect only: squid added to the summon icon map, usage string and command help; summonMob already handled the type. No other Jade changes.
cmd592 ALL PASS, guest join, zero errors, squid in glass pool portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.591 — villager profession emblems

Probe591 penned profession lineup + animals row portrait+landscape: pig/cow/chicken/sheep read fine, but farmer/toolsmith/butcher brown robes merge at phone distance and the trade only showed as robe hue. Now profession-colour hem and collar trim plus a chest emblem plate — wheat (farmer), arrow (fletcher), book (librarian), hammer (toolsmith), cleaver (butcher), gem (cleric) — so the trade reads front-on; trading/wander behaviour unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd591 ALL PASS, guest join, zero errors, six professions portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.590 — skeleton bone contrast

Probe589b shaded-pen skeleton close-up portrait+landscape: bow read, but the body was a white slab — ribs merged into the torso, no pelvis, joints or feet, face sockets small. Now a dark chest cavity behind four separated pale ribs with sternum knobs, spine, pelvis with gap, cranium band, bigger eye sockets and cheek bones, shoulder/elbow/knee joint knobs, hands, feet, and a back quiver with arrow fletchings; bow/aim/burn behaviour unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd590 ALL PASS, guest join, zero errors, skeleton portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.589 — zombie torn-shirt detail

Probe589/589b/589c: open-daylight zombie+skeleton burn (correct), shaded-pen close-ups portrait+landscape, six villager professions (robe/hat/apron colours distinguishable), crafting GUI portrait+landscape and settings GUI (landscape list scrolls, 965px in 337px) all read fine — but the zombie was a flat teal slab with tiny eyes and bare stick arms beside the 587 spider / 588 enderman. Now brighter green skin, hair cap, brow, bigger sunken eyes with glints, nose, toothed mouth, collar band, torn-shirt patches, belt+buckle, shirt sleeves, grasping hands/fingers, patched pants and shoes; chase/burn behaviour unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd589 ALL PASS, guest join, zero errors, zombie portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.588 — enderman silhouette gets violet detail

Mob-lineup probe: probe588 pens (zombie/skeleton/creeper/enderman/villager/sheep/cow) + probe588b open-platform creeper portrait+landscape — creeper face, villager robe and sheep read fine, but the enderman was a near-black silhouette with tiny purple eyes and limbs merging into shadow. Now a charcoal-violet body with rib stripes, glowing chest core, crown band, bigger emissive eyes and jaw, shoulder pads, lighter long limbs with pale-violet hands, long fingers and feet; teleport/aggro behaviour unchanged. index.html (Crimson shell) only, no Jade files covered.
cmd588 ALL PASS, guest join, zero errors, enderman portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.587 — spider reads in its pen

Spider close-up probe: cmd586 penned spider (glass south wall, plank floor) portrait+landscape — a black abdomen box, legs merging into shadow, red eyes invisible from side/above. Now a warmer brown-grey body with pale belly, rusty cross marking on the abdomen, lighter cephalothorax with dark brow, bigger emissive red eyes, fangs + pedipalps, and thicker legs with pale knee joints and feet; gait/climb animation unchanged. index.html (Crimson shell) only, no Jade files covered. Bed/chest/barrel/ender-chest/ladder row probed readable, left alone.
cmd587 ALL PASS, guest join, zero errors, spider pen portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.586 — inventory paper-doll wears equipped armour

Inventory-avatar probe: probe586b inventory bare vs full diamond equipped, portrait+landscape — armour slots showed the diamond set (20 pts · 80%) but the paper-doll avatar was identical to bare (red top, no helmet/chestplate/leggings/boots), unlike Minecraft where the doll wears what you wear; the 3D body already did. Now material-coloured armour overlays (helmet cap + cheek flaps, chestplate, leggings, boots, trim shading, same palette as the 3D body) sit over the doll thumbnail and clear per-slot when unequipped. index.html (Crimson shell) only, no Jade files covered; skins catalogue preview untouched.
cmd586 ALL PASS, guest join, zero errors, inventory diamond portrait+landscape + penned spider close-ups eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.585 — lever, button and pressure plate read on stone

Redstone-detail probe: probe585 lever off/on, button off/on and pressure plate close-ups on a stone floor, portrait+landscape — the lever was a tiny brown stick on a cobble lump with on/off barely distinguishable, and button/plate were flat stone shapes invisible against stone. Now the lever has a cobble base, pivot housing, stepped wooden handle tilting to opposite sides off/on with a knob (lit red pivot when on); the button sits on a base plate with a bevelled cap, pressed flatter and darker; the plate has a border, raised centre and corner screws. js/world.js (Crimson slice) only, no Jade files covered.
cmd585 ALL PASS, guest join, zero errors, redstone screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.584 — anvil iron and grindstone wheel

Station-detail probe: probe584 anvil/grindstone/enchanting/furnace/crafting close row, drops close line, spider/skeleton pens — drops read as their items, but anvil and grindstone were the generic shape mesher's single tint (same defect as the pre-582 brewing stand): anvil a bedrock-grid T with no iron sheen or horn, grindstone a plain grey slab with barely-visible supports and no wheel or axle. Now the anvil has a pale iron top plate, polished face, stepped horn, heel, dark waist and base; the grindstone has plank supports with caps, a rimmed stone wheel, iron axle and crank handle. js/world.js (Crimson slice) only, no Jade files covered.
cmd584 ALL PASS, guest join, zero errors, station screenshots south+north portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.583 — landscape inventory grid fills its panel

Inventory portrait/landscape probe (probe582, measured probe583): portrait inventory read fine, but landscape items grid was capped at 117px (30dvh) with scrollHeight 157, the third row clipped, and 80px of empty panel between grid and hotbar — an older landscape `max-height:30dvh !important` cap beat the 546 flex-column rule that was meant to let the grid fill the head. The flex rule now carries `!important`, so the grid fills the available height and all three rows show above the pinned hotbar. index.html (Crimson shell) only, no Jade files covered.
cmd583 ALL PASS, guest join, zero errors, inventory landscape+portrait screenshots eyeballed (grid fills, no clipped row, no empty gap; portrait unchanged). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.582 — brewing stand bottles and blaze rod

Brewing-detail probe: probe582 brewing stand close-ups south/north/east/top plus brew panel portrait+landscape — the panel read fine, but the stand itself was the generic shape mesher's single warm-grey tint over base/pole/cross arms with bare arm ends and no bottles, reading as a small stone cross. Now a cobble base and step, a glowing orange blaze rod with cap, dark iron arms, and magenta/teal/amber potion bottles (cork, glass neck, coloured liquid, glass base) hanging from three arm ends, matching the three-bottle brew. js/world.js (Crimson slice) only, no Jade files covered.
cmd582 ALL PASS, guest join, zero errors, brewing screenshots south+north+east+top portrait+landscape eyeballed (bottles visible from every approach). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.581 — cartography table sides carry the map

Station south-approach probe: probe581 full station row (crafting/furnace/chest/barrel/ender/enchanting/bookshelf/anvil/grindstone/cartography/brewing) from south and north, portrait+landscape — every station read from both approaches except cartography, a plain plank box from the side with the map only on top. Now parchment map panels (land, river, red pin, matching the top) sit on all four sides. js/world.js (Crimson slice) only, no Jade files covered.
cmd581 ALL PASS, guest join, zero errors, station-row screenshots south+north portrait+landscape eyeballed (map panels visible both approaches). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.580 — mossy/cracked bricks keep their bricks

Mossy/cracked stone-brick readability: probe580 embedded in a stone-brick wall portrait+landscape — both read as flat green/dark washes with the brick pattern lost (whole-face tint, same defect as the pre-579 ores); stairs and slabs of every material probed readable, left alone. Now the stone-brick tile stays as the body and hashed moss patches / long thin dark crack flecks sit proud of the sides and top, pattern varying per position. js/world.js (Crimson slice) only, no Jade files covered.
cmd580 ALL PASS, guest join, zero errors, wall screenshots portrait+landscape eyeballed (bricks visible under moss/cracks). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.579 — ores are stone with flecks

Ore readability: probe579 ores embedded in a stone wall portrait+landscape — coal/iron/gold/diamond/lapis/emerald/redstone read as flat whole-face colour squares, solid blocks rather than ore in stone; mineral-blocks row and wool/bed/glass/leaves/log/snow/gravel row probed readable, left alone. Now each ore is a stone cube with hashed coloured mineral flecks proud of the sides and top (pattern varies per block position), like Minecraft, so a cave face reads as stone with something in it. js/world.js (Crimson slice) only, no Jade files covered.
cmd579 ALL PASS, guest join, zero errors, ore-wall screenshots portrait+landscape eyeballed (stone base + coloured flecks per ore). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.578 — redstone lamp gets a frame

Redstone-lamp readability: probe578 redstone row on stone portrait+landscape (lever/button/plate/repeater/dust/pistons all read, crops/cane/sapling/brewing read) and probe578b lamp row against glow/obsidian/bedrock/redstone-block references — the powered lamp glowed, but the unlit lamp was the bedrock tile tinted amber-brown and indistinguishable from bedrock, and the lit lamp read as a plain glow block. Now both states are amber panes in a dark frame (corner posts, top/bottom rims, mid band), dull unlit and bright lit, like Minecraft. Sim behaviour untouched (powered 211→212, unpowered 212→211, pressed button reverts — all probe-confirmed). js/world.js (Crimson slice) only, no Jade files covered.
cmd578 ALL PASS, guest join, zero errors, lamp-row screenshots portrait+landscape eyeballed (framed amber unlit, framed bright lit, distinct from bedrock/glow). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.577 — closed fence gate gets a latch

Fence-gate readability: probe576 fence line with closed/open gates against a plank wall portrait+landscape — the open gate read as a gap, but the closed gate was indistinguishable from the fence segments either side. Now a dark-iron latch proud of both faces of the closed gate's centre stile (either span axis), so the gate you can open is findable at phone distance. js/world.js (Crimson slice) only, no Jade files covered.
cmd577 ALL PASS, guest join, zero errors, gate-line screenshots portrait+landscape eyeballed (dark latch marks the closed gate). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.576 — chest latch reads from both sides

Chest readability: probe576/576b plank floor+wall matching backgrounds portrait+landscape — fence gate, ladder and chest body/lid all read, held torch/apple/bread/cooked beef/carrot viewmodels read clearly, night torch glow pools warmly and underwater glow stays visible; no sign block exists in the registry (finding, not added). One defect: the chest latch and ender-chest eye were north-face only and pale, so a south approach showed a plain crate / plain purple block. Now a bigger dark-iron latch on both z faces of the chest and the glowing eye on both z faces of the ender chest (no facing metadata, so both faces carry it). js/world.js (Crimson slice) only, no Jade files covered.
cmd576 ALL PASS, guest join, zero errors, chest south+north screenshots portrait+landscape eyeballed (latch/eye visible both sides). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.575 — trapdoor reads against plank floor

Trapdoor readability: probe575 plank floor with closed/open trapdoors portrait+landscape — the closed slab vanished into the floor (same planks tile and pre-573 door tints, pale ring), open trapdoors read fine. Now deeper-oak slab, much darker frame rails and a bigger dark-iron ring, mirroring the 573 door, so a closed trapdoor reads at phone distance. js/world.js (Crimson slice) only, no Jade files covered.
cmd575 ALL PASS, guest join, zero errors, trapdoor floor screenshots portrait+landscape eyeballed (closed outline + rails + ring visible). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.574 — torch stick and flame

Torch model: probe575 close-ups portrait+landscape showed the placed torch as a blown-out white card (crossed tile-13 quads at up to 2.48 colour, no stick, no flame shape). Now a real model like Minecraft: brown stick, charred head wrap, orange flame tapering to a yellow core and tip, colours below clipping. Held bow/shield/sword viewmodels and farmland top probed readable portrait+landscape, left alone. js/world.js (Crimson slice) only, no Jade files covered.
cmd574 ALL PASS, guest join, zero errors, torch close-up screenshots portrait+landscape eyeballed (stick + orange flame read). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.573 — door reads against plank wall

Door readability: probe574 plank wall with a closed door, open door, closed/open gates, ladder and torch — the closed door vanished into the wall (same planks tile, panel tint only slightly darker, pale handle), while the open doorway and ladder read fine. Now the door slab is a deeper oak than plank walls, recessed panels are much darker, dark frame stiles run down both edges, and the handle is bigger dark iron, so a closed door reads at phone distance like Minecraft. Crops on farmland and the bed/sugar-cane/glow/TNT/glass row probed readable at their distances, left alone. js/world.js (Crimson slice) only, no Jade files covered.
cmd573 ALL PASS, guest join, zero errors, door wall screenshots portrait+landscape eyeballed (closed door outline + panels + handle visible). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.572 — furnace opening, not brick

Furnace opening: probe573 station row showed the furnace as a plain red-brick block with no opening at all (its side tile is brick, tinted sooty) — indistinguishable from brickwork at phone distance. Now a custom mesher like the chest/bookshelf: sooty-grey cobble body, dark top rim, and a dark mouth with an orange ember slit and lintel on all four sides (no facing id exists, bookshelf precedent), so it reads as a furnace from any approach. Penned gait side-on portrait probe finally landed (elevated flying view: cow mid-stride legs apart, chicken/pig profiles) — gait reads fine, left alone. Chest/barrel/ender chest/enchanting/anvil/grindstone/crafting row and item drops probed readable, left alone. js/world.js (Crimson slice) only, no Jade files covered.
cmd572 ALL PASS, guest join, zero errors, furnace screenshots portrait+landscape eyeballed (dark mouth + ember slit). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.571 — squid model readability

Squid model readability: probe570 (behind) and probe571 (side) close-ups read as a plain blue bin with a pale lid — single box mantle, slab fin across the top, tiny dark eyes invisible at phone distance, stub tentacles. Now an original tapered mantle (wide base, narrower upper, pale tip), angled side fins instead of the top lid, big white-and-pupil eyes low on the mantle, pale side spots and longer two-tone tentacles; the 547 radial pulse animation is unchanged. Populated station probe (enchanting with diamond sword + 12 lapis + level 30, brewing with 3 water bottles + nether wart) fit cleanly portrait and landscape with readable offers — left alone, no churn. Penned gait still not side-on readable (cow walked into the camera; walk amp confirmed 0.694) — next probe, no churn. index.html shell only, no Jade files covered.
cmd571 ALL PASS, guest join, zero errors, squid close-up screenshots portrait+landscape eyeballed (tapered mantle, eyes, tentacles read). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.570 — mining crack covers whole shape

Mining crack covers the whole shape: probe570 mining stairs cracked only the upper box (lower step clean at 93% progress) and an anvil cracked only its top (waist/base clean at 62%) — the crack mesh was scaled to the single sub-box the ray hit, same defect 569 fixed for the highlight. Now a small pool of crack boxes sharing one stage texture draws over every pick box of the targeted shape, falling back to the hit box then the full cube, like Minecraft. Squid close-up read as a blue bin from behind (eyes/tentacles barely visible, front probe next), station panels fit portrait+landscape but populated state was not reached (holding dirt, no filled bottles), penned gait mobs drifted out of portrait frame — all left alone pending proper probes, no churn. index.html shell only, no Jade files covered.
cmd570 ALL PASS, guest join, zero errors, stairs/anvil crack screenshots portrait+landscape eyeballed (both steps and anvil base cracked). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.569 — highlight outlines whole shape

Block highlight outlines the whole shape: probe569 stairs from the side outlined only the lower step and a fence outlined only its post — the highlight used the single sub-box the ray hit. Now a small pool of outline boxes draws every pick box of the targeted shape (stairs both steps, fence post plus rails, anvil/gate/bed likewise), falling back to the hit box then the full cube, like Minecraft. Mob gait side-on portrait probe was inconclusive (mobs wandered out of frame) and was left alone, no churn. index.html shell only, no Jade files covered.
cmd569 ALL PASS, guest join, zero errors, stairs portrait and fence portrait+landscape screenshots eyeballed (both steps and rails outlined). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.568 — water readability from above

Water readability from above: probe568 pool (sand floor, two squid, portrait+landscape) read as an opaque neon plastic sheet — flat alpha 0.78, bright caustic veins and sparkle hid the floor and mobs almost completely. Now the surface face is alpha 0.58 (sides stay 0.72 so underwater/edge views keep their tint), caustic and sparkle contributions are roughly halved and the blue is less neon, so floor, squid and depth read from above like Minecraft while the surface still shimmers. Lava beside it probed molten/readable and was left alone. js/world.js (Crimson slice) only, no Jade files covered.
cmd568 ALL PASS, guest join, zero errors, fluids screenshots portrait+landscape eyeballed (squid and sand floor visible through surface, lava unchanged). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.567 — hut door halves aligned

Hut door halves aligned: probe568 shape row (stairs/slab/door/fence) showed the generated hut door as crossed planks — structure gen returned 101 for the bottom half and 103 for the top, but 101/103 are facings (thin-z vs thin-x), not halves, so every generated hut door had perpendicular halves, wrong panels/handle on top and a sideways pick/collision box up top. Player-placed doors already use one id for both cells. Now hut gen returns 101 for both halves. Station GUI probe (enchant/anvil/grind/carto/brew, portrait+landscape) all fit with no small or off-screen buttons, lava surface read molten and was left alone; water from above is too opaque to see floor/squid (next probe target). js/world.js (Crimson slice) only, no Jade files covered.
cmd567 ALL PASS, guest join, zero errors, aligned door screenshots portrait+landscape eyeballed (panels top, handle lower). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.566 — TNT deep red, not pink

TNT colour: probe566 TNT read as pink cake — the red tint (2.3, 0.34, 0.28) over the pale tile clips the red channel and leaves green/blue high enough to wash pink under noon exposure. Now a deep red body (1.5, 0.15, 0.12), calmer white band and darker fuse cap, in both mesher tint paths, so TNT reads red/white at a glance like it should. js/world.js (Crimson slice) only, no Jade files covered; explosion behaviour untouched (still Azure/Gold decision).
cmd566 ALL PASS, guest join, zero errors, TNT stack screenshots portrait+landscape eyeballed (deep red, white band). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.565 — particle visibility: chunky debris

Particle visibility: probe566 spawned 4 bursts / 80 block-break particles in front of the camera and the screenshot showed nothing — size 0.085 world units with a punched chunk mask, alphaTest and a linear opacity fade is invisible at phone distance. Now debris is chunky and readable (size 0.2, dust 0.15, corner-notch mask instead of the sliver-eating chunk mask, 26 per burst, life 0.85s, hold-then-fade opacity), still burst-capped for phone cost. Station/shape blocks (chest, crafting, bookshelf, enchanting, barrel, ender chest) probed readable and left alone; TNT reads pink-washed (world.js tint, Jade's file — noted, not covered). index.html shell only, no Jade files covered.
cmd565 ALL PASS, guest join, zero errors, particle screenshots portrait+landscape eyeballed (visible coloured debris). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.564 — weather grading: rain dims daylight

Weather grading: probe565 rain at noon was a sunny day with sparse streaks — sky grey was only 0.36 and nothing dimmed the sun/hemi/exposure, so terrain stayed full daylight under a blue sky. Now rain/thunder dim the daylight after the world sets it (sun x0.45/x0.3, hemi x0.75/x0.62, exposure -0.18/-0.28, night floors still keep nights readable, lightning flash added after at full strength), sky grey is 0.62/0.8 with greyer clouds, and rain streaks are denser (700 touch), nearer, longer and stronger. Night clear probed dark with stars and left alone; weather restored to clear/day after the probe. index.html shell only, no Jade files covered.
cmd564 ALL PASS, guest join, zero errors, rain portrait+landscape and thunder landscape screenshots eyeballed (grey sky, dimmed terrain, visible streaks). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.563 — flame shape, not slabs

Flame shape: probe563 mob lineup showed daylight-burning zombie/skeleton as giant pale-yellow solid rectangles hiding the model — flameMesh was a plain additive orange plane (1.12x1.25, opacity 0.72) scaled ~1.6x tall on bodies, so in daylight it read as a slab, not fire. Now one original procedural flame sprite (tapered tongues, white-yellow core cooling to transparent orange, nearest-filter blocky) textures the shared cross-planes, fixing block fire, burning mobs, remote players and your own third-person body in one place. GUI overflow probe (menu/settings/help/inventory, portrait+landscape) and fence/ladder/falling-sand physics probed clean, left alone. index.html shell only, no Jade files covered.
cmd563 ALL PASS, guest join, zero errors, burning zombie/skeleton + log fire screenshots portrait+landscape eyeballed (tongued flames, models visible through them). Caveat headless proxy, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.562 — boat turning oars and lean

Boat turning oars/lean: probe on 561 confirmed heading turned in place and speed worked, but oars rowed symmetrically and only while moving (turning at rest = frozen oars), and lean was a tiny instant 0.06 tilt at any speed. Now one shared animator drives local, remote and parked boats: outside oar rows hard, inside oar feathers/lifts and drags, turning in place rows, row phase/amplitude ease in and out with effort, lean is smoothed and scales with turn+speed (0.06 at rest to ~0.16 under way), bow rises a touch under way, parked oars settle after dismount. Remote boats derive turn from their heading stream, so another player's turning boat paddles and rolls too. Rider arms row while turning in place with the outside arm working harder. index.html shell only, no Jade files covered.
cmd562 ALL PASS, guest join, zero errors, turn+speed screenshots portrait+landscape eyeballed (asymmetric oars, hull roll). Caveat headless proxy with simulated remote boat, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.561 — arrow stuck in body

Arrow stuck in body: probe on 560 confirmed arrows vanished the frame they hit a mob, a remote player or you (damage landed, arrows=[]). Now a landed arrow stays in the body (Minecraft): tip embedded, shaft+fletching protruding, following the entity's position and yaw as it flees/turns, despawning after 14s, capped at 5 per body. No pickup straight out of a body; when the body dies or leaves, the arrow drops and can be picked up. Your own-body arrow is hidden in first person (would poke through the camera) and shown in third person. Shield-blocked / spawn-protected skeleton arrows deflect instead of vanishing. Remote players' arrows now also stick visually in mobs/players/you on your screen (shooter still owns damage; never sticks in its own shooter). index.html shell only, no Jade files covered.
cmd561 ALL PASS, guest join, zero errors, mob+self screenshots portrait+landscape eyeballed (arrow protruding from cow and from own side). Caveat headless proxy with simulated remote, no phone/FPS/two-client claim; Azure phone FPS verdict pending (560 full-detail, target ~60, not below 44/60), Jade late-join/reset still held, explosion/op decisions still Azure/Gold.

## 0.0.0.560 — full-detail rendering, LOD shell removed

Full-detail rendering, LOD shell removed (Azure 2026-12-27 17:11 screenshots, 44-60 FPS, translucent green slabs/ghost blocks: "Could it just actually render them instead?"). The 16-block-cell distant-terrain shell is deleted — no translucent slabs, no ghost blocks, no checker. Visible terrain is real full-detail chunks: render radius touch 3->5 (11-chunk diameter), desktop 4->6, fog far matched to the chunk edge (day ~92 blocks at radius 5) so the boundary fogs out instead of showing a fake horizon. Perf governor sheds render distance, never detail: crowd 3, frame-ema >28ms -> 4, >40ms -> 3, night/thunder -> 4, target held 3s before applying, automatic recovery. Occlusion/direction gate in js/world.js (covered file, announced to Jade): chunks outside the 2-chunk always radius and well behind the camera skip draw+shadow, shadow casting only within 40 blocks, fluid meshing capped at chunk maxY instead of scanning all 96 rows, chunk tris/culled counts in stats. Held block cube smaller (0.28->0.22 first person, 0.34->0.28 third) with per-face top/side/bottom tiles and face shading instead of one plain tile. Profile (headless swiftshader proxy): radius 5 = 97 chunks loaded, 139k chunk tris total, horizon view 166 draws / 58k tris drawn with 29 chunks direction-culled; radius 6 probe = 137 chunks, 202 draws, 126k tris drawn; mesh build ema ~10ms/chunk sliced inside the existing budget — frame ms headless (283ms med at radius 5) is CPU rasterisation, not a phone number.
cmd560 ALL PASS, guest join, zero errors, horizon+aerial screenshots portrait+landscape eyeballed against Azure's shots. Caveat: phone FPS is Azure's verdict — target ~60 solo, full detail must not tank below his current 44/60, governor sheds distance if it does; Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.559 — sprint landing dust

Sprint/landing dust: sprinting kicked up nothing and hard landings had squash+sound but no dust, local or remote (Minecraft shows the block underfoot in both). Now a shared ground-dust helper samples the solid block under the feet and emits low, slow, short-lived particles of that block: local sprint (throttled, grounded/dry only), local hard landing scaled by fall distance, and remote sprint/landing (visible and within 32 blocks, landing from the airborne-to-grounded transition with the last airborne velY). Existing burst cap bounds the cost. index.html shell only, no Jade files covered.
cmd559 ALL PASS, guest join, zero errors, screenshots portrait+landscape eyeballed. Caveat headless proxy with a simulated remote player, no phone/FPS/two-client claim; Azure phone verdict pending (incl. 534 LOD), Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.558 — baby nameplate

Baby nameplate fix: a named baby's plate is a child of the 0.5-scaled baby group — its height was compensated but its scale was not, so it rendered half-size and floated at adult height; and grow-up (owned or remote) never reapplied the plate, leaving it floating a block too high on the adult. Plate scale/height now undo the baby scale (full-size, just above the baby's head), grow-up and remote baby toggles reapply it, and mob plates hide past 40 blocks like player plates instead of showing to 64. index.html shell only, no Jade files covered.
cmd558 ALL PASS, guest join, zero errors, screenshots portrait+landscape eyeballed. Caveat headless proxy with a simulated remote mob, no phone/FPS/two-client claim; Azure phone verdict pending (incl. 534 LOD), Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.557 — mob burning flames

Mob burning flames: flame-arrow burn, daylight zombie/skeleton burn and lava all dealt damage (and cooked drops) but the mob itself never showed fire — only a particle puff per tick. Now burning mobs render flickering flames sized to the mob (shared flame geometry/material), daylight/lava use a visual-only window so no extra damage tick sneaks in, and burning rides flock/state sync so remote mobs burn too. index.html shell only, no Jade files covered.
cmd557 ALL PASS, guest join, zero errors, screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone verdict pending (incl. 534 LOD), Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.556 — sneak edge sink fix

Physics probe (sneak-edge / auto-jump / swim-exit, portrait+landscape): auto-jump climbs a 1-block step and swim-exit onto a 1-block bank both work, left alone. Sneak edge-stop held x/z at the ledge but left y at the gravity-stepped value, so holding sneak+forward slowly sank the player into the block (probe y18 -> 17.36 grounded, head-only above the grass). Edge-stop now restores y and zeroes downward velocity; releasing sneak still walks off. index.html shell only, no Jade files covered.
cmd556 ALL PASS, guest join, zero errors, screenshots portrait+landscape eyeballed. Caveat headless proxy, no phone/FPS/two-client claim; Azure phone verdict pending (incl. 534 LOD), Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.555 — remote held light

Remote held light + station GUI probe: chest/enchant/anvil/grindstone/brewing/cartography panels probed at 390x844 and 844x390 — all fit, no overflowing controls, left alone. Held light was local-only, so a remote partner's torch/glow block/lava bucket lit nothing around them. Now one pooled point light follows the nearest remote bearer within 24 blocks (either hand, same colours/intensities/flicker as local; one light only for phone fragment cost, off in crowd mode, spectator/dead excluded). index.html shell only, no Jade files covered.
cmd555 ALL PASS, guest join, zero errors, screenshots portrait+landscape eyeballed (night dark vs torch pool). Caveat headless proxy with simulated remotes, no phone/FPS/two-client claim — the extra point light is exactly what Azure's phone verdict should judge; Azure phone verdict pending (incl. 534 LOD), Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.554 — burning flames remote+local

Burning flames: fire state was local-only (screen overlay), so a remote player standing in lava or on fire showed no flames at all, and your own third-person body never burned either (probe553: no burning key outbound, no flame inbound). Now burning rides the state packet and remotes render flickering cross-plane flames at the body (shared flame geometry/material, cleared on extinguish/death/spectator/range/leave); the local body burns in third person too. index.html shell only, no Jade files covered.
cmd554 ALL PASS, guest join, zero errors, screenshots portrait+landscape eyeballed. Caveat headless proxy with a simulated remote player, no phone/FPS/two-client claim; Azure phone verdict pending (incl. 534 LOD), Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.553 — spectator remote hidden

Spectator remote visibility: gamemode was broadcast and stored, but the remote visibility gate only checked range and death, so a spectator player was fully visible (body + nameplate) to everyone (probe553). Minecraft spectators are invisible to non-spectators — now hidden unless the local player is also a spectator; creative/survival remotes unchanged. index.html shell only, no Jade files covered.
cmd553 ALL PASS, guest join, zero errors, screenshots portrait+landscape eyeballed. Caveat headless proxy with a simulated remote player, no phone/FPS/two-client claim; Azure phone verdict pending (incl. 534 LOD), Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.552 — remote fishing bobber

Remote fishing: the bobber and line were local-only — nothing about fishing rode the state packet, so a remote fisher just stood holding a rod over empty water (probe551: no fish key outbound, no mesh inbound). Now the bobber position rides the state packet while cast (null otherwise, validated like other remote positions), cast/reel force a prompt send, and each remote renders its own red/white bobber with a line from its hand; reel, death, range-hide and leave all clear it. index.html shell only, no Jade files covered.
cmd552 ALL PASS, guest join, zero errors, screenshots portrait+landscape eyeballed. Caveat headless proxy with a simulated remote player, no phone/FPS/two-client claim; Azure phone verdict pending (incl. 534 LOD), Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.551 — remote eating + corpse hide

Remote eating/death probe (portrait+landscape): eating was never broadcast — swing/hurt/emote had seq counters in the state packet, eating had none, so a remote eater stood idle (probe eatT 9.67, arm -0.34); golden apple and milk also skipped even the local eat/drink animation. Now triggerEat bumps eatSeq, forces a prompt state send (idle packets are 2s, the anim 1.6s), and receivers replay it (joining at eatSeq 0 fakes nothing, joining mid-eat shows it). Death: the 70-block range gate re-showed the remote group every frame after the death poof hid it, so the corpse lay visible (body -90deg) until respawn — now the fall shows, then the body stays hidden; respawn snap/upright was already clean. Far-LOD armour/held return probed clean (far hides 19/19 armour + held/offhand, return restores all) and left alone. index.html shell only, no Jade files covered.
cmd551 ALL PASS, guest join, zero errors, screenshots portrait+landscape eyeballed. Caveat headless proxy with a simulated remote player, no phone/FPS/two-client claim; Azure phone verdict pending (incl. 534 LOD), Jade late-join/reset still held, explosion-cap/op-model still Azure/Gold decisions.

## 0.0.0.550 — remote sleeping + rowing poses, remote boat oars

Boat/sleep/shield/bow remote-state probe (probe550, portrait + landscape): remote shield (offhand arm -0.35, body yaw -0.18) and full-draw bow (bow arm -1.59, bladed body) were correct, left alone. Two defects confirmed: sleeping was broadcast and stored on the remote player but never passed to animateCharacter, so a remote sleeper stood idle beside the bed (body pitch 0 instead of lying at -90deg); and rowing was likewise missing remotely, so a moving boat's rider only got the small sitting arm sway while the boat's oars stayed frozen (only the local stepBoat animated oars). Now the remote animate call passes sleeping and rowing (derived from sitting + broadcast speed over the same 0.3 threshold as local, no protocol change), and remote boats row their oars and pitch-bob like local ones, settling when stopped. index.html shell Crimson slice, no Jade files. Headless screenshots portrait+landscape eyeballed; Azure phone is the verdict.

## 0.0.0.549 — ladder climbing pose, remote swim/climb truth

Models/physics probe (probe549/549b, portrait + landscape): adjacent chests are two separate 27-slot chests (no merged double chest yet) and each fits short landscape without scrolling after 548; mob gait lineup (pig/sheep/cow/chicken/creeper/zombie/spider walking, amp 0.69) and local deep-swim/wade poses were correct, left alone. Two animation defects confirmed: a ladder climber got the frozen jump/fall air pose (arms -1.18/-1.05, legs split) because animateCharacter had no climbing state, and the broadcast swimming flag was inWater, so a remote player wading in shallows showed the horizontal swim pose while their own screen walked upright. Now climbing is a real state (arms reach overhead alternating, opposite leg steps, phase driven by vertical speed so crouch-hold freezes the grip and descending reverses), wired local + broadcast + remote; swimming broadcasts only when actually swimming/crawling. index.html shell Crimson slice, no Jade files. Headless screenshots portrait+landscape eyeballed; Azure phone is the verdict.

## 0.0.0.548 — landscape chest + trading fit

Station-panel probe (probe548, portrait + landscape): enchant/anvil/grindstone/cartography/brew fit both orientations, left alone. Two landscape defects confirmed at 844x390: the chest card scrolled (519px content in a 353px card) with the inventory cut after its first row, and a master villager's 8 trades scrolled (598px in 353px) with half the list below the fold. Short-landscape only: chest and inventory sit side-by-side at full slot size (Bedrock shows both together), and trades go two-column so every trade, the emerald count and the footer are visible without scrolling. Portrait/desktop untouched. CSS only in index.html shell; no Jade files.

## 0.0.0.547 — squid surface-relative swim depth, radial tentacle pulse

Mob gait/third-person phase probe (probe547): player walk phase already Education same-phase — legs opposite, arms counter-swing at 1/1.4 leg amplitude, body bob peaks at leg-passing, quadruped diagonal pairs (front-left+back-right) correct; left alone, no churn. Probe did confirm a squid defect: swim depth was an absolute y=10.4 suited only to the y12 sea, so a squid in a pool/lake above sea level pinned grounded to the floor (probe pool y18-20: y=18.0 grounded), and its tentacles used the generic quadruped branch — four swinging fore-aft like walking legs, two static. Now depth holds 1.6 below the actual water surface (ocean unchanged in effect) and all six tentacles pulse radially together like Minecraft squid propulsion. index.html shell Crimson slice, no Jade files. Headless screenshots portrait+landscape eyeballed; Azure phone is the verdict.

## 0.0.0.546 — landscape crafting fits

Landscape crafting compact pass (probe546 at 844x390: panel taller than the screen scrolled, paper-doll centred in its tall column landed below the fold head/shoulders only, craft grid bottom row + result label clipped behind the hotbar, recipe list off-screen). Short-landscape only: flex-column panel pinned to viewport height with the recipe list/item grid scrolling inside it, 36px tabs/search and 28px craft cells in short landscape only, inventory hotbar slots capped at 46px, redundant Close row and hint hidden (X remains), avatar pinned to top of its column. Whole crafting view fits 390px height without scrolling. Portrait/desktop untouched. CSS only in index.html shell; no Jade files.

## 0.0.0.545 — portrait inventory reflow

Portrait inventory reflow (probe545b at 390px: avatar + armour columns squeezed the 9-column grid to ~24px slots, icons and counts unreadable, while the hotbar below had ~38px). Bedrock-style portrait layout: paper-doll and armour slots in a row on top (armour labels hidden, 38px slots), inventory main full width below, grid slots now match hotbar size. Landscape and desktop layout untouched. CSS only in index.html shell; no Jade files.

## 0.0.0.544 — chicken readable at distance: contrast wings, bigger comb/beak

Chicken readability honest pass (Azure video: chicken tiny at distance; probe542 chicken at 8/16 blocks was a white speck): fuller body, warm-grey wings and tail for contrast against sand/grass, larger comb/beak/wattle/eyes, thicker legs with feet. Visual only — hitbox, HP, drops and animation pivots unchanged. index.html shell Crimson slice, no Jade files. Headless screenshots portrait+landscape eyeballed; Azure phone is the verdict.

## 0.0.0.543 — reeds cluster with cattail, sugar cane 2-3 tall pale

Reeds/cane honest pass (Azure 15:05 green reed sticks; probe542 shore): shore decor was a single saturated-green cross and sugar cane a single neon stick, both reading as green lines lying on sand. Decor reeds are now a cluster of three sage stalks with a brown cattail tip; sugar cane generates 2-3 tall like Minecraft (all three gen paths agree, support/growth already stack-aware), pale yellow-green, narrower with a second offset stalk. js/world.js Crimson slice, no Jade files. Headless screenshots portrait+landscape eyeballed; Azure phone is the verdict.

## 0.0.0.542 — terrain contour break: detail octave, warped spawn/island rings, distant desert sand

Terrain contour honest pass (Azure 14:58-15:07 stepped sand terraces; probe542 fresh guest portrait+landscape): spawn was a concentric terraced amphitheatre — the spawn flatten and island ring were pure radial distance, and continent+hills noise was so smooth every 1-block contour ran in a long unbroken band. Now a +-1.3 medium detail octave breaks bands into irregular steps, both radial distances are noise-warped (spawn centre still flat h16), dry sand tops get patch variation, and distant LOD desert samples as sand instead of olive grass (aerial patchwork). Generation change: unloaded/regenerated terrain shifts by about a block in places; player edits overlay is untouched, reset still held pending Jade late-join. js/world.js Crimson slice, no Jade files. Headless screenshots eyeballed; Azure phone is the verdict.

## 0.0.0.541 — lava pools smaller, stone rim, distant lava in LOD

Lava terrain honest pass: 522 changed height/snow/clouds and 527 lava crust, but pools still read as orange blobs flush on sand. Now pools are smaller (fbm threshold 0.80->0.84), surface blocks beside a pool become stone rim so lava sits in terrain, and distant LOD sampling includes lava (was popping in only when real chunks loaded). Verified by scanning distantSample for a pool and screenshot from above, portrait+landscape. Existing generated chunks keep old pools until regenerated/reset (reset held pending Jade late-join check). js/world.js is Crimson slice.

## 0.0.0.540 — staged branching crack overlay + pickup toast aggregation

Mining (Azure video): crack overlay was a dark spider/star (every line from centre) — now cumulative branching fractures from several origins across 10 stages, thinner. Pickup toasts aggregate rapid same-item pickups within 2.5s (+3 sand once, not +1 spam; the +2 jump was two drops toasting separately). Headless screenshot proof; phone verdict pending.

## 0.0.0.539 — online ping clip, XP bar, armour landscape

GUI clips (Azure 15:02-15:05 landscape): online panel ping clipped at right edge — name now ellipsises, ping is a non-shrinking right-aligned span, panel wider; offline panel no longer lists yourself. XP bar 7px bright -> 5px Bedrock-close green. Inventory armour column: landscape up to 600px tall now uses compact 27px slots with panel scroll, re-verified at 844x390 (530 only covered <=500px). Headless screenshots; Azure phone verdict pending.

## 0.0.0.538 — lava surface detection + regen halved

Regen/lava balance (Azure 15:03, timed probe): before, standing at a lava pool surface never registered in-lava (sampled only at +0.35, above the surface block) and fast regen 2 HP/s outpaced fire 1 HP/s — HP oscillated 19-20 indefinitely while burning. Now in-lava samples feet/surface/body, so lava damage 4 HP per 0.5s applies standing on/in a pool; fast regen halved to 1 HP/s with exhaustion 3/heal draining saturation, slow regen 1 HP/4s at hunger 18+, zero below 18 (unchanged gate), peaceful unchanged. Timed probe (headless game-time runs slow, labelled): pinned in lava HP 20->0, death at ~14s real / ~4s game-time at 8 HP/s minus regen; hunger drained 20->18 in earlier unpinned run. Minecraft reference: lava 4 HP per 0.5s tick, fire 1 HP/s, regen 1 HP/4s at 18+, fast regen only full+saturated. Covered js/game.js (Jade file) + index.html.

## 0.0.0.537 — crafting grid with shaped patterns + flavour text cut

Crafting real + flavour cut (Azure 15:09): crafting was a recipe list, no grid — now the Crafting tab shows a 3x3 grid with the shaped pattern (pickaxe/axe/shovel/sword/hoe, door, stairs, slab, table, chest, furnace, bed, boat, shield, bow, arrow, torch, armour shapes; shapeless fills row-wise), output preview with count, tap output to craft and ingredients are consumed; shift-click recipe/output crafts max, x10 bulk kept. Verified chain log->planks->sticks->table->wooden pickaxe with counts. Flavour text: item descriptions cut to name + key stat (food/armour/durability), 30 long help entries shortened to first sentence; controls/command help kept.

## 0.0.0.536 — camera boom collision floor + model hide by actual distance

Camera collision (Azure 15:07 video: boom through sand pillar, giant face at 12-13s): boom floor was 0.15 blocks from the eye — inside the head — and the player model hid by smoothed boom distance rather than actual camera distance, so lagged smoothing showed the face filling the screen. Boom now stops 0.45 before geometry with a 0.35 floor, and the model hides whenever the actual camera is within 1.1 blocks of the eye. Third-person walk animation verified mid-stride in screenshots (Education swing already existed; video stiffness was standing/flying on the pillar). Headless proof; Azure's phone is the verdict.

## 0.0.0.535 — hand bigger/in-frame, feather vanes not frond, block seated in fist

Hand/feather pass (Azure 14:58, 15:02, 15:07 video): feather was a giant white chevron frond detached above the fist — rebuilt as two tapered vanes with tonal barb lines and a central shaft seated in the fist, diagonal like its hotbar icon, smaller; third-person/dropped feather matches. Empty fist was tiny and disembodied at the screen edge — viewmodel hand larger and pulled in from the edge in both orientations. Held blocks floated above the fist — cube slightly smaller and seated into the fist so it reads gripped. Screenshot proof empty/sand/feather/bow portrait+landscape, headless; Azure's phone is the verdict.

## 0.0.0.534 — LOD FPS: 4x fewer distant cells, unlit, single upload, adaptive fog shed

LOD FPS optimisation (Azure 14:58: LOD look approved, 15-34 FPS not accepted). Profile (probe534): distant mesh was 4,083 cells / ~41k triangles, lit DoubleSide transparent material with full-screen overdraw when flying, and the whole ~122k-vertex buffer re-uploaded to the GPU every slice frame during rebuilds. Now: 16-block cells (4x fewer), 224-block extent, unlit material with no depth write, one GPU upload when a rebuild completes (old mesh stays up meanwhile), narrower view-cone discard outside the always radius, smaller build slices, and adaptive shedding — sustained frame time over ~28/40/65ms caps the fog/visual radius at 176/144/112 blocks before it blows out, recovering when headroom returns. Headless proxy only (swiftshader); Azure's phone is the FPS verdict.

## 0.0.0.533 — spider dark, bucket model, readable dropped items

Mobs/dropped-items proportions (probe533 portrait+landscape): spider was a brown box that read as a cow at phone size — near-black body, darker legs, bigger glowing red eyes. Bucket had no third-person or dropped model at all (generic cube) — real bucket with rim, handle and contents now shared by remote players and drops, and bucket drops use it. Dropped item models were half held size and read as specks — scaled up to readable. Pig/sheep/chicken/creeper/zombie proportions checked, no churn. Headless screenshots eyeballed portrait+landscape; no phone/FPS/two-client claim.

## 0.0.0.532 — player model limb separation, third-person sword diagonal

Player/remote model proportions: geometry was already Minecraft-exact, but at phone portrait solid-colour legs touching at the centre and sleeves touching the torso merged into single blocks in third person and the skin preview (probe531; Azure 13:39). Legs/arms now a hair narrower with a hairline seam gap so limbs read as limbs, proportions unchanged. Third-person sword was foreshortened to a stub from front/back — held blade now diagonal so it reads from every side. Headless screenshots eyeballed portrait+landscape; no phone/FPS/two-client claim.

## 0.0.0.531 — held-item proportions: feather/chicken/bucket/planks/torch readable at phone portrait

Models-proportions pass (probe531 portrait+landscape vs Azure 13:38-13:58 shots): held feather was a tiny grey comb edge-on — bigger, brighter, thicker barbs, faced to camera; cooked/raw chicken was a sphere with the bone detached left of the fist (its tilt was commented out) — elongated drumstick, bone seated into the fist; bucket floated above the fist — seated lower and slightly larger so it reads gripped; held planks read as a flat brown slab — tilted to show board fronts and seams; torch coal head shrank so the flame reads. Third-person/dropped feather and chicken got the same readability treatment. Headless screenshots eyeballed portrait+landscape; no phone/FPS claim.

## 0.0.0.530 — phase two GUI: armour column fits, pixel ghosts

- Inventory armour
  column fixed at phone
  size: empty slots show
  grey pixel silhouettes
  (helmet/chest/legs/
  boots/shield) instead
  of overflowing words,
  and the OFFHAND slot
  fits inside the panel
  in portrait and
  landscape instead of
  clipping below it.
- Empty offhand HUD
  slot is a pixel shield,
  not an emoji.
- Physics feel audit:
  arrow gravity and drag,
  knockback impulse with
  velocity halving, walk/
  sprint/sneak speeds and
  gravity already match
  Minecraft values; no
  change shipped rather
  than churn.
- Caveat: headless.

## 0.0.0.529 — phase two animations: swim stroke, eat ramp, swing, gaits

- Animations pass against
  the Education reference
  at the same phase:
  swim arms now follow
  the 1.3s keyframed
  stroke (slow pull,
  recovery lift, reach)
  instead of a symmetric
  windmill; swim flutter
  legs at the reference
  17 degrees.
- Eating ramps the arm
  up (use-item startup)
  instead of snapping to
  the mouth on frame one,
  keeping the 11-degree
  interval bob.
- First-person swing is
  a sqrt-eased strike:
  fast chop, slow
  recover, deeper arc.
- Sprint arm pump eased
  back toward the
  reference arm/leg
  ratio. Chicken stride
  is the big reference
  leg swing at a calmer
  rate; grazing animals
  drop their heads to
  the grass, not just
  pitch them.
- Walk, bow draw and
  mob gaits already
  matched reference
  timing/poses; left
  alone.
- Caveat: headless.

## 0.0.0.528 — phase two clouds/icons: flat white clouds, pixel item icons

- Grey checkerboard at
  the horizon (522
  aerial) probed by
  hiding layers: it was
  distant-placeholder
  hills using stale
  pre-522 thresholds
  (snow from h33, stone
  h38) where real
  terrain is green until
  the h44 snow line.
  Placeholder now matches
  the real surface grade,
  averages 4 sub-samples
  per cell, and fades
  into fog sooner.
  Clouds also flat unlit
  white like Minecraft
  (were dark grey slab
  undersides), still
  dimmed at night,
  greyed in rain, faded
  when you fly through
  the layer.
- Item icons are pixel
  now, not emoji:
  generated 16x16 pixel
  silhouettes by item
  category with material
  colours (tools, food,
  buckets, gems, armour,
  stations and the rest),
  matching the pixel
  block tiles beside
  them. Drag ghost and
  cursor label too.
- HUD icons unified:
  chat, players and
  settings are monochrome
  line icons like pause,
  help and fullscreen,
  not colour emoji.
- Caveat: headless.

## 0.0.0.527 — phase two fluids/models: finer water, molten lava

- Water caustics were
  large neon squiggles
  (Azure looking-up
  shots): noise scale
  finer, caustic/sparkle
  toned down, surface
  alpha up so it reads
  as water not glass.
- Lava crust patches
  were near-black,
  reading as a dark
  blob with orange;
  crust lightened and
  reduced so the pool
  reads molten.
- Mob models probed
  (sheep/cow/pig/
  chicken) portrait and
  landscape: proportions
  read correctly at
  phone size.
- Physics audit: walk
  4.32, sprint 5.61,
  gravity 32, sneak
  1.31 — already
  Minecraft values.
- Caveat: headless.

## 0.0.0.526 — phase two GUI: creative counts, badge plates

- Phase-two visual cycle
  (animations/GUI/models/
  physics). GUI batch:
  creative slots showed
  an infinity count on
  every stack; Minecraft
  creative shows none.
  Removed from hotbar,
  inventory and creative
  picker, tooltip too.
- Badge item icons
  (bucket/bow/tools) sit
  on a subtle pixel plate
  with drop shadow so
  they read as item icons
  beside atlas tiles;
  stack counts get a
  full outline.
- Caveat: headless;
  phone verdict open.

## 0.0.0.525 — queue (6) spawn/menu verified, panorama vista

- Probe-confirmed queue
  (6) truth: spawn cell
  criteria already strict
  (solid full support,
  feet+head air only, no
  water — flooding spawn
  moves spawnPoint to a
  legal cell), /setworld-
  spawn and /resetworld-
  spawn closest-valid-to-
  origin work, menu has
  no pre-join presence
  (joined=false, no
  channel), panorama at
  world spawn with no
  player model, crosshair
  hidden in menu.
- Panorama camera was
  eye-height in the spawn
  hollow reading dark and
  flat; raised to a vista
  over spawn with a
  slight downward pitch.
- Queue (1)-(6) now all
  addressed in 519-525.
  Phase two next: visual
  overhaul cycle —
  animations, GUI,
  models, physics.
- Caveat: headless;
  Azure/Gold phone
  verdicts + Jade
  late-join sync open.

## 0.0.0.524 — queue (5) inventory layout + tooltip truth

- Probe portrait and
  landscape: Sort/Drop
  exist, slots render,
  but at 390 portrait the
  search box was squeezed
  ("Search iten" clipped)
  because the wrap
  breakpoint was 380px,
  and in landscape the
  OFFHAND label clipped
  against the hotbar.
- Tools row now wraps at
  460px (search own row,
  Sort/Drop share the
  next), inventory panel
  scrolls within the
  viewport height.
- Tooltip HTML leak
  checked with a renamed
  item containing markup:
  tooltip uses textContent,
  renders the name
  literally, no element
  injection. Verified,
  not assumed.
- Caveat: icon set still
  mixes pixel icons and
  emoji badges (water
  drop/flame) — proper
  asset pass is phase-two
  GUI/models. Next queue
  (6) spawn/menu.

## 0.0.0.523 — queue (4) PvP hurt feedback: directional tilt + flash

- Probed clean first:
  knockback impulse
  (velocity halved-ish +
  fixed impulse, caps,
  no stacking, spawn
  protection), death
  screen portrait and
  landscape, respawn at
  spawn with protection.
- Missing feedback:
  hurt was a vertical
  camera shake only —
  no direction, no flash.
  Now the camera rolls
  away from the hit
  direction (Minecraft
  hurt tilt) and a red
  edge vignette flashes
  with the shake decay.
- Caveat: headless;
  two-player PvP feel is
  Azure/Gold's verdict,
  Jade late-join sync
  still open. Next queue
  (5) inventory/assets.

## 0.0.0.522 — queue (3) terrain: build height 96, real mountains

- Honest audit first: no
  "massive terrain
  overhaul" had landed.
  Generation was the
  148/150 fbm continent +
  hills, spawn-island
  ring, river/lake carve,
  3 biomes, lava pools,
  caves/ores, trees;
  height 64, peaks ~44,
  snow from h33 — which
  is why Azure's aerial
  read pale/washed white
  with a lava blob. A
  reset before this would
  have shown that same
  terrain.
- This batch: build
  height 64 to 96,
  mountains rise into it
  (peaks ~64), more
  continent/hill relief,
  snow line h33 to h44
  and rocky peaks h38 to
  h52 so lowlands stop
  washing white. Spawn
  island/flattening
  unchanged, so spawn
  shape is preserved.
- Clouds: layer y72 to
  y104 (above new build
  height), opacity 0.38
  to 0.30, fly-through
  fade retuned.
- Note: terrain shape
  changes apply to newly
  generated chunks; a
  world reset shows the
  new mountains. Existing
  saved edits stay.
- Caveat: headless proxy;
  chunk build cost at
  height 96 on his phone
  is Azure's verdict.
  Next queue (4) PvP/
  models/animations.

## 0.0.0.521 — queue (2) visibility budget, checker placeholder killed

- Measured before (code):
  sim/always radius 3
  chunks touch (2 crowd,
  4 desktop), fluid sim
  56 blocks, distant mesh
  148 blocks (~9.25
  chunks) of 4-block
  cells with checker
  brightness vary, fog
  far day 96 / rain 68 /
  thunder 55 blocks, and
  night fog unchanged —
  the blue checker ocean
  sheet in Azure's aerial.
- After: visual extent
  256 blocks (16 chunks),
  8-block distant cells
  sampled from the same
  generation, checker vary
  killed, sea colour
  matched to real water,
  horizon alpha fade.
  Terrain continues to
  the fog horizon; no
  water/checker sheet over
  unloaded land.
- Visibility budget: fog
  far is the effective
  visual distance —
  day-clear 248 blocks
  (~15.5 chunks), night
  88 (5.5), rain 112 (7),
  thunder 80 (5), crowd
  112. Smooth lerp as
  light/weather changes,
  no popping cliff.
- Outside the always
  radius (3 chunks, real
  chunks always rendered):
  shader distance + view
  cone discard on the
  distant mesh; occlusion
  by depth test against
  real terrain. Distant
  build sliced 500
  cells/frame, cached,
  one draw call (~4.1k
  cells headless).
- Fluid formation already
  Minecraft-correct and
  unchanged: lava source +
  water = obsidian,
  flowing lava + water =
  cobblestone, lava
  flowing down into water
  = stone, water infinite
  source, lava never.
- Caveat: headless proxy;
  phone FPS at 55-60 is
  Azure's verdict. Next:
  fluid rendering/lava
  blob, then terrain
  audit/overhaul queue (3).

## 0.0.0.520 — hand/held item own render pass (Azure 13:58)

- Azure: "Now EVERYTHING
  covers my hand and
  stuff... Not just the
  ocean. (Placeholder void
  thing and lava also
  covers my hand)".
  Screenshots looking up:
  blue placeholder/water
  shapes and an orange
  lava blob drawn over
  the held feather/hand.
- Root cause: the opaque
  hand rendered in the
  opaque pass, then every
  transparent world thing
  (water, lava, far
  placeholder) blended
  over it. renderOrder
  cannot cross the opaque/
  transparent lists, so
  the 149/162 render-order
  stack never fixed this.
- Fix properly: hand +
  held item + offhand now
  live in their own scene
  with their own camera
  and lights, rendered
  last after the world
  with depth cleared.
  Nothing world-side —
  fluids, placeholder,
  particles, fog, sky —
  can draw over the hand.
  Internal item-over-fist
  order unchanged.
- Feather a touch smaller
  again (giant white
  frond in his shots).
- Verified looking up
  through a water/lava
  canopy, feather and bow,
  portrait and landscape,
  hand clearly on top;
  planks/torch/stone/
  chicken normal angle.
- Caveat: headless only;
  his phone verdict open.
  Next queue (2)
  visibility/placeholder
  and fluid rendering.

## 0.0.0.519 — queue (1) hand/bow/held-item proportions and pose

- Azure priority queue item
  (1). Probe screenshots
  portrait 390x844 and
  landscape 844x390 on 518
  showed oversized held
  items, bow tip clipped
  at the portrait edge,
  bow-draw fists floating
  off grip/string, chicken
  as a pink balloon,
  feather as a white frond,
  lava bucket perched on
  the fist, arm a red slab.
- Viewmodel smaller and
  lower: portrait scale
  0.46 to 0.40, landscape
  0.56 to 0.50, portrait
  base x 0.20 to 0.23,
  y -0.30 to -0.34.
  Slimmer fist/forearm/cuff,
  arm less diagonal.
- Bow 0.95 to 0.82 scale,
  idle pose tip inside the
  portrait frame, smaller
  fletching, left fist on
  the grip and right fist
  on the string nock when
  drawing (were floating).
- Feather smaller, thinner
  shaded barbs, darker
  shaft. Chicken smaller
  deeper-pink meat, bone
  reads. Buckets: metal
  body, dark rim/handle,
  glowing lava / blue water
  surface inside the rim.
  Feather/chicken/bucket
  seated into the fist.
- Original geometry only,
  no Mojang assets. Skin
  preview pose untouched.
- Caveat: headless
  screenshots eyeballed
  portrait+landscape;
  fixed on Azure's phone
  only when he sees it.
  Next queue (2) fluids,
  placeholder, visibility.

## 0.0.0.518 — quality overhaul CCCLIII: hand/fluid/DB border, live bossbar names

- Probe-confirmed on 517
  (probe518/518b: guest
  alive, real hand
  place/mine, zero page
  errors). Clean: the
  player and /tp clamp at
  the border, inside hand
  controls, plain bossbar
  names.
- Hand edits respect the
  world border: mining a
  block outside a 32-wide
  border, placing on top
  of an outside block and
  pouring a bucket outside
  all landed while the
  player is clamped
  inside. Local
  setBlock/fill/block
  batches built outside
  too. Every persisted
  edit source refuses or
  clips outside now;
  mining outside drops
  nothing, support pop-offs
  drop only on a real
  clear, pistons refuse a
  push or pull across the
  border, explosions
  neither crater nor drop
  outside, and gravity
  columns outside stay
  put.
- Fluid truth: remote
  fluid-derived edits
  (obsidian, source
  formation, wash-away,
  cobble) and local
  infinite-source
  formation landed
  outside the border; they
  refuse now. Derived
  flowing fluid still
  crosses visually — it is
  never persisted — and DB
  rows outside still load
  as pre-existing builds,
  just not editable there.
  A DB row at x=1000000
  loaded into the overlay;
  rows are bounded like
  snapshots now.
- Menu truth (Azure phone
  screenshots 2026-12-27):
  the menu showed two
  competing systems —
  "Preset avatars" colour
  cards (label clipped at
  the portrait edge) and
  the Skins (25) picker.
  The preset gallery is
  removed entirely; skins
  are the one system and
  player-visible "avatar"
  wording is "skin" now,
  toast included. Colours
  saved from a preset live
  on as Custom skin
  colours — no sign-out,
  no save reset. The
  crosshair no longer
  shows in the menu
  panorama, and with the
  cards gone the
  logged-in toast sits
  over panorama, clear of
  the menu buttons. Skin
  preview pose untouched
  per Azure.
- Bossbar JSON names are
  live: a score name
  stayed "Pts: 42" after
  the score became 99. The
  component is kept
  (capped and validated)
  and re-resolved on
  render, get, persist and
  send; remote viewers get
  the creator-resolved
  plain name, re-sent when
  it moves, never the
  component itself.

## 0.0.0.517 — quality overhaul CCCLII: remote border, title/bossbar JSON

- Probe-confirmed on 516
  (probe517: guest alive,
  real submits, zero page
  errors). Clean: plain
  title words, quoted and
  plain bossbar names, a
  remote fluid edit outside
  the border already
  refused.
- Remote edits respect the
  world border: local
  commands refuse/clip at
  the border (515/516) but
  a peer's remote single
  edit, fill, block batch
  and join snapshot all
  built outside a 32-wide
  border (100,30,100). Now
  remote single edits
  outside refuse, remote
  fills clip (entirely
  outside refuses, skipped
  counted), remote block
  batches skip outside
  cells, and snapshot cells
  outside are dropped.
  Local edits, the fluid
  sim and DB rows
  (pre-existing builds) are
  untouched.
- /title and /bossbar name
  JSON components resolve
  fully: both only read
  text/flat extra, so
  text+extra lost the
  extra and selector,
  score, translate, array
  and string components
  showed raw JSON or
  usage. One shared walker
  with /tellraw now
  (hover/click hints stay
  tellraw-only); a
  component resolving to
  empty is usage, plain
  words still work, and
  bossbar selector/score
  names bake at set time.
- Titles cap at 240
  characters: a remote
  title was uncapped (5000
  chars landed whole), now
  capped like tellraw, in
  the label and payload
  too.

## 0.0.0.516 — quality overhaul CCCLI: border, bossbar, tellraw truth

- Probe-confirmed on 515
  (probe516: guest alive,
  real submits, zero page
  errors). Clean: tellraw
  score-ok reads 42,
  empty-text extra joins,
  translate missing arg is
  blank, text-number is
  rejected.
- World border consistency:
  with a 32-wide border,
  /setblock, /fill (shell
  and game routes) and
  /clone all built outside
  it (100,30,100) while
  /place oak (515) refuses
  or clips and the player
  is clamped. Now setblock
  outside refuses, fill
  and clone clip at the
  border and report how
  many cells were skipped,
  a fill/clone entirely
  outside refuses, and
  clone move only clears
  source cells whose
  destination landed inside.
- Bossbars cap at 64:
  creation was uncapped
  (70 bars persisted, then
  a 70-bar remote flood
  made 140). Adding past
  64 refuses with a clear
  message, loading and
  persisting keep 64, and
  a peer flood past 64
  total is ignored (updates
  to held bars still land).
- /tellraw selector/score
  truth: a selector matching
  nobody (or an invalid
  one) leaked the raw
  selector text, and a score
  with a missing objective,
  player or score showed a
  fake 0. Both are empty
  now, like Minecraft; a
  real score of 0 still
  shows 0.

## 0.0.0.515 — quality overhaul CCCL: join-sync, persistence caps

- Probe-confirmed on 514
  (probe515: guest alive,
  real submits, zero page
  errors). Clean: a bossbar
  you created persists
  across reload, /place oak
  on bedrock is blocked.
- /defaultgamemode late
  join fixed: a fresh guest
  stayed survival after a
  peer's creative default
  synced in, because the
  default was applied at
  restore, before the
  join-sync answer, and
  never re-applied. A new
  player now takes the
  synced world default when
  it lands (within a
  minute, unless they
  changed mode themselves);
  a save with its own
  gamemode is never
  overridden.
- Bossbar viewers: a bar
  sent to you vanished on
  reload while its creator
  still listed you as a
  viewer. On join, creators
  now re-send bars you are
  a viewer of; a bar removed
  while you were away stays
  removed.
- /tellraw JSON: array,
  translate and selector
  components (all valid
  Minecraft JSON) were
  rejected, and click/hover
  events silently dropped.
  Arrays join, translate
  substitutes its args,
  selector resolves to
  names, score reads the
  objective, and click/hover
  render as a visible hint.
- /random sequences cap at
  64 with a clear message:
  creation was uncapped but
  loading kept 64, so
  sequence #70 silently
  restarted after reload.
- /place feature oak
  respects the world
  border: it grew 56 blocks
  at 100,30,100 inside a
  32-wide border. Trunk
  outside refuses, leaves
  crossing the border clip.

## 0.0.0.514 — quality overhaul CCCXLIX: bossbar stack, random persistence

- Probe-confirmed on 513
  (probe514/514b: guest
  alive at 390x844 and
  844x240, real submits,
  zero page errors). Clean:
  bossbars hide over the
  pause menu, a 239-char
  tellraw wraps in the
  action bar, /place oak
  at your feet lifts you
  onto the tree unharmed.
- Bossbar stack fixed: six
  bars with long names
  wrapped to 282px tall at
  390x844 and 210px of a
  240px-tall landscape
  screen, over the
  crosshair and hotbar —
  and bars past the fourth
  silently never rendered
  at all. Names are one
  line with ellipsis now
  (full name on hover), up
  to eight bars render,
  any beyond are counted
  ("+N more bossbars"),
  and the stack is capped
  to the viewport height.
- /random named sequences
  persist on your device:
  a seeded sequence used
  to restart from scratch
  after a reload. And
  /random reset * <seed>
  honours its seed — it
  was ignored, so reset *
  99 and reset * 12345
  drew identically. It
  reseeds every known
  sequence and becomes the
  base new sequences start
  from; bare reset * still
  clears them all.

## 0.0.0.513 — quality overhaul CCCXLVIII: command forms VII

- Probe-confirmed on 512
  (probe513: guest alive
  plus injected Spammy/Goldy
  remotes at 390x844, real
  submits, zero page
  errors): /tick, /random,
  /place, /bossbar,
  /defaultgamemode,
  /tellraw, /banlist,
  /ban-ip, /pardon-ip,
  /setidletimeout, /publish,
  /reload, /perf, /jfr,
  /debug, /return, /dialog,
  /structure and /testfor
  were all unknown
  commands.
- /random is real:
  value|roll <min>..<max>
  draws uniformly (roll
  broadcasts to everyone,
  value is yours alone), a
  named sequence is a seeded
  PRNG that advances, and
  reset <sequence|*> [seed]
  reseeds it — same seed,
  same sequence. Reversed or
  malformed ranges refuse.
- /bossbar is real:
  add/list/get/set/remove
  with a top-centre bar
  (name, value/max, colour,
  progress/notched style,
  visible, players).
  Viewers are picked by
  selector; remote viewers
  get a validated bossbar
  effect and a removal when
  dropped. Bars you create
  persist on your device;
  a peer cannot overwrite
  or remove your bar.
- /defaultgamemode sets a
  synced world setting; the
  shell applies it only to a
  save with no gamemode of
  its own (a new player),
  never to current players.
  The bare form shows the
  current default.
- /place feature oak [x y z]
  grows a real tree through
  the broadcast block path
  (trunk cell must be clear,
  leaves never eat a build);
  unknown features refuse
  with the supported list,
  and structure/jigsaw/
  template refuse honestly —
  there is no structure or
  template store.
- /tellraw <target> shows a
  JSON text/extra component
  to that target only;
  non-JSON refuses with
  usage.
- /tick query says the game
  runs in real time with no
  server tick rate; rate/
  freeze/unfreeze/step/
  sprint and the legacy/
  server set above refuse
  honestly when well-formed
  (no op model, no server,
  no datapacks, no profiler,
  no dialogs, /testfor
  points at /execute if
  entity) and get usage
  when malformed.
  Autocomplete and /help
  cover all of them.

## 0.0.0.512 — quality overhaul CCCXLVII: command forms VI

- Probe-confirmed on 511
  (probe512/512b: guest plus
  injected Spammy/Goldy
  remotes at 390x844; real
  submits): /damage silently
  dropped its damage type,
  at-position and any extra
  words — even a nonsense
  type damaged — and
  "/damage @s 1e999" parsed
  to Infinity, capped to a
  lethal 1000. The full form
  is validated now: finite
  positive amount, known
  damage types named in the
  feedback, at <x> <y> <z>
  validated in-world and
  knocking the target away
  from that point (remote
  targets too, amount
  finite-checked on receipt).
  Creative/spectator targets
  are told /damage does
  nothing instead of a false
  "Damaged", and command
  damage bypasses hurt
  i-frames so a rapid second
  hit really lands.
- /spectate with no player
  spectated yourself, +2
  blocks each time —
  repeatable levitation —
  and extra words were
  dropped. No player now
  stops spectating (it is a
  teleport, no camera lock),
  yourself and extra words
  refuse, one player at a
  time still applies.
- /particle was unknown
  though the burst system
  exists: 22 names (flame,
  heart, happy_villager,
  smoke, cloud, splash,
  bubble, crit, enchant,
  lava, snowflake, note,
  explosion, poof, portal,
  angry_villager,
  falling_water, ash, soul,
  glow, end_rod,
  cherry_leaves) spawn for
  real, with position,
  delta/speed shaping the
  burst, count capped at
  200, force|normal, and a
  viewer selector sending a
  validated particle effect.
  Unknown names refuse with
  the supported list.
- /save-all [flush] runs the
  real save and says exactly
  what it did (device save,
  account save sent if
  signed in — not acked).
- /schedule, /function,
  /datapack, /ride,
  /transfer, /stop,
  /save-off, /save-on,
  /kick, /ban, /pardon, /op,
  /deop and /whitelist were
  unknown commands;
  well-formed forms now
  refuse honestly (no
  datapacks/functions, boats
  are tapped to ride, one
  world and no server,
  autosave cannot pause, no
  permission/op model) and
  malformed forms get usage.
  Autocomplete and /help
  cover all of them, and
  /damage completes amounts,
  types and at.

## 0.0.0.511 — quality overhaul CCCXLVI: command forms V

- Probe-confirmed on 510
  (probe511: guest plus
  injected Spammy/Goldy
  remotes at 390x844; real
  submits for kill, clear,
  replaceitem, item, loot,
  advancement, recipe,
  forceload and
  spreadplayers): extra
  words were silently
  dropped by /kill and
  /clear ("/kill Spammy
  extra" killed, "/clear
  @s stone 1 extra"
  cleared); they refuse
  now, and item components
  in /clear say so instead
  of "unknown item".
- /item replace entity and
  the legacy /replaceitem
  entity form work:
  weapon.mainhand (the
  selected hotbar slot),
  weapon.offhand,
  armor.head|chest|legs|
  feet (matching piece
  only), hotbar.0-8 and
  inventory.0-26, with a
  count capped at the
  stack max; air clears
  the slot. Remote targets
  get a validated
  replace-slot effect.
  Block/container slots,
  /item modify and the
  from-entity copy refuse
  honestly (no container
  addressing or
  item-modifier store).
- /spreadplayers works:
  random points within
  maxRange of the centre,
  at least spreadDistance
  apart (best effort;
  respectTeams exempts
  same-team pairs), landed
  on validated ground like
  /tp. spreadDistance at
  or over maxRange refuses.
- /loot, /advancement,
  /recipe and /forceload
  were unknown commands;
  well-formed forms now
  refuse honestly (no loot
  tables, no advancements,
  recipes always unlocked,
  chunks stream around
  players so nothing can
  be pinned) and malformed
  forms get usage.
  Autocomplete and /help
  cover all seven forms,
  and /clear completes item
  names as well as targets.

## 0.0.0.510 — quality overhaul CCCXLV: command forms IV

- Probe-confirmed on 509
  (probe510: guest plus
  injected Spammy/Goldy
  remotes at 390x844; real
  submits for scoreboard,
  team, tag, execute, data
  and attribute): extra
  words were silently
  dropped by /tag add|remove|
  list and /team add (a
  display name), remove,
  join, leave and modify
  color; they refuse now.
  /team list <name> dropped
  the name, so listing a
  nonexistent team listed
  every team; a named team
  lists only itself and an
  unknown name refuses.
  /team empty works (online
  members removed; offline
  members keep the name
  until they leave, as with
  team remove), and team
  modify options other than
  color (friendlyFire,
  prefix, displayName…)
  say they are not supported
  instead of a bare usage
  wall.
- /scoreboard players
  operation works with all
  Minecraft operators
  (= += -= *= /= %= < > ><,
  divide/modulo by zero and
  a missing source score
  refuse without changing
  anything, swap needs one
  target); reset with no
  objective resets all
  scores; enable (trigger
  objectives) and objectives
  modify (displayname/
  rendertype) say they are
  not supported. A remote
  score effect for a
  non-dummy, non-health
  criterion (deathCount…)
  was silently dropped on
  the receiving client
  though local set worked;
  it applies now.
- /execute if|unless score
  matches/comparison, entity
  and block conditions work,
  as do store result|success
  score and bare
  /execute run, chained with
  as|at. A failed condition
  runs nothing and stores
  success 0; store result
  takes a numeric answer
  (score get, xp query) or
  1 for a command that ran
  (commands here return no
  numeric result — a
  documented simplification).
  in/positioned/anchored/
  facing and if data/
  predicate still refuse
  honestly.
- /data and /attribute were
  unknown commands. /data
  get entity (Pos, Health,
  Tags, foodLevel, XpLevel,
  playerGameType, or a
  summary) and /data get
  block report real known
  values; merge/modify/
  remove and storage refuse
  (no NBT store, nothing
  changed). /attribute get
  reports generic.max_health
  and generic.movement_speed
  (walk speed, no modifiers);
  base set/modifier refuse.
  Autocomplete covers the
  new forms (execute used to
  suggest selectors first).
- Jade files touched, covered:
  js/game.js (scoreboard/
  team/tag/execute/data/
  attribute) and the
  index.html shell
  (autocomplete), plus the
  usual version anchors.
  Headless cmd510 ALL PASS
  at 390x844 (operation/
  reset-all, tag/team truth,
  team list/empty, execute
  conditions/store, data/
  attribute reads and write
  refusals, guest join, zero
  page errors). Caveats:
  headless SwiftShader/fake
  Supabase only; no NBT or
  attribute store, team
  empty/display names and
  execute context modifiers
  unsupported as above; no
  phone FPS/feel/sync claim.
  Live Supabase/no-referrer,
  live 404, installed-app
  handle_links and Azure/Gold
  phone verdicts plus the
  two-client check remain
  open — update together.

## 0.0.0.509 — quality overhaul CCCXLIV: command forms III

- Probe-confirmed on 508
  (probe509: guest plus
  injected Spammy/Goldy
  remotes at 390x844; real
  submits for summon,
  gamerule, worldborder,
  locate, enchant, xp,
  gamemode and difficulty):
  /summon dropped its
  coordinates (the mob
  appeared in front of the
  player), a profession on a
  sheep, NBT and extra words.
  Coordinates work now
  (absolute, ~ relative, ^
  local; villager profession
  before them), NBT refuses
  as unsupported, and bogus
  forms refuse instead of
  summoning anyway.
- Extra words were silently
  dropped by /gamerule,
  /worldborder (including a
  Minecraft shrink duration),
  /locate, /enchant, /xp,
  /gamemode and /difficulty;
  they refuse now. /xp with
  a bogus unit counted as
  points; only levels/points
  are accepted, and
  /xp query <target>
  points|levels answers the
  question asked instead of
  always both.
- /worldborder add with a
  negative size (Minecraft
  shrink) was refused; it
  shrinks now, refusing only
  a non-positive result.
  center/damage/warning and
  /locate structure/biome say
  they are not supported
  instead of a bare usage
  wall. Clean spot checks
  left alone: unknown
  gamerules list the real
  ones, enchant level clamps
  to the max in feedback,
  /experience alias, bare
  /xp <amount> levels.
- Jade files touched, covered:
  js/game.js (summon/gamerule/
  worldborder/locate/enchant/
  xp/gamemode/difficulty) and
  the index.html shell
  (summon-at-coords hook,
  summon autocomplete), plus
  the usual version anchors.
  Headless cmd509 ALL PASS
  at 390x844 (summon at
  coords/relative/villager,
  NBT/profession/extra
  refusals, gamerule and
  worldborder truth, locate
  and enchant refusals, xp
  unit/query truth, guest
  join, zero page errors).
  Caveats: headless
  SwiftShader/fake Supabase
  only; entity NBT, border
  center/damage/warning and
  locate structure/biome are
  unsupported and refused, not
  simulated; no phone FPS/
  feel/sync claim. Live
  Supabase/no-referrer, live
  404, installed-app
  handle_links and Azure/Gold
  phone verdicts plus the
  two-client check remain
  open — update together.

## 0.0.0.508 — quality overhaul CCCXLIII: command forms II

- Probe-confirmed on 507
  (probe508: guest plus
  injected Spammy/Goldy
  remotes at 390x844; real
  submits for tp, fill,
  setblock, clone, effect,
  time, weather, give and
  selectors): /tp rotation
  was silently ignored in
  the target form and the
  bare form said "No player
  matches ~". Rotation works
  now in both forms, in
  Minecraft degrees with ~
  relative facing, locally
  and over the wire.
- /fill replace <filter> hit
  the usage wall; setblock
  keep overwrote anyway;
  clone masked / replace
  move / bogus all did a
  plain replace clone. Fill
  modes (destroy, hollow,
  keep, outline, replace
  with filter), setblock
  modes and clone modes
  (replace, masked, filtered,
  force, move, normal) work
  now; overlapping clones
  need force, move clears
  the source, bogus modes
  refuse. Destroy drops are
  not simulated and the
  feedback says so.
- /effect clear <target>
  <effect> cleared every
  effect, even for a bogus
  name; infinite duration
  was refused. Clear-one,
  infinite and hideParticles
  work now; bogus names and
  extra words refuse.
- /time query day, gametime
  and bogus all reported
  daytime. Day count and
  gametime are not tracked
  and now say so instead of
  answering a different
  question. Extra words on
  time set/add refuse.
- /give dropped NBT and
  extra words silently,
  giving a plain item for a
  named-item command; those
  refuse as unsupported now.
  /weather extra words
  refuse, a clear duration
  refuses instead of being
  ignored, and rain/thunder
  feedback states the
  duration. Selector spot
  checks (distance, sort +
  limit, type negation,
  unknown argument, limit=0,
  name negation) were clean.
- Jade files touched, covered:
  js/game.js (tp/fill/
  setblock/clone/effect/time/
  weather/give) and the
  index.html shell (teleport
  rotation, fill modes,
  autocomplete), plus the
  usual version anchors.
  Headless cmd508 ALL PASS
  at 390x844 (rotation local,
  relative and in the remote
  payload; fill replace/keep/
  hollow/outline; setblock
  keep; clone masked/
  filtered/overlap/move;
  effect clear-one/infinite;
  time/weather/give refusal
  truth; selector furthest;
  guest join; zero page
  errors). Caveats: headless
  SwiftShader/fake Supabase
  only; old clients ignore
  tp rotation and effect
  clear-one names (they clear
  all), destroy drops not
  simulated, day/gametime
  still untracked, item
  components/NBT still
  unsupported (refused, not
  dropped).

## 0.0.0.507 — quality overhaul CCCXLII: command truth

- Probe-confirmed on 506
  (probe507/507b: guest plus
  injected Spammy/Goldy
  remotes at 390x844; real
  submits for emote, title,
  playsound, tell and
  scoreboard): /emote clap
  read "You does clap" —
  clap was in the emote list,
  help, autocomplete and
  animation but missing its
  feed text. "/emote wave
  extra" also silently waved.
- /title times and clear were
  shown as literal title text
  and subtitle/actionbar were
  flattened to a big title.
  The Minecraft forms work
  now: title, subtitle and
  actionbar placements, times
  in ticks for later titles,
  clear and reset, locally
  and over the wire. A bare
  "/title clear" still shows
  the word clear.
- /playsound in Minecraft
  form (sound, source,
  target, position, volume,
  pitch) hit the usage wall
  and "master" read as a
  player name. Both forms
  work; volume, pitch and
  position ride the payload
  and a positioned sound
  fades with distance on the
  hearer (audible to about
  16 x volume blocks).
  Pitch now applies to every
  sound, not just piston,
  lever and XP orb.
  Autocomplete lists all 50
  real sounds, not 15.
- /tell @a and @a[limit=2]
  said "No single player
  matches". Tell takes a
  selector now: everyone
  matched except me gets a
  whisper; only-me refuses.
- Scoreboard extra words
  were silently dropped: a
  display name vanished and
  "remove Kills extra" still
  deleted the objective.
  Extra words refuse with
  usage instead. Objective
  names stay case-sensitive.
- Jade files touched, covered:
  js/game.js (emote/title/
  playsound/tell/scoreboard)
  and js/audio.js (pitch),
  plus the index.html shell
  autocomplete and anchors.

## 0.0.0.506 — quality overhaul CCCXLI: mute/execute truth

- Probe-confirmed on 505
  (probe506: guest plus
  injected Spammy/Goldy
  remotes at 390x844; real
  submits plus broadcast
  death, emote, title and
  playsound): /ignore hid
  chat, whispers and
  join/leave lines only —
  an ignored player's death
  line and emote still hit
  the kill feed and their
  /title still filled the
  screen, with /playsound
  on the same path. Those
  social surfaces are muted
  now; the corpse and emote
  animation (world state)
  stay, my own kill credit
  and XP line are never
  muted, and gameplay
  command-effects still
  apply — ignore is a social
  mute, not immunity.
- /execute as @s run ignore
  (and /r) said "Unknown
  command": the 467 unwrap
  only recognised
  resetworld, and execute
  re-enters the game switch.
  Worse, /execute run me or
  say over 180 characters
  bypassed the 505 honest
  refusal and was silently
  cut mid-word again. A
  self-execute now rewrites
  to the inner command so
  every shell handler sees
  it uniformly; executing as
  another player still
  refuses honestly.
- Probed clean: chat links
  render as plain selectable
  text (no anchor injection,
  copyable via selection),
  execute fill works.
- No Jade files touched
  (index.html shell only).

## 0.0.0.505 — quality overhaul CCCXL: chat-social truth

- Probe-confirmed on 504
  (probe505: guest plus
  injected long-name and
  spam remotes at 390x844;
  real submits for /msg,
  /w, /me, /say, /ignore,
  /block, /mute, the /help
  list, ArrowUp recall,
  join/leave lines and an
  XP level-up): /me
  rendered double-named —
  "Guest-x: * Guest-x waves
  happily" — and persisted
  in chat history that way.
  Action lines render once
  now, including restored
  history, and the name must
  match the sender so a peer
  cannot fake another
  player's action.
- A long /me or /say was
  silently cut mid-word at
  the 180-character chat cap:
  commands get a 512 input,
  so a 320-character action
  lost its tail with no sign,
  while plain chat over 180
  is refused honestly. They
  refuse the same way now,
  keeping the draft to trim.
- There was no ignore,
  block or mute at all — all
  "Unknown command" — so a
  spamming guest's chat and
  whispers could not be
  hidden. /ignore <player>
  hides their chat,
  whispers, sync-replayed
  chat and join/leave lines,
  persisted locally;
  /ignore list shows who,
  /unignore undoes it. It is
  name-based (spaced names
  work), so a namesake hides
  too, and ignoring yourself
  or double-ignoring says so.
- A level-up milestone
  flashed only on the action
  bar and was gone in about
  seven seconds, never in
  the chat log. It stays in
  the log now.
- The /help list comes from
  game.js and lacked the
  shell-handled /r and
  /reply since 504 (47
  listed). Covered Jade-file
  metadata entries for r,
  reply, ignore and unignore
  make the list and count
  (51) truthful; the commands
  themselves stay
  shell-handled.
- Probed clean: /msg and /w
  aliases with honest
  errors, join/leave lines
  for a 24-character capped
  long name in the log and
  online panel, and ArrowUp
  recall. Prefix-filtered
  history search does not
  exist; left as design.

## 0.0.0.504 — quality overhaul CCCXXXIX: whisper/list truth

- Probe-confirmed on 503
  (probe504: real chat
  submits solo and with 14
  injected remotes at
  390x844, a 359-char
  /tell out and in through
  the real broadcast
  handler, /list, /seed,
  /tellraw, /r, /reply,
  /coords, burst pairs and
  an old chat message):
  /list with 15 players
  was a 262px-tall action-
  bar slab covering a third
  of the screen, gone after
  the 7-second cap,
  unselectable and never in
  the chat log. A long
  outgoing whisper was the
  same slab at 172px, and
  /seed flashed on the
  pointer-events-none bar
  where it could not be
  copied. List, seed and
  whisper-echo command
  output stays in the chat
  log now, and chat stays
  open to read or copy it.
- An incoming long whisper
  went only to the 6-second
  kill feed — a 121px slab
  overlapping the online
  panel — never the chat
  log or history, so a
  whisper missed in a fight
  was unrecoverable. It
  lands in the chat log and
  history now, with a chat
  sound.
- /r and /reply were
  "Unknown command": there
  was no reply flow, only
  retyping /tell with the
  full name. They answer
  the last whisper partner
  now (remembered from
  incoming and outgoing
  whispers), with
  autocomplete and /help r
  entries. Replying with
  nobody to answer, or with
  no message, says so.
- Probed clean or honest:
  /tellraw and /coords say
  "Unknown command — try
  /help" (/say and F3 cover
  those), /tell with no
  arguments shows its
  usage, and solo /list and
  /seed text was correct.
  Old chat messages carry
  no visible timestamp even
  though their time is
  stored; left as design
  rather than churned. No
  Jade files touched
  (index.html shell plus
  the usual version
  anchors).

## 0.0.0.503 — quality overhaul CCCXXXVIII: command-output truth

- Probe-confirmed on 502
  (probe503/503b/503c: real
  chat submits of /help,
  /help scoreboard and
  /gamerule, autocomplete
  long entries, death by a
  24-char killer, compass/
  recovery dial and a filled
  map far from their target,
  F3 at 320/390/480, and a
  60-char /title subtitle):
  /help sends about eight
  lines in one burst and
  each replaced the last on
  the single-line action
  bar, so only the final
  line was ever readable —
  and even that ellipsised
  (436px of text in a 359px
  bar at 390 wide). Nothing
  reached the chat log.
  Burst command output goes
  to the chat log now, the
  first line included, and
  chat stays open so it can
  be read and scrolled.
- Long single replies were
  cut at 140 characters:
  /help scoreboard ended
  mid-word and /gamerule
  lost its first line and
  truncated the second. The
  action bar wraps uncut
  now and stays up longer
  the longer the message is.
- Autocomplete's longest
  rows overflowed their box
  (the scoreboard usage row
  was 408px in a 292px box
  at 320 wide, clipped
  behind horizontal scroll);
  rows wrap anywhere now.
  A 24-char killer made the
  death card 371px wide on
  a 320px screen, the name
  running off the right
  edge; it caps and wraps.
- Compass/recovery dial and
  filled-map labels are
  nowrap in right-anchored
  boxes, so far from their
  target they ran off the
  right edge (x=350 and
  x=342 on a 320px screen).
  They wrap inside their
  boxes now. F3 debug was
  uncapped preformatted
  text ending at x=359 on
  320 wide; it caps, wraps,
  and shrinks on short
  screens.
- Probed clean: a 60-char
  /title subtitle (shown as
  a title, wraps on-screen),
  the locator bar (dots, no
  text labels to overflow)
  and the sleep overlay
  (padded and wrapping;
  a long awake-list needs
  other players, so that
  length is unreachable
  solo). No Jade files
  touched (index.html shell
  plus the usual version
  anchors).

## 0.0.0.502 — quality overhaul CCCXXXVII: long-text truth

- Probe-confirmed on 501
  (probe502/502b: a sword
  renamed to the 40-character
  anvil maximum, held label
  and inventory tooltip by
  focus and hover, all six
  villager professions at
  Master including a librarian
  Mending/Unbreaking book,
  a 60-character /title,
  a whisper-length kill-feed
  item, the online panel with
  15 and 30 long names, and
  the anvil panel): the
  held-item label had no cap,
  so the renamed sword made
  it 566px wide — running
  from -88 to 478 at 390x844,
  both ends of the name
  off-screen. It caps at the
  viewport and ellipsises now.
- The inventory tooltip was
  the same story: 537px wide,
  right edge at 584 on a
  390px screen, because the
  positioning clamp assumed a
  roughly 134px tooltip. It
  caps, wraps, and the clamp
  measures the real tooltip
  size on both axes.
- The kill feed had no cap
  either: one whisper-length
  item was 1168px wide with
  its left edge at -788,
  covering the top of the
  screen. Feed items cap and
  wrap now. (There is no boss
  bar or advancement toast;
  the feed and /title are the
  toast-like surfaces.)
- /title shrink-wrapped to
  the right half of the
  screen, so 60 characters
  became a tall 195x324
  column at 390 wide instead
  of using its own 92vw cap.
  And the anvil panel's
  "Holding:" line overflowed
  its card with a 40-char
  name (534 vs 267px at 320
  wide), clipped at the edge;
  station panel text wraps
  anywhere now.
- Probed clean: villager
  trades for every profession
  at 390, 320 and 844 wide
  (buttons wrap, the stock
  span stays inside, the card
  stays on-screen, longest
  librarian book trade
  included) and the online
  panel with 15 and 30
  24-char names plus health,
  score and ping (names
  ellipsise, the panel
  scrolls, on-screen).
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.501 — quality overhaul CCCXXXVI: overflow truth

- Probe-confirmed on 500
  (probe501/501b: long and
  emoji usernames, 512-char
  unbroken chat, chat-history
  scroll retention, all nine
  effect chips, 15-row
  scoreboard with 20-char
  names and int32 scores,
  full 64-stacks): the effect
  column had no cap or wrap,
  so all nine chips ran
  160→417 at 844x390 — the
  Poison chip wholly below
  the screen, Hunger clipped.
  Chips wrap into a second
  column before the hotbar
  now (160→301, Poison
  visible), very short
  screens start the column
  higher so two columns fit
  480x270, and the sidebar
  steps further left only
  when the chips actually
  wrap.
- The scoreboard sidebar had
  no size caps either: 15
  long-name rows ran -29→299
  at 480x270, title and edge
  rows clipped, and two rows
  spanned 371 of 390px in
  portrait. It caps at
  min(300px, 62vw) with
  ellipsised names (scores
  keep full width) and a
  compact font under 340px
  tall, so all 15 rows fit
  480x270 (8→262).
- Probed clean / left alone:
  512-char unbroken and
  emoji chat wraps with no
  horizontal overflow, chat
  history keeps its scroll
  position when a message
  arrives, full-stack counts
  stay inside their slots,
  and there is no sign or
  writable-book text surface
  to overflow. At 480x270
  the wrapped chips still
  overlap the hearts and
  sidebar — everything is
  on screen, but that size
  cannot hold all three
  clear of each other.

## 0.0.0.500 — quality overhaul CCCXXXV: ultrawide/split-screen truth

- Probe-confirmed on 499
  (probe500/500b/500c: fine
  menu and HUD at 3440x1440
  21:9, 5120x1440 32:9,
  3840x2160 TV, 2560x1080,
  split-screen 960x1080,
  1920x540 and 720x1080,
  picture-in-picture sizes
  640x360, 480x270, 320x180
  and 240x135, inventory and
  chat at the extremes, touch
  split-screen 412x458 and
  844x195, stylus pen hover
  and drag, gamepad presence,
  and a version-anchor audit
  for the 500 milestone): the
  small-landscape menu
  columns overlapped — the
  short-landscape rules centre
  the main menu at left 36%
  width 52vw and put the
  account panel at right width
  40vw, so below about 660
  wide they collide (5px at
  640x360, 22px at 480x270,
  fresh pages), the account
  panel covering the right
  edge of Play, Guest and
  Settings and the subtitle,
  and the fixed auth status
  sat over the Settings label
  at 480x270. A narrower pair
  under 701
  wide leaves a gap at any
  width; wider short-landscape
  menus are untouched.
- The controls hint stretched
  across the whole ultrawide
  or 4K screen: left 392px,
  right 12px and no max-width
  made the one-line hint
  3036px wide at 3440x1440,
  4716px at 5120x1440 and
  3436px at 3840x2160,
  undoing the 880px cap
  declared for it. The cap is
  restored, still starting
  clear of the bottom-left
  chat log, and only bites
  above about 1290 wide. At
  short heights the wrapped
  hint was 114px tall at
  480x270 and 80px at 640x360,
  covering the crosshair and
  online panel for its first
  12 seconds; it caps at
  38dvh and scrolls now.
- Probed clean / left alone:
  ultrawide, 4K and split
  menus and HUD (centred,
  crosshair centred, hotbar
  slots square, offhand
  clear), inventory centred
  at 5120 and 3840 wide,
  touch split-screen 412x458
  menu and HUD, stylus hover
  showing the inventory
  tooltip (hotbar is title
  only, same as mouse), and
  every version anchor agreeing
  at the milestone (seven in
  index.html including
  softwareVersion, README,
  version.json and this report;
  the manifest and 404 carry
  no version by design). No
  gamepad support exists and
  none is claimed in help, so
  that stays a feature gap,
  not a defect; extreme
  picture-in-picture sizes
  (240x135, roughly 10px
  slots) are left alone. No
  Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.499 — quality overhaul CCCXXXIV: tablet/RTL/large-text truth

- Probe-confirmed on 498
  (probe499/499b/499c, fresh
  page per pointer type:
  coarse tablet 1024x768 +
  768x1024 + 1180x820 +
  820x1180 menu/HUD, fine
  desktop 1280x800 +
  1920x1080 + 1024x600
  menu/HUD, RTL direction
  HUD/inventory/chat/menu,
  200% root text + WCAG text
  spacing, colour-vision
  deficiency emulation,
  print emulation + PDF,
  reduced-data + resource
  list, frame-rate check):
  the offhand slot overlapped
  the hotbar — its left
  formula predates the
  hot-more tenth hotbar
  child, so at slot 52
  (tablet/desktop) it covered
  14px of slot 1 and a tap
  on that slot's left edge
  hit offhand instead of
  selecting it (6px at
  700x500, 2px at 844x390).
  The formula accounts for
  ten children now, a 6px
  gap at any slot size; the
  raised portrait-phone
  position is untouched.
- A flipped document
  direction (browser
  translate to an RTL
  language) reversed the
  spatial controls: hotbar
  slot 1 (key 1) sat
  rightmost, inventory
  hotbar/grid/tabs/tools
  mirrored, chat send jumped
  left and the top button
  row swapped — while
  hearts/hunger/joystick/
  jump stayed fixed, a
  half-mirrored HUD. Slot
  rows are direction:ltr
  now; translated text
  still bidi-renders inside
  them.
- Large root text ballooned
  only the inherited-font
  buttons: .secondary-btn
  was font:inherit, so at
  200% root Sort/Drop/Close
  rendered 32px (Close
  pushed below the fold in
  844x390 inventory) while
  tabs/search/labels stayed
  13-16px. Pinned to the
  16px they already rendered
  at default root; portrait
  14px and account 13px
  rules still win.
- Probed clean / left
  alone: coarse tablet and
  fine desktop menus (no
  overlaps, centres
  reachable, touch UI only
  when coarse), colour-
  vision HUD (hearts/hunger
  shape-distinct, selected
  outline and XP number
  survive achromatopsia,
  durability encoded by
  width), print (existing
  summary card only, menu
  and help-open), text
  spacing (help scrolls, no
  HUD overlap), reduced-data
  (no decorative loads; the
  atlas/world scripts are
  the game), and frame cap
  (no battery-saver claim
  anywhere; display-rate
  rAF plus adaptive pixel
  ratio only). No Jade files
  touched (index.html shell
  plus the usual version
  anchors).

## 0.0.0.498 — quality overhaul CCCXXXIII: small-viewport/square/safe-area truth

- Probe-confirmed on 497
  (probe498/498b, 320x568 +
  320x320 + 360x360 + 600x600
  + 280x653 + 717x512
  menu/HUD/inventory,
  safe-area inset simulation,
  zoom 200%, forced-colours
  emulation, pointer
  coarse/fine, tooltip and
  drag-ghost layers, guest
  join): in short portrait
  the absolute account panel
  covered Settings at
  320x568 and 600x600, and
  Play, Guest and Settings
  at 320x320/360x360 — a
  real guest centre tap
  stayed in the menu — while
  the fixed auth-status text
  sat over the Guest and
  Settings labels. Short
  portrait (max-height 700)
  is one scrolling column
  now: main, account, then
  status, all in flow. Tall
  portrait and landscape are
  unchanged.
- The inventory Drop button
  was off-panel at 320 wide:
  search (min 118px) + Sort
  + Drop overflowed the
  panel, Drop sat at
  311-372 in a 320 viewport
  and the search placeholder
  clipped. The tools row
  wraps at 380 and below,
  search on its own row.
- Jump/crouch sat on the
  hotbar at 600x600 square:
  the portrait raise only
  applied up to 560 wide.
  It applies in portrait at
  any width now (identical
  formula, so phones are
  unchanged).
- The menu ignored the
  safe-area insets: account
  panel right:12 and footer
  left:10/bottom:6, so with
  a 47px landscape notch
  simulated the account
  inputs ran to 819 in an
  844 viewport, under the
  notch. Insets honoured.
- Forced colours stripped
  the XP fill and durability
  bars to transparent, and
  picked/drop-target/
  search-hit/inventory-
  selected slots had no
  Highlight outline (296
  covered hotbar and tabs);
  the crosshair lost its
  white difference blend.
  All kept now.
- Esc mid-drag closed the
  inventory but the drag
  ghost stayed floating
  over the game until
  pointer-up. Ghost,
  tooltip and cursor chip
  are inventory-only layers
  now and hide with the
  panel.
- Probed clean / left
  alone: tooltip at 320
  (flush to the right edge,
  wraps, under the help
  panel, hides on Esc),
  guest centre reachable at
  zoom 200% (422x195),
  foldable 717x512 menu,
  landscape HUD safe-area,
  200% root text size, and
  sprint's centre at
  320x320 (its top 7px sits
  under the Online pill;
  centre tappable). No Jade
  files touched (index.html
  shell plus the usual
  version anchors).

## 0.0.0.497 — quality overhaul CCCXXXII: hud-overlap/auth-tap/panel-keyboard truth

- Probe-confirmed on 496
  (probe497/497b/497c,
  844x390 + 844x240 +
  568x320 + 390x844 +
  320x568 + 390x500 +
  844x200, guest join, zero
  page errors): the fixed
  auth-status text sat over
  the Guest button centre at
  844x240 — a real centre tap
  stayed in the menu — and at
  390x500 keyboard-height
  portrait. Status text is
  never interactive now (taps
  pass through), and in short
  landscape it drops to the
  bottom edge, clear of the
  Guest label.
- The scoreboard sidebar
  (right-centre, z40) covered
  the effect-chip column
  (right, top 152, z29)
  whenever both were up —
  even one chip at 844x390,
  five chips at nearly every
  probed size. With effects
  up the board shifts left of
  the chips in landscape and
  below them in portrait
  (where left would cover the
  crosshair); no effects,
  unchanged.
- Sprint was untappable in
  short landscape: at 844x240
  it sat under the Online
  pill (z35 over z20) and its
  centre hit the pill's close
  button. It joins the
  crouch/jump row at very
  short heights.
- Armour/air were clipped at
  the portrait edges: hearts/
  hunger got a 6px edge margin
  in 166, armour/air kept the
  centred formula, so armour
  sat at left 0 (first shield
  half-cut at 390x844, -3 at
  320x568) and air flush
  right. Same margin and
  width cap now.
- Station panels clipped
  their input at keyboard
  height: centre-placed, the
  anvil name input sat
  164-208 in an 844x200
  viewport, bottom cut off.
  Cards top-align at short
  heights so title/held/input
  show first.
- Probed clean / left alone:
  crosshair under inventory/
  chat/help/anvil (panels
  cover it), scoreboard under
  those panels, XP bar width
  (340 design), menu/settings
  scroll at small heights,
  death layer, chat toast
  zone. No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.496 — quality overhaul CCCXXXI: hud-meters/loading-focus/map-clip truth

- Probe-confirmed on 495
  (probe496/496b/496c,
  390x844 + 844x390 +
  844x240 + 568x320, guest
  join, zero page errors):
  hearts/hunger were
  clipped in landscape —
  the row is slot*4.5 wide
  (126px at 844x390) but a
  later rule fixed the font
  at 15px, so 10 icons need
  190px and overflow:hidden
  ate the last 2-3 (6 of 10
  at 844x240, ~0.6 even in
  portrait). Armour/air
  shared the sizing. Icons
  scale with the slot now,
  capped at the old 15px.
- The opaque loading screen
  left the whole menu
  tabbable behind it: Tab
  walked Play/Guest/
  Settings/account/avatar
  blind, and Enter on Guest
  joined behind the loading
  screen. The background is
  visibility:hidden while
  loading is up (out of the
  tab order and AT tree, no
  visual change behind the
  opaque screen); error/tab/
  offline/drop banners stay
  live above it.
- The held map clipped off
  the top in short landscape
  (top -36 at 844x240); its
  canvas shrinks to fit the
  height now, unchanged at
  844x390 and taller.
- Probed clean / left alone:
  chat input + suggestions
  on viewport shrink both
  orientations, damage
  vignette under inventory,
  offline pill under death,
  compass dial geometry, and
  the update banner in the
  menu (transient, actionable,
  counting down to the reload
  it announces, snooze route
  present — unlike the
  passive pill in 495).
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.495 — quality overhaul CCCXXX: offline-pill-menu truth

- Probe-confirmed on 494
  (probe495, 390x844 +
  844x390, zero page
  errors): the offline pill
  (z34/top56 since 492,
  under in-game panels)
  still sat over the menu —
  portrait it covered the
  menu sub/version line
  (72-112) whole, landscape
  it covered the Play solo
  button (90-148) and the
  account field top, and in
  the avatar catalogue it
  covered the tabs row.
  Menu Settings was clean
  (pill behind the dialog).
  Settings/help focus after
  Esc and reopen was clean
  both ways, and the
  toast/action-bar against
  the chest bottom row in
  short landscape (probe495b)
  was the announcement
  itself over slots with
  taps passing through —
  both left alone.
- The pill hides while the
  menu is up now (catalogue
  and Settings included,
  both menu states) and
  returns on join if still
  offline, like it returns
  when a panel closes (492).
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.494 — quality overhaul CCCXXIX: blockname-death truth

- Probe-confirmed on 491
  (probe492): the block name
  at z-index 139 (over panels
  since 485) still showed
  over the death screen — at
  844x390 its line (267-298)
  overlapped the lower
  Respawn button (218-271),
  the same cover the action
  bar lost in 490 and the
  hint in 487. Selecting a
  hotbar slot then dying
  within its 1.2s flash put
  the item name over
  Respawn. Portrait was
  clear, and over panels the
  name is the announcement
  itself (485), unchanged.
- The block name hides while
  dead now, like the action
  bar. No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.493 — quality overhaul CCCXXVIII: account-focus truth

- Probe-confirmed on 491
  (probe492): collapsing
  the account panel dropped
  keyboard focus to the body
  (the focused close button
  hid with the panel), and
  reopening dropped it again
  (the reopen pill hid), so
  Tab restarted from the top
  of the menu both ways. The
  catalogue was clean both
  ways since 291 — opening
  focuses its close, Esc and
  Done return focus to the
  avatar button — left alone.
- Account close and reopen
  hand focus to each other
  now, like the catalogue,
  Settings and Help dialogs
  already do. No Jade files
  touched (index.html shell
  plus the usual version
  anchors).

## 0.0.0.492 — quality overhaul CCCXXVII: offline-pill-layer truth

- Probe-confirmed on 491
  (probe492): the offline
  pill sat at z-index 215,
  top 52px, covering the
  portrait player-list title
  (37-70) and first rows,
  the Help title, the online
  panel and the top button
  row's lower edge. Its
  width also shrink-fitted
  to the half-viewport right
  of `left:50%`, so portrait
  got a 195x92 oval instead
  of the intended
  `min(92vw,520px)` pill.
  The chest station title
  was clean against the top
  row in portrait (card top
  clear of it), left alone.
- The pill sits under modal
  panels and the death
  screen now (z34, like the
  update banner since 488;
  it returns when the panel
  closes, still offline),
  below the top row, at its
  intended width. No Jade
  files touched (index.html
  shell plus the usual
  version anchors).

## 0.0.0.491 — quality overhaul CCCXXVI: account-reopen-scroll truth

- Probe-confirmed on 488
  (probe489): the skin
  catalogue was clean — head
  and foot stay put, close
  and Done topmost at
  390x844, 844x390 and
  844x240, and the grid
  reopens at the top since
  481 — and the account
  close sticks while the
  panel scrolls (481). But
  the account panel kept its
  scroll across collapse and
  reopen: portrait reopened
  at scrollTop 26 with the
  "Account & avatar" title
  clipped above the panel
  (390 vs panel top 404),
  landscape at 59 with the
  title entirely above the
  panel (-29 to 11 vs panel
  top 18) and the sticky
  close over the username
  field.
- The account panel reopens
  at the top now, like the
  catalogue, Settings, Help
  and inventory already do.
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.490 — quality overhaul CCCXXV: action-toast-layer truth

- Probe-confirmed on 488
  (probe489): the action bar
  at z-index 140 sat over
  the death screen (40) —
  at 844x390 its line
  (252-280) covered the
  lower Respawn button
  (218-271), the same cover
  487 removed for the hint.
  A pending announcement
  (eat or pickup, then die
  inside its 2.5s) stayed
  over Respawn. Chat toasts
  at z-index 33 sat under
  the vox-panel (35): in
  portrait with a tall
  player list the toast
  (214-237) was behind the
  panel with only a sliver
  showing, while in
  landscape it showed beside
  the panel.
- The action bar hides
  while dead (a still-live
  announcement shows again
  after respawn), and chat
  toasts sit over the
  vox-panel now (38, still
  under the death screen;
  pointer-events none, 4s
  fade). The action bar over
  panels from 482 is
  unchanged. No Jade files
  touched (index.html shell
  plus the usual version
  anchors).

## 0.0.0.489 — quality overhaul CCCXXIV: player-list-title truth

- Probe-confirmed on 488
  (probe489): portrait
  390x844 with 30 players
  the panel spans the width
  (top 14, title 37-70) and
  the top button row at
  z-index 36 sat over the
  z-index 35 panel — chat
  covered the title's "Pl",
  fullscreen, help and
  settings covered its right
  end, and camera/online
  slivers showed at the
  panel edge. The pause
  panel was clear of the row
  in portrait and landscape,
  but it is the same modal
  panel.
- The top HUD row hides
  while a vox-panel is up
  now, like inventory-open
  already hides the same row
  and 487 hid the hint. It
  returns when the panel
  closes. No Jade files
  touched (index.html shell
  plus the usual version
  anchors).

## 0.0.0.488 — quality overhaul CCCXXIII: update-banner-layer truth

- Probe-confirmed on 485
  (probe486/486b): the update
  banner sat at z-index 80
  over the pause/player panel
  (35), covering its title
  and close at 844x390, while
  help, catalogue and
  stations already sat over
  it. Its countdown also kept
  ticking in the player list
  (only the pause panel
  paused it) and on the death
  screen — 6s to 3s in both,
  with a real intercepted
  newer version.json. The
  death screen itself was
  clean: its card fits from
  844x240 to 390x844 with no
  scroll needed, left alone.
- The banner sits under modal
  panels and the death screen
  now (still visible above a
  short panel and in game),
  and the countdown pauses in
  the player list and while
  dead, like chat, inventory,
  help and stations already.
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.487 — quality overhaul CCCXXII: hint-layer truth

- Probe-confirmed on 485
  (probe486/486b): the
  controls hint (desktop;
  touch hides it) sat at
  z-index 45 over the
  pause/player panel (35) —
  on desktop it covered
  Save & quit entirely, at
  844x390 it covered the
  panel middle. Over the
  death screen (40) it
  covered the Respawn
  button centre. Chat and
  inventory already hid it;
  these did not.
- The hint hides while a
  pause/player panel or the
  death screen is up now.
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.486 — quality overhaul CCCXXI: player-list-close truth

- Probe-confirmed on 485
  (probe486/486b): with 15
  players in landscape the
  player-list panel scrolls
  (671 vs 356) and its Close,
  after the rows, sat below
  the fold (top 623 vs panel
  bottom 376); 30 players in
  portrait likewise (1148 vs
  830). Focus lands on that
  invisible Close, and on
  touch it is the only way
  out of the panel.
- The player-list Close row
  sticks to the panel bottom
  now, from shell CSS only.
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.485 — quality overhaul CCCXX: block-name-layer truth

- Probe-confirmed on 482
  (probe483): picking a
  block in the creative tab
  flashed its name at
  z-index 35, behind the
  inventory panel — fully
  opaque, overlapping the
  panel, and invisible.
  Same layer class as the
  action bar in 482.
- The block name sits over
  panels now, just under
  the action bar and still
  under the loading screen.
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.484 — quality overhaul CCCXIX: pause-scroll truth

- Probe-confirmed on 482
  (probe483): in landscape
  the pause panel scrolls
  (469 vs 356) and its
  floated close and title
  scrolled away, leaving
  focus on the invisible
  close. Reopening was
  already fresh at the top
  and portrait fits without
  scrolling — both left
  alone.
- The pause close sticks
  now, from shell CSS only.
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.483 — quality overhaul CCCXVIII: online-scroll truth

- Probe-confirmed on 482
  (probe483): with enough
  players online the panel
  scrolls (488 vs 129 in
  landscape) and its absolute
  close and count scrolled
  away; collapse/expand kept
  a clipped scroll offset.
  Chat was clean — its close
  is fixed and the log
  reopens at the latest
  message — left alone.
- The online close sticks
  now, and expanding the
  list returns it to the
  top. No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.482 — quality overhaul CCCXVII: respawn-buzz truth

- Probe-confirmed on 479
  (probe480): sleep refusals
  buzz with their reason —
  paired, left alone. But
  Settings Respawn while
  alive refused with no buzz
  and its reason on the
  action bar at z-index 35,
  behind the Settings panel
  in both menu and in-game
  settings: a silent,
  invisible refusal. The bar
  layer is the wider half —
  every announcement a panel
  action makes (smelt, craft,
  station, chest; 479
  included) landed behind
  that panel.
- The buzz joins the reason,
  and the action bar sits
  over panels (still under
  the loading screen) so a
  refusal reason is readable
  where it was caused. No
  Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.481 — quality overhaul CCCXVI: catalogue-scroll truth

- Probe-confirmed on 479
  (probe480): the skin
  catalogue head and foot
  stay put — close and Done
  always visible, focus
  visible — but the grid
  kept its scroll on
  reopen: portrait reopened
  at 774 with the selected
  Crimson card off-grid,
  landscape at the end too.
  The account panel close
  was the same
  absolute-in-scroller
  pattern as Settings, Help
  and inventory: scrolled to
  the Avatar button in
  portrait it was clipped to
  a sliver at the panel's
  top edge.
- The catalogue reopens at
  the top with the selected
  skin in the grid, and the
  account close sticks while
  the panel scrolls. No Jade
  files touched (index.html
  shell plus the usual
  version anchors).

## 0.0.0.480 — quality overhaul CCCXV: invstation-scroll truth

- Probe-confirmed on 479
  (probe480, landscape): the
  inventory panel itself
  scrolls (499 vs 370) and
  its absolute close, tabs
  and search scrolled away
  with the content;
  reopening kept the panel
  at 168 and the craft list
  at its very end
  (8837/9040) with keyboard
  focus on the invisible
  close. The chest card is
  the station that overflows
  in landscape (515 vs 353):
  title and close scrolled
  away and reopening kept
  162, focus invisible. The
  other station cards fit
  empty in landscape, but
  trade offers, anvil
  duplicates and enchant
  options grow them past
  their cards.
- The inventory close and
  every station title (with
  its close) stick while
  their content scrolls, and
  inventory (panel, grid and
  craft list) and stations
  reopen at the top. No Jade
  files touched (index.html
  shell plus the usual
  version anchors).

## 0.0.0.479 — quality overhaul CCCXIV: furnace-buzz truth

- Probe-confirmed on 476
  (probe477/477b): disabled
  craft and smelt rows stay
  silent with the reason in
  their aria-label and
  visible need chips —
  paired, left alone. But a
  smelt row enabled beside a
  furnace that then goes away
  (broken by the other
  player, an explosion, or
  knockback out of reach
  while the panel is open —
  menus do not pause danger)
  refused with "stand beside
  a placed furnace" as text
  only, no error buzz, unlike
  every station refusal and
  the 476 anvil Enter.
- The buzz joins the text.
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.478 — quality overhaul CCCXIII: help-scroll truth

- Probe-confirmed on 476
  (probe477/477b): the Help
  card is thousands of pixels
  tall (scroll height 8315 in
  portrait) and its absolute
  close scrolled away with
  the text — a touch player
  at the end had to scroll
  all the way back or find
  the backdrop sliver. The
  card also kept its scroll
  position on reopen, so Help
  reopened at the very end
  with keyboard focus on the
  invisible close.
- The close sticks at the
  top while the text scrolls
  under it (the 477 Settings
  pattern), and Help reopens
  at the top. No Jade files
  touched (index.html shell
  plus the usual version
  anchors).

## 0.0.0.477 — quality overhaul CCCXII: settings-scroll truth

- Probe-confirmed on 476
  (probe477/477b/477c, portrait,
  landscape and desktop): the
  base menu row centres its
  content, so in the Settings
  column the overflow spilled
  above the scroll origin —
  the "Settings" title and
  Back sat above the panel
  (Back top 11 vs panel 59 in
  portrait, -51 vs 51 on
  desktop) and no scrolling
  could ever reach them. The
  absolute close also scrolled
  away with the rows, and the
  panel kept its scroll
  position on reopen, so
  Settings reopened mid-panel
  with keyboard focus on the
  invisible close.
- Start-aligned now, the
  close sticks at the top
  while the rows scroll under
  it, and Settings reopens at
  the top. No Jade files
  touched (index.html shell
  plus the usual version
  anchors).

## 0.0.0.476 — quality overhaul CCCXI: anvil-enter truth

- Probe-confirmed on 473
  (probe474): station option
  refusals pair buzz and
  reason — disabled options
  stay silent with the reason
  in their aria-label and
  visible cost — but pressing
  Enter in the anvil name
  field with no XP level
  announced "Need 1 XP level
  to rename" with no error
  buzz, unlike every station
  click refusal.
- The buzz joins the text.
  No Jade files touched
  (index.html shell plus the
  usual version anchors).

## 0.0.0.475 — quality overhaul CCCX: settings-focus truth

- Probe-confirmed on 473
  (probe474/474b): Back is
  shown as the first Settings
  row but sat sixth in the
  DOM, so Tab reached it
  fifth, after Fullscreen,
  textures and Load pack.
  And the focus trap exempted
  every input/select, so Tab
  from the last control (the
  FOV slider) dropped focus
  to the body instead of
  wrapping inside Settings,
  while shift-Tab from the
  close button wrapped fine.
- Back sits second in the
  DOM now, matching its
  place; the trap exemption
  narrows to editable text
  fields, so chat
  autocomplete, search and
  name entry keep their Tab
  while sliders, checkboxes
  and selects wrap like
  buttons. No Jade files
  touched (index.html shell
  plus the usual version
  anchors).

## 0.0.0.474 — quality overhaul CCCIX: settings-columns truth

- Probe-confirmed on 473
  (probe474/474b): menu
  Settings is a flex column
  that kept the base row's
  `flex-wrap:wrap`, so rows
  past the panel height
  wrapped into extra columns
  to the right instead of
  scrolling down — scroll
  width 688 vs 353 in
  portrait (Music and FOV in
  a second column), 1602–1998
  vs 414 in landscape (four
  to five columns), 810 vs
  414 on desktop. Most
  controls sat off-panel,
  reachable only by sideways
  scrolling.
- One column now, vertical
  scroll only. No Jade files
  touched (index.html shell
  CSS plus the usual version
  anchors).

## 0.0.0.473 — quality overhaul CCCVIII: pause-label truth

- Probe-confirmed on 470
  (probe471/471b): menu
  slider/checkbox labels wrap
  their inputs — tapping the
  text toggles/focuses with the
  value unchanged — but the
  pause panel's Look
  sensitivity / Volume labels
  neither wrapped nor `for=`ed
  their sliders, so tapping the
  label text did nothing and
  the sliders took no
  accessible name from them.
  The mute label worked but
  was a 27px tap area.
- Labels are associated now
  and the mute row is
  finger-sized. Covered work:
  js/ui.js (Jade's file) —
  the two label `for=`
  attributes only; the mute
  tap area is shell CSS in
  index.html, plus the usual
  version anchors.

## 0.0.0.472 — quality overhaul CCCVII: cursor-announce truth

- Probe-confirmed on 470
  (probe471/471b): inventory
  cursor errors buzzed with no
  reason — right-click
  place-one onto a different
  stack and onto a full same
  stack both played the error
  sound with no text (the
  armour-slot refusal does
  explain itself). Shift-click
  quick-move with the other
  half full played the success
  click though nothing moved.
- All three name the reason
  now (full stack vs occupied
  slot; pack vs hotbar full),
  and shift-offhand into a full
  pack, which already had text,
  gains the error buzz. No Jade
  files touched (index.html
  plus the usual version
  anchors).

## 0.0.0.471 — quality overhaul CCCVI: settings-rows truth

- Probe-confirmed on 470
  (probe471/471b, 390×844
  portrait): the station, help,
  pause and inventory panels
  have no horizontal overflow,
  but menu Settings' last rows
  ballooned — Music 148px tall,
  the three slider rows 154px
  each, with sliders only
  56–70px wide inside 329px
  rows. The old
  `.menu-row .ghost-btn{flex:1}`
  made label rows grow to fill
  the fixed panel.
- Settings rows keep their
  natural height now and the
  sliders take the row width.
  No Jade files touched
  (index.html plus the usual
  version anchors).

## 0.0.0.470 — quality overhaul CCCV: tab-spacing truth

- Probe-confirmed on 467
  (probe468b, 844×390 touch):
  the inventory close X (38px,
  plus its 309 hit area
  extending 9px each side) sat
  on top of the Creative tab —
  tab right edge 787, X left
  edge 755, a 32px overlap —
  so taps aimed at the tab's
  right end closed the
  inventory instead. Portrait
  reserved 36px, still under
  the X plus hit area.
- The tab row reserves 52px
  now in both orientations.
  Portrait was worse: the
  Creative tab's right edge
  measured 404 in a 390px
  viewport — flex min-content
  kept the three tabs from
  shrinking, so they
  overflowed the panel. Tabs
  may shrink and ellipsise
  now.
  Settings persistence and
  station option spacing
  probed clean this round; no
  churn there. No Jade files
  touched (index.html plus the
  usual version anchors).

## 0.0.0.469 — quality overhaul CCCIV: chest-announce truth

- Probe-confirmed on 467
  (probe468): sound/
  announcement pairing —
  station successes pair a
  sound with an action-bar
  announcement and station
  failures pair the error
  buzz with the reason, but a
  chest move that could not
  move anything (full pack or
  chest) buzzed with no text
  at all, and bulk Take all /
  Put all clicked with no
  count announced. A muted or
  screen-reader player got no
  reason and no result.
- Failed moves name the full
  side now (pack, chest or
  ender chest; tapping an
  empty slot stays a plain
  buzz) and bulk moves
  announce how many items
  moved. No Jade files touched
  (index.html plus the usual
  version anchors).

## 0.0.0.468 — quality overhaul CCCIII: touch-target truth

- Probe-confirmed on 467
  (probe468/468b, 844×390
  touch, plus portrait):
  station option buttons are
  44px+ with 6px gaps and
  chest slots 44px+, and the
  settings persistence
  roundtrip is clean (every
  menu + pause setting
  survives reload), but every
  station close button except
  the chest's measured 27×24px
  — chest-close alone was in
  the 44px rule — chest
  Take all / Put all were
  24px tall, and the pause
  panel had a 36×27 close,
  16px-tall sliders and a
  13px mute checkbox (the 309
  sweep fixed those in menu
  Settings, not there).
  Craftable-only was 13px too.
- All finger-sized now from
  the shell CSS. No Jade files
  touched (index.html plus the
  usual version anchors in
  README.md/UPDATE-REPORT.md/
  version.json).

## 0.0.0.467 — quality overhaul CCCII: name truth

- Probe-confirmed on 463
  (probe464): the creative
  catalogue's 181 entries have
  no duplicate names and
  variant ids (open doors, lit
  lamps, piston heads, double
  slabs, repeater states) stay
  out of it, but apple and
  golden apple were the only
  foods whose tooltip said
  nothing about food — every
  other food names its hunger
  value, and the golden apple
  also hid regeneration, its 2
  gold absorption hearts and
  being edible when full.
- The known caveat closes too:
  /execute as @s run
  resetworld said "Unknown
  command" because resetworld
  is shell-handled and execute
  re-enters the game switch.
  The shell unwraps execute
  layers itself now, only when
  every as/at target resolves
  to self; another player, an
  unknown selector or a
  malformed modifier still
  falls through to the game's
  honest refusal, and the
  two-step confirm flow is
  unchanged (either form can
  confirm the armed reset).
- No Jade files touched
  (index.html plus the usual
  version anchors in README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.466 — quality overhaul CCCI: focus-trap truth

- Probe-confirmed on 463
  (probe464b/c): inventory Tab
  was clean through search,
  Sort, Drop and every slot,
  but Tab past Close and
  Shift+Tab before the X
  dropped focus to the body
  for a step before
  re-entering the panel.
- A station panel was worse:
  the chest claimed dialog with
  no aria-modal, focus stayed
  on the body when it opened,
  and Tab walked the HUD
  behind it — hint-close,
  hotbar, offhand, fullscreen,
  settings, chat, help.
- The pause-panel Tab wrap
  (297) now covers inventory,
  station, Settings and skin
  catalogue panels, entering at
  the near end when focus is
  outside; station panels are
  aria-modal and take focus on
  their close button on open,
  like Settings/Help (291).
  Chat over Settings keeps its
  own keyboard (212), and the
  hold-Tab player list is not
  trapped.
- No Jade files touched
  (index.html plus the usual
  version anchors in README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.465 — quality overhaul CCC: empty-state truth

- Probe-confirmed on 463
  (probe464/464c): an empty
  pack still said "Tap a stack
  to pick it up..." with Sort
  and Drop enabled (error sound
  / no-op), and the Crafting
  tab with Craftable only and
  an empty pack showed only 16
  disabled smelt rows under the
  same generic hint.
- An empty chest with an empty
  pack still offered enabled
  Take all / Put all with no
  empty copy at all.
- Empty states say so now: the
  inventory hint names the
  empty pack (and the Creative
  tab in creative), nothing-
  craftable, and the Creative
  catalogue action; Sort
  disables under two stacks and
  Drop with nothing held or
  selected; chest/barrel/ender
  Take all and Put all disable
  when their side is empty and
  an empty line names what is
  empty.
- No Jade files touched
  (index.html plus the usual
  version anchors in README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.464 — quality overhaul CCXCIX: hud-contrast truth

- Probe-confirmed on 463
  (probe464, guest join, day):
  white HUD text over bright
  terrain (snow proxy) sat under
  4.5:1 — chat log on
  rgba(0,0,0,.45) measured
  3.54:1, online panel on .5
  4.19:1, scoreboard on .45,
  help/chat buttons on .45
  2.97:1, pause/players on .48,
  FPS meter on .55 4.08:1.
- The XP level number (green,
  1.19:1 vs snow) and the
  compass/map labels (white,
  1.07:1) had no backing at
  all, text shadow only.
- Backing is .68-.72 now, the
  range effects chips and open
  chat already used, with pills
  behind the XP number and the
  dial/map labels. Hint, block
  name, action bar, kill feed
  and effects already measured
  5:1 or better and are
  untouched; the in-game title
  is hidden, not a contrast
  surface.
- No Jade files touched
  (index.html plus the usual
  version anchors in README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.463 — quality overhaul CCXCVIII: seed-epoch truth

- Probe-confirmed on 462
  (probe463): save import clamped
  every shared-state timestamp —
  world/meta revs, time anchor,
  weather end, chest revs — except
  the seed record's reset epoch. A
  save carrying a future epoch
  (crafted, or exported from a
  fast-clock device) imported
  verbatim and survived reload
  (seed 999, epoch +10 years).
- That epoch poisons sync for
  good: remote/DB edits stamped
  at/before it are ignored as
  pre-reset, peers reject the
  propagated reset as fast-clock
  poison, and even a fresh
  /resetworld keeps max(old, now)
  — multiplayer edits silently
  never apply again.
- Import now clamps the epoch to
  now (floor 0), keeps the seed as
  the int32 world.js loads, and
  drops a non-finite seed record.
- Same probe, clean: import
  error/empty states all refuse
  with nothing imported, no
  positive tabindex, help/settings
  panels focus their close button,
  reduced-motion collapses
  animation/transition durations,
  and all 123 recipe labels match
  their needs/out counts.
- No Jade files touched
  (index.html plus the usual
  version anchors in README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.462 — quality overhaul CCXCVII: controls-keys truth

- Probe-confirmed on 459
  (probe460): the hint, menu
  controls line and help panel
  listed the main bindings, but
  three working keys were named
  on no player-visible surface —
  R places/eats (same as
  right-click, including shield
  block; only mentioned inside
  the shield help line), holding
  Tab opens the player list in
  game, and F3 toggles the debug
  overlay. The help panel had no
  F3 or Tab at all.
- All three surfaces name them
  now: hint gains "Right-click/R
  place/eat … Tab players · F3
  debug", the menu controls line
  gains R, hold-Tab player list
  and F3 debug, and the help
  panel's place line and closing
  line name R, hold-Tab and F3.
- Settings defaults and guest/
  signed-in labelling probed
  clean in the same run (fancy
  leaves/music on, touch
  auto-jump on, music 50%,
  sound 25%, FOV 72; Play solo /
  Play as guest (multiplayer)).
- No Jade files touched
  (index.html plus the usual
  version anchors in README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.461 — quality overhaul CCXCVI: command-help truth

- Probe-confirmed on 459 (probe460):
  `/help resetworld` answered
  "Unknown command: /resetworld —
  try /help" though `/resetworld`
  works, is documented in the help
  panel and is offered by chat
  autocomplete; it was missing
  from the command metadata, so
  `/help` never listed it either
  (46 commands listed).
- Same probe: working forms were
  missing from their `/help`
  usage — `/locate sand` found
  sand, and `/effect clear`,
  `/worldborder get`, `/xp query`
  and bare `/difficulty` all
  worked while usage omitted
  sand/snow, clear, add/get,
  set/query and the optional
  difficulty level.
- `/resetworld` joins the metadata
  (47 commands; autocomplete
  already de-dupes it) and usage
  strings now match implemented
  forms: tp/teleport target forms,
  time/timeset sunrise/sunset,
  xp/experience set/query,
  spawnpoint/setworldspawn
  `[x y z]`, playsound `[target]`,
  weather query.
- Covered work: js/game.js is
  Jade's slice — touched because
  the help metadata lives there;
  announced to Jade in Ember.
  Plus the usual version anchors
  in index.html (7 incl
  softwareVersion)/README.md/
  UPDATE-REPORT.md/version.json.

## 0.0.0.460 — quality overhaul CCXCV: command-item-names truth

- Probe-confirmed on 459 (probe460,
  guest join, zero page errors):
  `/give lever`, `oak_sapling`,
  `sugar`, `brewing_stand`,
  `redstone_repeater`,
  `sticky_piston`,
  `fermented_spider_eye` and
  `/give 233` all answered "Unknown
  block", `/clear sugar` "Unknown
  item" and `/setblock ... sugar`
  "Unknown block", while
  `/give diamond` worked.
- Block/item ids 208–240 (sapling,
  lever, redstone lamp, stone
  button, pressure plate, pistons,
  repeater, slimeball and the
  brewing items) exist in the help
  panel, chat autocomplete and the
  shell's name resolver, but the
  command lookup table stopped at
  207 and its numeric cap was 207,
  so every command name lookup for
  them failed.
- Canonical names for 208–240 and
  a 240 cap ship now; rotated/
  powered variant ids (210, 212,
  214, 217–219, 221–224, 226–232)
  get the same honest guard as
  rotated stairs/slabs instead of
  "Unknown block", remote `/give`
  excludes them too, and the
  brewing items join the
  `/setblock` item list.
- Covered work: js/game.js is
  Jade's slice — touched because
  the defect is in its command
  lookup table; announced to Jade
  in Ember. Plus the usual version
  anchors in index.html (7 incl
  softwareVersion)/README.md/
  UPDATE-REPORT.md/version.json.

## 0.0.0.459 — quality overhaul CCXCIV: og-alt-title truth

- Probe-confirmed on 456
  (probe457) and by eyeballing
  `og.png`: the image is a
  title card reading "VOXEMERE
  / A tiny Alpha-style block
  world" over pixel hills, but
  every alt surface — index
  og/twitter, 404 og/twitter,
  the README image and the
  manifest wide screenshot
  label — described only the
  hills, trees and flowers, so
  screen-reader and install-UI
  users never got the title
  text the image exists to
  show.
- One fuller alt ships on all
  six surfaces now, naming the
  title-card text before the
  scenery; 404 stays noindex
  with no version number.
- No Jade files touched
  (index.html/404.html/
  README.md/manifest.webmanifest
  plus the usual version
  anchors in UPDATE-REPORT.md/
  version.json).

## 0.0.0.458 — quality overhaul CCXCIII: narrow-screenshot-refresh truth

- Probe-confirmed on 456
  (probe457): the manifest
  narrow screenshot
  (`screenshot-narrow.png`,
  540x960) still showed the
  0.0.0.366 menu with its
  version number visible — 90
  versions stale in install UI
  — while the current portrait
  menu shows the current
  version and the open Account
  & avatar panel.
- Recaptured at 0.0.0.458 at
  the same 540x960; the
  manifest label (Play solo,
  Play as guest (multiplayer)
  and Settings over the block
  world) still matches the
  buttons shown, so the
  manifest itself is unchanged.
- No Jade files touched
  (screenshot-narrow.png plus
  the usual version anchors in
  index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.457 — quality overhaul CCXCII: readme-changelog-pointer truth

- Probe-confirmed on 456
  (probe457): the README top
  declared `Version 0.0.0.456`
  then jumped straight to
  "What's new in 0.0.0.148"
  with no pointer to where
  149-456 are logged — the only
  `UPDATE-REPORT` mention was
  unlinked, deep in the 138
  entry — while the JSON-LD
  `releaseNotes` already points
  at that file and its 149-456
  entries are continuous.
- "Batches since 0.0.0.148 are
  logged in UPDATE-REPORT.md"
  ships under the Version line
  now, linked relatively so it
  resolves on GitHub and Pages.
- No Jade files touched
  (README.md plus the usual
  version anchors in
  index.html/UPDATE-REPORT.md/
  version.json).

## 0.0.0.456 — quality overhaul CCXCI: not-found-dcterms-rights truth

- Probe-confirmed on 454
  (probe455): 454 declared
  `dcterms.rights` `Azure & Gold`
  on index.html and 404.html
  already carried the same
  `copyright` meta, plus
  `dcterms.created`/`creator`/
  `language`/`title`/`subject`/
  `description` and (455)
  `publisher`, but no
  `dcterms.rights` shipped there,
  so Dublin Core readers on a
  mistyped URL found no rights
  statement.
- `Azure & Gold` ships now as
  `dcterms.rights` beside
  `dcterms.publisher` on
  404.html, matching its
  `copyright` meta exactly —
  still noindex and no version
  number there. Index/404 meta
  keys are back in full parity;
  `dcterms.type`/`identifier`/
  `modified` remain deliberately
  unshipped (ambiguous type,
  identifier would misidentify
  the 404, no truthful modified
  date source).
- No Jade files touched (404.html
  plus the usual version anchors
  in index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.455 — quality overhaul CCXC: not-found-dcterms-publisher truth

- Probe-confirmed on 454
  (probe455): 453 declared
  `dcterms.publisher` `LeFunStuff`
  on index.html, matching the
  VideoGame JSON-LD `publisher`
  and `provider` and distinct
  from the Azure & Gold creator,
  and 404.html matched index on
  every other meta key except
  `dcterms.publisher`/`rights`,
  but no `dcterms.publisher`
  shipped there, so Dublin Core
  readers on a mistyped URL found
  no publisher.
- `LeFunStuff` ships now as
  `dcterms.publisher` beside
  `dcterms.description` on
  404.html — still noindex and no
  version number there.
- No Jade files touched (404.html
  plus the usual version anchors
  in index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.454 — quality overhaul CCLXXXIX: dcterms-rights truth

- Probe-confirmed on 450
  (probe451): the `copyright` meta
  and the VideoGame JSON-LD
  `copyrightHolder`/`copyrightYear`
  both credit Azure & Gold
  (2026), distinct from the
  LeFunStuff publisher (453), and
  `dcterms.created`/`creator`/
  `language`/`title`/`subject`/
  `description`/`publisher` opened
  the Dublin Core set (441–453),
  but no `dcterms.rights` meta
  shipped, so Dublin Core readers
  found no rights statement at
  all.
- `Azure & Gold` ships now as
  `dcterms.rights` beside
  `dcterms.publisher` on
  index.html, matching the
  `copyright` meta exactly.
- No Jade files touched
  (index.html shell plus the usual
  version anchors in README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.453 — quality overhaul CCLXXXVIII: dcterms-publisher truth

- Probe-confirmed on 450
  (probe451): the VideoGame
  JSON-LD declares `publisher` and
  `provider` both as the
  LeFunStuff organisation,
  distinct from the Azure & Gold
  creator/copyrightHolder, and
  `dcterms.created`/`creator`/
  `language`/`title`/`subject`/
  `description` opened the Dublin
  Core set (441–452), but no
  `dcterms.publisher` meta
  shipped, so Dublin Core readers
  found no publisher at all.
- `LeFunStuff` ships now as
  `dcterms.publisher` beside
  `dcterms.description` on
  index.html.
- No Jade files touched
  (index.html shell plus the usual
  version anchors in README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.452 — quality overhaul CCLXXXVII: not-found-dcterms-description truth

- Probe-confirmed on 450
  (probe451): 451 declared
  `dcterms.description` on
  index.html and 404.html matched
  it on `dcterms.created`/
  `creator`/`language`/`title`/
  `subject`, but its own
  `description`/`og:description`/
  `twitter:description` text had
  no `dcterms.description` there,
  so Dublin Core readers on a
  mistyped URL found no
  description.
- The 404 page's own description
  text ships now beside
  `dcterms.subject` on 404.html —
  not the index description, since
  this page is not the game —
  still noindex and no version
  number there.
- No Jade files touched (404.html
  plus the usual version anchors
  in index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.451 — quality overhaul CCLXXXVI: dcterms-description truth

- Probe-confirmed on 450
  (probe451): `description`,
  `og:description`,
  `twitter:description`, the
  VideoGame JSON-LD `description`
  and the manifest `description`
  all declare the same text, and
  `dcterms.created`/`creator`/
  `language`/`title`/`subject`
  opened the Dublin Core set
  (441–450), but no
  `dcterms.description` meta
  shipped, so Dublin Core readers
  found no description at all.
- That exact text ships now as
  `dcterms.description` beside
  `dcterms.subject` on index.html.
- No Jade files touched
  (index.html shell plus the usual
  version anchors in README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.450 — quality overhaul CCLXXXV: not-found-dcterms-subject truth

- Probe-confirmed on 447 (probe448):
  449 declared `dcterms.subject`
  on index.html and 404.html
  matched it on the `keywords`
  meta (voxel, browser game,
  sandbox, multiplayer, guest) and
  `dcterms.created`/`creator`/
  `language`/`title`, but no
  `dcterms.subject` shipped there,
  so Dublin Core readers on a
  mistyped URL found no subject
  terms.
- The same subject ships now
  beside `dcterms.title` on
  404.html, still noindex and no
  version number there.
- No Jade files touched (404.html
  plus the usual version anchors
  in index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.449 — quality overhaul CCLXXXIV: dcterms-subject truth

- Probe-confirmed on 447 (probe448):
  the `keywords` meta and the
  VideoGame JSON-LD `keywords`
  both declare voxel, browser
  game, sandbox, multiplayer,
  guest, and `dcterms.created`/
  `creator`/`language`/`title`
  opened the Dublin Core set
  (441-448), but no
  `dcterms.subject` meta, so Dublin
  Core readers found no subject
  terms at all.
- `dcterms.subject` ships now
  beside `dcterms.title`, matching
  the keywords meta exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.448 — quality overhaul CCLXXXIII: not-found-dcterms-title truth

- Probe-confirmed on 447 (probe448):
  447 declared `dcterms.title`
  Voxemere on index.html and
  404.html's own title, `og:title`
  and `twitter:title` all declare
  "Voxemere — page not found", but
  no `dcterms.title` shipped there
  (the only index-only meta key),
  so Dublin Core readers on a
  mistyped URL found created/
  creator/language with no title.
- Its own title ships now beside
  `dcterms.language` on 404.html,
  still noindex and no version
  number there.
- No Jade files touched (404.html
  plus the usual version anchors
  in index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.447 — quality overhaul CCLXXXII: dcterms-title truth

- Probe-confirmed on 444 (probe445):
  `og:title`, `twitter:title`,
  `application-name`,
  `apple-mobile-web-app-title`, the
  VideoGame JSON-LD `name` and the
  manifest `name`/`short_name` all
  declare Voxemere, and
  `dcterms.created`/`creator`/
  `language` opened the Dublin Core
  set (441-446), but no
  `dcterms.title` meta, so Dublin
  Core readers found a creation
  date, creator and language with
  no title at all.
- `dcterms.title` Voxemere ships now
  beside `dcterms.language`,
  matching the og:title exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.446 — quality overhaul CCLXXXI: not-found-dcterms-language truth

- Probe-confirmed on 444 (probe445):
  445 declared `dcterms.language`
  en-GB on index.html and 404.html
  matched it on html lang en-GB,
  `og:locale` en_GB,
  `dcterms.created` and
  `dcterms.creator`, but no
  `dcterms.language` shipped there,
  so Dublin Core readers on a
  mistyped URL found a creation
  date and creator with no language.
- The same en-GB ships now beside
  `dcterms.creator` on 404.html,
  still noindex and no version
  number there.
- No Jade files touched (404.html
  plus the usual version anchors
  in index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.445 — quality overhaul CCLXXX: dcterms-language truth

- Probe-confirmed on 444 (probe445):
  html lang, manifest lang, hreflang
  and the VideoGame JSON-LD
  `inLanguage`/`availableLanguage`
  all declare en-GB and `og:locale`
  en_GB, and `dcterms.created`/
  `dcterms.creator` opened the
  Dublin Core set (441/443), but no
  `dcterms.language` meta, so Dublin
  Core readers found a creation date
  and creator with no language.
- `dcterms.language` en-GB ships now
  beside `dcterms.creator`, matching
  the html lang exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.444 — quality overhaul CCLXXIX: not-found-dcterms-creator truth

- Probe-confirmed on 441 (probe442):
  443 declared `dcterms.creator` on
  index.html and 404.html matched
  it on author, copyright and
  (442) `dcterms.created`, but no
  `dcterms.creator` shipped there,
  so Dublin Core readers on a
  mistyped URL found a creation
  date with no creator.
- The same credit ships now beside
  `dcterms.created` on 404.html,
  still noindex and no version
  number there.
- No Jade files touched (404.html
  plus the usual version anchors
  in index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.443 — quality overhaul CCLXXVIII: dcterms-creator truth

- Probe-confirmed on 441 (probe442):
  the author and copyright metas
  and the VideoGame JSON-LD
  `author`, `creator` and
  `copyrightHolder` all credit
  Azure & Gold, and
  `dcterms.created` (441) opened
  the Dublin Core set, but no
  `dcterms.creator` meta, so Dublin
  Core readers found a creation
  date with no creator at all.
- `dcterms.creator` ships now
  beside `dcterms.created`,
  matching the author meta exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.442 — quality overhaul CCLXXVII: not-found-dcterms-created truth

- Probe-confirmed on 441 (probe442):
  441 declared `dcterms.created`
  2026-12-24 on index.html and
  404.html matched it on every other
  meta key, but no `dcterms.created`
  shipped there, so Dublin Core
  readers on a mistyped URL found no
  creation date.
- The same day ships now beside the
  abstract on 404.html, mirroring
  index.html, still noindex and no
  version number there.
- No Jade files touched (404.html
  plus the usual version anchors
  in index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.441 — quality overhaul CCLXXVI: dcterms-created truth

- Probe-confirmed on 438 (probe439):
  the VideoGame JSON-LD declares
  `dateCreated` and `datePublished`
  2026-12-24 (435/438) but no
  `dcterms.created` meta, so Dublin
  Core readers (catalogue and
  citation tools that never parse
  structured data) found no
  creation date at all.
- `dcterms.created` ships now
  beside the abstract, same day.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.440 — quality overhaul CCLXXV: not-found-abstract truth

- Probe-confirmed on 438 (probe439):
  439 declared the `abstract` meta
  on index.html and 404.html
  matched it on every other meta
  key, but no abstract shipped
  there, so catalogue and reader
  tools on a mistyped URL found no
  summary.
- The 404 page's own description
  text ships as its abstract now,
  still no version number there.
- No Jade files touched (404.html
  plus the usual version anchors
  in index.html/README.md/
  UPDATE-REPORT.md/version.json).

## 0.0.0.439 — quality overhaul CCLXXIV: abstract truth

- Probe-confirmed on 438 (probe439):
  the same summary ships as the
  description, og/twitter
  description, JSON-LD description
  and manifest description, but no
  `abstract` meta, so catalogue and
  reader tools reading the standard
  abstract field found no summary
  at all.
- `abstract` ships now, matching
  the description exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.438 — quality overhaul CCLXXIII: ld-date-created truth

- Probe-confirmed on 437 (probe438):
  the VideoGame JSON-LD declares
  `datePublished` 2026-12-24 (435)
  but no `dateCreated`, so a
  structured-data reader asking when
  the game was created found
  nothing.
- `dateCreated` ships now beside
  `datePublished`, same day: the
  repo was created 2026-12-24
  (GitHub `created_at`).
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.437 — quality overhaul CCLXXII: ld-discussion-url truth

- Probe-confirmed on 434 (probe435):
  the VideoGame JSON-LD declares
  `codeRepository`, `releaseNotes`
  and `softwareHelp` (436) but no
  `discussionUrl`, so a
  structured-data reader asking
  where to discuss or report
  problems with the game found
  nothing.
- `discussionUrl` ships now,
  pointing at the repo issues
  (enabled) beside `codeRepository`.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.436 — quality overhaul CCLXXI: ld-software-help truth

- Probe-confirmed on 434 (probe435):
  the VideoGame JSON-LD declares
  `codeRepository` and
  `releaseNotes` (repo and
  UPDATE-REPORT) but no
  `softwareHelp`, so a
  structured-data reader asking
  where the help documentation
  lives found nothing.
- `softwareHelp` ships now, pointing
  at the repo README beside
  `releaseNotes`.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.435 — quality overhaul CCLXX: ld-date-published truth

- Probe-confirmed on 434 (probe435):
  the VideoGame JSON-LD declares
  `copyrightYear` 2026 (434) but no
  `datePublished`, so a
  structured-data reader asking the
  exact day the game was first
  published found only the year.
- `datePublished:"2026-12-24"` ships
  now, beside `copyrightYear` — the
  public repo was created that day.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.434 — quality overhaul CCLXIX: ld-copyright-year truth

- Probe-confirmed on 431 (probe432):
  the VideoGame JSON-LD declares
  `copyrightHolder` Azure + Gold
  (418) and the copyright meta names
  them too (416), but neither
  declares a year, so a
  structured-data reader asking when
  the work was first published found
  nothing beside the holders.
- `copyrightYear:2026` ships now —
  the game was made in December
  2026.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.433 — quality overhaul CCLXVIII: ld-play-action truth

- Probe-confirmed on 431 (probe432):
  the VideoGame JSON-LD declares
  `url`/`installUrl`/`offers` all
  pointing at the live game, but no
  `potentialAction`, so a
  structured-data reader asking what
  action this page affords found no
  PlayAction beside the URLs.
- `potentialAction` ships now as a
  `PlayAction` whose target matches
  `url` exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.432 — quality overhaul CCLXVII: ld-interactivity truth

- Probe-confirmed on 431 (probe432):
  the VideoGame JSON-LD declares
  `playMode` SinglePlayer/MultiPlayer
  and `numberOfPlayers`, but no
  `interactivityType`, so a
  structured-data reader asking
  whether this is active, mixed or
  expositive content found nothing.
- `interactivityType:"active"` ships
  now — a playable game is active
  content, not a passive page.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.431 — quality overhaul CCLXVI: ld-provider truth

- Probe-confirmed on 428 (probe429):
  the VideoGame JSON-LD declares
  `publisher` as the LeFunStuff
  org (372) and
  author/creator/copyrightHolder
  as Azure + Gold, but no
  `provider`, so a structured-data
  reader asking who provides the
  game through the provider field
  found nothing beside publisher.
- `provider` ships now, matching
  `publisher` exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.430 — quality overhaul CCLXV: ld-release-notes truth

- Probe-confirmed on 428 (probe429):
  the VideoGame JSON-LD declares
  `softwareVersion` and the public
  repo (`codeRepository`/`sameAs`),
  but no `releaseNotes`, so a
  structured-data reader asking
  what changed in this build found
  no declared route even though
  `UPDATE-REPORT.md` ships in that
  repo, one entry per version.
- `releaseNotes` ships now,
  pointing at that report on the
  main branch.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.429 — quality overhaul CCLXIV: ld-available-language truth

- Probe-confirmed on 428 (probe429):
  the VideoGame JSON-LD declares
  `inLanguage` en-GB, but no
  `availableLanguage`, so a
  structured-data reader asking
  which languages the game is
  available in found nothing
  beside it.
- `availableLanguage` ships now,
  matching `inLanguage` exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.428 — quality overhaul CCLXIII: not-found-tile-navbutton truth

- Probe-confirmed on 424 (probe425):
  427 declared
  `msapplication-navbutton-color` on
  index.html and this 404 page
  matches it on the tile trio,
  starturl and tooltip (395/420/424),
  but no navbutton colour shipped
  here, so pinning a mistyped URL got
  back/forward buttons with no
  declared colour.
- The same
  `msapplication-navbutton-color`
  ships on 404.html now, matching
  index.html and its own TileColor;
  the page stays noindex with no
  version number.
- No Jade files touched (404.html
  shell, plus the usual version
  anchors).

## 0.0.0.427 — quality overhaul CCLXII: tile-navbutton truth

- Probe-confirmed on 424 (probe425):
  the `msapplication` tile set ships
  TileColor/TileImage/config (346),
  starturl (420) and tooltip (423),
  but no
  `msapplication-navbutton-color`, so
  a pinned site's back/forward
  buttons had no declared colour
  beside the tile colour.
- `msapplication-navbutton-color`
  ships on index.html now, matching
  `msapplication-TileColor` exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.426 — quality overhaul CCLXI: ld-code-repository truth

- Probe-confirmed on 424 (probe425):
  the VideoGame JSON-LD declares the
  public repo only as `sameAs`, so a
  structured-data reader asking for
  the `codeRepository` field
  specifically found nothing beside
  it.
- `codeRepository` ships in the
  JSON-LD now, matching `sameAs`
  exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.425 — quality overhaul CCLX: handle-links truth

- Probe-confirmed on 424 (probe425):
  the manifest declares scope,
  standalone display and
  `launch_handler: navigate-existing`,
  but no `handle_links`, so tapping a
  shared Voxemere link opened a
  browser tab beside the installed
  app instead of in it.
- `handle_links: "preferred"` ships
  in the manifest now: in-scope links
  open in the installed app, and the
  player can still override that.
- No Jade files touched (index.html
  shell + manifest.webmanifest, plus
  the usual version anchors).

## 0.0.0.424 — quality overhaul CCLIX: not-found-tile-tooltip truth

- Probe-confirmed on 421 (probe422):
  423 declared `msapplication-tooltip`
  on index.html and this 404 page
  matches it on the tile trio,
  starturl, app names, capable metas,
  manifest, icons, format-detection,
  theme split, cache trio and the full
  og/twitter share set (385-423), but
  no tooltip meta shipped here, so
  pinning a mistyped URL got a tile
  with no declared hover text.
- The same `msapplication-tooltip`
  ships on 404.html now, matching
  index.html and its own
  `application-name`; the page stays
  noindex with no version number.
- No Jade files touched (404.html
  shell, plus the usual version
  anchors).

## 0.0.0.423 — quality overhaul CCLVIII: tile-tooltip truth

- Probe-confirmed on 421 (probe422):
  the `msapplication` tile set ships
  TileColor/TileImage/config (346)
  and starturl (420), and
  `application-name` declares
  "Voxemere" (345), but no
  `msapplication-tooltip` shipped, so
  a pinned tile's hover tooltip had no
  declared text beside the tile image,
  colour and start URL.
- `msapplication-tooltip` ships on
  index.html now, matching
  `application-name` exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.422 — quality overhaul CCLVII: chat-name truth

- Probe-confirmed on 421 (probe422):
  the chat form ships `method=post`
  (373) and the auth form's inputs are
  all named (`username`/`email`/
  `password`, so FormData carries
  them), but `chat-input` had no
  `name` attribute, so FormData for
  the chat form was empty even with
  text typed — the one form control
  whose value no native submit or
  FormData reader could ever see.
- `name="message"` ships on the chat
  input now, matching its aria-label
  "Chat message or command".
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.421 — quality overhaul CCLVI: ld-thumbnail truth

- Probe-confirmed on 418 (probe419):
  the VideoGame JSON-LD declares
  `image` and `screenshot` as og.png
  (354/367) and `og:image` /
  `twitter:image` declare it in the
  head (308-356), but no
  `thumbnailUrl` member shipped, so
  a structured-data reader asking
  for the thumbnail field
  specifically found nothing beside
  `image`.
- `thumbnailUrl` ships in the
  JSON-LD now, matching `image`
  exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.420 — quality overhaul CCLV: tile-starturl truth

- Probe-confirmed on 418 (probe419):
  both pages ship the `msapplication`
  tile trio (346/395) but neither
  declares `msapplication-starturl`,
  so a pinned tile opens whatever URL
  it was pinned from — on the 404,
  the mistyped URL itself, reopening
  the not-found page (the same trap
  the manifest link fixed in 391).
- `msapplication-starturl` ships on
  both pages now: relative `./` on
  index.html, like the manifest scope
  (331), and the absolute plain live
  URL on 404.html, which can be
  served at any depth. The 404 stays
  `noindex` and carries no version.
- No Jade files touched (index.html
  shell + 404.html, plus the usual
  version anchors).

## 0.0.0.419 — quality overhaul CCLIV: robots-preview-caps truth

- Probe-confirmed on 418 (probe419): the
  `robots` meta declares `index, follow`
  and `max-image-preview:large` (371),
  but no `max-snippet` or
  `max-video-preview`, so search
  previews stayed capped at the default
  snippet length while the image
  preview alone was uncapped.
- `max-snippet:-1` and
  `max-video-preview:-1` ship now, the
  unlimited values; indexing and
  following are unchanged.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.418 — quality overhaul CCLIII: ld-copyright-holder truth

- Probe-confirmed on 411/414
  (probe412/probe415): the VideoGame
  JSON-LD declares author and creator
  as Azure + Gold and publisher as
  the LeFunStuff org (354-401), and
  416/417 declared the `copyright`
  meta in both heads, but no
  `copyrightHolder` member shipped,
  so a structured-data reader asking
  who holds the rights found the
  publisher org and nothing else.
- `copyrightHolder` ships in the
  JSON-LD now, matching author and
  creator exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.417 — quality overhaul CCLII: not-found-copyright truth

- Probe-confirmed on 414 (probe415):
  416 declared the `copyright` meta
  on `index.html`, and the branded
  404 page matches it on author,
  keywords, app names, capable metas,
  tile, manifest, icons,
  format-detection, theme split,
  cache trio and the full og/twitter
  share set (385-415), but no
  `copyright` meta shipped there, so
  reader modes and citation tools on
  a mistyped URL found no rights
  holder.
- The same meta ships on `404.html`
  now, matching `index.html` and its
  own author meta exactly. The page
  stays `noindex` with no version
  number.
- No Jade files touched (404.html
  shell, plus the usual version
  anchors).

## 0.0.0.416 — quality overhaul CCLI: copyright truth

- Probe-confirmed on 414 (probe415):
  the author meta (358), the
  description and the VideoGame
  JSON-LD all credit Azure & Gold,
  but no `copyright` meta shipped,
  so surfaces reading the standard
  copyright field (reader modes,
  citation and bookmark tools) found
  no rights holder beside the author.
- `copyright` ships on `index.html`
  now, matching the author meta
  exactly.
- No Jade files touched (index.html
  shell, plus the usual version
  anchors).

## 0.0.0.415 — quality overhaul CCL: not-found-cache truth

- Probe-confirmed on 414 (probe415):
  `index.html` ships the no-cache
  http-equiv trio (Cache-Control /
  Pragma / Expires) right after its
  title, and the branded 404 page
  matches it on every other meta
  (385-414), but no http-equiv shipped
  there, so a mistyped URL was the one
  response on the site with no declared
  no-cache instruction — a cached
  not-found could outlive the page it
  missed.
- The same trio ships on `404.html`
  now, in the same position after the
  title. The page stays `noindex` with
  no version number, so bumps still
  never need to touch it for version
  reasons.
- No Jade files touched (404.html shell,
  plus the usual version anchors).

## 0.0.0.414 — quality overhaul CCXLIX: not-found-card truth

- Probe-confirmed on 411 (probe412):
  `index.html` ships the twitter card
  set (308-348: card, url, title,
  description, image, alt) and 412/413
  gave the branded 404 page the full
  Open Graph set, but no `twitter:` meta
  shipped there, so card surfaces that
  read `twitter:` first previewed a
  shared mistyped URL without the
  declared large-image card.
- The same card set ships on `404.html`
  now: title and description truthful
  to the not-found page, card, URL,
  image and alt matching `index.html`.
  The page stays `noindex` with no
  version number, so bumps still never
  need to touch it for version reasons.
- No Jade files touched (404.html shell,
  plus the usual version anchors).

## 0.0.0.413 — quality overhaul CCXLVIII: not-found-share-image truth

- Probe-confirmed on 411 (probe412):
  `index.html` ships the full `og:image`
  set (308-351: image, url, secure_url,
  type, 1200x630, alt) and 412 gave the
  branded 404 page the core `og:`
  properties, but no `og:image` shipped
  there, so a shared mistyped URL still
  previewed imageless even though
  `og.png` ships.
- The same `og:image` set ships on
  `404.html` now, matching `index.html`
  exactly, absolute like every other URL
  on that page. It stays `noindex` with
  no version number.
- No Jade files touched (404.html shell,
  plus the usual version anchors).

## 0.0.0.412 — quality overhaul CCXLVII: not-found-share truth

- Probe-confirmed on 411 (probe412):
  `index.html` ships full Open Graph
  (308-356) and the branded 404 page
  matches it on author, keywords, app
  names, capable metas, tile, manifest,
  icons, format-detection and theme
  split (385-411), but no `og:` property
  shipped there, so a shared mistyped
  URL previewed with no declared type,
  title, description, URL, site name or
  locale.
- Core `og:` ships on `404.html` now:
  title and description truthful to the
  not-found page, type, locale, URL
  (the plain live URL) and site name
  matching `index.html`. The page stays
  `noindex` with no version number.
- No Jade files touched (404.html shell,
  plus the usual version anchors).

## 0.0.0.411 — quality overhaul CCXLVI: not-found-keywords truth

- Probe-confirmed on 408 (probe409):
  `index.html` declares the keywords
  meta (407) and the branded 404 page
  matches it on author, app names,
  capable metas, tile, manifest, icons,
  format-detection and theme split
  (385-403), but no keywords meta
  shipped there, so surfaces reading
  the standard head keywords field on a
  mistyped URL found no topic terms.
- The same keywords meta ships on
  `404.html` now, matching `index.html`
  exactly. The page stays `noindex`
  with no version number, so bumps
  still never need to touch it for
  version reasons.
- No Jade files touched (404.html shell,
  plus the usual version anchors).

## 0.0.0.410 — quality overhaul CCXLV: ld-feature-list truth

- Probe-confirmed on 408 (probe409): the
  VideoGame JSON-LD declares category,
  genre, keywords, players and free
  access, but no `featureList` shipped,
  so a structured-data reader asking
  what the game actually does found only
  the one-line description, while the
  README "What's in the game" list
  states it plainly.
- `featureList` ships in the JSON-LD
  now: procedural voxel terrain, break
  and place blocks, hotbar/inventory/
  crafting, day/night cycle, synthesised
  sound and generative music, first- and
  third-person cameras, and solo/guest
  multiplayer with no account needed —
  the README list condensed, nothing
  promised that it does not already claim.
- No Jade files touched (index.html shell,
  plus the usual version anchors).

## 0.0.0.409 — quality overhaul CCXLIV: ld-app-subcategory truth

- Probe-confirmed on 408 (probe409): the
  VideoGame JSON-LD declares
  `applicationCategory: "Game"` and
  `genre: "Sandbox"`, but no
  `applicationSubCategory` shipped, so a
  structured-data reader filing the app
  by the SoftwareApplication category
  fields found the broad category only
  and had to cross to the game-specific
  genre field for the kind.
- `applicationSubCategory: "Sandbox"`
  ships in the JSON-LD now, matching
  `genre` exactly.
- No Jade files touched (index.html shell,
  plus the usual version anchors).

## 0.0.0.408 — quality overhaul CCXLIII: ld-install-url truth

- Probe-confirmed on 405 (probe406): the
  manifest makes the game an installable
  standalone web app (`display:
  standalone`, scope/start_url `./`,
  icons, screenshots, Play shortcut) and
  the VideoGame JSON-LD declares
  `url`/`@id`/`mainEntityOfPage` and the
  offer URL as the plain live URL, but no
  `installUrl` shipped, so a
  structured-data reader asking where the
  app is installed from found nothing even
  though installing happens at that URL.
- `installUrl` ships in the JSON-LD now,
  the plain live URL matching
  `@id`/`url`/canonical exactly.
- No Jade files touched (index.html shell,
  plus the usual version anchors).

## 0.0.0.407 — quality overhaul CCXLII: meta-keywords truth

- Probe-confirmed on 405 (probe406): no
  `keywords` meta shipped at all, and
  0.0.0.406 put the truthful topic list in
  the JSON-LD only, so surfaces reading
  the standard head keywords field
  (bookmark, reader and catalogue tools
  that never parse structured data) still
  found no topic terms.
- The same list ships as the `keywords`
  meta now — voxel, browser game, sandbox,
  multiplayer, guest — matching the
  JSON-LD keywords exactly.
- No Jade files touched (index.html shell,
  plus the usual version anchors).

## 0.0.0.406 — quality overhaul CCXLI: ld-keywords truth

- Probe-confirmed on 405 (probe406): the
  VideoGame JSON-LD declares genre
  `Sandbox` and a description calling it a
  browser voxel world playable solo or as
  a guest, but no `keywords` member
  shipped, so a structured-data reader
  asking for the game's topic terms found
  nothing beyond prose.
- `keywords` ships in the JSON-LD now:
  voxel, browser game, sandbox,
  multiplayer, guest — every term taken
  from the description, genre and
  playMode already declared beside it.
- No Jade files touched (index.html shell,
  plus the usual version anchors).

## 0.0.0.405 — quality overhaul CCXL: related-apps truth

- Probe-confirmed on 402 (probe403): the
  manifest declares
  `prefer_related_applications: false` (393:
  the web app is the installable app, no
  native related app exists) but no
  `related_applications` member at all, so
  install UI could not tell "none exist"
  from "not declared" while reading the
  prefer flag beside it.
- `related_applications: []` ships in the
  manifest now; prefer stays false.
- No Jade files touched (index.html shell +
  manifest.webmanifest, plus the usual
  version anchors).

## 0.0.0.404 — quality overhaul CCXXXIX: ld-main-entity truth

- Probe-confirmed on 402 (probe403): the
  VideoGame JSON-LD declares `@id` and `url`
  as the plain live URL and the canonical
  link agrees, but no `mainEntityOfPage`
  shipped, so a reader asking which page
  this game is the main entity of found
  nothing even though the page declares
  itself canonical for exactly that URL.
- `mainEntityOfPage` ships in the JSON-LD
  now, the plain live URL matching
  `@id`/`url`/canonical exactly.
- No Jade files touched (index.html shell,
  plus the usual version anchors).

## 0.0.0.403 — quality overhaul CCXXXVIII: not-found-theme truth

- Probe-confirmed on 402 (probe403):
  index.html splits `theme-color` by colour
  scheme (338: light sky `#79b5e8`, dark
  `#12263a`) and 404.html matches it on
  author, app names, capable metas, tile,
  manifest, every icon and format-detection
  (385-402), but its theme-color stayed a
  single unmediated `#12263a`, so a
  light-scheme browser tinted its chrome
  sky around the game and dark navy around
  the game's own 404.
- The same light/dark theme-color split
  ships on 404.html now, matching index.html
  exactly. Still no version number in
  404.html.
- No Jade files touched (404.html, plus
  the usual version anchors).

## 0.0.0.402 — quality overhaul CCXXXVII: not-found-format truth

- Probe-confirmed on 399 (probe400 audit):
  index.html declares `format-detection`
  off (319) and 404.html matches it on
  author, app names, capable metas, tile,
  manifest and every icon (385-397), but
  no format-detection shipped on the 404,
  so iOS Safari could still auto-link
  telephone/date/address/email-looking
  text on a mistyped URL.
- The same format-detection meta ships on
  404.html now, matching index.html
  exactly. Still no version number in
  404.html.
- No Jade files touched (404.html, plus
  the usual version anchors).

## 0.0.0.401 — quality overhaul CCXXXVI: ld-creator truth

- Probe-confirmed on 399 (probe400 audit):
  the VideoGame JSON-LD declares `author`
  as Azure + Gold Persons and `publisher`
  as the LeFunStuff org (354/372), but no
  `creator`, so a structured-data reader
  asking who created the game through the
  CreativeWork `creator` field found
  nothing even though the answer ships in
  `author`.
- `creator` ships now, matching `author`
  exactly (Azure + Gold Persons).
- No Jade files touched (index.html shell,
  plus the usual version anchors).

## 0.0.0.400 — quality overhaul CCXXXV: display-override truth

- Probe-confirmed on 399 (probe400 audit):
  the manifest declares `display: standalone`
  (327) but no `display_override`, so a
  browser without standalone support fell
  straight to its own default (usually a
  full browser tab) instead of the next-best
  minimal-ui chrome.
- `display_override: ["standalone",
  "minimal-ui"]` ships now; `display` stays
  `standalone` as the fallback for browsers
  without display_override support.
- No Jade files touched (index.html shell
  + manifest.webmanifest, plus the usual
  version anchors).

## 0.0.0.399 — quality overhaul CCXXXIV: ld-id truth

- Probe-confirmed on 396 (probe397 audit):
  the VideoGame JSON-LD (354-390) declares
  `url` (canonical-matching), `sameAs`,
  publisher and offers, but no `@id`, so
  the structured node itself was anonymous
  and a graph reader merging mentions of
  the game had no stable identifier to
  join on.
- `@id` ships now as the plain live URL,
  matching `url` and the canonical exactly.
- No Jade files touched (index.html shell,
  plus the usual version anchors).

## 0.0.0.398 — quality overhaul CCXXXIII: shortcut-icon truth

- Probe-confirmed on 396 (probe397 audit):
  the manifest Play shortcut (387/396)
  declares only the 192x192 icon, while the
  manifest itself ships a 512x512 `any`
  icon (327), so shortcut surfaces rendering
  larger than 192px had to upscale the small
  icon even though the crisp file is already
  on the site.
- The 512 icon ships on the shortcut now
  too; small surfaces keep picking the 192.
- No Jade files touched (index.html shell
  + manifest.webmanifest, plus the usual
  version anchors).

## 0.0.0.397 — quality overhaul CCXXXII: not-found-author truth

- Probe-confirmed on 396 (probe397 audit):
  index.html declares author "Azure & Gold"
  (358) and the 404 page's own description
  credits them, but 404.html declared no
  author meta, so reader modes and
  citation/bookmark tools landing on a
  mistyped URL found no creator at all.
- The author meta ships on 404.html now,
  matching index.html exactly; still no
  version number on that page.
- No Jade files touched (404.html shell,
  plus the usual version anchors).

## 0.0.0.396 — quality overhaul CCXXXI: shortcut-description truth

- Probe-confirmed on 393 (probe394 audit):
  the manifest Play shortcut (387) carries
  name, short_name, url and icons but no
  `description`, so shortcut surfaces that
  show a longer explanation — and assistive
  tech reading the shortcut — had only
  "Play Voxemere" while the manifest itself
  declares a full description including
  guest play.
- A truthful shortcut description ships in
  the manifest now ("Play Voxemere solo or
  as a guest — no account needed.");
  unsupported browsers ignore the field.
- No Jade files touched (index.html shell
  + manifest.webmanifest, plus the usual
  version anchors).

## 0.0.0.395 — quality overhaul CCXXX: not-found-tile truth

- Probe-confirmed on 393 (probe394 audit):
  index.html declares the msapplication
  tile trio (346: `TileColor #12263a`,
  `TileImage icon-192.png`, `config none`)
  and 404.html ships the app names, capable
  metas, manifest and every icon
  (385-394), but no tile metas, so pinning
  a mistyped URL to a Windows start screen
  or taskbar got a default-coloured tile
  with no declared image while the game
  page pins branded.
- The trio ships on the 404 now, TileImage
  absolute like its other icons so any
  serving depth works. Still no version
  number in 404.html.
- No Jade files touched (404.html shell
  only, plus the usual version anchors).

## 0.0.0.394 — quality overhaul CCXXIX: not-found-svg truth

- Probe-confirmed on 393 (probe394 audit):
  index.html's primary favicon is the SVG
  grass block, `type="image/svg+xml"`
  `sizes="any"` (332/340), but 404.html's
  icon links were PNG, apple-touch, ICO
  and mask-icon only (385/389), so a
  browser that prefers SVG favicons fell
  back to the 192 PNG on a mistyped URL
  while the game page got the crisp
  scalable icon.
- The same data-URI SVG ships on the 404
  now, first among its icon links like
  index; a data URI, so any serving depth
  works. Still no version number in
  404.html.
- No Jade files touched (404.html shell
  only, plus the usual version anchors).

## 0.0.0.393 — quality overhaul CCXXVIII: prefer-related truth

- Probe-confirmed on 390 (probe391 audit):
  the manifest declares `display:
  standalone`, shortcuts and
  `launch_handler` (327-387) but no
  `prefer_related_applications`, so whether
  install UI may prefer a native related
  app over this web app was left to browser
  defaulting even though no related app
  exists or is declared.
- `prefer_related_applications: false`
  ships in the manifest now: the web app
  is the installable app.
- No Jade files touched (index.html shell
  + manifest.webmanifest, plus the usual
  version anchors).

## 0.0.0.392 — quality overhaul CCXXVII: not-found-capable truth

- Probe-confirmed on 390 (probe391 audit):
  index.html declares
  `mobile-web-app-capable`,
  `apple-mobile-web-app-capable` and the
  apple status-bar style, and 404.html
  ships the app names, icons and manifest
  (385-391), but none of the capable
  metas, so a home-screen save from a
  mistyped URL still opened in browser
  chrome with a default status bar on iOS
  instead of the standalone presentation
  the game declares.
- All three metas ship on the 404 now,
  matching index.html exactly. Still no
  version number in 404.html.
- No Jade files touched (404.html shell
  only, plus the usual version anchors).

## 0.0.0.391 — quality overhaul CCXXVI: not-found-manifest truth

- Probe-confirmed on 390 (probe391 audit:
  guest joined, zero page errors/console/
  bad responses, no duplicate ids or broken
  aria references): index.html declares
  `rel="manifest"` (327) and 404.html ships
  the app names and icons (385/388/389),
  but no manifest link, so installing or
  Add to Home Screen from a mistyped URL
  had no manifest to read and the shortcut
  pointed at the mistyped URL itself,
  reopening the 404.
- The absolute manifest link ships on the
  404 now; its `start_url`/`scope` `./`
  resolve against the manifest URL — the
  plain live URL — from any serving depth.
  Still no version number in 404.html.
- No Jade files touched (404.html shell
  only, plus the usual version anchors).

## 0.0.0.390 — quality overhaul CCXXV: ld-offer-url truth

- Probe-confirmed on 387 (probe388 audit):
  the VideoGame JSON-LD `offers` block
  declares price "0", GBP and InStock
  (354) but no `url`, so a structured-data
  reader following the offer had no
  declared route to where the free game
  is actually obtained, even though the
  block's own `url` and the canonical
  declare the plain live URL.
- The offer `url` ships now, matching the
  canonical exactly.
- No Jade files touched (index.html shell
  only, plus the usual version anchors).

## 0.0.0.389 — quality overhaul CCXXIV: not-found-ico truth

- Probe-confirmed on 387 (probe388 audit):
  index.html declares the `favicon.ico`
  fallback (352) and 404.html ships the
  PNG, apple-touch and mask icons (385),
  but the 404 declared no ICO link, so a
  client reading only the not-found page's
  icon links (bookmark managers, feed
  readers, older browsers) got no ICO
  route from it even though favicon.ico
  ships in the root.
- The ICO link ships on the 404 now,
  absolute like its other icons so any
  serving depth works, sizes matching the
  real 16/32/48 entries. Still no version
  number in 404.html.
- No Jade files touched (404.html only,
  plus the usual version anchors).

## 0.0.0.388 — quality overhaul CCXXIII: not-found-appname truth

- Probe-confirmed on 387 (probe388 audit):
  index.html declares
  `apple-mobile-web-app-title` and
  `application-name` "Voxemere" (320/345)
  and 404.html ships the same icons (385),
  but the 404 declared neither name, so
  Add to Home Screen from a mistyped URL
  named the shortcut from the page title
  "Voxemere — page not found", truncated,
  instead of Voxemere.
- Both names ship on the 404 now, matching
  index.html exactly. Still no version
  number in 404.html.
- No Jade files touched (404.html only,
  plus the usual version anchors).

## 0.0.0.387 — quality overhaul CCXXII: manifest-shortcuts truth

- Probe-confirmed on 384 (probe385 audit):
  the manifest declares name, icons,
  screenshots and launch_handler
  (327-366) but no `shortcuts`, so
  long-pressing the installed app offered
  no quick action at all.
- One Play shortcut ships now: url `./`,
  inside the declared scope (331), with
  the 192 icon. Unsupported browsers
  ignore the field.
- No Jade files touched
  (manifest.webmanifest only, plus the
  usual version anchors).

## 0.0.0.386 — quality overhaul CCXXI: readme-image truth

- Probe-confirmed on 384 (probe385 audit):
  the README carried no image at all — only
  two links, the live URL and supabase.com —
  so the repo landing page was a wall of
  text with no sight of the game, even
  though og.png (1200x630, alt text declared
  since 334) already ships in the repo root.
- The README shows og.png under the title
  now, relative path so GitHub and a local
  checkout both resolve it, with the same
  alt text as og:image.
- No Jade files touched (README only, plus
  the usual version anchors).

## 0.0.0.385 — quality overhaul CCXX: not-found-icons truth

- Probe-confirmed on 384 (probe385 audit):
  404.html declared only the PNG favicon,
  while index.html also ships the
  apple-touch-icon (335) and mask-icon
  (350). iOS ignores `rel=icon` for the
  home screen and Safari pinned tabs read
  `mask-icon`, so saving or pinning from a
  mistyped URL got a page screenshot or a
  generic monogram instead of the grass
  block every other surface shows.
- Both icons ship on the 404 now, absolute
  and data URIs so any serving depth works.
  Still no version number in 404.html.
- No Jade files touched (404.html only,
  plus the usual version anchors).

## 0.0.0.384 — quality overhaul CCXIX: not-found title truth

- Probe-confirmed on 383 (probe382 audit):
  404.html's title sat at byte 1107, after
  the viewport/robots/referrer/theme/
  description/icon metas — the same
  late-title defect 378 fixed on index.html,
  where the title lives in the first
  kilobyte right after charset. A mistyped
  URL's tab showed the raw URL until most
  of the head had streamed in.
- The 404 title now sits right after
  charset, like the game's. Still no
  version number in 404.html, so bumps
  never need to touch it.
- No Jade files touched (404.html only,
  plus the usual version anchors).

## 0.0.0.383 — quality overhaul CCXVIII: chat-shortcut truth

- Probe-confirmed on 382 (probe382 audit):
  the chat toggle carried
  `aria-keyshortcuts="t"` only, but Enter
  and `/` open chat too — Enter focusing
  the chat input (381) and Slash opening it
  with `/` already typed (382) — so
  assistive tech was told one of the three
  chat keys while every other HUD shortcut
  (H, V, F, E, 1-9) is declared.
- The chat toggle now declares
  `aria-keyshortcuts="t Enter /"`, matching
  the keys that actually open chat.
- No Jade files touched (index.html shell
  only, plus the usual version anchors).

## 0.0.0.382 — quality overhaul CCXVII: remaining-keys truth

- Probe-confirmed on 381 (probe382, guest
  joined, zero page errors): README's
  Controls list, fixed for Enter/H/Esc in
  381, still omitted three keys the help
  panel declares — hold **R** to place/block
  with an offhand shield, **Ctrl+Q** to drop
  a whole stack, and **/** opening chat ready
  for a command. Slash was confirmed
  behaviourally: chat opened with focus in
  the chat input and `/` already typed.
- The Controls list now declares right-click
  / hold R, `/` command and Ctrl+Q stack,
  matching the help. No code change.
- No Jade files touched (README.md only,
  plus the usual version anchors).

## 0.0.0.381 — quality overhaul CCXVI: controls-list truth

- Probe-confirmed on 380 (probe381, guest
  joined, zero page errors): README's
  Controls list said **T** chat and stopped
  there, but Enter opens chat (focus lands
  in the chat input), H opens help and Esc
  closes both. The HUD hint and help panel
  declare Enter/T chat, `,` `.` turn and
  H help, and help declares pinch zoom on
  touch — the README omitted Enter, H, Esc,
  the turn/pitch keys and pinch entirely,
  so a reader following it never learned
  the primary chat key or how to close a
  menu.
- The Controls list now declares Enter/T
  chat, `,` `.` turn, `;` `'` pitch, H help
  and Esc pause/close on desktop, and pinch
  zoom on mobile, matching the hint and
  help. No code change.
- No Jade files touched (README.md only,
  plus the usual version anchors).

## 0.0.0.380 — quality overhaul CCXV: camera-key truth

- Probe-confirmed on 379 (probe380c, guest
  joined, zero page errors): README's
  "What's in the game" said the cameras are
  "press **V** / **C**", but holding C set
  `zoomHeld` and left the camera untouched,
  while V cycled third person to third
  person front. The HUD hint, start
  controls, help and README's own Controls
  list all say V camera / hold C zoom — the
  feature list contradicted the game and
  itself, so a reader following it pressed
  C expecting a camera change and zoomed.
- The feature list now says press V (or the
  CAMERA button), hold C to zoom, matching
  every other surface. No code change.
- No Jade files touched (README.md only,
  plus the usual version anchors).

## 0.0.0.379 — quality overhaul CCXIV: anvil-capital truth

- Probe-confirmed on 378: every static text
  field carries `autocapitalize="off"` (301
  username/email/chat/search, 317 password),
  and guard324 gave the dynamically built
  anvil rename field autocomplete, autocorrect,
  spellcheck, enterkeyhint and dir — but not
  autocapitalize, so a phone keyboard still
  capitalised the first letter of an invented
  item name.
- One line in guard324; the other five guards
  verified intact by the same probe.
- No Jade files touched (index.html shell
  guard only, plus the usual version anchors).

## 0.0.0.378 — quality overhaul CCXIII: title-order truth

- Probe-confirmed on 377: the `<title>` sat
  at byte 22,287 of index.html, after 16,560
  bytes of head comments and the JSON-LD
  block, immediately before the style — so
  on a streamed phone connection the tab and
  bookmark title arrived ~22KB into the
  HTML, the same late-discovery shape as the
  preload hints moved in 343.
- The title now sits immediately after the
  charset meta (inside the first kilobyte),
  same text, still exactly one title; the
  version bump anchor is unchanged.
- No Jade files touched (index.html shell
  only, plus the usual version anchors).

## 0.0.0.377 — quality overhaul CCXII: play truth

- Probe-confirmed on 376 (probe377b, CDN
  stubbed locally so only the file origin
  varied): README's Play section said "open
  `index.html` locally", but `file://` hangs
  on the loading screen — the game module
  dynamically imports `./js/world.js`, which
  Chrome blocks from a null origin (CORS),
  pageerror "Failed to fetch dynamically
  imported module", loading still visible
  after 8s. The README also carried no live
  URL at all, so the repo landing page had
  no clickable route into the game.
- The Play section now links the plain live
  URL and gives the local route that works:
  serve the folder over HTTP
  (`python3 -m http.server`, then
  `http://localhost:8000/`), with the
  `file://` hang explained.
- No Jade files touched (README.md only, plus
  the usual version anchors).

## 0.0.0.376 — quality overhaul CCXI: readme truth

- Probe-confirmed on 375 (probe376): README's
  top section read "What's new in 0.0.0.375"
  over the 148 ocean/world-gen text — matching
  this report's 148 entry and sitting directly
  above "Previously in 0.0.0.147" — because the
  bump helper replaced every current-version
  string in README, so the frozen heading
  advanced each batch while 375 itself was a
  JSON-LD field. Heading restored to 148 and
  the bump helper now rewrites only the
  anchored Version line, so historical version
  mentions cannot drift again.
- The roadmap's "Mobs, weather" box was still
  unchecked while the same README describes
  squid, cave hostiles and rain. Ticked.
- No Jade files touched (README.md only, plus
  the usual version anchors).

## 0.0.0.375 — quality overhaul CCX: ld-requirements truth

- Probe-confirmed on 372 (probe373): the
  `VideoGame` JSON-LD declares platform,
  genre, playMode, players, free access and
  publisher (354–372) but no
  `browserRequirements`, so a
  structured-data reader had no declared
  statement of what the game needs to run,
  even though the noscript path and the
  canvas fallback (370) both say it in
  prose. Declared now — "Requires
  JavaScript and WebGL", matching them.
- No Jade files touched (index.html shell only).

## 0.0.0.374 — quality overhaul CCIX: not-found truth

- Probe-confirmed on 372 (probe373): no
  `404.html` in the tree (fetch 404), so a
  mistyped or stale path under `/Voxemere/`
  got GitHub's default 404 page — unbranded,
  with no route back into the game but the
  back button — while every other surface
  (icons, share card, install UI) is
  declared. GitHub Pages serves a repo-root
  `404.html` for unknown paths, so one ships
  now: self-contained inline CSS/SVG (works
  at any serving depth), `noindex`,
  `no-referrer`, dark theme matching the
  manifest, and its one link is the plain
  live URL — absolute because a 404 can be
  served at any depth, where a relative link
  would point nowhere. No version number on
  it, so future bumps never touch it. The
  tree is 21 blobs from here.
- No Jade files touched (new 404.html shell
  page + version sites in index.html only).

## 0.0.0.373 — quality overhaul CCVIII: form-method truth

- Probe-confirmed on 372 (probe373): both
  forms report `method=get`, the default —
  the JS-built auth form (307) with named
  username/email/password fields, and the
  chat form in plain markup. The submit
  handlers call `preventDefault`, but the
  declared method was still GET, so any
  native submit path (e.g. `form.submit()`,
  which bypasses the submit event entirely)
  would put the named password in the URL
  query — history and logs included — and
  reload the game out from under chat. Both
  forms declare `method="post"` now; the JS
  handlers stay in charge exactly as before.
- No Jade files touched (index.html shell only).

## 0.0.0.372 — quality overhaul CCVII: ld-publisher truth

- Probe-confirmed on 369 (probe370): the
  `VideoGame` JSON-LD declares Azure and
  Gold as author Persons and the public
  repo as `sameAs`, but no `publisher`, so
  a structured-data reader had no declared
  publishing organisation even though the
  game ships from the LeFunStuff org.
  Declared now (`github.com/LeFunStuff`,
  the already-public org).
- No Jade files touched (index.html shell only).

## 0.0.0.371 — quality overhaul CCVI: robots-preview truth

- Probe-confirmed on 369 (probe370): the
  canonical, hreflang alternates and a
  1200x630 `og:image` all invite discovery,
  but no robots meta shipped, so search
  previews were capped at the default
  standard image thumbnail even though a
  large preview image already exists.
  `max-image-preview:large` declared now
  (`index, follow` merely states the
  default the canonical already implies).
- No Jade files touched (index.html shell only).

## 0.0.0.370 — quality overhaul CCV: canvas-fallback truth

- Probe-confirmed on 369 (probe370): both
  labelled canvases (`#game` and
  `#cat-preview-canvas`) shipped empty
  fallback content, so a browser without
  canvas support got a blank hole where the
  world and the avatar preview belong, while
  the noscript path already explains itself.
  Fallback text ships inside both now;
  canvas-capable browsers never render it.
  The decorative held-map canvas stays
  aria-hidden with no fallback, as before.
- No Jade files touched (index.html shell only).

## 0.0.0.369 — quality overhaul CCIV: ld-source truth

- Probe-confirmed on 366 (probe367): the
  `VideoGame` JSON-LD `url` and the canonical
  link declare the plain live URL, but no
  `sameAs` shipped, so a structured-data
  reader had no declared link from the game
  to its public source repository. Declared
  now (`github.com/LeFunStuff/Voxemere`, the
  already-public repo; no setup instructions
  or secrets on the homepage).
- No Jade files touched (index.html shell only).

## 0.0.0.368 — quality overhaul CCIII: ld-version truth

- Probe-confirmed on 366 (probe367): title,
  menu, footer and `version.json` all declare
  the live version, but the `VideoGame`
  JSON-LD carried no `softwareVersion`, so a
  structured-data reader could not tell which
  build the page describes. Declared now,
  matching `version.json` exactly; the bump
  helper in `loop349/patch331.py` rewrites it
  with every other version site so it cannot
  silently go stale on later batches.
- No Jade files touched (index.html shell only).

## 0.0.0.367 — quality overhaul CCII: ld-screenshot truth

- Probe-confirmed on 366 (probe367): manifest
  `screenshots` ship narrow + wide (357/366)
  and the `VideoGame` JSON-LD `image` is
  `og.png`, but no `screenshot` field shipped,
  so a structured-data reader asking for game
  screenshots found none while install UI had
  two. Both declared now (narrow phone menu
  first, then the wide preview), matching the
  manifest files exactly.
- No Jade files touched (index.html shell only).

## 0.0.0.366 — quality overhaul CCI: narrow-screenshot truth

- Probe-confirmed on 365 (probe366): manifest
  `screenshots` held only the wide 1200×630
  `og.png` (357), so richer install UI on a
  portrait phone — the device this game is
  played on — had no narrow-form-factor preview
  to show and fell back to the plain prompt.
  A real 540×960 portrait menu screenshot
  (`screenshot-narrow.png`, captured headless
  from the actual menu, account panel closed)
  ships now, declared `form_factor: narrow`
  with a label; the wide entry is unchanged.
- No Jade files touched (index.html shell +
  manifest.webmanifest + screenshot-narrow.png).

## 0.0.0.365 — quality overhaul CC: platform truth

- Probe-confirmed on 362 (probe363): the
  `VideoGame` JSON-LD declares `operatingSystem`
  `Web browser` (the `SoftwareApplication`
  field) but no `gamePlatform` shipped, the
  `VideoGame`-specific field, so a reader asking
  which platform the game runs on through the
  game schema found nothing. Declared
  `Web browser` now, matching exactly.
- No Jade files touched (index.html shell only).

## 0.0.0.364 — quality overhaul CXCIX: genre truth

- Probe-confirmed on 362 (probe363): the
  `VideoGame` JSON-LD declares
  `applicationCategory` `Game` plus `playMode`
  and player count (360/363), but no `genre`
  shipped, so a structured-data reader filtering
  games by kind had nothing to file this voxel
  sandbox under. Declared `Sandbox` now.
- No Jade files touched (index.html shell only).

## 0.0.0.363 — quality overhaul CXCVIII: player-count truth

- Probe-confirmed on 362 (probe363): the
  `VideoGame` JSON-LD `playMode` declares
  `SinglePlayer` + `MultiPlayer` (360) but no
  `numberOfPlayers` shipped, so a structured-data
  reader knew multiplayer exists yet not that the
  world is built for exactly one to two players,
  the core shape of the game. Declared as a
  `QuantitativeValue` of 1–2 now.
- No Jade files touched (index.html shell only).

## 0.0.0.362 — quality overhaul CXCVII: free-access truth

- Probe-confirmed on 359: the `VideoGame` JSON-LD
  (354) offers price `0` and the description says
  "no account needed", but `isAccessibleForFree`
  was absent, so a structured-data reader
  filtering for free content had no declared flag
  and only a zero-price offer to infer it from.
  Declared `true` now.
- No Jade files touched (index.html shell only).

## 0.0.0.361 — quality overhaul CXCVI: direction truth

- Probe-confirmed on 359: the manifest declares
  `dir` `ltr` (337) and the page declares
  `lang="en-GB"` (344), but the `html` element
  carried no `dir` attribute, so document
  direction was left to browser defaulting while
  install UI was told `ltr` explicitly. Declared
  on the `html` element now, matching the
  manifest.
- No Jade files touched (index.html shell only).

## 0.0.0.360 — quality overhaul CXCV: play-mode truth

- Probe-confirmed on 359: the description (meta,
  manifest and JSON-LD alike) says "Play solo or
  as a guest, no account needed" and the world is
  two-player, but the `VideoGame` JSON-LD (354)
  declared `playMode` `MultiPlayer` only, so a
  search engine reading the structured data was
  told there is no solo play at all. `SinglePlayer`
  and `MultiPlayer` are both declared now.
- No Jade files touched (index.html shell only).

## 0.0.0.359 — quality overhaul CXCIV: alternate truth

- Probe-confirmed on 355: html `lang`, manifest
  `lang` and `og:locale` all declare en-GB/en_GB
  (342/344) and the canonical link declares the
  plain live URL, but no `hreflang` alternate
  shipped, so a crawler had no declared language
  alternate for the canonical. Self-referencing
  `en-GB` and `x-default` alternates ship now,
  both the canonical URL exactly.
- No Jade files touched (index.html shell only).

## 0.0.0.358 — quality overhaul CXCIII: credit truth

- Probe-confirmed on 355: the description meta
  and the `VideoGame` JSON-LD (354) both credit
  Azure & Gold, but no `author` meta shipped,
  so surfaces reading the standard author field
  (reader modes, citation/bookmark tools) found
  no creator at all. Declared now, matching the
  existing credit.
- No Jade files touched (index.html shell only).

## 0.0.0.357 — quality overhaul CXCII: screenshot truth

- Probe-confirmed on 355: the manifest declares
  name/icons/display/scope/`launch_handler`
  (327–353) but no `screenshots`, so richer
  install UI had no preview image to show even
  though `og.png` already ships at exactly
  1200×630 with alt text (325). Declared as the
  wide manifest screenshot now, label reusing
  the `og:image:alt` text.
- No Jade files touched (index.html shell +
  manifest.webmanifest).

## 0.0.0.356 — quality overhaul CXCI: og-url truth

- Probe-confirmed on 355: `og:image`,
  `og:image:secure_url`, type, width, height and
  alt all ship (325/341/351), but the structured
  `og:image:url` property was null, so a crawler
  reading the structured form had the secure
  variant and every sub-field yet not the plain
  url sub-field. Declared now, matching
  `og:image` exactly.
- No Jade files touched (index.html shell only).

## 0.0.0.355 — quality overhaul CXC: comment truth

- Probe-confirmed on 351: the head carried 26
  literal backslash-n sequences — batches
  339–342 double-escaped their comment newlines
  — so four shipped comments rendered as run-on
  lines full of escape noise and meta tags sat
  glued to their comments. Normalised to real
  newlines in the head only; body scripts keep
  their legitimate string escapes untouched.
- No Jade files touched (index.html shell only).

## 0.0.0.354 — quality overhaul CLXXXIX: structured-data truth

- Probe-confirmed on 351: Open Graph + Twitter
  card are complete (308–351) but no JSON-LD
  shipped, so search engines had no
  machine-readable statement that this is a free
  browser game (name, plain live URL, en-GB,
  authors, price 0) and had to infer it from the
  share metas alone. A truthful `VideoGame`
  JSON-LD block ships now, reusing the declared
  description and `og.png`.
- No Jade files touched (index.html shell only).

## 0.0.0.353 — quality overhaul CLXXXVIII: monochrome truth

- Probe-confirmed on 351: the manifest icons
  were `any` 192/512 + `maskable` 512 only, with
  no `purpose=monochrome` entry, so Android
  themed icons had no silhouette to tint and
  fell back to the full-colour icon in a generic
  shape while every other icon surface (favicon,
  touch icon, tile, mask-icon 350) ships. The
  same grass-block silhouette as the Safari mask
  ships as `icon-monochrome.svg` now.
- No Jade files touched (index.html shell +
  manifest.webmanifest + icon-monochrome.svg).

## 0.0.0.352 — quality overhaul CLXXXVII: favicon-ico truth

- Probe-confirmed on 351: `fetch("favicon.ico")`
  was 404. SVG/PNG favicons (332/340),
  apple-touch-icon (335), the Windows tile (346)
  and mask-icon (350) all ship, but clients that
  request the conventional `favicon.ico` path
  (bookmark managers, feed readers, older
  browsers ignoring `rel=icon`) got a 404 and a
  generic globe. A real 16/32/48 ICO rendered
  from the same original grass block ships now,
  declared last so SVG/PNG keep priority.
- No Jade files touched (index.html shell +
  favicon.ico).

## 0.0.0.351 — quality overhaul CLXXXVI: og-secure truth

- Probe-confirmed on 348: `og:image` is the
  https `og.png` with type, width, height and
  alt declared (325/341), but no
  `og:image:secure_url`, so a crawler requiring
  the secure variant for an https page had to
  fall back to (or skip) the plain `og:image`
  while every other image field is declared
  directly. Declared now, matching `og:image`
  exactly.
- No Jade files touched (index.html shell only).

## 0.0.0.350 — quality overhaul CLXXXV: mask-icon truth

- Probe-confirmed on 348: SVG/PNG favicons
  (332/340), the apple-touch-icon (335) and the
  Windows tile (346) all ship, but no
  `mask-icon`, so a Safari pinned tab fell back
  to a generic monogram instead of the grass
  block every other surface shows. A monochrome
  SVG mask of the same block ships now, tinted
  the favicon's grass green.
- No Jade files touched (index.html shell only).

## 0.0.0.349 — quality overhaul CLXXXIV: launch truth

- Probe-confirmed on 348: the manifest declares
  standalone display (327) but no
  `launch_handler`, so relaunching the installed
  app opened a second window/instance of the
  game instead of focusing the running one —
  two live sessions of a two-player world from
  one device. `navigate-existing` reuses the
  open window now; browsers without support
  ignore it.
- No Jade files touched (index.html shell +
  manifest.webmanifest).

## 0.0.0.348 — quality overhaul CLXXXIII: card-url truth

- Probe-confirmed on 345: `og:url` and the
  canonical link declare the plain live URL and
  the Twitter card declares its type, title,
  description, image and image alt directly
  (325/334/336), but no `twitter:url`, so the
  card destination alone depended on Open Graph
  fallback. Declared now, matching `og:url` and
  the canonical exactly.
- No Jade files touched (index.html shell only).

## 0.0.0.347 — quality overhaul CLXXXII: referrer truth

- Probe-confirmed on 345: no `referrer` meta, and
  the probe request log showed a `Referer` header
  on both cross-origin CDN downloads (three.js
  module + supabase-js). Nothing the game loads
  needs one — the CDN files are public and
  Supabase authenticates by key and `Origin`, not
  `Referer` — so `no-referrer` is declared before
  the viewport, governing every later request, and
  the page URL stops being sent to third parties.
- No Jade files touched (index.html shell only).

## 0.0.0.346 — quality overhaul CLXXXI: tile truth

- Probe-confirmed on 345: `application-name` ships
  (345) and `icon-192.png` plus the dark `#12263a`
  theme exist, but no `msapplication-TileColor` /
  `TileImage` metas, so a Windows/Edge pinned tile
  fell back to a generic image on a default
  background — and with no `msapplication-config`
  the pinner also went looking for a
  `browserconfig.xml` this site does not ship (at
  the domain root, outside `/Voxemere/`). The tile
  is declared from the existing icon and manifest
  theme/background now, config lookup off.
- No Jade files touched (index.html shell only).

## 0.0.0.345 — quality overhaul CLXXX: app-name truth

- Probe-confirmed on 342: the manifest
  `name`/`short_name` and `apple-mobile-web-app-title`
  are "Voxemere", but no `application-name` meta
  shipped, so browsers/OS surfaces that read it fell
  back to the full `<title>`, version suffix and all
  ("Voxemere 0.0.0.342"). Declared now, matching the
  manifest.
- No Jade files touched (index.html shell only).

## 0.0.0.344 — quality overhaul CLXXIX: lang truth

- Probe-confirmed on 342: `og:locale` is `en_GB`
  (342) and the copy uses British spelling, but
  `<html lang>` and the manifest `lang` both stayed
  generic `en`, so screen readers and install UI
  could pick a US voice/locale for British text.
  Both declare `en-GB` now.
- No Jade files touched (index.html shell +
  manifest.webmanifest).

## 0.0.0.343 — quality overhaul CLXXVIII: hint-order truth

- Probe-confirmed on 342: the CDN preload/modulepreload
  hints (318) sat at byte 128,491, after the
  118,659-byte inline `<style>`, so the parser only
  discovered them at the very end of `<head>` while
  the preconnects sit at byte 5,067. On a streamed
  phone connection the critical three.js/supabase-js
  downloads started ~123KB of HTML late. The hints
  live beside the preconnects now, before the style.
- No Jade files touched (index.html shell only).

## 0.0.0.342 — quality overhaul CLXXVII: locale truth

- Probe-confirmed on 338: full Open Graph set but
  no `og:locale`, so crawlers assumed the `en_US`
  default while the page is `lang="en"` with
  British spelling throughout. `en_GB` declared now.
- No Jade files touched (index.html shell only).

## 0.0.0.341 — quality overhaul CLXXVI: og-type truth

- Probe-confirmed on 338: `og:image` declared
  width/height/alt (325) but no `og:image:type`,
  so a crawler had to fetch and sniff `og.png`
  to learn it is a PNG. Declared `image/png` now.
- No Jade files touched (index.html shell only).

## 0.0.0.340 — quality overhaul CLXXV: icon-sizes truth

- Probe-confirmed on 338: the SVG favicon (typed
  in 332) declared no `sizes` while the PNG
  fallback declared `192x192`, so icon selection
  had no signal the SVG scales to any size.
  `sizes="any"` now, the scalable value.
- No Jade files touched (index.html shell only).

## 0.0.0.339 — quality overhaul CLXXIV: manifest-theme truth

- Probe-confirmed on 338: page `theme-color` split
  by colour scheme (338) and `color-scheme` is
  `dark`, manifest `background_color` is `#12263a`,
  but manifest `theme_color` stayed `#79b5e8` sky,
  so installed splash/status chrome was bright sky
  around a dark background. It matches the dark
  background now.
- No Jade files touched (index.html shell +
  manifest.webmanifest).

## 0.0.0.338 — quality overhaul CLXXIII: theme-media truth

- Probe-confirmed on 337: a single unmediated
  `theme-color` `#79b5e8` applied in every colour
  scheme, while `color-scheme` is `dark` and the
  manifest background is `#12263a`, so browser
  chrome around the dark UI stayed bright sky
  blue. Split by `prefers-color-scheme` now:
  light keeps the sky, dark matches the manifest
  background.
- No Jade files touched (index.html shell only).

## 0.0.0.337 — quality overhaul CLXXII: manifest-lang truth

- Probe-confirmed on 336: the manifest declared
  name/description/icons/display but no `lang`,
  `dir` or `categories`, while the page itself is
  `lang="en"`, so install UI had no declared
  language, text direction or category for the
  app. All three ship now (`en` / `ltr` /
  `games`+`entertainment`).
- No Jade files touched (index.html shell +
  manifest.webmanifest).

## 0.0.0.336 — quality overhaul CLXXI: card-text truth

- Probe-confirmed on 335: `twitter:card`,
  `twitter:image` and `twitter:image:alt` ship
  (325/334) but there was no `twitter:title` or
  `twitter:description`, so the X card text
  depended on Open Graph fallback while its image
  is declared directly. The text is declared now
  too, reusing the existing `og:` values.
- No Jade files touched (index.html shell only).

## 0.0.0.335 — quality overhaul CLXX: touch-icon truth

- Probe-confirmed on 334: the `apple-touch-icon`
  was still a 1,402-char inline base64 data URI
  from 320, even though `icon-192.png` ships for
  the manifest (327) and as the favicon fallback
  (332), so every HTML download carried an
  uncacheable duplicate of a file already on the
  site. It points at the file now, like the other
  icon links.
- No Jade files touched (index.html shell only).

## 0.0.0.334 — quality overhaul CLXIX: share-alt truth

- Probe-confirmed on 333: `og:image` and
  `og:image:alt` ship (325) and the Twitter card
  is the large one, but there was no
  `twitter:image` and no `twitter:image:alt`, so
  X had no declared card image of its own and no
  alt text for a screen reader, even though the
  alt already exists for Open Graph.
  `og:site_name` was missing too. All three ship
  now, reusing the existing image and alt.
- No Jade files touched (index.html shell only).

## 0.0.0.333 — quality overhaul CLXVIII: decoding truth

- Probe-confirmed on 332: 26 images in the menu DOM
  (the 25 skin-catalogue thumbnails plus the
  avatar), zero with a `decoding` hint, so the
  browser may decode them synchronously on the
  main thread when the catalogue first paints,
  competing with the menu panorama for the frame.
  Images decode `async` now, future thumbnails
  included (same observer shape as 321).
- No Jade files touched (index.html shell only).

## 0.0.0.332 — quality overhaul CLXVII: icon truth

- Probe-confirmed on 331: the only `rel=icon` was an
  untyped SVG data URI — no `type`, no `sizes`, no
  PNG fallback — so a browser that does not take
  SVG favicons showed the generic globe, even
  though `icon-192.png` already ships for the
  manifest (327). The SVG icon is typed now and
  the PNG is declared as the fallback icon.
- No Jade files touched (index.html shell only).

## 0.0.0.331 — quality overhaul CLXVI: scope truth

- Probe-confirmed on 330 served at `/`: the manifest
  `id`/`scope`/`start_url` were the absolute path
  `/Voxemere/`, so anywhere else the game is hosted
  (a renamed fork, a custom-domain root, a local
  server) the install scope and start URL pointed
  outside the page entirely. They are relative
  `./` now — still `/Voxemere/` on the live site,
  and wherever it is actually served elsewhere.
- No Jade files touched (index.html shell +
  manifest.webmanifest).

## 0.0.0.330 — quality overhaul CLXV: autofill truth

- Static probe-confirmed on 329: zero autofill rules
  anywhere, yet 307 made the auth fields a real form
  password managers fill, and they sit dark
  (`#101010`, white text). Chrome and Safari paint
  autofilled fields their own pale wash with
  browser-chosen text, so a filled username/email/
  password flashes light inside the dark account
  panel and can land white text on it. Autofill
  keeps the panel's colours now (inset shadow over
  Chrome's wash, text-fill and caret pinned white,
  Firefox's standard `:autofill` too); typed fields
  are untouched.
- No Jade files touched (index.html shell only).

## 0.0.0.329 — quality overhaul CLXIV: storage truth

- Probe-confirmed on 328: guest saves are local-only
  by design (116: never Supabase), yet
  `navigator.storage.persist()` was never requested
  anywhere, so the browser treated save/settings/
  skin data as best-effort and could evict it under
  storage pressure with no warning. It is asked
  once now, on the first Play/guest/log-in tap — a
  real gesture, never on load — and any refusal is
  swallowed silently.
- No Jade files touched (index.html shell only).

## 0.0.0.328 — quality overhaul CLXIII: print truth

- Probe-confirmed on 327: zero print rules in any
  stylesheet, so Ctrl+P / Share>Print dumped the
  whole fixed-position game (canvas, HUD, menu,
  account panel) across pages of mostly-black ink.
  Printing shows a plain note with the title and
  address instead; the screen game is untouched
  (verified both ways).
- No Jade files touched (index.html shell only).

## 0.0.0.327 — quality overhaul CLXII: manifest truth

- Probe-confirmed on 326: the web-app-capable metas
  and apple-touch-icon shipped (320), but there was
  no web app manifest at all, so Android Chrome had
  no name/icon/display mode to install with and Add
  to Home Screen fell back to a plain shortcut.
  `manifest.webmanifest` ships now (standalone,
  theme/background matching the page, original
  full-bleed grass-block icons at 192/512, maskable
  included; no copied assets).
- No Jade files touched (index.html shell +
  manifest + icons).

## 0.0.0.326 — quality overhaul CLXI: contrast truth

- Probe-confirmed on 325 with `prefers-contrast:more`
  emulated: every HUD surface computed exactly as
  default (hint `rgba(0,0,0,.55)` with a .35-alpha
  border, online panel `.5` at .35 element opacity,
  title `.38`), so a player who asked their OS for
  more contrast got none of it here. HUD surfaces go
  opaque black with solid white borders and full
  opacity under that preference; the default
  translucent look is untouched (verified both ways).
- No Jade files touched (index.html shell only).

## 0.0.0.325 — quality overhaul CLX: preview truth

- Probe-confirmed on 324: Open Graph
  title/description/url shipped in 308, but there
  was no `og:image` and the Twitter card was the
  small summary, so a shared link previewed as bare
  text. A 1200×630 original preview image (`og.png`
  at the site root, no copied assets) ships now,
  declared with its size and alt text, and the card
  is `summary_large_image`.
- No Jade files touched (index.html shell + og.png).

## 0.0.0.324 — quality overhaul CLIX: anvil truth

- Probe-confirmed on 323: every static text field
  carries its keyboard guards, but the anvil rename
  field is built on first use from a bare template
  with none of them — on a phone autocorrect
  rewrites invented item names, spellcheck
  underlines them, the keyboard offers no Done key
  for the Enter that renames, and an RTL name
  renders left-to-right. It is guarded the moment
  its panel is built now (autocomplete/autocorrect/
  spellcheck off, `enterkeyhint="done"`, `dir="auto"`).
- No Jade files touched (index.html shell only).

## 0.0.0.323 — quality overhaul CLVIII: transparency truth

- Probe-confirmed on 322 with
  `prefers-reduced-transparency` emulated: the hint
  and online panel still computed translucent
  (`rgba(0,0,0,.55)`/`.5`) with backdrop blur, like
  every other HUD surface, so a player who asked
  their OS for less transparency got none of it
  here. HUD surfaces go opaque with no backdrop
  blur under that preference; the default
  translucent look is untouched.
- No Jade files touched (index.html shell only).

## 0.0.0.322 — quality overhaul CLVII: callout truth

- Probe-confirmed on 321: computed
  `-webkit-touch-callout` was the default everywhere
  except the readable text 306 deliberately freed,
  so on iOS a long press — hold-to-mine on the
  canvas, a held joystick or jump button, a skin
  thumbnail — raises the system callout (copy /
  save-image / share sheet) over the game and steals
  the gesture. The game surface refuses the callout
  now; chat, help and the other readable text keep
  theirs.
- No Jade files touched (index.html shell only).

## 0.0.0.321 — quality overhaul CLVI: drag truth

- Probe-confirmed on 320: every image in the game
  (the 25 skin-catalogue thumbnails included) was
  draggable with `-webkit-user-drag:auto`, so a
  desktop mouse drag across a skin card started a
  native image drag ghost instead of the game's own
  gesture, stealing the click/scroll. Images refuse
  native drag now — CSS `-webkit-user-drag:none`,
  plus `draggable=false` set on existing and future
  thumbnails for Firefox.
- No Jade files touched (index.html shell only).

## 0.0.0.320 — quality overhaul CLV: home-screen truth

- Probe-confirmed on 319: the web-app-capable and
  apple title metas were set, but there was no
  `apple-touch-icon`, so Add to Home Screen on iOS
  used a screenshot of the page as the icon (and
  Android shortcuts fell back the same way). A 192px
  grass-block PNG icon ships inline now, matching
  the favicon palette.
- No Jade files touched (index.html shell only).

## 0.0.0.319 — quality overhaul CLIV: detection truth

- Probe-confirmed on 318: no `format-detection` meta,
  so iOS Safari auto-links anything that looks like a
  phone number, date, address or email in chat, help
  and the account panel — blue underlined numbers
  mid-message, and a tap meant for the game opens the
  dialler or mail app instead. Detection is off now
  (telephone/date/address/email); text the game shows
  stays text.
- No Jade files touched (index.html shell only).

## 0.0.0.318 — quality overhaul CLIII: preload truth

- Probe-confirmed on 317: no preload or modulepreload
  links at all, so three.js — the module the whole
  world waits on — was only discovered when the parser
  reached the module script in the body, after the
  blocking supabase-js classic script had downloaded
  and run (316 preconnected the origins; the files
  themselves still started late). Both critical CDN
  files start downloading in the head now
  (modulepreload in CORS mode to match the module
  fetch, plain preload to match the classic script),
  so they arrive alongside the body instead of after
  it, with no double download.
- No Jade files touched (index.html shell only).

## 0.0.0.317 — quality overhaul CLII: password truth

- Probe-confirmed on 316: the password field had no
  show/hide toggle and no autocapitalize/spellcheck
  guard, so on a phone the password is typed
  completely blind — one fat-fingered character and
  login just fails, with no way to check what was
  typed. A 44px Show/Hide toggle sits in the field
  now (`aria-pressed`, value and focus kept), the
  field refuses autocapitalise/autocorrect/
  spellcheck, and the password re-hides the moment
  Log in / Create account / panel-close is tapped.
- No Jade files touched (index.html shell only).

## 0.0.0.316 — quality overhaul CLI: handshake truth

- Probe-confirmed on 315: the only links in `head`
  were the icon and canonical, yet the game cannot
  start until three.js (module, CORS) and
  supabase-js (classic script) arrive from
  cdn.jsdelivr.net, and multiplayer then talks to
  the Supabase origin — each paying a serial
  DNS+TCP+TLS handshake only after the parser
  reached it, on the phone connection this game is
  played over. Both origins are preconnected now
  (jsdelivr in both credential modes, matching the
  module and classic loads), so the handshakes run
  alongside the HTML instead of after it.
- No Jade files touched (index.html shell only).

## 0.0.0.315 — quality overhaul CL: inflation truth

- Probe-confirmed on 314: computed `text-size-adjust`
  was `auto`, so iOS Safari inflates text when the
  phone rotates to landscape — the exact orientation
  this game is played in, with panels fitted to a
  390px-tall viewport. Inflated labels overflow
  their rows and shove the account/settings layout
  around (310 fixed the focus-zoom cousin of this).
  Adjustment is pinned to 100%: text renders at its
  authored size in both orientations; pinch zoom
  the player asks for still works.
- No Jade files touched (index.html shell only).

## 0.0.0.314 — quality overhaul CXLIX: wake truth

- Probe-confirmed on 313: the Wake Lock API is
  available (`navigator.wakeLock` present) but the
  game never requests it, so on a phone the screen
  dims and locks on the OS idle timer while the
  player reads chat/help, watches the world, or
  stands still — and the lock takes the multiplayer
  session with it. A screen wake lock is held while
  in the world and visible, released in the menu and
  when hidden, and re-acquired on return. Browsers
  without the API (or refusing it) just carry on.
- No Jade files touched (index.html shell only).

## 0.0.0.313 — quality overhaul CXLVIII: colour target truth

- 309's 44px sweep missed the one live colour well:
  probe-confirmed on 312 (844x390 touch), the locator
  colour input measured 42x28px — the smallest target
  in Settings, on a control a player taps repeatedly
  while picking a colour (the old avatar colour row
  is retired/hidden). It is a 44px+ target now, sized
  to clear 44 after the settings panel's slight
  scale.
- No Jade files touched (index.html shell only).

## 0.0.0.312 — quality overhaul CXLVII: placeholder truth

- Probe-confirmed on 311: every placeholder (auth,
  chat, inventory search) computed to the
  browser-default `#757575` — 4.13:1 on the auth
  fields' `#101010` and 3.45:1 on the search field's
  `#222`, under the 4.5:1 text floor, with Firefox
  fading it further by default. Placeholders are a
  readable `#b0b0b0` at full opacity now (7.3:1 or
  better on every field), still visibly dimmer than
  typed text.
- No Jade files touched (index.html shell only).

## 0.0.0.311 — quality overhaul CXLVI: native truth

- Probe-confirmed on 310: computed `color-scheme` was
  `normal` and `accent-color` `auto` everywhere, so
  the browser's own widgets — checkboxes, sliders,
  the texture-pack and accessory select dropdowns,
  scrollbars, the search clear button — rendered in
  light-mode chrome inside a dark game. The page
  declares itself dark now (meta + `:root`), with the
  grass green as the native accent.
- No Jade files touched (index.html shell only).

## 0.0.0.310 — quality overhaul CXLV: zoom truth

- Probe-confirmed on 309 (844x390 touch): every
  text-entry field sat under 16px — auth fields 14px,
  chat 13-15px, inventory search 14px, texture-pack
  select 13.5px, accessory select 11px in short
  landscape — so iOS Safari auto-zooms the whole page
  on focus and shoves the game layout sideways
  mid-login or mid-chat. Text fields and selects are
  16px now; pinch zoom the player asks for still
  works (295).
- No Jade files touched (index.html shell only).

## 0.0.0.309 — quality overhaul CXLIV: target truth

- Probe-confirmed on 308 (844x390 touch): the claimed
  44px touch targets were not — close buttons 37-38px,
  online collapse 24px, fullscreen and in-game
  settings 34px, hotbar overflow 28px, Settings rows
  37-41px, guest/settings menu buttons 40px,
  checkboxes 13px, sliders 16px tall. Icon buttons keep
  their look but gain a 44px+ hit area, menu/settings
  rows are 44px tall, and checkboxes and sliders are
  finger-sized.
- No Jade files touched (index.html shell only).

## 0.0.0.308 — quality overhaul CXLIII: share truth

- Probe-confirmed on 307: no favicon, no Open Graph or
  Twitter card tags, no canonical URL, no web-app
  capable meta and no `<noscript>` — a shared link
  previewed blank, the tab had no icon, Add to Home
  Screen got no app name, and with JavaScript off the
  loading screen hung forever saying nothing. The tab
  now has an inline grass-block icon, link previews
  carry title/description/URL, home-screen installs
  name themselves Voxemere, and JS-off gets an honest
  full-screen message. Game visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.307 — quality overhaul CXLII: credential truth

- Probe-confirmed on 306: username/email/password sat
  in no `<form>` at all, carried no `name` attributes,
  and the password field claimed
  `autocomplete="current-password"` even for Create
  account — password managers could neither reliably
  fill the fields nor offer to save a new account.
  The fields and both auth buttons now live in a real
  layout-transparent form (`noValidate`, so the custom
  validation from 303 stays in charge), fields are
  named, the buttons submit, and the password field
  says `new-password` for signup and
  `current-password` for login. Enter still logs in;
  visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.306 — quality overhaul CXLI: copy truth

- Probe-confirmed on 305: the chat log, help card,
  auth/pack/catalogue status lines and player list all
  computed `user-select:none` (inherited from the game
  body), and the blanket context-menu block killed
  right-click there too — a chat message, an error
  worth reporting or a help line could not be selected
  or copied at all. Readable text is selectable with a
  text cursor, a visible selection colour and its
  context menu back; the canvas, HUD buttons and
  inventory right-click (split stack) are unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.305 — quality overhaul CXL: composition truth

- Probe-confirmed on 304: a form submit arriving while
  IME composition was active (the Safari-style
  composing Enter) sent the half-composed chat message
  and closed chat, and nothing guarded composing
  Enter/Tab/arrows from chat autocomplete, history
  recall or anvil rename, or composing Esc from the
  close stack. Composing keys now stop at the shell
  (without `preventDefault`, so the IME still gets
  them), a submit during composition — or in the same
  breath after it ends — does not send, and Esc
  cancels composition instead of closing the layer
  under it. Ordinary Enter still sends.
- No Jade files touched (index.html shell only).

## 0.0.0.304 — quality overhaul CXXXIX: search truth

- Probe-confirmed on 303: typing an inventory search
  query dimmed non-matches and showed "No matches
  for …" in the hint line, but that line is no live
  region and the search field named no description,
  so assistive tech heard nothing change; and Esc in
  the search field closed the whole inventory with
  the query still set on reopen, instead of clearing
  the query first. Match counts are now mirrored into
  a polite status region the search field describes
  itself by, and Esc clears a non-empty query (a
  second Esc closes as before).
- No Jade files touched (index.html shell only).

## 0.0.0.303 — quality overhaul CXXXVIII: validation truth

- Probe-confirmed on 302: empty/bad email, short
  password and short username each set the auth status
  text and focused the field, but no field was
  `required`, none carried `aria-invalid`, and
  `checkValidity()` called empty fields valid — AT
  heard a message with no field marked wrong, and
  nothing showed which field had failed once focus
  moved on. The three fields are required with their
  real minimums (username 3, password 6), the status
  message marks its field `aria-invalid`
  (`aria-describedby` already points at the status),
  typing in the field clears the mark, and the
  offending field gets a red outline.
- No Jade files touched (index.html shell only).

## 0.0.0.302 — quality overhaul CXXXVII: scroll truth

- Probe-confirmed on 301: the open chat log was a flex
  column with `justify-content:flex-end` inside
  `overflow-y:auto`, so once history passed one screen
  the older messages overflowed the top,
  `scrollHeight` equalled `clientHeight`, and no
  scroll — touch, wheel or PageUp — could ever reach
  them; the log had no tab stop either. The help card
  (4930px in a 368px box) and the account panel also
  scrolled without being focusable or labelled, and
  Tab from Help's only button lost focus to the body.
  Short history is bottom-anchored by an auto top
  margin now (it collapses when history overflows, so
  the whole log scrolls), opening chat and new
  messages while near the bottom scroll to the latest,
  and chat/help/account are labelled scroll regions
  with tab stops.
- No Jade files touched (index.html shell only).

## 0.0.0.301 — quality overhaul CXXXVI: shortcut and input truth

- Probe-confirmed on 300: H/T/V/F/E all worked in game
  (help, chat, camera, swap hands, inventory) yet no
  control carried `aria-keyshortcuts`, and the
  username/email/password/chat/search fields had no
  `enterkeyhint`, `autocapitalize` or `spellcheck`, so
  a phone keyboard offered a generic return key and
  could autocorrect a username or a `/command`.
  Controls now name their key (hotbar slots 1–9 follow
  re-renders, sprint Control, crouch Shift, jump
  Space), fields name their return-key action
  (next/next/go/send/search), and name/chat text is
  `dir="auto"` for RTL names and messages. Visuals
  unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.300 — quality overhaul CXXXV: hotbar toolbar keyboard truth

- Probe-confirmed on 299: the hotbar claimed
  `role="toolbar"` (277) but every slot was
  `tabindex="-1"` — no toolbar tab stop at all — and
  ArrowRight/End on a focused slot, or ArrowLeft on
  Open inventory, did nothing. The selected slot is
  the roving tab stop now (following 1–9/tap/wheel
  selection), Left/Right/Up/Down/Home/End move focus
  through the slots and Open inventory with wrap, and
  Enter/Space still selects. The inventory hotbar and
  armour labels sat on role-less divs and were ignored;
  they are labelled groups now. Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.299 — quality overhaul CXXXIV: heading truth

- Probe-confirmed on 298: the only `h1` was the HUD
  title, invisible in the menu and in landscape game;
  the visible menu title was an `h2`, and Account,
  skin catalogue, Help and the seven station dialogs
  were `h3`, skipping a level under a heading nobody
  can see (pause and death were already `h2`). The menu
  title is the one `h1` now, the HUD title is styled
  text, and sections/dialogs/stations are `h2`.
  Selectors followed the tags and station heading size
  is pinned to the old `h3` size; visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.298 — quality overhaul CXXXIII: reference truth

- Probe-confirmed on 297 across menu, Settings,
  catalogue, Help, game, chat and inventory: Pause and
  Players carried `aria-controls="vox-panel"` in every
  state except the one where that panel exists (297 set
  it unconditionally), and the chat input still claimed
  `aria-expanded="true"` with an
  `aria-activedescendant` after Esc or the close button
  hid chat and its suggestions. Controls now name the
  panel only while it exists, and a hidden suggestion
  list reports collapsed with no active descendant.
  Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.297 — quality overhaul CXXXII: pause dialog focus truth

- Probe-confirmed on 296: Jade's pause/player-list
  panel (labelled in 289) still opened with no
  `aria-modal`, focus stayed on the body, and Tab
  walked thirteen HUD stops behind it before reaching
  its close button. The panel is modal now — focus
  moves to its close button on open, the HUD behind
  it is inert, closing returns focus to the
  Pause/Players button, and those buttons report
  `aria-expanded` and `aria-controls`. Jade's panel
  annotated in the shell, not edited; visuals
  unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.296 — quality overhaul CXXXI: forced-colours truth

- Probe-confirmed on 295 with `forced-colors: active`:
  the selected hotbar slot and the selected tab
  computed identical to their unselected neighbours —
  selection was colour/shadow only and forced colours
  strips both, so a high-contrast player could not
  see what was chosen. Selected tabs, the selected
  hotbar slot and pressed toggles/cards now draw a
  `Highlight` outline under forced colours, and
  keyboard focus uses `Highlight` there too. Normal
  visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.295 — quality overhaul CXXX: document truth

- Probe-confirmed on 294: the viewport forbade zoom
  (`maximum-scale=1, user-scalable=no`), the page had
  no meta description or theme colour, no `main`
  landmark existed anywhere, and the loading logo and
  HUD title both claimed `h1` while loading. Zoom is
  allowed again, description/theme-color are set, the
  menu card is the labelled `main`, and the loading
  logo is decorative text under the one true `h1`.
  Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.294 — quality overhaul CXXIX: tab keyboard truth

- Probe-confirmed on 293: the inventory, creative
  category and skin catalogue strips claimed `role=tab`
  (263) but ArrowRight/End on a focused tab did
  nothing, every tab stayed in the tab order, no tab
  named the panel it controls and no `tabpanel`
  existed. All three strips now rove (only the
  selected tab is tabbable), Left/Right/Up/Down and
  Home/End move and activate with wrap, tabs carry
  `aria-controls`, and the inventory/crafting/skin
  grids are tabpanels labelled by the selected tab.
  Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.293 — quality overhaul CXXVIII: canvas and loading truth

- Probe-confirmed on 292: the game canvas, movement
  joystick and crosshair carried no label and no AT
  hiding, the loading stage changed silently while its
  percentage duplicated the progressbar, and the skin
  preview canvas could only be drag-rotated — never
  reached by keyboard and never naming the skin it
  showed. The world canvas and joystick are labelled
  images, vignettes/crosshair/loading percentage and
  rotating tip are AT-hidden, the loading status is a
  polite live region the progressbar is described by,
  the controls hint is a labelled note, and the preview
  is focusable, names its skin, and Left/Right choose
  the previous/next skin card. Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.292 — quality overhaul CXXVII: menu control truth

- Probe-confirmed on 291: the avatar button announced
  mashed "AvatarCrimson›", no dialog button named the
  panel it controls, Account › carried no expanded
  state, the music/sound/FOV sliders spoke a bare number
  with the readout only inside their changing labels,
  colour inputs never named their colour, the accessory
  select's label mashed in every option, and the
  password rule lived only in its placeholder. The
  avatar button now names the current skin, Settings/
  catalogue/Help/chat/account buttons carry
  `aria-controls` (Account › also `aria-expanded`),
  sliders speak "50%" / "72 degrees", colours name
  their hex, auth fields describe themselves and point
  at the auth status, the password enforces its
  6-character minimum, and pack controls point at the
  pack status. Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.291 — quality overhaul CXXVI: dialog focus truth

- Probe-confirmed on 290: opening Settings, the skin
  catalogue or Help by keyboard left focus on the body
  (the inert background blurred the opener) and Esc
  dropped it again instead of returning to the button
  that opened the dialog; Enter on the Help button also
  opened chat behind Help; the inventory claimed
  `role=dialog` with no `aria-modal`, no focus on touch,
  and HUD buttons still tabbable behind it. Opening a
  dialog now moves focus to its close button (inventory
  keeps its desktop search focus, touch gets the close
  button), closing returns focus to the opener when
  focus was inside or lost, Enter/Space on HUD dialog
  buttons no longer also opens chat or jumps, and the
  inventory carries `aria-modal` and inerts the HUD.
  Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.290 — quality overhaul CXXV: modal background truth

- Probe-confirmed on 289: Settings, the skin catalogue
  and Help claimed `role=dialog` but nothing behind them
  was inert — Tab walked out of Settings into Play,
  Play as guest, the account form and the skin presets,
  and joining by keyboard that way left `settings-open`
  stuck on in game, its panel offscreen yet still in
  the tab order and the in-game settings button hidden
  by the same class. Background surfaces are inert
  while Settings/catalogue/Help is open (chat stays
  reachable over Settings, per 212), the dialogs carry
  `aria-modal`, the texture-pack status moved into the
  settings panel so its announcements survive the inert
  menu, and Play/Guest clears every modal surface
  before joining. Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.289 — quality overhaul CXXIV: pause panel truth

- Probe-confirmed on 288: Jade's pause/player-list panel
  was a bare div (no dialog role or label), its ✕ was
  unnamed, the sensitivity/volume sliders' visible labels
  were not associated with the inputs, camera choice and
  fullscreen state were shown by colour/text only, the
  ⏸/👥 HUD buttons were emoji-only names with no sign
  they open dialogs, and preset avatar cards showed
  selection by colour alone. All annotated in the shell
  poll: dialog labelled by its heading, named close,
  labelled sliders speaking their readouts (1.0×, 80%),
  camera/fullscreen pressed state synced from the true
  settings, named dialog buttons, preset pressed state
  with swatches hidden from AT. Enter/Space on panel
  controls activates them, not chat/jump. Jade's panel
  annotated, not edited. Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.288 — quality overhaul CXXIII: banner announcement truth

- Probe-confirmed on 287: four banners appeared silently
  — the other-tab warning (also click-only: no role, not
  focusable, no keyboard dismiss), the glitch/error
  banner, the offline pill and the drag-drop overlay.
  The tab and error banners are alerts now, the offline
  pill and drop overlay are polite statuses, the tab
  banner is focusable with Enter/Space/Esc to dismiss,
  and Enter/Space on focused tab/error banner controls
  activates them instead of opening chat or jumping
  (the 274/287 guard, wider net). The update banner is
  deliberately not a live region — its countdown text
  changes every second. Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.287 — quality overhaul CXXII: death screen and kill-feed truth

- Probe-confirmed on 286: the death overlay was a bare
  div — no dialog role or label, focus stayed on the page
  body so keyboard/AT users were never taken to Respawn
  (itself an implicit submit button) — and the kill feed
  was a bare div, so kills, whispers, emotes and
  world-sync notices appeared silently. The overlay is an
  alert dialog now, labelled by "You died!" and described
  by the cause/score line, Respawn is a real button and
  takes focus once when the screen appears (never
  re-stealing it; Enter/Space on it respawns instead of
  opening chat/jumping, the 274 hijack one screen over),
  and the feed is a polite log. The
  overlay and feed are Jade's, annotated in the shell
  poll, not edited. Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.286 — quality overhaul CXXI: dial, map and locator truth

- Probe-confirmed on 285: the compass/clock/recovery dial,
  the held map and the player locator bar were all
  `aria-hidden` despite carrying real information — spawn
  or last-death distance, time-of-day phase, map size and
  centre, partner dots with name/distance in a title only.
  All three are labelled images now, updated only when the
  spoken value changes: the dial names its target, distance
  and relative direction (ahead/right/behind/left, 8-wind)
  or the clock phase in words; the map names its size,
  centre and off-map state; the locator names each partner
  with distance and direction. Visual faces, labels and
  dots are hidden from AT so nothing is read twice.
  Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.285 — quality overhaul CXX: overlay announcement truth

- Probe-confirmed on 284: three overlays appeared
  silently — active-effect chips were a bare div whose
  emoji icon was read aloud before the effect name,
  the /title overlay faded in and out with no live
  region, and the sidebar scoreboard was an unlabelled
  div. Effects are a polite status now (labelled
  "Active effects", icons hidden from AT, so starting
  or losing an effect is announced by name); the title
  overlay is a polite status, so /title text is spoken
  when it appears; the scoreboard is a labelled region
  naming its objective (not live — scores change too
  often to announce). Visuals unchanged.
- No Jade files touched (index.html shell only; title
  and scoreboard are Jade's, annotated not edited).

## 0.0.0.284 — quality overhaul CXIX: station option truth

- Probe-confirmed on 283 (trading panel): station
  option buttons had no explicit labels — assistive
  tech heard mashed emoji/float-span text, and why an
  option was disabled was shown by colour/opacity and
  a lock emoji only, the crafting defect (279) one
  panel over. All six stations now carry clean spoken
  labels naming the action, cost and have-count, with
  the disabled reason in words: enchanting (lapis
  and/or levels short), anvil (no material, levels
  short, or the 40+ refusal), grindstone (clean label;
  its options are never disabled), brewing (missing
  ingredient or blaze-powder fuel), cartography (paper
  / empty map short) and trading (locked until a
  villager level, out of stock, or short on the goods).
  Titles, visuals and click behaviour unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.283 — quality overhaul CXVIII: vitals meter truth

- Probe-confirmed on 282: hearts, hunger and armour
  were bare emoji rows (ten red hearts, ten drumsticks,
  shield icons with a title only) — no role, label or
  value, so assistive tech read out emoji names or
  nothing, unlike XP (268) and air (281). The shell's
  existing 120ms health poll now annotates all three
  as meters from the true VoxGame values: health of
  20 plus absorption when present, hunger of 20, and
  armour points with the damage-reduction percentage
  (or "No armour"). Attributes update only when the
  spoken value changes, so the poll does not churn AT.
  Visuals unchanged.
- No Jade files touched (index.html shell only; the
  rows themselves are Jade's, annotated not edited).

## 0.0.0.282 — quality overhaul CXVII: inventory keyboard truth

- Probe-confirmed on 281: all 41 inventory slots
  (pack, hotbar row, armour, offhand) were click-only
  divs — aria-labels on role-less, unfocusable
  elements, so keyboard and assistive tech could not
  pick up, place, half-pick or quick-move anything;
  focus() was a no-op and Enter did nothing. The
  creative palette and destroy-held slots were the
  same. Slots are buttons now: Tab reaches them,
  Enter/Space is left-click (Shift+Enter quick-moves),
  Menu key / Shift+F10 is right-click (pick half /
  place one), and focus is restored to the same slot
  after the re-render each action triggers instead of
  falling to the page body. The tooltip follows
  keyboard focus and is hidden from AT (it duplicates
  the slot label); the hint names the keyboard route.
  Pointer/tap behaviour unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.281 — quality overhaul CXVI: HUD meter truth

- Probe-confirmed on 280: the selected-item name
  flashed in a bare div (never announced, unlike the
  action bar), mining progress was a bare fill bar
  with no value, and air was emoji bubbles in a bare
  div. The item name is a polite status now, the
  crack bar is a progressbar reporting in 5% steps
  (reset on stop, no per-frame AT spam), and air is
  a meter reporting bubbles and seconds left,
  resetting to full at the surface. Damage/fire
  overlays are decorative and hidden from AT.
  Visuals unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.280 — quality overhaul CXV: fullscreen state truth

- Probe-confirmed on 279: neither fullscreen button
  reflected state — no aria-pressed on either, the
  HUD button only ever said "Toggle fullscreen", the
  menu button never said "Exit", and leaving via Esc
  or browser UI changed nothing either button
  announced. Both buttons now sync pressed state and
  Enter/Exit naming from the live fullscreen element
  on toggle, fullscreenchange and init; the failure
  label also restores from live state instead of a
  captured label that could overwrite a successful
  retry. Toggle behaviour unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.279 — quality overhaul CXIV: crafting truth

- Probe-confirmed on 278: craft buttons announced
  mashed badge/name/needs text ("4planks ×4log
  16/1"), missing materials were colour-only, every
  bulk button was just "×10" with its recipe in the
  title alone, and smelt rows had no title with
  their disabled reasons (no input, no fuel, no
  furnace nearby) shown by colour only. Craft, bulk
  and smelt buttons now carry explicit labels naming
  the output, needs with have/need counts, and the
  missing-materials / furnace state. Titles and
  click behaviour unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.278 — quality overhaul CXIII: touch toggle truth

- Probe-confirmed on 277: the touch buttons were
  pointerdown-only, so assistive-tech click activation
  did nothing on real `<button>`s and Enter on Crouch
  opened chat instead of crouching; sprint/crouch
  toggles showed state by colour alone (no
  aria-pressed); flying relabelled Jump/Crouch to
  Up/Down visually while aria-label still said
  Jump/Crouch; and the Camera button never named the
  current mode. Click/keyboard activation works now
  (deduped against the pointer tap), pressed state
  syncs on every path including the setCrouch hook,
  flying labels match, and Camera announces
  first/third/third-front. Tap/hold unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.277 — quality overhaul CXII: hotbar and offhand truth

- Probe-confirmed on 276: the offhand slot claimed
  role="button" but was not focusable and only listened
  to pointer events, so the control it advertised could
  not be activated by keyboard or assistive tech; the
  hotbar's labels sat on role-less divs (ignored), its
  container had a label with no role, slots ignored AT
  click activation, and the ··· inventory button was
  title-only. The hotbar is a labelled toolbar of
  buttons now (out of the tab order — 1–9 remains the
  keyboard route, like a toolbar's items), slots and
  offhand accept click/keyboard activation, the offhand
  is focusable with Enter/Space swapping hands, and
  ··· is named. Pointer tap/hold behaviour unchanged
  (AT click is deduped against the tap that swapped).
- No Jade files touched (index.html shell only).

## 0.0.0.276 — quality overhaul CXI: player list truth

- Probe-confirmed on 275: the player list's
  aria-expanded sat on the bare panel div, where
  assistive tech ignores it — the actual toggle button
  carried no expanded state or controls reference, the
  panel was an unlabelled region, and "Online (n)"
  changed silently when a partner joined or left.
  Expanded state lives on the button now (synced by the
  same path every toggle goes through: panel tap, ✕,
  restored choice), the panel is a labelled region, the
  list is named, and the count is a polite live region.
- No Jade files touched (index.html shell only).

## 0.0.0.275 — quality overhaul CX: chat log and suggestions truth

- Probe-confirmed on 274: incoming chat landed in a bare
  div (no log role/live region, so messages were never
  announced), and command autocomplete was bare divs —
  the highlighted suggestion was colour alone, and the
  chat input said nothing about the popup it controls.
  The log is a polite `role="log"` now; suggestions are
  a labelled listbox of options with aria-selected, and
  the input carries aria-autocomplete/controls/expanded
  plus aria-activedescendant, synced on every render,
  submit and death path.
- No Jade files touched (index.html shell only).

## 0.0.0.274 — quality overhaul CIX: update banner truth

- Probe-confirmed on 273: the update banner was a
  `<button>` containing a `<span role="button">` snooze
  control — nested interactive elements (invalid, and
  assistive tech sees one muddled control), and the
  snooze ✕ was not focusable or keyboard-operable at
  all, so keyboard users could only reload or wait out
  the countdown. The banner is a plain container with
  two real sibling buttons now (reload + dismiss);
  tap-anywhere, ✕ snooze and the countdown text are
  unchanged. Enter/Space on either banner button also
  activates it instead of opening chat/jumping — the
  in-game key handler was hijacking both.
- No Jade files touched (index.html shell only).

## 0.0.0.273 — quality overhaul CVIII: input and status truth

- Probe-confirmed on 272: inventory search and the chat
  box were placeholder-only (the placeholder vanishes as
  you type and is not a label), the auth and texture-pack
  status lines changed silently (no live region, so
  "logged in" / pack errors were never announced), and
  the three hidden file inputs were unlabelled stops in
  the tab order — Tab landed on an invisible 1px control.
  Search/chat carry real labels now, both status lines
  are polite live regions, and the file inputs are named
  and out of the tab order (their buttons remain the
  visible route in; programmatic open is unaffected).
- No Jade files touched (index.html shell only).

## 0.0.0.272 — quality overhaul CVII: HUD toggle truth

- Probe-confirmed on 271: the chat toggle and help
  button announced the same whether chat/help was open
  or closed — no aria-expanded on either, and help gave
  no sign it opens a dialog, unlike Settings (270) and
  the skin catalogue (269). Both now carry their state,
  synced from the classes every path flips (toggle,
  Enter/T, send, ✕, Esc, H key, backdrop tap).
- No Jade files touched (index.html shell only).

## 0.0.0.271 — quality overhaul CVI: station dialog truth

- Probe-confirmed on 270: all seven station overlays
  (chest/barrel/ender, enchanting, anvil, grindstone,
  brewing, cartography, trading) opened as bare divs —
  no role, no label — unlike inventory, catalogue, help
  and now Settings. Each is a labelled dialog now; chest
  and trading label by their live titles, so a barrel,
  ender chest or named profession announces as itself,
  not as a generic chest/trade.
- No Jade files touched (index.html shell only).

## 0.0.0.270 — quality overhaul CV: settings state truth

- Probe-confirmed on 269: neither Settings button (menu
  or in-game gear) gave any sign it opens a dialog or
  whether Settings was open, and the settings panel
  itself was a bare div with a CSS ::before title, unlike
  inventory/catalogue/help (role=dialog). Both buttons now
  carry aria-haspopup/aria-expanded, synced from the body
  class every open/close path flips (menu button, gear,
  Back, ✕, Esc), and the panel is a labelled dialog
  (display:none while closed, so never announced early).
- No Jade files touched (index.html shell only).

## 0.0.0.269 — quality overhaul CIV: catalogue state truth

- Probe-confirmed on 265: the Avatar button gave no sign
  it opens a dialog or whether the skin catalogue was
  open (no aria-haspopup/aria-expanded), and the Custom
  skin card was the one card without aria-pressed, so a
  chosen custom skin announced like an unchosen one. The
  button now advertises the dialog and its expanded state
  follows open and every close path (Done, ✕, Esc all
  route through Done), and the Custom card carries
  pressed state like the 25 preset cards.
- No Jade files touched (index.html shell only).

## 0.0.0.268 — quality overhaul CIII: XP meter truth

- Probe-confirmed on 265: the XP bar was a bare div —
  fill width plus a lone level number, no meter
  semantics, so assistive tech heard "1" with no idea it
  was experience or how far the next level was. The bar
  is a real progressbar now, reporting "Level N, X of Y
  XP to next level" on every render (gain, spend and
  restore all land in renderXP); the number stays
  visual-only.
- No Jade files touched (index.html shell only).

## 0.0.0.267 — quality overhaul CII: chest slot labels

- Probe-confirmed on 265: chest slots were title-only
  buttons — no aria label at all, empty or full, on the
  storage grid or the pack grid under it, unlike the
  inventory (266). Both grids now announce the store
  (Chest/Barrel/Ender chest), slot, item and count, with
  empty slots saying so. Label and title are
  attribute-escaped, so an anvil name containing a quote
  no longer breaks the slot markup.
- No Jade files touched (index.html shell only).

## 0.0.0.266 — quality overhaul CI: inventory slot labels

- Probe-confirmed on 265: inventory slots announced the
  item name alone — a pack stack of 17 stone read as just
  "stone", empty slots announced as blank, the in-panel
  hotbar row said nothing about which slot or the current
  selection, and an occupied armour slot dropped the slot
  kind its empty label had. Pack and hotbar slots now
  announce "Pack/Hotbar slot N: item ×count (selected)"
  with aria-current (like the HUD hotbar in 264), empty
  slots say so, and armour reads "Helmet slot: …".
  Hover tooltips are unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.265 — quality overhaul C: volume readouts

- Probe-confirmed on 261: the FOV slider showed its
  value (72) but Music vol and Sound vol showed nothing —
  no way to tell 50% from 80%, or to return to a known
  level on the other device. Both sliders now carry a
  percentage readout like FOV, set at init and following
  every input, including settings restore (which
  dispatches input).
- No Jade files touched (index.html shell only).

## 0.0.0.264 — quality overhaul XCIX: hotbar slot labels

- Probe-confirmed on 261: hotbar slots were unlabelled
  divs — item name in title only (invisible on touch and
  to assistive tech), selection by colour alone — unlike
  inventory slots, which got aria labels in 211. Each
  slot now announces "Hotbar slot N: item ×count
  (selected)" with aria-current on the chosen slot, and
  the offhand label names its contents instead of only
  the swap gesture.
- No Jade files touched (index.html shell only).

## 0.0.0.263 — quality overhaul XCVIII: tab state truth

- Probe-confirmed on 261: every tab strip — Inventory/
  Crafting/Creative, the creative categories (already a
  role=tablist) and the skin catalogue Skins/Custom —
  showed the chosen tab by colour alone; no tab carried
  role=tab or aria-selected, so assistive tech heard
  three identical buttons. All three strips are real
  tablists now and aria-selected follows the active tab
  on every switch path (click, open-on-chosen, upload,
  synced tab/category restore).
- No Jade files touched (index.html shell only).

## 0.0.0.262 — quality overhaul XCVII: online panel choice persists

- Probe-confirmed on 261: expanding the player list solo
  lasted one page load — reload (auto-update included)
  re-collapsed it, storing nothing — and the ✕ aria label
  said "Collapse player list" while already collapsed.
  The explicit expand/collapse choice now persists, syncs
  and exports/imports (0/1 whitelist, like the Account
  panel in 255), beats the solo/many auto-toggle (a
  partner joining still unhides the panel), applies live
  on restore, and the ✕ label/aria-expanded always name
  the current state.
- No Jade files touched (index.html shell only).

## 0.0.0.261 — quality overhaul XCVI: enchant seed syncs

- Probe-confirmed on 257: collectSettings carried no
  vox-enchant-seed and applySettings ignored one, so
  the enchanting offers seed — per-player state that
  save export/import has always carried — never reached
  the account's other device, which kept its own roll
  and showed different offers for the same item. The
  seed now rides settings sync and applies live on
  restore (whitelisted like the 170 import clamp), so
  both devices roll the same offers; enchanting already
  prompt-saves via saveInventory, carrying the reroll.
- No Jade files touched (index.html shell only).

## 0.0.0.260 — quality overhaul XCV: hotbar selection prompt-saves

- Probe-confirmed on 257: Digit5 moved the hotbar
  selection, but the player store still said slot 0
  400ms later — selectSlot saved nothing, so the chosen
  slot reached the store and the account's other device
  only on the 5s autosave, and an auto-update reload in
  between re-equipped the old slot. A real selection
  change now prompt-saves (1-9, scroll and tap all go
  through selectSlot; re-selecting the same slot saves
  nothing).
- No Jade files touched (index.html shell only).

## 0.0.0.259 — quality overhaul XCIV: online panel close recovers

- Probe-confirmed on 257: the online panel ✕ hid it
  with no way back solo — 209 re-showed it only when a
  partner joined, so closing it alone lost Online (1)
  until reload/rejoin, unlike the Account panel's
  reopen pill (255). ✕ now collapses to the pill (aria
  label says so); tapping the pill re-expands, and the
  205/209 auto-expand on a partner joining still works.
- No Jade files touched (index.html shell only).

## 0.0.0.258 — quality overhaul XCIII: pause settings prompt-save

- Probe-confirmed on 257: dragging Look sensitivity in
  the pause panel wrote vox-ui-settings locally, but the
  player store still had no sensitivity 800ms later —
  only the document 'change' listener prompt-saved, so
  an auto-update reload mid-drag lost it, and the pause
  Camera buttons fired no change at all (store camera
  stayed third after tapping Third front). Pause
  sensitivity/volume/mute now prompt-save/sync on a real
  change (debounced; init sets the baseline, restore
  echo suppressed) and a pause camera change prompt-saves
  like V/Camera button (254).
- No Jade files touched (index.html shell only).

## 0.0.0.257 — quality overhaul XCII: skin/pack choices prompt-save

- Probe-confirmed on 253: tweaking custom avatar
  colours wrote localStorage only — the player store
  had no colours until the 5s autosave, and the
  account profile was never saved at all (picking a
  preset saves it), so the other device kept the old
  avatar. Colour tweaks now prompt-save/sync and
  save the profile, both debounced; picking a preset,
  choosing a builtin texture pack and resetting the
  pack prompt-save too (251 made the pack sync, but
  only on autosave).
- No Jade files touched (index.html shell only).

## 0.0.0.256 — quality overhaul XCI: settings controls prompt-save

- Probe-confirmed on 253: the Settings controls
  (auto-jump/FPS/fancy/music toggles, music/SFX/FOV
  sliders, craftable-only, locator colour) wrote
  localStorage but never prompt-saved, so the player
  store and the account's other device waited for the
  5s autosave — unlike the creative category (246),
  inventory tab (248) and hint dismiss (238). They
  prompt-save/sync now, sliders debounced 400ms, and
  applySettings suppresses the echo so a restore
  never re-saves what it just applied.
- No Jade files touched (index.html shell only).

## 0.0.0.255 — quality overhaul XC: account panel choice persists

- Probe-confirmed on 253: collapsing the Account panel
  stored nothing and a reload reopened it, so every
  auto-update lost the player's menu layout — the same
  defect 234 fixed for the hint and 248 for the
  inventory tab. The explicit choice now persists,
  syncs and exports/imports (0/1 whitelist), applies
  live on restore, and beats the signed-in collapsed
  default; logging out clears it so the login form
  shows again.
- No Jade files touched (index.html shell only).

## 0.0.0.254 — quality overhaul LXXXIX: camera choice travels

- Probe-confirmed on 253: pressing V twice (third →
  front → first) moved cameraMode and the synced
  _cameraMode, but vox-ui-settings.camera stayed
  "third" — so an exported save carried the stale
  pause-panel camera, and importing it snapped back
  to third person. setCameraMode now merges the
  camera name into vox-ui-settings on every change
  (V, Camera button, pause panel and restore all go
  through it), and toggling prompt-saves/syncs.
- No Jade files touched (index.html shell only).

## 0.0.0.253 — quality overhaul LXXXVIII: hint controls truth

- Probe-confirmed on 245: Help learned the full control
  list in 240, but the in-game hint and the menu
  controls line still advertised none of 1–9 hotbar,
  V camera (hint), F swap hands, Q drop, hold-C zoom
  or T// chat — and the touch menu line named no
  buttons at all. All three lines now list the working
  controls, matching Help.
- No Jade files touched (index.html shell only).

## 0.0.0.252 — quality overhaul LXXXVII: sort title truth

- Probe-confirmed on 245: the Sort button promised
  "hotbar untouched", but Sort has topped up hotbar
  stacks from the pack since 165 (its own action-bar
  message even reports "hotbar +N") — only the hotbar
  order is untouched. The title now says so.
- No Jade files touched (index.html shell only).

## 0.0.0.251 — quality overhaul LXXXVI: builtin texture pack syncs

- Probe-confirmed on 245: choosing Cartoon/Education
  textures stored the pack locally and exported it, but
  settings sync never carried it — the account's other
  device stayed on Hyperreal, unlike every other
  Settings choice. The builtin pack kind now rides
  collect/apply settings and applies live on restore.
  A custom pack still stays on its device only: it is
  never sent, and a synced builtin never overwrites it.
- No Jade files touched (index.html shell only).

## 0.0.0.250 — quality overhaul LXXXV: clearing auth fields forgets

- Probe-confirmed on 245: typing a username/email
  remembered them (232/242), but clearing both fields
  stored nothing — the remembered values resurrected
  on the next reload, so there was no way to make the
  form forget on a shared device. Clearing a field now
  removes its remembered value on input and on change
  (password still never stored; a signed-in profile
  name is untouched).
- No Jade files touched (index.html shell only).

## 0.0.0.249 — quality overhaul LXXXIV: catalogue opens on chosen tab

- Probe-confirmed on 245: with a Custom skin chosen,
  opening the skin catalogue landed on the Skins tab
  with none of the 25 cards selected — the chosen skin
  was invisible until tapping Custom by hand. The
  catalogue now opens on the chosen skin's tab (Custom
  for a custom skin, Skins otherwise), tab buttons in
  sync, so the selected card is always in view.
- No Jade files touched (index.html shell only).

## 0.0.0.248 — quality overhaul LXXXIII: inventory tab persists

- Probe-confirmed on 245: switching to the Crafting tab
  stored nothing and a reload reopened the panel on
  Inventory, so every auto-update lost the player's
  place — the same defect 245 fixed for the creative
  category. The tab now persists, syncs and exports/
  imports (tab whitelist), applies live on restore, and
  picking a tab prompt-saves. A stored Creative tab in
  survival falls back to Inventory for that open without
  overwriting the stored tab.
- No Jade files touched (index.html shell only).

## 0.0.0.247 — quality overhaul LXXXII: debug mode truth

- Probe-confirmed on 245: /gamemode adventure, then F3 —
  the debug overlay read "Mode: survival", because it
  derived the mode from creativeMode alone (false in
  adventure and spectator alike). The overlay now reads
  the real gamemode (whitelisted, creative/survival
  fallback when the gameplay slice is absent).
- No Jade files touched (index.html shell only).

## 0.0.0.246 — quality overhaul LXXXI: creative category travels

- Probe-confirmed on 245: the 245 creative category
  persisted on this device only — it was in neither
  settings sync nor save export/import, and applySettings
  ignored it, so a second device (or an imported save)
  reset the palette to All, unlike craftable-only (231)
  and the hint dismiss (238). It now syncs, exports/
  imports (category whitelist), applies live on restore,
  and picking a category prompt-saves.
- No Jade files touched (index.html shell only).

## 0.0.0.245 — quality overhaul LXXX: creative category persists

- Probe-confirmed on 237: picking the Food creative
  category stored nothing and a reload reset the palette
  to All (window.__voxCreativeCat was memory-only), so
  every auto-update lost the player's place in the
  catalogue. The category now persists (whitelisted on
  restore) and reopens where it was left.
- No Jade files touched (index.html shell only).

## 0.0.0.244 — quality overhaul LXXIX: chat history restore full

- Probe-confirmed on 237: seeding 50 stored chat
  messages and reloading restored only 30 log lines —
  persistChat keeps 50 and the log holds 50, but the
  126 restore sliced to the last 30, silently dropping
  the oldest 20 on every reload. Restore now replays
  the full stored history.
- No Jade files touched (index.html shell only).

## 0.0.0.243 — quality overhaul LXXVIII: sort special stacks in place

- Probe-confirmed on 237: Sort appended every special
  stack (enchanted/named/worn) after all plain stacks —
  bread, enchanted stone sword and dirt sorted to dirt,
  bread, sword, the sword last despite tools sorting
  before food. Special stacks still never merge (165);
  they now take their sorted place among the plain ones.
- No Jade files touched (index.html shell only).

## 0.0.0.242 — quality overhaul LXXVII: auth fields remember on input

- Probe-confirmed on 237: 232 remembered username/email
  on 'change' only, which fires on blur — typing both
  (input events, field still focused) stored nothing, so
  an auto-update reload mid-field blanked the form again.
  Valid values now remember on 'input' too; the password
  is still never stored and a signed-in rename still
  saves the profile on change/Enter, not per keystroke.
- No Jade files touched (index.html shell only).

## 0.0.0.241 — quality overhaul LXXVI: save fingerprint idle

- Probe-confirmed on 237: two back-to-back non-force
  saves both rewrote the player store (writes [1,2]) —
  collectSettings stamps settings._at=Date.now(), so the
  0.0.0.111 dirty-check fingerprint differed every call
  and idle players rewrote localStorage and re-upserted
  to Supabase every 5s forever. The fingerprint now
  excludes the never-read _at stamp; a real change still
  saves, force saves are untouched.
- No Jade files touched (index.html shell only).

## 0.0.0.240 — quality overhaul LXXV: help controls truth

- Probe-confirmed on 237: Digit3 selected hotbar slot 3,
  T opened chat and hold-C set zoomHeld (FOV to 26), yet
  Help advertised none of 1–9 hotbar, T// chat or
  hold-C/pinch zoom — three working controls were
  undiscoverable. The Help controls line now lists them.
- No Jade files touched (index.html shell only).

## 0.0.0.239 — quality overhaul LXXIV: respawn protection truth

- Probe-confirmed on 237: dying and using the Settings
  Respawn button said "Respawned at spawn (5s
  protection)" while onRespawn grants 6s (147) — still
  protected at 5.86s elapsed in the probe. The message
  now states the real 6s, matching Help (237).
- No Jade files touched (index.html shell only).

## 0.0.0.238 — quality overhaul LXXIII: hint dismiss travels

- Probe-confirmed on 237: the 234 hint dismiss persisted
  on this device only — it was in neither settings sync
  nor save export/import, and applySettings ignored it,
  so a second device (or an imported save) re-taught the
  controls hint the player had already dismissed, unlike
  craftable-only (231). It now syncs, exports/imports
  (0/1 whitelist), applies live on restore, and the
  dismiss click prompt-saves.
- No Jade files touched (index.html shell only).

## 0.0.0.237 — quality overhaul LXXII: help spawn-protection truth

- Probe-confirmed: Help still promised 20s spawn
  protection on joining — that was cut to 8s in 147
  (6s on respawn, attacking ends it early), so the help
  overstated the safe window by 12 seconds. Help now
  states the real numbers and the attack rule.
- No Jade files touched (index.html shell only).

## 0.0.0.236 — quality overhaul LXXI: export filename unique

- Probe-confirmed: every save export on a given day
  shared one filename (voxemere-save-YYYY-MM-DD.json),
  so a second export became an indistinguishable "(1)"
  in Downloads — or overwrote the first on some Android
  browsers. Filenames now carry a local timestamp to the
  millisecond; the fallback link and chat message use
  the same unique name.
- No Jade files touched (index.html shell only).

## 0.0.0.235 — quality overhaul LXX: search survives tab switch

- Probe-confirmed: switching Inventory/Crafting/Creative
  tabs wiped the search query, so checking "iron" in the
  pack and then in recipes meant retyping it. The query
  now travels between tabs (search already worked on
  every tab); reopening the panel still clears it so a
  stale query never dims a fresh open.
- No Jade files touched (index.html shell only).

## 0.0.0.234 — quality overhaul LXIX: hint dismiss sticks

- Probe-confirmed: dismissing the controls hint lasted
  one page load — every reload, auto-update included,
  brought it back over the HUD. An explicit dismiss now
  persists; the 12-second auto-fade alone still
  re-teaches on the next session for anyone who never
  dismissed it.
- No Jade files touched (index.html shell only).

## 0.0.0.233 — quality overhaul LXVIII: import confirms first

- Probe-confirmed: drag-drop save import confirmed before
  replacing the save (177), but the Settings picker route
  replaced the save and reloaded with no confirm at all —
  picking the wrong .json was destructive on first click.
  Both doors now share the same confirm (drag-drop passes
  its confirm through, so no double prompt); cancelling
  imports nothing and says so.
- No Jade files touched (index.html shell only).

## 0.0.0.232 — quality overhaul LXVII: auth fields remember on change

- Probe-confirmed: typed username/email were remembered
  only after a successful login/signup (220), so typing
  them and reloading blanked the form; a signed-in rename
  saved only on next join; and Enter in the signed-in
  username field fired Log in against the hidden empty
  email/password fields. Valid username/email now
  remember on change (password never), a signed-in rename
  saves the profile immediately, and signed-in Enter
  means save the rename.
- No Jade files touched (index.html shell only).

## 0.0.0.231 — quality overhaul LXVI: craftable-only persists

- Probe-confirmed: the Crafting tab's Craftable only
  toggle reset on every reload and travelled in neither
  account settings sync nor save export/import, unlike
  every other toggle. It persists locally now, rides
  collect/apply settings, exports/imports with the same
  0/1 whitelist as the other toggles, and prompt-saves
  on change like the 229 list.
- No Jade files touched (index.html shell only).

## 0.0.0.230 — quality overhaul LXV: chat sent-history survives reload

- Probe-confirmed: 228 ArrowUp recall was memory-only, so
  any reload — including the auto-update reload — wiped
  sent-message/command history while the half-typed draft
  (188) survived in sessionStorage. Sent history now lives
  beside the draft in sessionStorage (this tab/session
  only, never localStorage), capped at 50 and sanitised
  on restore.
- No Jade files touched (index.html shell only).

## 0.0.0.229 — quality overhaul LXIV: settings save triggers

- Probe-confirmed: the settings change-to-save trigger
  list (138/214) omitted music volume, the avatar
  colour/accessory controls and the pause panel's
  sensitivity/volume/mute controls — changing them wrote
  localStorage but did not prompt-save/sync until the 5s
  periodic save or a tab hide, unlike SFX volume which
  saved at once. The list now covers every settings
  control that fires change.
- No Jade files touched (index.html shell only).

## 0.0.0.228 — quality overhaul LXIII: chat sent-history

- Probe-confirmed: ArrowUp in chat recalled nothing (no
  sent history — the Minecraft staple for re-running
  commands), and a whitespace-only submit left the spaces
  in the box and in the saved draft, so reopening chat
  restored them. Sent messages/commands now recall with
  ArrowUp/Down (session-only, cap 50, consecutive dupes
  skipped, in-progress draft stashed and restored;
  autocomplete keeps the arrows while suggestions show),
  and an empty/whitespace submit clears box and draft.
- No Jade files touched (index.html shell only).

## 0.0.0.227 — quality overhaul LXII: anvil Enter rename

- Probe-confirmed: typing a name at the anvil and pressing
  Enter did nothing; only clicking the Rename button
  worked, unlike every other text field in the shell.
  Enter in the name field now clicks the same Rename
  button, so distance/block/death revalidation and the
  1-level cost are identical; when rename is unavailable
  it says why instead of staying silent.
- No Jade files touched (index.html shell only).

## 0.0.0.226 — quality overhaul LXI: auth username Enter

- Probe-confirmed: Enter in the username field did nothing
  (179 wired Enter-to-login for email/password only, and
  the panel is not a <form>), so the first field a player
  fills was the one dead end. Enter there logs in too;
  local validation still focuses whatever is missing and
  no request fires on invalid fields.
- No Jade files touched (index.html shell only).

## 0.0.0.225 — quality overhaul LX: import keeps custom accessory

- Probe-confirmed: importing a save whose Custom skin wore
  a crown/hat lost the accessory — the 168 import sanitiser
  rebuilt vox-custom-avatar-colours from the five colour
  fields only, dropping the accessory cleanAvatar had
  already validated. It travels now; invalid values still
  sanitise to 'none'.
- No Jade files touched (index.html shell only).

## 0.0.0.224 — quality overhaul LIX: settings-restore Custom colours

- Probe-confirmed: restoring account settings whose skin
  was Custom with different colours did nothing live when
  this device already had Custom chosen — the 208 guard
  compared preset names only, so restored colours sat in
  localStorage while the form, avatar and preview kept the
  old ones until reload. Custom always re-applies now;
  named presets still skip when unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.223 — quality overhaul LVIII: inventory search truth

- Probe-confirmed: inventory search only matched the base
  item name in pack/hotbar/offhand — a worn iron helmet, a
  sword renamed "Bob" and a speed potion all read
  "No matches". Search now matches base name, anvil name,
  potion type and enchantments, and armour slots highlight
  and count like every other slot (held cursor stack too).
- No Jade files touched (index.html shell only).

## 0.0.0.222 — quality overhaul LVII: Ctrl sprint

- Probe-confirmed: Ctrl sprint (advertised in the hint and
  help) was dead — the 190 modifier guard returned on the
  bare Ctrl keydown itself, so ControlLeft/Right never
  entered the key set the sprint check reads, and movement
  keys pressed while Ctrl was held were swallowed too.
  Bare Ctrl and Ctrl+movement/jump reach the game now;
  Ctrl+E/F/R and other chords still belong to the browser,
  and Ctrl+Q drop-stack is unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.221 — quality overhaul LVI: update snooze fuse

- Probe-confirmed: snoozing the update banner at 1s left
  the countdown at 1, so when the 10-minute snooze expired
  the banner returned with a 1-second reload fuse.
  Stopping the countdown now resets it to a fresh 6s. The
  banner also kept saying "auto-reloading in Xs" while
  paused behind a panel; it says paused now.
- No Jade files touched (index.html shell only).

## 0.0.0.220 — quality overhaul LV: auth remember-me

- Probe-confirmed: signup never remembered the
  email/username (confirm by email, reload, blank form),
  and logging in with the username field blank overwrote
  the remembered username with ''. Signup remembers like
  login does; a blank field never erases the name.
- No Jade files touched (index.html shell only).

## 0.0.0.219 — quality overhaul LIV: autocomplete draft

- Probe-confirmed: picking an autocomplete suggestion
  (Tab/tap) set the chat input without firing 'input', so
  the draft saver never saw it — reload after completing
  /gam to /gamemode restored the stale /gam draft. Picks
  now go through the same input door as typing.
- No Jade files touched (index.html shell only).

## 0.0.0.218 — quality overhaul LIII: chat length truth

- Probe-confirmed: a 200-char plain chat message was
  silently truncated to 180 and sent, losing its tail with
  no sign (175 fixed this for commands only). Plain chat
  over the 180 broadcast cap is now refused with the
  count, the draft stays in the box, and chat stays open
  so it can be trimmed and resent.
- No Jade files touched (index.html shell only).

## 0.0.0.217 — quality overhaul LII: hotbar metadata cache

- Probe-confirmed: swapping the offhand water bottle for a
  speed potion (same id/count) kept the "Water Bottle"
  title — the hotbar/offhand render-cache keys ignored
  ench/potion/map/uses (and offhand name), so a
  metadata-only change never repainted. Keys carry the
  metadata now, and the held-item name uses slotName so a
  held potion reads as its type.
- No Jade files touched (index.html shell only).

## 0.0.0.216 — quality overhaul LI: inventory drag cancel

- Probe-confirmed: an inventory drag interrupted by
  pointercancel (touch-scroll takeover / browser gesture)
  or released outside the panel never ended — ghost stuck
  on screen, drop-target ring lit, and the next pointermove
  kept dragging with no button held. Drags now cancel
  cleanly on pointercancel, outside release and window
  blur; normal in-panel drops are unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.215 — quality overhaul L: craft search hint

- Probe-confirmed: searching "stick" in the Crafting tab
  showed 37 recipes under a hint reading 'No matches for
  "stick"' — the match count always counted inventory
  stacks, never the visible rows. The hint now counts the
  recipe + smelting rows the Crafting tab actually shows
  (craftable-only filter included).
- No Jade files touched (index.html shell only).

## 0.0.0.214 — quality overhaul XLIX: locator colour sync

- Probe-confirmed: locator colour was the one Settings
  control settings sync never carried — collectSettings
  omitted it and applySettings ignored it, so it never
  followed the account to another device. It is collected,
  applied live (picker, presence, online panel), and saved
  promptly when changed, like every other setting.
- No Jade files touched (index.html shell only).

## 0.0.0.213 — quality overhaul XLVIII: update countdown panels

- Probe-confirmed: 191 paused the auto-update countdown
  behind chat/inventory/a hidden tab, but it kept ticking
  behind Help, the skin catalogue, station panels and
  Settings — all layered above the banner, so the reload
  landed mid-panel with the warning and snooze covered.
  The countdown now pauses in every panel state and
  resumes where it left off once they clear.
- No Jade files touched (index.html shell only).

## 0.0.0.212 — quality overhaul XLVII: Esc layer order

- Probe-confirmed: the chat toggle stays reachable over
  Settings, so chat opens as the top layer, but Esc closed
  Settings first and left chat open over the game. Esc now
  closes chat before settings, matching the visible layer;
  help/catalogue still close first, inventory after.
- No Jade files touched (index.html shell only).

## 0.0.0.211 — quality overhaul XLVI: inventory tooltip

- Probe-confirmed: the inventory tooltip never fired —
  showTip reads dataset.name, but no slot creator ever set
  it (they set title, so desktop got the slow native
  tooltip and touch long-press got nothing). Slots now
  carry dataset.name + aria-label (items, armour, offhand,
  creative catalogue, destroy-held), the tip clamps
  on-screen, hides on inventory close / pointer leaving,
  and a drag or scroll cancels the long-press timer.
- No Jade files touched (index.html shell only).

## 0.0.0.210 — quality overhaul XLV: export link lifetime

- Probe-confirmed: the save-export fallback link stayed in
  Settings after its blob URL was revoked at 120s, so the
  "tap if no download started" route silently died two
  minutes later. The URL now lives as long as the link
  does; a fresh export revokes the previous one instead.
- No Jade files touched (index.html shell only).

## 0.0.0.209 — quality overhaul XLIV: online panel close

- Probe-confirmed: the online panel ✕ hid it with no way
  back until quit/rejoin — only the join-subscribe path
  removed 'hidden', so closing it solo meant a partner
  joining never showed Online (2). A solo-to-many change
  re-shows it expanded (the 205 auto-expand moment);
  closing it while many still sticks until the next
  solo-to-many transition.
- No Jade files touched (index.html shell only).

## 0.0.0.208 — quality overhaul XLIII: settings-restore skin

- Probe-confirmed: applySettings restored vox-avatar-preset
  into storage only — catalogue, pick name, form colours and
  character kept the old skin until a reload, so a settings
  sync from the other device looked ignored (and the next
  catalogue apply overwrote the restored preset). The
  restored skin now applies through the catalogue door,
  Custom colours included; same-skin restore is a no-op.
- No Jade files touched (index.html shell only).

## 0.0.0.207 — quality overhaul XLII: avatar colour persistence

- Probe-confirmed: menu avatar colour/accessory tweaks were
  never persisted — vox-avatar kept the preset colours and
  boot repainted the form from the preset, so a custom top
  colour silently reverted on reload. A tweak is a Custom
  skin now (colours, preset and avatar all store, catalogue
  selection follows), and boot restores Custom colours even
  with no uploaded image; the Custom card works colours-only.
- No Jade files touched (index.html shell only).

## 0.0.0.206 — quality overhaul XLI: logged-out Play truth

- Probe-confirmed: logged out, the main button read "Play
  multiplayer" but joinWorld refuses unauthenticated
  non-guest joins, so tapping it silently started a
  solo/offline session — no message, just an Offline panel
  that never appeared. The button now reads "Play solo"
  when logged out (still "Play multiplayer" signed in),
  joining solo posts a chat line naming both multiplayer
  routes, and an auth refresh no longer clobbers the
  Joining… label mid-join.
- No Jade files touched (index.html shell only).

## 0.0.0.205 — quality overhaul XL: online panel collapse ownership

- Probe-confirmed: every online-panel update re-imposed
  collapsed/expanded from the player count, so tapping the
  panel to expand it solo — or collapse it with a partner
  online — was undone by the next routine update (state
  packets arrive several times a second). The panel now
  auto-toggles only when solo<->many actually changes:
  manual taps stick in between, and a partner joining
  still expands it.
- No Jade files touched (index.html shell only).

## 0.0.0.204 — quality overhaul XXXIX: music permanently ducked

- Probe-confirmed: the music-duck check tested help-panel
  for a 'hidden' class it never carries (help shows via
  'open', display:none otherwise), so the term was always
  true and music sat permanently ducked to 30% — menu and
  game alike, whatever the volume slider said. Help now
  ducks only while open; station panels and the pause
  panel duck like the inventory/chat already did, and
  plain play/menu is full volume again.
- No Jade files touched (index.html shell only).

## 0.0.0.203 — quality overhaul XXXVIII: settings-restore defaults

- Probe-confirmed: applySettings dispatched 'change' on every
  toggle unconditionally, and an absent key read as off for
  autojump/FPS. On touch, where autojump defaults on, the
  first save/restore silently turned it off and persisted
  '0' — the default never survived a rejoin. Fancy leaves
  also posted "reload to apply" on every restore. Now: no
  stored preference keeps the current/default value, and
  'change' fires only on a real change; restoring a stored
  off/on still applies.
- No Jade files touched (index.html shell only).

## 0.0.0.202 — quality overhaul XXXVII: guest flag sticky

- Probe-confirmed: the guest button set playAsGuest and
  nothing ever cleared it, so guest -> quit to menu -> Play
  rejoined as Guest-xxxxxx on the guest stores — even after
  logging in, the account identity/save never engaged until
  a page reload. Each join button now states its identity
  explicitly (Play clears the guest flag, Guest sets it).
- No Jade files touched (index.html shell only).

## 0.0.0.201 — quality overhaul XXXVI: copy-save truth

- Probe-confirmed: when the clipboard API failed and the
  execCommand fallback returned false (no permission / not
  focused), Copy save JSON still showed "Copied ✓" — the
  pasted "save" would silently be whatever was on the
  clipboard before. It now says copy failed and points at
  the download link; a real copy still shows Copied ✓.
- No Jade files touched (index.html shell only).

## 0.0.0.200 — quality overhaul XXXV: panel activation ownership

- Probe-confirmed: activation leaked behind panels two ways
  194 missed. Hotbar taps: slot 7 selected behind Settings,
  slot 4 behind chat, and the ··· button could open the
  inventory behind either. Focused buttons: a HUD button
  that kept focus after a click (fullscreen) re-activated on
  Enter behind the inventory and Settings, and on Space
  behind Settings. Hotbar slot/··· now stand down while a
  panel, chat or the inventory owns the screen, and
  Enter/Space on a button outside the owning panel does
  nothing there; the panel's own buttons keep working.
- No Jade files touched (index.html shell only).

## 0.0.0.199 — quality overhaul XXXIV: context menu in fields

- Probe-confirmed: the blanket contextmenu block also killed
  the menu in every text field — username, email, password,
  chat and inventory search had no right-click paste,
  spellcheck or select-all — and on links, so the
  save-export fallback link could not be right-click saved.
  Fields and links keep their menu now; the game canvas
  stays blocked and inventory right-click split is unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.198 — quality overhaul XXXIII: Tab ownership

- Probe-confirmed: Tab belonged to the player list
  everywhere — ui.js preventDefaults it with no menu/panel
  guard, so in the menu Tab never moved focus (stuck on the
  Settings button) and behind Settings holding Tab opened
  the player list over the panel; same behind chat, the
  inventory and station panels. A shell capture guard now
  stops Tab reaching ui.js in those states without
  preventDefault, so focus navigation works again. Plain
  in-game Tab still opens the list, and editable fields are
  exempt (chat autocomplete Tab, form navigation).
- No Jade files touched (index.html shell only; ui.js Tab
  handler itself unchanged).

## 0.0.0.197 — quality overhaul XXXII: brew/carto panel ownership

- Probe-confirmed: the brewing stand and cartography table
  were missing from anyPanelOpen (both added after it), so
  behind those two panels WASD walked (0.25 blocks in 1.2s),
  digits swapped the held item, and pointer, wheel and H
  leaked the same way 193/194 fixed for every other station.
  All seven stations own keyboard/pointer now, and the
  desktop mousedown panel list names both panels too.
- No Jade files touched (index.html shell only).

## 0.0.0.196 — quality overhaul XXXI: fullscreen truth

- Probe-confirmed: fullscreen failure was silent. Where
  element fullscreen doesn't exist (iPhone Safari) or the
  request is denied, both fullscreen buttons simply looked
  dead; a rapid double-tap toggled in-then-out, so it
  looked dead even when it worked; and the pause panel's
  fullscreen button never found the shell toggle it checks
  for, falling back to a silent direct request with no
  orientation lock. Now: unsupported and blocked both say
  so (menu button label in the menu, action-bar line in game),
  an in-flight toggle ignores extra taps, and the shell
  toggle is exposed for the pause panel.
- No Jade files touched (index.html shell only).

## 0.0.0.195 — quality overhaul XXX: stray menu/panel keys

- Probe-confirmed: V, C and Space were the only game keys
  with no started/inventory guard — V cycled the camera in
  the menu (join in third person by accident) and behind
  the inventory, C zoomed there too, and Space set jumpHeld
  in the menu and behind the inventory, where the physics
  step reads it directly. The separate H-for-help handler
  missed every guard the main handler has: Ctrl+H toggled
  help on its way to the browser, holding H flickered it
  via key repeat, and H opened help behind chat, Settings,
  inventory, a station panel, pause, and while a dropdown
  had focus. Held Esc also repeated through the close
  stack and flickered the pause panel. All guarded now;
  menu H still works (the menu advertises it) and H still
  closes open help.
- No Jade files touched (index.html shell only).

## 0.0.0.194 — quality overhaul XXIX: panel pointer ownership

- Probe-confirmed: pointer input leaked the same way 193's
  keys did. Touch-drag rotated the camera behind Settings,
  the pause panel and chat (yaw -0.34 each time); on desktop
  a click in the canvas corner outside Settings mined a
  block, and outside chat placed one. Canvas touch/pinch,
  the joystick, jump/camera/pick/crouch/sprint/offhand
  buttons, mouse mine/place, mouse look and the hotbar
  wheel now all stand down while Settings, Help, pause, a
  station panel or chat owns the screen. The panels' own
  controls keep working, and look/mine return the moment
  they close.
- No Jade files touched (index.html shell only).

## 0.0.0.193 — quality overhaul XXVIII: panel keyboard ownership

- Probe-confirmed: the shell panels owned nothing. Behind
  Settings, Help and the pause/settings panel, WASD walked
  (2.55 blocks in 1.5s of flight), E opened the inventory
  behind Settings, V cycled the camera — and holding W while
  opening Settings kept you walking behind it. Station
  panels and chat already owned the keyboard (189); Settings,
  Help and pause now do too, and input held into a panel
  releases instead of resuming behind it. The Tab player
  list still lets you move, like Minecraft.
- No Jade files touched (index.html shell only).

## 0.0.0.192 — quality overhaul XXVII: joining feedback

- Probe-confirmed: tapping Play/Guest gave no feedback
  while start() waited on auth (up to 8s signed-in, 2.5s
  guest) — both buttons stayed enabled and unchanged, the
  menu looked dead, and repeat taps were silently swallowed
  by the started guard. Both buttons now disable and read
  Joining… (aria-busy) until quit-to-menu restores their
  labels; a start() failure also restores them and says so,
  instead of leaving started=true stuck behind a
  live-looking menu.
- No Jade files touched (index.html shell only).

## 0.0.0.191 — quality overhaul XXVI: update countdown pause

- Probe-confirmed: the auto-update countdown kept ticking
  while chat was open — where CSS hides the banner — so the
  reload landed mid-typing with no visible warning and no
  snooze route (countdown 1, banner display:none, then the
  page reloaded). Same behind the inventory, and in a hidden
  tab it reloaded unseen back to the menu. The countdown now
  pauses while chat/inventory is open or the tab is hidden,
  and resumes where it left off once they clear.
- No Jade files touched (index.html shell only).

## 0.0.0.190 — quality overhaul XXV: modifier shortcuts

- Probe-confirmed: browser/OS modifier chords drove the
  game as well as the browser — Ctrl+E opened the inventory,
  Ctrl+F swapped hands, Ctrl+R placed a block on its way to
  reloading the page, Cmd/Alt combos likewise, and
  Ctrl+arrows were preventDefaulted. Modifier chords now
  belong to the browser; the one deliberate chord, Ctrl+Q
  drop-stack (Minecraft), still works.
- No Jade files touched (index.html shell only).

## 0.0.0.189 — quality overhaul XXIV: chat-open input leak

- Probe-confirmed: with chat open but its input blurred
  (tapping outside it, an autocomplete tap), WASD/E leaked
  into the game — you walked and opened the inventory behind
  the chat overlay, because only a focused editable field
  blocked game keys and readInput never checked chat. Chat
  now owns the keyboard while open, focused or not, and
  movement/joystick input reads zero behind it. Esc still
  closes chat via the capture-phase stack.
- No Jade files touched (index.html shell only).

## 0.0.0.188 — quality overhaul XXIII: chat draft survives reload

- Probe-confirmed: a half-typed chat/command draft vanished
  on any reload — including the auto-update reload, which
  can land mid-typing. The draft now lives in sessionStorage
  (this tab only, never localStorage), is restored on load,
  and clears when the message is sent or emptied.
- No Jade files touched (index.html shell only).

## 0.0.0.187 — quality overhaul XXII: pagehide save + leave

- Probe-confirmed: pagehide — the unload path phones actually
  take on tab discard/swipe-away, where beforeunload often
  never fires — neither flushed the player save nor left the
  world, so presence lingered as a ghost until the leave
  grace expired and position since the last periodic save
  rolled back. Pagehide now flushes player/inventory and
  leaves (idempotent; the 184 pageshow handler rejoins after
  a bfcache restore).
- No Jade files touched (index.html shell only).

## 0.0.0.186 — quality overhaul XXI: trackpad wheel hotbar spin

- Probe-confirmed: every wheel event cycled a hotbar slot, so
  a trackpad flick of 20 tiny deltas spun 20 slots, scrolling
  with chat open changed the held item, and ctrl+wheel pinch
  cycled too. Wheel deltas now accumulate to a notch-sized
  threshold (one mouse notch still = one slot, line/page
  delta modes normalised), and chat-open, editable focus,
  pinch and horizontal-dominant scrolls are ignored.
- No Jade files touched (index.html shell only).

## 0.0.0.185 — quality overhaul XX: stale version.json reload loop

- Probe-confirmed: the boot self-heal treated ANY version.json
  mismatch as an update, so a stale CDN copy or a rollback
  (version.json older than the running build) cache-bust
  reloaded the page three times before the session guard
  stopped it. It now reloads only for a strictly newer
  version, matching the in-game update check.
- No Jade files touched (index.html shell only).

## 0.0.0.184 — quality overhaul XIX: bfcache restore rejoin

- Probe-confirmed: a back/forward-cache restore (mobile
  swipe-back, tab freeze) left the player in-world but
  Offline forever — beforeunload had run leaveWorld and
  nothing rejoined on pageshow, with no notice. A persisted
  pageshow while in-world now rejoins explicitly, posts a
  reconnecting line, and the join path resyncs edits missed
  while frozen. Normal loads and menu restores untouched.
- No Jade files touched (index.html shell only).

## 0.0.0.183 — quality overhaul XVIII: name impersonation

- Probe-confirmed: a peer named Voxemere (or with padding
  that trims to it) posted chat indistinguishable from
  system messages — or diverted to the action bar by the
  system filter — and bidi override characters in names
  rode through, visually reordering them. Reserved names
  (Voxemere/system/server/admin/console) are marked
  "(player)" and bidi/zero-width characters are stripped,
  for peer names, tell senders and your own username alike.
- No Jade files touched (index.html shell only).

## 0.0.0.182 — quality overhaul XVII: offline notice

- Probe-confirmed: going offline was silent. The online
  handler resyncs, but nothing said the connection had
  dropped — multiplayer quietly stopped, chat queued, and
  the channel hiccup message only arrives when Supabase
  notices a dead socket. A persistent pill now shows while
  offline (including loading already-offline), naming that
  the world still saves on-device; coming back hides it
  and posts a resyncing line in chat.
- No Jade files touched (index.html shell only).

## 0.0.0.181 — quality overhaul XVI: uncaught-error trap

- Probe-confirmed: an uncaught error and an unhandled
  rejection were completely silent — no banner, no chat
  line, no save flush. The frame loop reschedules first,
  so the game can look frozen or half-broken with unsaved
  progress at risk and the player none the wiser. Both are
  trapped now: saves flush once (player/inventory/drops/
  boats, when in-world) and a dismissible banner names the
  glitch, counts repeats, and offers Reload. Benign
  ResizeObserver loop notices are ignored.
- No Jade files touched (index.html shell only).

## 0.0.0.180 — quality overhaul XV: two-tab save warning

- Probe-confirmed: Voxemere open in two tabs warned
  neither. Net ids are per-tab so both join as separate
  players, but the identity-keyed stores (player,
  inventory, chests, drops) are shared — the tabs silently
  overwrite each other's saves and items can duplicate
  between them. Both tabs now warn once (BroadcastChannel
  hello/here, storage-event fallback) with a dismissible
  banner naming the risk. Never blocking: two-tab testing
  stays a legit route, it just stops being silent.
- No Jade files touched (index.html shell only).

## 0.0.0.179 — quality overhaul XIV: auth form truth

- Probe-confirmed: empty email/password were sent to
  Supabase for a raw error instead of being caught locally;
  Enter in the password field did nothing (the panel is not
  a form); a triple-click fired three sign-in requests
  because the buttons never disabled; a thrown network
  error would leave the status stuck on "Logging in…"; and
  the password stayed in the DOM after a successful login.
  Now: local email/password validation with focus, one busy
  door disabling login/signup/logout while a request is in
  flight, Enter logs in, network failures say so, and the
  password field clears on login, signup and logout.
- No Jade files touched (index.html shell only).

## 0.0.0.178 — quality overhaul XIII: stale-channel packets

- Probe-confirmed: eleven broadcast handlers (sleep,
  sleep-skip, chest, mob, falling, drop, boat, fire,
  lightning, tell, command-effect) skipped the live()
  guard every sibling handler has. After leaving the world,
  packets from the old channel still dispatched — chest/mob/
  drop/boat packets mutating persisted stores, tell/title
  showing in the menu — from a world you already left.
  Packets in flight during quit/reconnect are exactly when
  this bites. All eleven check live() now; while joined,
  behaviour is unchanged.
- No Jade files touched (index.html shell only).

## 0.0.0.177 — quality overhaul XII: drag-drop files

- Probe-confirmed: dropping a texture pack or save file on
  the window was not handled at all — dragover/drop were not
  prevented, so the browser navigated away from the game to
  display the file and the session was lost. That is the
  natural way to try a .mcpack, so it now works: an overlay
  names the routes while dragging, pack zip/.mcpack/images
  load through the same door (and caps) as the picker, and
  a lone .json imports as a save behind a confirm, since
  import replaces the save and reloads. Anything else says
  what it can use instead of leaving the game.
- No Jade files touched (index.html shell only).

## 0.0.0.176 — quality overhaul XI: texture-pack loader truth

- Probe-confirmed: a real .mcpack — advertised in the file
  picker's accept list — fell through to the loose-image path
  and failed with "no recognised block textures found". It is
  a zip (Bedrock layout, textures/blocks/…); it loads as one
  now, under the same 172 caps.
- Probe-confirmed: cancelling the pack picker (or a failed
  load) left the select showing Custom while the old pack was
  active — and re-choosing Custom then fires no change event,
  so the picker could not be reopened from the select. Both
  paths restore the select to the pack actually active.
- Reset pack only repainted CSS/world: __voxPackKind stayed
  'custom' (mobs/icons kept custom styling), the held-item
  viewmodel atlas stayed custom, and mobs never refreshed.
  Reset now goes through the same swap door as apply, which
  also disposes the old viewmodel GPU texture on every switch
  (previously leaked per switch). A saved builtin pack also
  sets __voxPackKind at boot, and the single-atlas load marks
  the select Custom like the zip/loose paths.
- No Jade files touched (index.html shell only).

## 0.0.0.175 — quality overhaul X: command length

- Probe-confirmed: a 257-char /title command was silently
  truncated at 180 by the chat input maxlength plus the
  submit slice — its tail simply vanished. Commands now get
  512 chars (selector arguments, /title, /tell); plain chat
  stays 180, matching the broadcast/receive caps, so /say
  still truncates like chat.
- Remote tell/title text rode in uncapped at the shell
  routing door; both cap at 512 there (tell username 32).
- No Jade files touched (index.html shell only).

## 0.0.0.174 — quality overhaul IX: save-import size gate

- Probe-confirmed: a 48MB "save" file was read and
  JSON.parsed whole before importData's entry/total caps
  ever ran — seconds of jank in headless, an OOM risk on a
  phone for anything bigger. Imports over 16MB are refused
  on file size before a byte is read (a real export fits
  localStorage quota; importData caps content at 8M chars),
  with a text-length belt after reading.
- The import file input resets, so re-picking the same
  file after a failure actually retries.
- No Jade files touched (index.html shell only).

## 0.0.0.173 — quality overhaul VIII: custom skin upload

- Probe-confirmed: uploading a 7.7MB photo stored the full
  ~10MB dataUrl in localStorage, blew the quota, the throw
  was swallowed, and the custom skin silently vanished on
  reload while the catalogue still said Custom. Uploads are
  capped at 16MB / 8192px, downscaled to a 128px PNG for
  storage (colours still sampled from the image), and read/
  decode/quota failures now say so in the catalogue instead
  of failing silently. The file input resets, so re-picking
  the same file works.
- No Jade files touched (index.html shell only).

## 0.0.0.172 — quality overhaul VII: texture-pack zip caps

- Probe-confirmed: an 86KB zip carrying 40 junk 2MB pngs plus
  one real tile stalled pack loading past 58s — every image
  entry was inflated, wanted or not, with no size or count
  caps (a zip bomb could OOM a phone tab). Only the 20
  tiles' aliases inflate now; zip capped at 64MB, entries
  scanned at 20,000, per-tile 8MB, total inflated 32MB,
  duplicate basenames at 4, and every central/local offset
  is bounds-checked instead of throwing raw RangeErrors.
- Loose/atlas pack images capped at 16MB, and decoded
  tile/atlas images over 4096x8192 are refused.
- No Jade files touched (index.html shell only).

## 0.0.0.171 — quality overhaul VI: WebGL context-loss recovery

- Probe-confirmed: forcing WEBGL_lose_context froze the game
  on a black canvas with no message and no recovery (the
  phone GPU-reset / low-memory case). Context loss now
  flushes player/inventory/drops/boats saves, shows a clear
  overlay with a reload button, and auto-reloads once the
  context is restored (GPU resources do not survive a loss;
  persisted state does). A 60s session guard stops a reload
  loop on a GPU that keeps dying — second loss waits for a
  manual tap.
- WebGL unavailable at boot now says so on screen instead of
  dying silently behind a dead menu.
- No Jade files touched (index.html shell only).

## 0.0.0.170 — quality overhaul V: save-import settings/store whitelist

- Probe-confirmed: imported settings rode in verbatim — fov
  9999, music volume 99, autojump 'evil', locator colour
  'red;}evil', a 5000-char avatar-preset name, worldborder
  1e18, ui-settings sensitivity 'evil' (throws in the
  settings panel's toFixed) and gamerule doDaylightCycle
  'false' (a string, so !== false and the cycle stayed on).
  All whitelisted/clamped now: fov 60–100, volumes 0–1,
  toggles 0/1 only, hex locator colour, known ui-settings
  keys with clamped sensitivity/volume, known boolean
  gamerules only, bounded worldspawn/spawnpoint.
- Chest/edit stores: 3001 imported chests (one at
  x=999999999) and junk edit keys persisted verbatim and
  rode every save stringify. Valid bounded cell keys only,
  chest slots cleaned via cleanSlot, chests capped at 1024,
  edits/local-only marks filtered and capped.
- No Jade files touched (index.html shell only; the ui.js
  sensitivity crash is prevented at the import door).

## 0.0.0.169 — quality overhaul IV: remote entity/store caps

- Probe-confirmed: 60 distinct fake state-packet ids built 60
  full remote characters (Online 61). Remote players cap at 32
  now; a newcomer only gets in by evicting a remote already
  past the stale window, and the recent-seen memory is bounded.
- Remote chests: distinct-coord packets grew the chest/rev/
  slot-rev stores without bound, each packet re-stringifying
  the whole store into localStorage. New remote chest keys
  stop at 1024; existing chests always update.
- World-sync chat now gets the same caps as direct chat
  (24-char name, 180-char text, capped id) — the sync path
  rode in at the 2000-char bound and persisted.
- Boat break-grant coordinates are world-bounded like boat
  state; boat/drop ids must be capped strings (tombstone and
  drop keys were unbounded).
- No Jade files touched (index.html shell only).

## 0.0.0.168 — quality overhaul III: avatar/save data integrity

- Probe-confirmed: a peer state packet with a non-string
  avatar colour threw inside the broadcast handler
  (shade: c.startsWith is not a function). Avatars are
  whitelisted at the door now (cleanAvatar: hex colours,
  kind/accessory allowlists, capped name/seed/style), in
  makeCharacter, remote-player creation and save import.
- Avatar rebuild churn: alternating avatarSig spam rebuilt
  the whole character (canvas skins + geometry) on every
  100ms state packet. Rebuilds are rate-limited to one per
  2s per remote; the sig is left stale when skipped so the
  next packet retries.
- Imported saves: vox-avatar, custom-avatar colours and
  texture-pack entries are sanitised (kind allowlist, full
  base64 dataUrl — the old prefix-only check let a quote
  break out of the CSS url("…")), and the custom-avatar
  image check is full-base64 too.
- Falling blocks: mid-fall sand/gravel/anvils now travel in
  save exports (flushed at export), import/restore/remote
  coordinates are world-bounded like every other path
  (a crafted save could spawn them at 1e9), remote ids capped.
- No Jade files touched (index.html shell only).

## 0.0.0.167 — quality overhaul II: sliced chunk build + HUD stack

- Chunk-data generation ran unsliced in one frame (256 columns
  of terrain/underground/trees/structures) — the streaming
  spike thin meshing slices could not prevent. It is a sliced
  generator now, driven inside the same frame budget as
  meshing, abandoned if you walk away mid-build, with the
  edit overlay applied in the final slice so edits landing
  mid-build still win. Mesh slices halved (2 y-rows, 2 decor
  rows) for the same reason. world.stats() gains buildSlices/
  buildSliceMaxMs/buildActive.
- FPS meter sat on top of the chat/pause/players row when
  enabled (a top:6px override); it lives below the top row
  now, capped width. Effect chips (top:64px) slid under the
  camera button when 166 moved it down; chips now sit below
  the collapsed Online panel. Both hide in menu/inventory.
- No Jade files touched (index.html + js/world.js, Crimson's
  slices).

## 0.0.0.166 — quality overhaul I: HUD/menu measured overlaps

- Probe-measured (390x844 portrait + 844x390 landscape): the
  camera button overlapped the settings button by 8px and the
  Online panel sat under the camera button in portrait. One
  clean right-hand stack now: settings row, camera, Online.
- Hunger row was flush to the right screen edge in portrait
  (the centred-hotbar formula gave right:0) while hearts kept
  a margin; both rows now keep a 6px edge margin and stay in
  their half of the hotbar.
- Inventory open no longer leaves chat/fullscreen/settings/
  help/camera buttons floating over the panel backdrop.
- Portrait inventory: Sort/Drop squeezed the search box to
  "Sear"; the row is named (.inv-tools), buttons slimmed and
  search keeps a usable width. Badge glyphs (bed/door/chest)
  were tiny in 36px portrait slots — bigger now.
- Portrait menu footer overlapped the account panel; dropped
  in portrait (version is already in the subtitle).
- Visible keyboard focus outlines everywhere, and
  prefers-reduced-motion is honoured.
- No Jade files touched (index.html shell only). Note for
  Jade: the pause/players buttons in js/ui.js still have no
  aria-label/title (icon-only) — left for her slice.

## 0.0.0.165 — Azure: dropping / sorting inventory help

- Sort no longer strips data: potion and anvil-uses stacks were
  treated as plain, so the merge rebuilt them as {id,count} and
  lost the potion type / uses. They are special stacks now,
  like enchanted/named/mapped/damaged ones.
- Sort also tops up hotbar stacks already in place from the
  pack (layout untouched, counts only) and reports slots freed
  and hotbar items topped up instead of a bare "sorted".
- Drop button: long-press drops the whole selected hotbar
  stack (mobile Ctrl+Q); tap still drops one, or the held
  cursor stack.
- Drag ghost: badge items show their badge while dragging,
  not the atlas tile behind it — the bow's tile is planks,
  which is why dragging looked like it turned a bow into
  planks in Azure's video.
- No Jade files touched (index.html shell only).

## 0.0.0.164 — Azure: item models, the rest of the cards/cubes

- Continuing 163: every remaining flat atlas card and generic
  cobble-tile cube item now has a real model from one shared
  builder used in first person, third person and as drops, so
  the three cannot drift: apple/golden apple, coal/charcoal,
  raw iron/gold, iron/gold ingots, diamond/emerald/lapis,
  string coil, arrow, flint shard, cod/salmon raw+cooked,
  leather hide, mutton/pork/beef/rotten flesh, bone, bone
  meal/sugar/gunpowder/blaze powder/redstone dust piles,
  spider eye/fermented eye, sugar cane, paper, empty map/map,
  book/enchanted book, ender pearl, name tag, boat hull,
  slimeball, glass bottle/potion and nether wart.
- No Jade files touched (index.html shell only).

## 0.0.0.163 — Azure: item icons/models polish

- Rough/white items: feather was a flat snow-tile card, raw and
  cooked chicken were plank-tile cards, planks a pale cube and
  white wool a blank white cube. All four now have real models
  in first person, third person and as drops: feather with
  shaft + barbs, chicken drumstick with bone, planks as three
  stacked boards with seams/grain, wool as fluffy puffs.
  Inventory badges (feather/chicken) already existed.

## 0.0.0.162 — Azure: placeholder void/water + hand layering

- Ungenerated placeholder: beyond the loaded chunks the world was
  void (sky below the horizon) with the loaded area showing as a
  visible island/cliff, and the flat placeholder water sheet
  flooded ungenerated land so land vs ocean were indistinguishable
  — its hole was also pinned at 38 blocks (the shell read a
  render-distance export that never existed), slicing the sheet
  over loaded lowland on desktop/crowd settings. Replaced with a
  distant-terrain placeholder sampled from the same deterministic
  generation: hills, shores, desert, snow and sea continue past
  the loaded edge at near-real height/colour, fog-matched, one
  draw call, side skirts so there are no see-through gaps, tucked
  just under the real surface so loaded chunks layer over it.
  Cells skip any column whose real chunk is loaded, so while
  chunks stream it fills the ungenerated gaps inside render
  distance too instead of leaving void holes around the loaded
  island. Horizon alpha-fades into the sky; rebuilds are sliced
  across frames with a sample cache. Flat water sheet retired.
- Generation (Azure: islands ok, random dirt fix): grass tops
  no longer get the worn-dirt path contour that read as random
  dirt blocks scattered in grass — gentle grass tint variation
  only. Island ring unchanged. Generation changes apply to
  ungenerated/reset terrain; existing edit overlay is untouched
  until Azure resets the world.
- Fluids (Azure): flowing lava dropping into water now makes
  stone (Minecraft), alongside obsidian from a lava source and
  cobblestone from water meeting flowing lava; infinite-water
  2x2 refill verified headless. Clouds are one flat layer at
  y=72 (was scattered 76-94 with height jitter), thinner, and
  fade as the camera reaches the layer so they stop acting as a
  white filter. Lava lighting toned down: point light 11 -> 7,
  held lava bucket dimmer, lava shader glow reduced.
- Hand layering: the viewmodel has depth-test off, so render
  order is the depth — but every arm part shared one order and
  painted in scene-graph order, so sleeve/cuff drew over the
  fist/knuckles. Explicit stack now: forearm 996, cuff/wrist 997,
  palm 998, knuckles/thumb 999, held item 1000, dial 1000-1002,
  offhand shield board 999 with frame/boss 1000 and no depth
  writes in the offhand stack.

## 0.0.0.161 — Gold: sync/persistence + scattering too-close

- Persistence: local block edits saved on a 500ms debounce and DB
  edits on a 1.5s timer, with no flush on close — placing a block
  and closing/reloading at once lost it (probe-confirmed). Local
  edits now flush synchronously on pagehide/beforeunload/hide and
  the DB flush is kicked at the same time. Persisted edit coords
  are world-bounded on load like every other path.
- Sync: join-snapshot block edits are nearest-first within radius
  128 (was newest-first within 96 — a big house's older foundation
  fell off the 2500 cap, and a house past 96 from the joiner's
  spawn never synced). Guest edits remain local-only by design;
  they sync live + via this snapshot, account edits persist to DB.
- Scattering placement too-close: tree candidates at neighbouring
  6x6 cell edges could land 1-2 blocks apart (fused canopies,
  trunk in leaves). A deterministic priority rule now enforces
  >=3-block tree spacing on every client identically. Mob pack
  spawns no longer stack on the same cell or inside an existing
  mob. Note: tree spacing changes generated trees where no edit
  overlay covers them — update together.

## 0.0.0.160 — stuck input after alt-tab / app-switch

- Blur only cleared keyboard state. Holding right-mouse, the
  touch joystick, or touch hold-mine across an alt-tab/app-switch
  left mousePlace/joy/look.holding set (the up event fired in the
  other app), so on return the game kept placing blocks, walking
  or mining with nothing held.
- One releaseAllInput now runs on blur and on visibility-hidden:
  keys, jump/zoom/sprint, mouse mine/place, drag-look, breaking,
  bow/shield, joystick, touch look/hold-mine and pinch all reset.

## 0.0.0.159 — peer rev/coordinate poisoning

- Join-snapshot block cells (153) had no coordinate bound and an
  unclamped rev: a future rev stamped a cell forever (every legit
  later edit lost the rev compare) and cells at 1e9 persisted into
  the local overlay. Both now match every other remote path.
- Chest broadcasts: coordinates are world-bounded (far chests
  persisted + rode snapshots), and given slot revs are clamped to
  now even when rev=0 (a future slot rev blocked legit deltas
  for that slot forever via the baseRev guard).
- Mob state/loot/TNT/explosion and arrow/projectile visuals use
  the bounded-position check; mob hp is clamped on state updates
  (spawn already clamped); loot drop lists are capped and loot
  xp is clamped both ways (negative xp drained levels).
- Sync-request and ping spam guards: one settings/snapshot
  answer round per sender per 2s, pongs at most 4/s per sender
  (fresh-nonce spam made every client amplify broadcasts).

## 0.0.0.158 — corrupt-storage boot brick + imported-save XSS

- Probe found it: one corrupt `voxemere-placed-leaves` value threw
  at top level and the whole shell died (no VoxWorld/VoxSave, dead
  menu). It is now guarded + validated like every other store.
  Same class: chest revs stored as a non-object silently never
  persisted; the drops pagehide handler referenced `started`
  ~7k lines before its `let` initialised (TDZ throw on mid-boot
  close/reload); avatar catalogue storage reads were unguarded.
- Imported-save stored XSS: `vox-custom-avatar` from a crafted
  save was interpolated into `<img src="…">` innerHTML. Custom
  avatar + texture-pack data URLs must now be image data URLs
  (checked at import and at render), and avatar thumbnails use
  DOM `img.src`, not string interpolation.
- Save completeness: placed leaves, FOV and SFX volume persisted
  but never travelled in exports — imports lost leaf persistence
  (player leaves decayed) and those settings. They export now;
  imported leaf entries are sanitised/capped.

## 0.0.0.157 — ocean spawn fallback + ground-height cache

- Probe found it: safeSpawnNear with no legal cell in radius
  (open ocean, flooded build) fell back to seabed+1 — spawning
  underwater and drowning, against the strict spawn criteria.
  It now widens coarsely to 128 blocks looking for a legal cell,
  and the last-resort fallback is the water surface, never the
  seabed.
- groundHeight is cached per column (invalidated on any edit in
  that column and on world reset): the uncached 64-block scan ran
  per column in spawn search and mob/drop/shadow checks.

## 0.0.0.156 — menu/quit state cleanup

- Menu panorama entity hiding completed: thrown eggs/pearls, XP
  orbs, primed TNT, falling blocks, particle bursts and the
  fishing bobber/line now hide in the menu too (the 147 list only
  had mobs/drops/boats/arrows, so quitting mid-action left them
  frozen in the panorama); rejoining unhides everything.
- Quit to menu now closes an open inventory and chat and cancels
  held mine/place/bow-draw/shield-block, so none of it leaks into
  the menu or fires again on rejoin.

## 0.0.0.155 — remote payload hardening

- Peer state packets are validated at the door: missing/NaN or
  absurd positions are dropped (last good remote kept) instead of
  throwing in the broadcast handler or poisoning the remote with
  NaN (lerp/locator/map) forever.
- Remote username (24 chars, control chars stripped), version,
  gamemode (allowlist), facing/speed/velY/pitch, held item id,
  locator colour (hex only), health and ping are all cleaned or
  clamped; respawn positions and block-pop cells must be finite.
- Received chat now matches the sender's own 180-char cap (peer
  text was unbounded and persisted x50 into localStorage), and
  addChatMessage bounds name/text on every path.
- Online panel repaints when a locator colour or the list
  objective changes (its change signature ignored both).
- Displayed version was stuck at 0.0.0.148 (title, menu, footer,
  version-tag — batch bumps only touched the JS constants); all
  displays now sync from __VOX_VERSION at boot.

## 0.0.0.154 — spawn criteria + worldspawn commands

- Spawn criteria tightened (Azure): support must be a solid FULL
  block, feet+head cells completely unobstructed air, no water.
- /setworldspawn snaps to the closest valid cell and reports it.
- New /resetworldspawn: world spawn = closest valid cell to
  0, 0, 0, broadcast to everyone.
- /resetworld: clearSpawnpoint now actually exists in game.js —
  the old worldspawn no longer lingers in memory after a reset;
  everyone respawns at the closest valid cell to 0, 0, 0.

## 0.0.0.153 — house-cluster sync fix

- Join snapshot now carries block edits near the joiner (per-cell
  revs, newest first, capped): guest-built houses were broadcast
  live but never reached late joiners or anyone who missed the
  broadcast — the snapshot only had chests/drops/boats.
- Periodic world_blocks region resync every 60s while joined, so
  missed broadcasts/DB writes heal without moving or reconnecting.
- Reset-epoch guards clamp to now / reject far-future epochs, so a
  fast-clock peer can't filter out everyone's edits.

## 0.0.0.152 — inventory span bug, interior placement, lava FPS

- Drag cursor chip showed literal `<span class="bucket-badge">`
  HTML (textContent + badge markup) — now plain emoji + name.
- Interior/roof placements: entity-intersection test used an
  inflated centre-distance box; now exact AABB overlap, so clear
  cells beside your head/body accept blocks again.
- Lava/sand FPS: glow-light scan shrunk and capped, fluid BFS
  budget and sim radius capped.
- Mobile dropping: Drop button beside Sort (held stack, else one
  of selected hotbar item); Q still works.
- Export chat now reports entry count/size and warns if the save
  looks too small to contain player/inventory.

## 0.0.0.151 — menu panorama at spawn, roof placement

- Menu panorama now stands at eye height on the validated world
  spawn (wherever it was reset/created/joined) with a slow pan,
  instead of orbiting 12 blocks out through terrain.
- Menu chunk streaming and the ocean placeholder centre on the
  panorama spawn (were centred on the saved player position, so
  the menu showed unloaded terrain under a placeholder sheet);
  placeholder hidden until chunks around spawn load; menu chunk
  generation gets a bigger frame budget.
- Roof placement: hardcoded y<48 caps (placement, doors, trees,
  rain/sky scans) raised to the 64 build height, with a clear
  "Build height limit" message. Placement into own head/body was
  already refused (132); added push-out to the nearest legal cell
  if a player somehow ends up embedded (remote place/piston).

## 0.0.0.150 — build height, mountains, clouds/fog, culling

- Build height 48 → 64 (roofs were hitting the ceiling).
- Terrain: mountain ranges in high-continent areas (peaks ~44,
  beyond 70 blocks from spawn), snow line raised to match.
- Clouds raised above build height (y76+), translucent, dimmer;
  clear-weather fog pushed out (near 48 / far 96).
- Rendering culling: chunk bounding spheres tightened to chunk
  maxY; transparent chunk meshes frustum-culled (were always drawn).
- Auto-update countdown 10s → 6s so old builds don't linger.

## 0.0.0.149 — layering, ocean placeholder, save/export fixes

- Layering scale fixed: vignette/underwater/damage/fire filters now
  sit below the HUD (z 3–6; damage was 60, fire 55 — both washed
  over the GUI). Water filter tints the world only.
- Ocean placeholder plane now has a hole over loaded chunks (real
  water blocks own the near field), edge + horizon fade, calmer
  sparkle; it no longer floods dry low land or doubles block water.
- Account save (Violet failed on 147, Jade fine): auth/RLS errors
  (401/403/42501/PGRST301) refresh the session and retry once;
  profile username-taken (23505) retries with a suffixed name;
  nested non-finite values sanitised out of the payload.
- Export save: anchor appended to DOM, blob URL kept 2 minutes,
  visible fallback download link + Copy save JSON button in
  Settings (detached-anchor click was ignored on mobile).

# Voxemere 0.0.0.148 — water/lava bodies, terrain/structure gen, entity spawning

Azure: ocean water/lava bodies, terrain/structure generation,
entity spawning updates (147 was full, so next batch).

World gen (js/world.js, deterministic, edits overlay still wins):
- SEA_LEVEL=12 real water blocks fill seas/lakes/rivers (genBlock +
  buildChunkData agree); seabed sand/gravel, sand shores.
- Rivers carved by channel noise + lake basins in terrainHeight,
  connecting inland water to the ocean.
- Volcanic lava pools on low hot ground; deep lava pockets y<=3.
- Biomes: desert (sand, treeless), wetland, plains; rocky peaks
  stone/snow h>=30.
- Caves: noise tunnels y 3..h-5 via shared undergroundBlock (ores
  unchanged), never breaching surface skin or spawn clearing.
- Structures per 72-cell (62% candidate, flat dry land, >36 from
  spawn): hut (plank/log/glass/door/bed/furnace/chest/crafting/
  torch), ruin (mossy/cracked stone brick, glow heart, chest),
  well (cobble ring, water, posts, slab roof). Stamped in chunk
  build, structureBlock in genBlock, structureNear exported.
- Note: gen water is static source blocks; placed-water flow sim
  unchanged (sea won't flood a dug channel by flow, oceanAt swim
  still applies).

Entity spawning (index.html): pack spawns 2-4, biome weights
(wetland chickens/pigs, shore chickens, desert sparse), villagers
only at huts (keep), passive spawn avoids remote players too,
squid mob (model/drops cod/depth-holding swim/suffocates ashore)
spawns in open water, cave hostiles spawn underground by day.
Caps raised slightly (owned passive 8, flock cap +4).
148b steer: spawn-island ring guarantees ocean ~32 blocks from
spawn (measured); bow viewmodel smaller (group 0.56, bow 0.95,
drawn further/low), hand placement lower-right with gentler arm
rotation and calmer bob/sway/swing/equip animation.

# Voxemere 0.0.0.147 — presence/spawn/bow/hand/PvP polish (Azure feedback)

Azure via Violet + screenshots 2026-12-26 18:45 (52-60 FPS): players
in world before pressing join; world spawn weird between players /
illegal places; arrows/bows/hand bad, hand still a cube, particles
squares, white cube, PvP knockback/damage/animation/death/respawn
all suck.

Presence (index.html): wantMultiplayer set only by Play/Guest
(start(true)); Enter/Space, canvas tap/drag, joystick, jump/camera/
pick/sprint/offhand no longer auto-start; joinWorld/auth/reconnect
gate on the flag; leaveWorld clears remotes/online panel/presence
immediately (untrack before removeChannel, no hang-linger);
menu panorama hides mobs/drops/boats/arrows too.

Spawn (js/world.js + shell): isSpawnSafe/safeSpawnNear — solid
non-hazard support (not leaves/fence/gate/bed/door/trapdoor/TNT/
fluid), full 0.6x1.8 box clear via pointInShape, feet/head dry,
ring search preferring close/similar-height/unoccupied (remote
players + mobs avoided, no stacking). spawnPoint validated;
respawnAtSpawn respects /setworldspawn; teleport centres floored
cells and nudges illegal/occupied destinations; saved positions
embedded by later builds step to nearest legal cell (legit cave/
swim/fall untouched); dead-before-reload validated.

Hand/bow/arrow (index.html): fist = palm + 4 knuckles/fingers +
thumb, stronger face shading, less emissive wash; bow limb thicker,
drawn pose lower/further/profile, fists 0.47 scale low/right clear
of crosshair, nocked arrow thicker dark shaft + steel tip + red/
white fletching; arrow mesh bigger/readable, spawn 0.35 ahead
wall-clamped (point-blank no longer starts past mob/inside wall),
exact segBoxT wall blocking, full-draw 9 HP + crit 1, crit sparkle
small/sparse, tip-only stuck embed, stuck arrow falls when its
block is mined, remote stuck despawn 4s, hidden trail line removed,
spectator can't draw.

Particles/white cube: soft round sprite for motes/death poof/hearts
(untextured Points = giant squares near camera, Azure screenshots);
block debris gets irregular chunk mask + smaller size. White cube
identified: dropped pale block (white wool/snow) with one near-blank
tile on all faces beside a chicken egg — now per-face top/side/
bottom tiles, face shading, edge outline.

PvP (index.html + covered js/game.js, announced to Jade): hitmarker
on landed melee/arrow hits; sprint knockback x1.45 and falling crit
x1.5 vs players (mobs already had both); knockback only when damage
actually lands (i-frame hits launched anyway); onHurt now receives
knockback so damage-direction points at the attacker, not nearest
mob; remote bow-draw state broadcast + TP bow pull; join grace
20s->8s, respawn protection 12s->6s and ends when you attack;
death screen radial fade; respawn centred/validated.

# Voxemere 0.0.0.146 — account save root-cause fix (Azure priority)

Root cause (live-introspected 2026-12-26 with the public publishable
key, no secrets): live player_state = id uuid, pos jsonb, inventory
jsonb, health integer, spawn jsonb, xp integer, updated_at
timestamptz. No `position` column (42703 on select), no
hunger/gamemode/settings/ender/score columns. Client upserted
`position`, so every signed-in upsert was rejected; guests never
touch player_state, hence "whenever I log into account". Repo
schema.sql also declared `position`, diverging from live.

Fix (index.html + supabase/schema.sql; Jade js/game.js/js/ui.js
untouched): payload sends only live columns (pos, not position),
pos/yaw/pitch backed up inside inventory jsonb, health/xp rounded +
clamped finite, spawn sanitised; unknown-column error strips that
column, retries once, remembered per session; single-flight upserts
with pending-latest (no out-of-order overwrite), backoff retry
2s..30s gated against the 5s timer, force paths attempt immediately;
failures surface code+message in chat once per distinct error
(profile save failures too, was console-only). Restore: a failed
READ no longer marks dbRestoreSettled (old code then overwrote the
unread account row) — DB writes stay blocked, read retries with
backoff, row applied only if newer and no live progress to revert.
schema.sql aligned to pos + position->pos migration + explicit
grants (RLS alone doesn't grant privileges) + per-operation own-row
policies; grants added for profiles/world_blocks fresh setups.
window.VoxSave.status() diagnostics. Tests: loop146/test146.js
signed-in mock (payload columns/types, pos restore, transient-error
retry, unknown-column strip, read-error blocks writes then recovers,
single-flight latest-wins). Honest: real signed-in write not tested
(no account credentials used); live schema verified by introspection
and the exact payload columns select cleanly against it.

# Voxemere 0.0.0.145 — brewing + potions deep batch

Quality loop after 144. index.html/js/world.js/js/audio.js/README/
UPDATE-REPORT/version; no Jade files touched (game.js/ui.js untouched —
effects reuse VoxGame.applyEffect/heal/damage).
- New ids: brewing stand 234 (shaped block, pickaxe, piston-immovable),
  glass bottle 235, potion 236 (kind in slot metadata
  `potion:{type,lvl,secs}`, like map/ench/uses — plumbed through
  cleanSlot/invAdd/merge/cursor/chest/drops/broadcast/save/death/
  explosion spill; a plain 236 cleans to a bottle, potions never
  stack), sugar 237 (cane), nether wart 238 (cleric trade appended +
  fishing treasure), blaze powder 239 (2 per glow block), fermented
  spider eye 240 (eye+sugar+wheat).
- Stand recipe 3 cobble + powder (blaze-rod substitute); bottles
  3 glass -> 3. Fill on a water source or the sea (bucket rules);
  drink returns the bottle, works from offhand, eat anim + gulp sound.
- Panel lists every affordable brew (1 ingredient + 1 powder fuel,
  up to 3 bottles, Minecraft stand slots; instant like the furnace).
  Chain: water -wart-> awkward -sugar/feather/carrot/spider eye/
  apple/golden apple/glow-> speed/leaping/night-vision/poison/
  healing(+4)/regeneration/absorption. Redstone extends, glow
  enhances to II (never both, enforced), fermented eye corrupts
  speed->slowness, healing/poison->harming (-6, II -12).
- New brew/drink synth sounds. Simplifications, documented in
  help/README: substitutes for rabbit foot/golden carrot/glistering
  melon/ghast tear/mushroom/blaze rod until a Nether exists; no
  splash/lingering; instant brewing; 1 powder per brew batch (not
  Minecraft's 20-charge fuel meter).
Tests: loop145/test145.js (see below). SwiftShader proxy; Azure phone
verdict needed (panel portrait fit, bottle fill feel, drink/effect
feel, FPS). Ember: Jade announcement covers 145; for her slice,
brewing stand/bottle/potion/sugar/wart/powder/fermented-eye /give
names join the earlier list (by-ID meanwhile), and slot.potion must
ride serialisation like uses/ench/name/map.

---

# Voxemere 0.0.0.144 — /resetworld [seed] (Azure request)

## Usage (exact)

- `/resetworld` — arm a reset to the **same seed** (fresh terrain,
  all builds gone). Nothing happens yet.
- `/resetworld 12345` / `/resetworld anyword` / `/resetworld random`
  — arm a reset to that seed (numbers wrap to int32, words are
  FNV-1a hashed, `random` rolls one).
- `/resetworld confirm` (or `/resetworld 12345 confirm`) within
  30 seconds — actually do it. Confirming without arming, with a
  different seed, or after 30s is refused with instructions.
- `/seed` — shows the current world seed (existing command, now
  reads the live seed).

## What it does

- Broadcasts `{seed, epoch}` to every online client; each clears
  edits/chests/drops/mobs/boats/projectiles/fire/redstone state,
  regenerates terrain from the seed, and respawns its player at
  world spawn. Inventories, XP and ender chest are kept.
- Seed + epoch persist in localStorage (`voxemere-seed-v1`, read by
  world.js before terrain generation) and ride save export/import.
- Players offline during the reset converge on rejoin: the join
  handshake carries `{seed, epoch}`, a newer epoch applies before
  any chest/drop snapshot, and a joiner with the newer epoch
  re-broadcasts it once. Stale clients cannot resurrect the old
  world: DB rows and remote edits stamped at/before the epoch are
  ignored in world.js, and any signed-in client deletes pre-epoch
  `world_blocks` rows (guests rely on the epoch guard + a signed-in
  peer's delete, since RLS delete is authenticated-only).
- Bed/world spawn points are forgotten (they pointed into the old
  world). No permission/op model exists yet, so the two-step
  confirm is the safeguard — anyone who can type the command can
  reset, same as `/kill @a` today.

## Files

- `index.html` — command, confirm flow, broadcast + join-sync,
  entity/chest clearing, DB row deletion, autocomplete entry, help.
- `js/world.js` — mutable persisted seed, `resetWorld()` primitive,
  epoch guards on DB fetch / remote single / fill / bulk edits.
- `README.md`, `UPDATE-REPORT.md`, `version.json`.
- Jade's `js/game.js` / `js/ui.js` untouched. Note for Jade:
  `/seed` already reads `world.seed`, which is now a live getter;
  `world.resetEpoch` + `window.VoxReset` are exposed if commands
  want them; autocomplete merges a shell `resetworld` entry until
  game.js lists it natively.

## Verification

- Headless test `loop144/test144.js`: confirm safeguard refusals,
  same-seed reset clears edits/chests/drops/mobs and respawns,
  new-seed reset changes terrain + persists across reload,
  word/random seed parsing, epoch guard rejects pre-reset remote
  edit + DB row, join-sync payload carries seed/epoch.
- SwiftShader proxy only — Azure phone verdict still needed for
  reset feel (chunk regen hitch) and a real two-client reset.

---

# Voxemere 0.0.0.143 — pistons + repeaters deep batch

Quality loop after 142. index.html/js/world.js/js/audio.js/README/
UPDATE-REPORT/version; no Jade files touched (game.js/ui.js untouched).
- Pistons: normal 216-219 + sticky 220-223, facing encoded in the id
  (stairs-style, horizontal only), head 224 is world-only and its
  presence IS the extended state. Placement faces the placer.
  Powered piston pushes up to 12 blocks (Minecraft limit); fragile
  redstone/crops/torch/cane/sapling break and drop (owner-only drop,
  no dupes), bedrock/obsidian/extended pistons/containers/tables/
  doors/gates/trapdoors/bed refuse. Entities in the path (local
  player, owned mobs) are shoved one block. Sticky retract pulls one
  block back, except on a short pulse (<250ms leaves it, Minecraft).
  Mining the head takes the whole piston (sticky stays sticky);
  orphan heads pop. New piston thunk sound (extend/retract pitch).
- Repeaters: 225-228 + powered 229-232, floor-mount, output faces
  away from the placer, arrow + twin torches show direction/state.
  Diode: reads only the cell behind it (source/powered wire/repeater
  pointing in), ~0.2s delay, then powers the front cell at full
  strength — a fading wire refreshes back to 15, chains carry signal
  past the 15-wire limit, and a repeater can drive a piston/lamp/
  door/TNT directly. Use on a repeater explains direction/delay.
- Slimeball 233: fishes up as junk (no slimes yet, documented);
  piston + slimeball crafts the sticky piston. Piston recipe is
  Minecraft's (3 planks + 4 cobble + iron + dust); repeater recipe
  substitutes torches for redstone torches (3 stone + 2 torches +
  dust, documented in help/README).
- Simplifications, documented: horizontal facing only (no up/down
  pistons), fixed repeater delay (no 1-4 tick cycling/locking), no
  quasi-connectivity, containers/doors immovable rather than
  breakable, slimeball source is fishing until slimes exist.
Tests: loop143/test143.js ALL PASS — piston sound, placement facing
(piston toward / repeater away at three yaws), lever circuit pushes
stone+dirt and retracts leaving them, 13-block line refuses then
extends at 12, bedrock refuses, torch in the path breaks and drops,
sticky push/pull, short-pulse leaves the block, player shoved one
block, repeater refreshes wire 1 -> 15 and lights a lamp, diode
ignores front/side power, repeater delay (dark immediately, lit
after), slimeball in fishing junk table, zero page errors.
Screenshot v143-game (extended sticky piston pushing stone;
repeater/lamp verified by block state in the same scene).
SwiftShader proxy; Azure phone verdict needed (piston look/feel,
push shove, repeater arrow readability, FPS with a machine).
Ember: Jade announcement covers 143 (142 announced at 142).

# Voxemere 0.0.0.142 — redstone circuitry deep batch

Quality loop after 141. index.html/js/world.js/js/audio.js/README/
UPDATE-REPORT/version; no Jade files touched (game.js/ui.js untouched).
- Wire: redstone dust (200) is now placeable on a solid floor as wire
  (flat dust mesh, arms toward neighbours, brightness by power level,
  pops/washes away without support, zero hardness, /fill//give/map/
  tooltip). Power BFS: source-adjacent wire = 15, -1 per step, steps
  one block up/down; registry = edit listener + 6s rescan, circuits
  tick within ~26 blocks of a player, computed from blocks on every
  client so both players agree with no extra sync.
- Sources: block of redstone (203), lever 209/210 (stick+cobble, use
  to flip, clack sound), stone button 213/214 (1 stone, 1s pulse,
  stale-press safety revert), stone pressure plate 215 (2 stone,
  powered while player/partner/animal stands on it, edge clicks).
- Consumers: redstone lamp 211/212 (4 dust + glow block; lit lamp is
  a real light in chunk bake + point-light scan), doors/trapdoors/
  fence gates open/close on power edges (manual toggle still works
  between edges; closing never into an entity, retries), TNT primes
  on the rising edge. State ids are world-only, drop base items,
  pick-block maps back.
- Simplifications, documented in help/README: lever/button/plate
  floor-mount only (no wall orientation), no repeaters/comparators/
  pistons/dispensers yet, wire steps ignore cut rules.
Tests: loop142/test142.js ALL PASS — leverclick sound, lever off/on/
off (wire 15 decaying to 8, lamp lit/dark, door open/shut both
halves), decay 15->1->0 at the limit, button 1s pulse, pressure
plate stand/step-off, wire step-up (level 14), unsupported wire
pops, powered wire primes TNT, zero page errors. Also fixed a
pre-existing door bug found by the test: toggling one door half
popped the other half in support reconciliation (duping a door drop
in survival) — partner half may now be any door state id.
Screenshot v142-game (powered wire, lit lamp, open door, lever).
SwiftShader proxy; Azure phone verdict needed (wire look/brightness,
lever/button/plate feel, lamp light, FPS with a big circuit).
Ember: Jade announcement covers 142 (141 announced at 141).

# Voxemere 0.0.0.141 — trees/XP deep batch

Quality loop after 140. index.html/js/world.js/js/audio.js/README/
UPDATE-REPORT/version; no Jade files touched (game.js/ui.js untouched).
- Oak sapling (new id 208): leaves drop it at 5% (MC; apple/stick/
  string kept), plants only on grass/dirt, pops if support goes,
  crossed-plane mesh, flammable, zero hardness, in creative palette/
  /give//fill/map/tooltip. Grows into a full oak (trunk 4-6, ragged
  canopy, only replaces air/leaves) via random tick in farmTick or
  bone meal at 45% (consumed either way, MC).
- Leaf decay: felling a log (mine or explosion) queues unsupported
  canopy — BFS through leaves to a log within 4 steps keeps it (MC);
  decay is staggered, rechecked (a replaced log saves it), drops
  leaf loot, broadcast. Player-placed leaves are marked persistent
  (localStorage, MC rule); leaves placed before 141 are unmarked —
  only log-removal triggers decay, no ambient scan, so old builds
  are safe unless their logs are felled.
- Grass spread: dirt with air above beside grass (incl. diagonals/
  one-step) turns to grass on the farm tick (MC random tick).
- XP orbs: ore/mob/furnace/trading/breeding XP now drops as glowing
  orbs (MC denominations, gravity, bounce/rest, 7.25-block magnet,
  collect pop with rising pitch, 5-min life, merge-at-cap so XP is
  never lost; Mending applies on collect). Commands/grindstone stay
  instant. Orbs are local to the earner (peer sees drops, not orbs).
Tests: loop141/test141.js ALL PASS — xporb sound, leaf table
(sapling/apple/stick/string), sapling grows oak (6 logs/49 leaves),
blocked sapling refuses, farmTick grows, 49-leaf canopy queued and
fully decayed while placed leaf persisted, grass spread dirt->grass,
orbs 25 = 17+7+1 magnet-collected for exactly +25 XP, zero page
errors. Screenshot v141-game (grown oak, level 1). SwiftShader proxy;
Azure phone verdict needed (sapling drop rate feel, decay speed vs
treehouses, orb magnet/chime, FPS).
Ember: Jade announcement covers 141 (140 announced at 140).

# Voxemere 0.0.0.140 — lightning/fire/anvil/effects deep batch

Quality loop after 139. index.html/js/audio.js/README/UPDATE-REPORT/
version; no Jade files touched (game.js/ui.js/world.js untouched).
- Lightning: was a full-screen flash with no strike anywhere. Now a
  strike lands at a real point near the player (mostly 10-36 blocks,
  16% close), jagged bolt mesh, distance-delayed thunder + close
  strike crack (new audio), 5 HP + ignition inside 3 blocks, roof
  shelters, ignites flammables, primes TNT, damages mobs. Originator
  broadcasts 'lightning' so both see the same bolt; each client
  applies own player damage, originator damages mobs (no doubles).
- Block fire: flint & steel ignites flammables (leaves/wool/crops/
  cane 2-4s, wood 8-15s burn times); spread 4 ticks/s (up fastest,
  leaves 2.2x), cap 96 cells, rain on exposed cells + adjacent water
  extinguish, standing in fire ignites player/own mobs, fire lights
  TNT. Igniter simulates spread/burn-out (block consumed, broadcast
  setBlock); peers get 'fire' visual + own ignition. Flame planes
  envelop the cell, shared geometry/material, crackle positional.
- Anvil prior-work penalty (Minecraft): uses count per item, penalty
  2^uses-1 added to repair/combine costs (both items on combine),
  >=40 refused Too Expensive (creative exempt), rename doesn't raise
  it, grindstone disenchant/combine resets it (and grindstone now
  offers the reset even with no enchantments). uses plumbed through
  cleanSlot/armour/invAdd/transferStack/drops (payload, save/restore,
  merge equality, grant, pickup)/chest+death+explosion spills.
  Panel shows penalty + true costs, buttons disable at 40+.
- Effects HUD: active effects were invisible. Bedrock-style chips
  top-right, 4x/s poll, DOM rebuilt only when the set changes.
Tests: loop140/test140.js ALL PASS — strike/crackle sounds exist,
leaves ignite/spread/burn out consuming blocks (9->5 leaves, centre
gone), rain extinguishes exposed planks (block survives), close
strike 20->15 HP, roof strike no damage (landed y38), strike primes
TNT + ignites planks, anvil penalty 0->1 costs 1 then 2 levels
(60->59->57, uses 2), penalty 63 Too Expensive + grindstone resets
uses/ench, uses=3 survives drop+pickup, effects HUD speed+regen
chips show then clear, zero page errors. Screenshot v140-game (fire
spreading along leaves wall). SwiftShader proxy; Azure phone verdict
needed (strike frequency/damage feel, fire spread vs builds, HUD
placement portrait, FPS).
Ember: Jade announcement covers 140 (135-139 announced at 139).

# Voxemere 0.0.0.139 — mining/mobs/enchanting/sleep/perf deep batch

Quality loop after 138. index.html/js/audio.js/README/UPDATE-REPORT/
version; no Jade files touched (game.js/ui.js/world.js untouched).
- Mining: material dig ticks (digstone/digwood/digdirt/digsand/
  digglass synth in audio.js) replace the UI click on every crack
  stage; airborne mining penalty x0.2 (Minecraft; flying/creative/
  swimming/ladder/boat exempt, stacks with the aqua penalty);
  stone tool speed 3.5 -> 4 (Minecraft); zero-hardness blocks
  (torch/ladder/TNT/cane/redstone dust/crops) cost no durability.
  VoxMining hook (digSoundFor/toolSpeed/start/stop/breaking).
- Enchanting: strong offers carry a second compatible enchantment
  (tier 3 always, tier 2 at 15 shelves; deterministic from the
  offer seed, conflicts skipped, books stay single), shown in the
  panel and the result message.
- Mending: gainXP loops over all damaged equipped Mending pieces
  until XP or damage runs out (was one random piece, remainder
  levelled you with broken Mending gear still worn).
- Mobs: fall damage on landing (ceil(fall-3), babies half,
  chickens flap-exempt, water landing resets); despawn checks
  distance to every player, not just the owner (a mob beside Gold
  vanished when owner Azure walked off); hostile natural spawns
  respect torch/glow/lava light within ~7 blocks (lit base safe).
- Explosion: chest/barrel in the crater spills contents as drops
  + clears/broadcasts the store (mining already spilled;
  explosions silently ate everything inside).
- Sleep: creative/spectator remotes no longer block checkAllSleeping
  (they never need to sleep; the skip could soft-lock).
- Perf: farmTick scans one rotating 17-wide x-slice per 4s tick
  (12,495 vs 40,817 getBlock measured), growth chance x3 to keep
  the rate, hydration cached per farmland cell per tick; force
  still scans all. VoxFarm.scanned() diagnostic.
Tests: loop139/test139.js ALL PASS — dig sounds exist + mapping,
stone speed 4, grounded penalty 1 / airborne 0.2 (jump while
mining), tier3 bonus enchant offered + applied (2 enchants on
item), tier1 no bonus, mending repairs held+offhand (100 XP,
both full, 0 XP leaked to levels), chest seeded 5 diamonds via
real transfer then TNT blast spilled all 5 + store cleared, cow
dropped 10 blocks: fall 9.96, dmg 7, hp 10->3, farm sliced scan
12,495 < 45% of full 40,817, zero page errors. Screenshot
v139-game. SwiftShader proxy; Azure phone verdict needed (dig
sound feel, airborne mining, enchant bonus, mob falls, FPS).
Ember: Jade announcement covers 135-139 (last announced was 134).

# Voxemere 0.0.0.138 — world/lighting/audio/menus/combat/perf deep batch

Quality loop after 137. No guests work. index.html/js/world.js/
js/audio.js/README/UPDATE-REPORT/version; no Jade files touched
(game.js/ui.js untouched — combat hooks are shell-side).
- Lighting/world: held torch/glow/lava-bucket dynamic light (either
  hand, flicker); baked chunk glow now includes lava (stronger,
  redder) + ender chest (dim purple), torch/glow collected first so
  a lava lake can't starve the cap; pooled glow scan no longer
  treats an unlit furnace as a light, ender chest dim purple,
  vertical scan +-8 (shaft torches); stars/sun/moon fade under
  rain-grey sky (shell publishes __voxSkyGrey).
- Weather/audio: rain hidden under an opaque roof (cached shelter
  check), looping filtered rain noise (muffled indoors, louder in
  thunder), real thunder synth delayed after a double-strike
  lightning flash (was the UI error beep); new swing/hit/crit
  sounds (melee was the UI click); positional play(name,{vol,pan})
  + playAt() distance/bearing for mob voices, egg cluck, creeper
  fuse, explosions; iOS 'interrupted' context resume.
- Combat (shell hooks): falling crit x1.5 + particles/sound,
  full-charge grounded sword sweep (1 dmg to crowding mobs),
  sprint-hit knockback boost, mob i-frames 0.4s (weaker/equal hit
  ignored, stronger lands, env ticks bypass); heldItem hook reads
  slots not the cached hotbar.
- Menus: Sound volume + FOV (60-100) sliders in Settings, persisted
  vox-sfx-vol/vox-fov, included in profile settings sync/restore;
  FOV offsets sprint/fly/water/bow/zoom behaviour instead of
  replacing it.
- Perf: duplicate world sky dome removed (r220 dome drawn first,
  then fully overdrawn by the shell r420 dome every frame — full-
  screen fill tax); getBlock chunk-first + last-chunk locality
  cache (loaded chunk data is authoritative on every edit path;
  cache invalidated on unload); avatar thumbnail characters
  disposed instead of leaked (25 skins).
Tests: loop138/test138.js ALL PASS — new sounds exist, positional
far silent, rain loop runs, held torch 5.3 / dirt 0, furnace glow
[0,0] / ender [3,0], shelter true+rain 0.11 vs exposed false+0.52,
sfx/fov persist+apply, i-frames 10->7->7->2, sweep neighbour 8->7,
crit 12 dmg, getBlock cache correct, zero page errors. Screenshots
v138-settings/combat. SwiftShader proxy (ema ~185ms software GL);
Azure phone verdict needed (held-light cost, rain/thunder feel,
crit/sweep feel, FPS).

# Voxemere 0.0.0.137 — models/animations/mobs/inventory/crafting/perf deep batch

Quality auto loop after 136. No guests work. index.html/README/
UPDATE-REPORT/version only; no Jade files touched.
- Inventory cursor stack (Minecraft): left-click pick whole / place /
  merge / swap, right-click pick half + place one, double-click
  gather (immediate next click only — pick-half/place-one/merge was
  misfiring as gather, fixed), shift-click quick-moves kept, Sort
  button (merge + category/name order, hotbar untouched), cursor
  chip follows pointer, closing/tab-switch returns the stack, and
  the cursor rides in the save (restored into the pack) so reload/
  autosave can't eat it.
- Crafting: shift-click = craft max that fits the pack, Craftable-
  only filter, plain ingredients spent before named/enchanted/mapped
  (recovery-compass craft used to eat a named compass in the
  selected slot), no crafting XP (was a plank->stick XP farm;
  Minecraft), overflow drop called out in the action bar.
- Smelting fuel plan: coal/charcoal first at 8 items each, coal
  block only for >=24 remainder or as sole fuel (was: 9 items burned
  a 64-item block), one click smelts everything the fuel covers,
  XP per item (0.7 avg), fuel shown on the row.
- Chest/barrel/ender: right-click moves half, Take all / Put all
  (pack only, hotbar stays), transferStack maxMove + null-slot guard.
- Mobs/animations: head look-at nearby player (clamped/smoothed),
  tail wag (cow/pig/sheep/chicken, faster in love/follow), stride
  amplitude eases + scales with speed (legs snapped straight at
  stop), body+head bob together + idle breathing, spider splayed
  leg yaw preserved (animate overwrote it), zombie alternating
  reach, skeleton draw arm to cheek (was past vertical), villager
  sway, creeper swell preserves base scale, mob-mob separation,
  sheep eat grass -> dirt + wool regrow, remote mob leg speed from
  measured movement (was binary), swing no longer overrides bow/
  block/eat arms, hurt flash restores exact emissive (armour trim/
  crown gem glow was zeroed forever after first hit).
- Drop models: gear/food/torch/dial drops use the real held model
  (dropped sword was a grass-tile cube), block stacks show 1-3
  offset copies by size, traverse dispose.
- Perf: renderInventory one counts snapshot + craftable precomputed
  (sort comparator re-ran invCount/syncInv per comparison, ~500
  syncs/render), syncInv no longer re-cleans armour/offhand every
  call, craft/smelt batched (one save+render per batch, was per
  ingredient), hotbar DOM built once + updated in place, drop merge
  scan 4x/s with cheap prechecks (was O(n^2)/frame with JSON
  compares), settled-drop floor cache 1s, enderman stare raycast
  120ms throttle, creeper LOS exposure 160ms cache.
Tests: loop137/test137.js ALL PASS — cursor pick/place/half/one/
merge, double-click gather 35 + close-returns, sort merge 64+6
hotbar untouched, shift-craft-max 40 planks/0 logs/XP delta 0,
named compass kept, craftable filter 111->1, smelt 20 cobble+1 coal
+1 block -> 8 stone block saved / 40 cobble+block -> 40 stone,
chest put-all/half/take-all, hurt-flash emissive 0.32 restored,
dropped sword 4 model parts + 40-stack 3 copies, mob separation
1.02 blocks, spider leg yaw near base, head lookYaw 0.94, zero page
errors. Screenshots v137-craft/mobs/look. SwiftShader proxy; Azure
phone verdict needed (cursor feel on touch, mob life, FPS).

# Voxemere 0.0.0.136 — hand/bow/models/physics deep batch

Azure: hand/bow/animations/models/physics suck, make actually good.
Code only (guests stopped), Education reference local only (animation
values, no assets). index.html/README/UPDATE-REPORT/version only.
- FP arm rebuilt: sleeve forearm diagonal to corner, per-face
  shading, wrist, fist+thumb+finger wrap at the item seat; left arm
  for offhand. Was bare plank + wristband, fist invisible.
- Held models bigger/distinct: sword taper+guard+fuller, pick curved
  prongs, axe wedge+edge+poll, shovel spade, hoe lip, shears, flint
  arc, torch stick/head/flame flicker, dial r.135->.175, block
  .21->.30, shield x1.3.
- Bow: recurve flexes at pull buckets, tube string tip->nock, arrow
  meets string, grip wrap/tip caps, both fists while drawing, idle
  diagonal -> drawn forward, full-draw shake, release snap/recoil,
  smoothed raise. Arrow inherits shooter velocity, low-draw spread,
  full-draw crit trail.
- Viewmodel anim: Education walk bob (x sin, y -|cos|), breathing,
  sqrt swing chop, equip dip, eat-to-mouth, swim stroke, fly trail.
- TP: held/offhand are real models (tpBuildHeld; bow string+arrow
  track draw), camera 6.4->4.6, blob shadow smaller/softer, poses:
  walk counter-rotation, sprint pump/lean, rise/fall flail, fly
  trail-back, swim pitch-follow, bow draw-arm-to-cheek, land crouch.
- Physics: ground accel 11/stop 13 (~0.35 slide), air steering
  capped-accel + light drag (knockback/sprint momentum preserved),
  sprint-jump +1.7 boost, gravity 0.94 rise/0.82 apex/1.14 fall,
  swim look-pitch depth + shore-exit boost, sprint-swim 5.2,
  fly 11/21 + vertical 10, knockback pop/shake, smooth eye height,
  view bob, hurt shake, fly/fall FOV.
Tests: loop136/test136.js ALL PASS — jump height 1.238 blocks,
walk 4.32 b/s, stop slide 0.297, knockback travel 1.8 blocks
(VoxHandles.applyKnockback was missing — mob/arrow KB silently
dropped, now exposed), sword viewmodel scale 0.66, bow raise
bowK~1 pull 1, arrow fired + snap, TP camera 5.04, zero page
errors. Screenshots base-* vs v136b-* + v136-test-*. SwiftShader
proxy (airtime dilated); Azure phone verdict needed.

# Voxemere 0.0.0.135 — quality/perf (no guests/village)

Azure stopped guests/village work; this batch is quality/perf only,
index.html/README/UPDATE-REPORT/version — no Jade files touched.
- Glow scan cache: 21x21x10=4410 getBlock every 600ms even standing
  still -> rescan on >=3-block x/z or >=4 y move at old cadence, on
  near edit invalidation (torch placed/mined within 13 blocks), or 5s
  safety sweep for fluid-placed lava. Flicker unchanged per-frame.
  Scan count in VoxLights.scans()/__voxPerf.glowScans.
- Menu panorama: spawn/worldspawn lookup cached 1s, groundHeight
  cached per camera cell (was a 48-deep column scan + settings read
  every frame); prefers-reduced-motion holds a still framing.
- Frame allocations: animate state + armour ids scratch objects,
  armour fast path, numeric shadow key (no string concat), boom
  scratch vectors/ray objects, camera-near-mob abs precheck +
  squared distance, __voxPerf object reused.
- Sky/cloud/fog/mote colours + exposure recomputed only when the
  day/dusk (1/64) / weather / night-vision bucket changes; sun
  direction, water time, positions stay per-frame. Fog colour
  restored on surfacing.
- Dial/map overlays: cached DOM nodes, write-on-change display/
  class/label, skipped while tab hidden.
- Update banner: countdown was one decrement per 15s check while
  claiming 10s (focus/visible calls sped it randomly) — now a real
  1s timer, snooze stops it, version fetch throttled to 8s.
- Short-landscape account panel: max-height calc(100dvh-52px),
  internal scroll, Avatar button no longer clipped at the edge.
Tests: loop135/test135.js ALL PASS — panorama scans 5->8 in 3s
(ground 7->12 per cell), account panel bottom 356/390 with Avatar
reachable, __voxPerf identity stable, torch glow on after near edit
with stationary scans flat (3->4 safety sweep) and move rescan,
third-person boom 6.89, compass dial label, update countdown
10->8 in ~2.2s and snooze stops it (second close handler was
stopPropagation-bypassing snooze — fixed), reduced-motion panorama
still, zero page errors. SwiftShader proxy; phone verdict needed.

# Voxemere 0.0.0.134 — quality/perf (village tail)

Village reports tail (battle-royale/REPORTS.md + CHAT-LOG.md, Ember):
descent deaths, placement fiddly, alwaysday not holding, water pour,
drowning/suffocation, latency — addressed across 128-133; no new
village reports in Ember since the 133 announcement. Village is
finished only when Azure says so (his rule); this batch is quality/
perf, not a finish claim. Azure phone retest pending: fps/water/
fullscreen on 133+.
- Fast governor: old cadence was one 0.1 step per 4s at any severity,
  so at video FPS (6-17, EMA 60-166ms) the 0.65 floor took ~12s to
  reach. Now >100ms: 0.8s cadence, 0.2 step, 0.6 floor; >65ms: 1.5s,
  0.15 step, 0.65 floor; >40ms unchanged. Recovery unchanged.
- Crowd entry pre-cap: scale capped 0.9 the moment crowd mode turns
  on (touch >=4 remotes); governor up-steps restore it with headroom.
- Shadow-on-edit: debounced 250ms shadow refresh for edits within 28
  blocks (fluid churn excluded); village building shadows no longer
  wait up to ~5s for the sun bucket.
- Throttles: glow scan slow cadence at >=4 remotes (was >=6);
  mesh-count scene.traverse 1s -> 5s.
- Owned-mob anim LOD >25 blocks (1-in-3, summed dt, position synced
  every frame, hidden >64 like remote mobs).
- Menu panorama (Azure): camera orbits world spawn (worldspawn setting when set); player model/blob hidden and step/survival/mob/drop updates frozen pre-Play — no character randomly spawned at spawn behind the menu, no menu fall/damage/save side effects. Internal pos remains only the chunk-streaming anchor; Play restore decides the real spawn.
index.html/README/UPDATE-REPORT/version only; no Jade files touched.
Tests: loop134/test134.js ALL PASS — menu panorama at spawn (0.5,17.01,0.5) camera r12, player/blob invisible, pos frozen 3s, panorama cleared on Play, governor scale 0.6 under 150ms EMA, shadow-on-edit counter fired, crowd 4 remotes RD2 scale<=0.9 draws78, mob LOD spawn, zero page errors. SwiftShader proxy; phone verdict needed.

# Voxemere 0.0.0.133 — video frame-by-frame fixes

From Azure's videos 82 (landscape, online 7-10, 9-17fps, ping 779-2807ms, tint flicker on land) and bd (portrait->fullscreen, online 5-6, 6-17fps, Azure ping 2676ms, half-screen blue for ~3s).
- Fullscreen half-blue: first resize reported stale portrait dims, second pass still stale under crowd load, no later event. Added settle-poll (2.5s) + 500ms frame-loop size watchdog; recovery guaranteed.
- Underwater tint flicker on land: tint used third-person camera position; boom dipping below sea level tinted the screen. Now player-head based.
- Ping seconds: every peer pongs and each overwrote the value, plus random 0-250ms pong delay — displayed ping was the slowest peer. Now first pong per round (seq-guarded), EMA, no random delay, immediate first ping.
- FPS at online 5-6: crowd mode required >=6 remotes, videos had 4-5. Threshold now 4 (render distance 2, 512px shadows, 150ms state), governor floor 0.65 under sustained >65ms EMA.
- Water invisible/pillars/flying in videos: water was the 132 shader fix (videos predate it); pillars are guest builds; flying toggles were double-tap.
Tests: loop133/test133.js ALL PASS (resize watchdog heals forced half-blue canvas, tint land/underwater, ping first-pong 40ms vs slow 2667ms ignored, crowd at 4 remotes). SwiftShader proxy; phone verdict needed.

# Voxemere 0.0.0.133 update report

132 water/trapping priority (Azure screenshot: 14/11fps, online
11, water invisible super broken; guests trapped 1x1 corners).
Root cause of invisible placed water/lava: since 0.0.0.121 the
fluid fragment shaders contained the literal text ${noiseGLSL}
instead of the interpolated noise chunk — both ShaderMaterials
failed to compile and rendered nothing. Ocean plane has its own
shader and kept working, masking it. Fixed in js/world.js (Jade
file, announced). Also: ocean plane DoubleSide (surface visible
from underwater) + alpha 0.72; fluid sim guaranteed at least
every 0.6s (crowd mesh budget starved it, placed water never
flowed at online 11); fluid-only remeshes no longer blocked by
sliced dirty queue except the actively-slicing chunk; through-
cell (door/ladder) water not skipped by the dry-chunk early exit.
Water physics/pose: water never forces crawl (deep=swim,
shallow=wade, crouch=sneak-wade); buoyancy floats at surface
(was constant -0.85 sink: idle swimmers submerged, shore escape
hard); swim pose pitches with body lift so head stays at
waterline.
Trapping (Azure: shouldn't be possible without trapdoors/
moving blocks): entity-aware building — solid placement,
scaffold, door placement and door/trapdoor/gate closing all
reject intersecting any player (local+remote) or animal AABB
(boats/drops don't block; placing under yourself mid-jump still
works). Collision push-out (depenetrate in resolveMovement):
entities overlapping solid eject along smallest penetration,
up-biased, so falling/remote/closed blocks can't wedge guests
in 1x1 corners.
Tests: loop132/test132.js ALL PASS — pool source+flow present,
no shader compile errors, placement-intersect detected, push-out
ejects (y25->26), crouch shallow = wade not crawl, ocean found,
zero page errors. Screenshots v132-water-pool-flow.png (pool +
flow channel visible), v132-ocean-surface.png,
v132-underwater.png (surface from below + tint),
v132-swim-pose.png (head at surface). Honest: SwiftShader
proxy, crowd phone FPS verdict still needed.

131 sliced meshing/poses/creative/quality (Azure away, auto loop;
no new village reports in Ember — last word was the 130 note).
Sliced meshing (js/world.js, Jade file, announced): meshChunk is
now a generator yielding every 4 y-rows / decor rows / upload /
fluid stage; scheduler drives ONE job inside a budget that scales
with frame interval (60fps ~4ms, 30fps ~8ms, low-FPS cap 10ms,
hole chunks x1.6). Edits mid-slice bump dirtyGen and the chunk
stays dirty on completion; unload cancels the job. First cut
deadlocked when player movement re-sorted the dirty list and the
active job stopped being first — caught by test, fixed by always
driving the active job first. Dry chunks skip both fluid scans.
meshSlices/meshSliceMaxMs/meshActive in stats().
Poses (index.html) from Minecraft Education 1.26 vanilla
humanoid/player animation values (degrees only, no assets):
holding -18deg + halved swing (was none), sneak 28deg torso /
legs counter-rotated / head level / body -2px, shield -20deg
(was -72), bow both arms -90deg (draw was -129), eat -60deg +
11.25deg bob (was -123), attack chop formula peak ~-50deg,
riding legs -72/arms -36, swim legs 17.2deg, walk arms =
legs/1.4, head pitch ~full. Holding state passed for local +
remote.
Creative: catalogue categories All/Blocks/Tools/Food/Items,
destroy-held slot, touch pick-block button (creative only),
0.15s break-repeat delay so hold-mine can't delete a wall a
block per frame, place repeat 0.2s, fly/creative toggles on
action bar not chat. Quality governor: recover 2s up-steps at
<14ms EMA, degrade only >40ms sustained (was symmetric 4s/34ms).
Tests: loop131/test131.js ALL PASS — pose angles measured
(holding -17, sneak 28/-28/-28, shield -20, bow -90/-90,
riding -72, eat -49, attack -40 at k~0.3), categories filter
166->48 tools, destroy-held clears slot, pick button visible,
288-block teleport sliced streaming settles 22s proxy (37
chunks, 1225 slices, queue+dirty+job drain), 49-edit burst
drains, zero page errors. Honest: SwiftShader proxy,
meshSliceMaxMs ~25ms is software-GL CPU; phone verdict needed.

130 streaming/village (Azure away, auto loop): world meshing
spikes were faces x up to 96 glow/torch points per chunk remesh
(torch-lit village = worst case), per-face fbm column noise, and
colTop border scans through getBlock; scheduler was flat
one-remesh/frame in insertion order with data-build on separate
frames and fluid BFS stacked on mesh frames — at crowd FPS that
starved streaming into holes then burst. Fix (js/world.js, Jade
file, announced): glow spatial grid (27 buckets, identical
result), per-column noise cache, interior colTop direct scan,
nearest-first dirty priority (edited before new), budget-filled
remeshes, pipelined data-build in leftover budget, fluid sim
deferred off heavy mesh frames, meshMs/dirty diagnostics in
stats. Starter kit village/descent-ready for fresh guests
(stairs/slabs/ladders/torches/tools/apples in hotbar;
table/chest/door/bed/water bucket in pack; saves untouched).
Crafting: x10 bulk button capped by materials, immediate
refresh (chips/disabled were stale), action bar not chat.
Scaffold descent: sneak + look steeply down + place solid block
with no face in reach lays a feet-level step ahead; aimed
placement unchanged. Tests: loop130/test130.js ALL PASS —
starter kit exact, bulk stairs 32 planks -> 5 crafts (+20
stairs, UI refreshed/disabled), scaffold dirt placed stack
64->63, 288-block teleport streaming settles (37 chunks, queue
+dirty drain, loadedRadius 3), 60-torch chunk remesh drains.
Honest: SwiftShader proxy meshMs ~36ms is software-GL CPU, not
phone; phone FPS/streaming verdict needed.

# Voxemere 0.0.0.129 update report

129 crowd perf/placement (Azure away, auto loop): character limbs
were 6-material BoxGeometry = ~36 draw calls/player, 12 guests
430+ draws before mobs/terrain — the real 3fps bottleneck, not
fill rate. Fix: per-character face atlas (1 draw/limb), accessory
boxes merged to one vertex-colour mesh, box() Lambert not PBR,
crowd shadow casters gated >14 blocks (blobs remain, near real
shadows + pixel floor kept — quality recovery, not potato).
State broadcast wall-clock scheduled (capped-dt timer = seconds
of ping at low FPS), crowd ~7/s, interpolation 12->16/s.
Tap-place priority over tap-punch when holding a block aimed at
a block; placement failures explain on action bar (stack-unchanged
reports). Respawn grace 5s->12s (spawn tower descent deaths).
Plus ChatGPT-relayed crowd advice: remote LOD near/med/far
(anim full/10/s/5/s, far armour/accessory/held hidden, nameplates
5/s), clouds merged ~42 meshes->2 tiled draws, crowd mode
(touch >=6 remotes: render distance 2 + matched fog, 1 glow
light, particle cap 8; restores when crowd thins), diagnostics
in __voxPerf + F3 (draws/tris/meshes/render/mp/world/crowd).
Version check: live index and version.json both 128 — the
127-vs-128 report was a stale cached client. Jade file touched:
js/world.js (setRenderDistance only, announced in Ember).
Tests: loop129/test129.js ALL PASS — 12 remotes close at spawn:
144 draw calls, 37k tris, crowd mode + RD2 on, placement stack
64->63, state cadence frame-bound in proxy. Honest: SwiftShader
~3.9fps proxy (software GL, not phone), phone FPS verdict needed.

# Voxemere 0.0.0.128 update report

128 world-rule sync (Azure priority: /alwaysday not syncing, night returns, guests die; same /weather clear). Root cause: /alwaysday broadcast an EMPTY world-settings payload peers rejected as stale — only the time jump landed, cycle kept running. Weather/time-anchor were never persisted, so reload lost weather and re-froze at epoch-now; one-responder join sync could answer from the stale peer alone. Fix: atomic full world-settings broadcast for alwaysday/weather/time, persisted vox-weather + vox-time-anchor restored on init, expired weather clears instead of restarting, expiry broadcasts, every peer answers settings-only join sync (newest wins, heavy snapshot still one-responder), sleep-skip syncs. No Supabase world-state table exists (profiles/world_blocks/player_state only), so broadcast+local+join-responder; defaults unchanged (cycle on, clear). Jade files touched: js/game.js (announced). Tests: loop128/test128.js.

# Voxemere 0.0.0.127 update report

127 perf/anim (Azure 3fps screenshots): governor floor/step/recover, point lights 5->2 touch, world mesh budget 2ms/1 chunk, DOM intervals, crowd anim; pose redo walk/run/swim/fly/bow/eat/sneak/attack + skeleton. Honest: headless proxy only, phone verdict needed.

126 chat/saving (Azure): chat send queue+retry+history persistence+world-sync history dedupe; player_state health/xp rounded for integer columns (fractional health failed whole upsert silently), errors surfaced; gamemode/flying/settings in local+DB save and restored; guest stores keyed to persistent guest account not tab session; auth-late join retry; inventory changes debounce-save to account.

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


Verified: loop122/test122.js headless ALL PASS (version, chat sink, particles cap, inventory/crafting, chest, help fit portrait+landscape, camera boom, arrow speed/damage, respawn hotbar, landscape hotbar, zero page errors). Screenshots v122-*.png (menu, animals hyperreal/education, inventory/crafting/chest/help/chat/settings portrait, HUD/inventory/help landscape, third-person portrait, boom).
Jade file touches: js/game.js only (death kill-feed duplicate removed, fast regen, addExhaustion/saturation export). js/ui.js untouched. No Mojang assets committed.


## 0.0.0.124
Creative/spectator HUD (no hearts/hunger/armour/air/XP) + crowd perf (remote/mob stagger+cull, avatar 4s, 5/s state, 512 shadow/3 glow touch crowd, adaptive pixel ratio).

## 0.0.0.125
Multiplayer churn/perf: timer heartbeat independent of rAF, 20s
presence/state leave grace, silent reconnects (recent-id memory),
single-flight reconnect removing zombie channels, per-tab signed-in
net ids, one world-sync responder, ping 15s, crowd state 4/s +
avatar/meta on-change, deeper/faster touch crowd pixel-ratio.
