# Voxemere

A simple browser voxel game inspired by early Alpha-era block games.
Working title and game :P

## Play

Play it in a browser via GitHub Pages, or open `index.html` locally.

You can always play as a guest. Log in with an account for multiplayer
and a saved avatar.

## Multiplayer, accounts and avatars

Voxemere uses [Supabase](https://supabase.com) for:

- **Accounts** — email + password sign-up and log-in, with email confirmation.
  Passwords are handled only by Supabase Auth; Voxemere never stores them.
- **Avatars** — each account has a saved profile with a username and avatar
  (top / trousers / accent / skin / hair colours, plus headband, hat or crown).
- **Multiplayer** — Supabase Realtime presence and broadcast, so logged-in
  players see each other move in the same world, with nameplates, an online
  list and simple chat.

## Current prototype

- Basic player physics: gravity, jumping (with coyote time and jump
  buffering), smooth acceleration and friction
- Smooth first-person and third-person cameras (press **V** / **C**, or the
  CAMERA button on touch devices)
- Always-blue sky with sun glow and drifting stylised clouds
- Infinite grey baseplate that follows the player
- Vibrant, saturated, clean graphics with soft shadows
- Animated blocky player character (walk cycle, air pose, squash-and-stretch)
- Email accounts, saved avatar customisation and multiplayer
- Desktop controls: WASD / arrows, mouse look (pointer lock), Space to jump,
  Shift to sprint
- Tablet / mobile controls: virtual joystick, drag to look, JUMP / SPRINT /
  CAMERA buttons

## Roadmap

- [ ] Voxel terrain (grass, dirt, stone, wood, leaves, sand)
- [ ] Break and place blocks (synced in multiplayer)
- [ ] Hotbar / simple inventory
- [ ] Trees, hills and water
- [ ] Day / night cycle
- [ ] Health and fall damage
- [ ] Friends list and private worlds
