# Voxemere

A simple browser voxel game inspired by early Alpha-era block games.
Working title and game :P

**Version 0.0.0.9**

## Play

Play it in a browser via GitHub Pages, or open `index.html` locally.

You can always play as a guest. Log in with an account for multiplayer
and a saved avatar.

## What's new in 0.0.0.9

- New generative music: sparse piano-ish pentatonic pieces with soft
  pads and reverb, long silence gaps between pieces, calmer minor-key
  pieces at night. Music toggle + volume in the menu (remembered on
  your device). All original, synthesised live — no audio files.

## What's in the game

- Chunked procedural voxel terrain with hills, trees, sand, snow and an
  underground — generated deterministically on your device, so the world
  is effectively endless
- Break and place blocks, synced live in multiplayer and saved between
  sessions (only your edits are stored, never the generated terrain)
- Hotbar, inventory and crafting (try turning a log into planks)
- Day / night cycle that everyone sees at the same time
- Synthesised sound effects and gentle generative music (no audio files)
- First-person and third-person cameras (press **V** / **C**, or the
  CAMERA button on touch devices)
- Email accounts, saved avatar customisation, nameplates, online list
  and chat

## Controls

- **Desktop:** WASD / arrows to move, mouse to look, Space to jump,
  Shift to sprint, left-click to mine, right-click to place,
  1–9 / scroll for hotbar, **E** for inventory
- **Mobile / tablet:** virtual joystick, drag to look, JUMP / SPRINT /
  CAMERA / MINE / PLACE buttons, tap hotbar slots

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
- [ ] Health, combat and fall damage
- [ ] Water, mobs, weather
- [ ] Friends list and private worlds
