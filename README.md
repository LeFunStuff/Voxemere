# Voxemere

A simple browser voxel game inspired by early Alpha-era block games.
Working title and game :P

## Play

Open `index.html` in a browser, or enable GitHub Pages for this repository
(Settings → Pages → deploy from the `main` branch) and visit the Pages URL.

You can always play as a guest. Multiplayer needs the one-time setup below.

## Multiplayer, accounts and avatars

Voxemere uses [Supabase](https://supabase.com) for:

- **Accounts** — email + password sign-up and log-in, with email confirmation.
  Passwords are handled only by Supabase Auth; Voxemere never stores them.
- **Avatars** — each account has a saved profile with a username and avatar
  (top / trousers / accent / skin / hair colours, plus headband, hat or crown).
- **Multiplayer** — Supabase Realtime presence and broadcast, so logged-in
  players see each other move in the same world, with nameplates, an online
  list and simple chat.

### One-time setup

1. Create a free project at <https://supabase.com> (this needs your own
   Supabase account).
2. In the Supabase dashboard, open **SQL Editor**, paste in
   [`supabase/schema.sql`](supabase/schema.sql) and run it. This creates the
   `profiles` table with Row Level Security, so players can only edit their
   own profile.
3. Open **Project Settings → API** and copy the **Project URL** and the
   **anon / public** key.
4. Paste them into [`config.js`](config.js) and commit.

   The anon/public key is designed for browsers and is safe to publish when
   Row Level Security is on. **Never** put the `service_role` key in
   `config.js` or anywhere in this repo — it bypasses security rules.

5. Optional: in Supabase **Authentication → Providers → Email**, choose
   whether new accounts must confirm their email before logging in.
   In **Authentication → URL Configuration**, set your site URL to your
   GitHub Pages URL so confirmation links return to the game.

## Current prototype

- Basic player physics: gravity, jumping (with coyote time and jump
  buffering), smooth acceleration and friction
- Smooth first-person and third-person cameras (press **V** / **C**, or the
  CAMERA button on touch devices)
- Always-blue sky with sun glow and drifting stylised clouds
- Infinite grey baseplate that follows the player
- Vibrant, saturated, clean graphics with soft shadows
- Animated blocky player character (walk cycle, air pose, squash-and-stretch)
- Email accounts, saved avatar customisation and multiplayer (see above)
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
