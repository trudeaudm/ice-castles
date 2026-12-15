# Ice Castles — Guest Park Guide

A mobile-first web app for guests inside the park: a pannable park map with markers,
QR-code scanning and other trail activations, and progress that survives between
visits without anyone making an account. Content is organized as **Location → yearly
Adventure**, with one active adventure per site (e.g. `/NHAdventure`).

Built to be boring where it counts (plain Node, no build step, no framework) and
opinionated where it matters (the map, the scan moment, the passport).

---

## Run it locally

```bash
npm install
npm run seed     # NH adventure + 15 sample markers + one working hunt
npm start
```

- Guest app → http://localhost:3000/NHAdventure
- Admin dashboard → http://localhost:3000/admin. Leave the sign-in name empty and use the owner
  password: `letmein`, or whatever you set in `ADMIN_PASSWORD`. Then add users in the Users tab.

No database to install. With no `DATABASE_URL` set it writes a SQLite file to `./data`.

`npm run seed` prints every scan code to the terminal. Tap the scan button in the app
and type one into the "Or type the code" box to test the game loop without printing signs.
One sample stop uses a **multiple-choice** activation instead of a QR scan.

---

## Deploy to Render

1. Push this repo to GitHub.
2. In Render: **New +** → **Blueprint** → pick the repo. `render.yaml` creates the web
   service and a Postgres database, and wires `DATABASE_URL` between them.
3. Set two environment variables on the service:
   - `ADMIN_PASSWORD` — the owner's recovery password (see **Who can do what** below). Render generates one; find it under the service's Environment tab and change it if you like.
   - `PUBLIC_BASE_URL` — your final URL, e.g. `https://icecastles.onrender.com`. This is the origin baked into printed QR codes, so set it *before* you print anything.
4. First deploy runs the migration automatically. To load the sample park, open the
   service's Shell and run `npm run seed`.

Tables are created on every boot if missing, so schema changes ship with a normal deploy.

---

## Who can do what

Everyone signs in to the admin under their own name and password. An owner adds people in the
**Users** tab and gives each a role:

| Role | Can |
| --- | --- |
| Editor | Draw maps of their own, and look at everything else |
| Publisher | Also change what guests see, and put a map live |
| Owner | Also add, change and remove users |

**What guests see** is markers, trails, journey stations, season text and settings, which season
is active, and the map picture. Only publishers and owners can change any of it, and the server
refuses everyone else. Changes to markers, trails, the journey and settings reach guests straight
away. The admin shows an editor all of it as view only.

**Putting a map picture live** takes more than that. A publisher types their own password again
each time, whether they are publishing a new map, putting an older one back, or changing a
season's map artwork by hand in Settings. Five wrong passwords in a row lock that name out for
five minutes, and longer each time after.

**The owner recovery password** is `ADMIN_PASSWORD` on the server. Sign in with the name left
empty and that password to get in as an owner without an account. It is how the first users are
added, and the way back in if every owner forgets theirs. Keep it to the owners: anyone who
has it can do anything. It cannot be changed from the admin, only on the server.

## Maps

A park has one shared **park map**, which owners look after, and any number of maps that belong
to the people who draw them. In the Draw tab, the Map picker opens any of them. Everyone can
open everyone's maps and copy one into a map of their own. Only the person a map belongs to
can change it. Reference images belong to the park, so every map is traced over the same ones.

Every map that goes live is kept in the **History** tab: the picture guests saw, the drawing it
was baked from, who published it and from which map. A publisher can put any of those pictures
back live. Anyone can open any of those drawings as a new map of their own. The newest 100 are
kept per park (`MAP_HISTORY_KEEP` changes that), and the one that is live is never dropped.

Only a park's published picture is served to the public. Reference images and the history sit
behind the admin sign-in.

**A note on plans:** the free web service sleeps after inactivity, so the first guest of
the night waits ~30 seconds for a cold start. For a live park that's worth the $7/month
starter plan. The free Postgres tier expires after 90 days — fine for testing a season,
not for a second one.

---

## How the pieces fit

```
server/
  index.js        Express app, static hosting, /s/:code and /:location/s/:code
  adventures.js   Location → Adventure helpers + challenge awarding
  db.js           One data layer, two engines (SQLite locally, Postgres on Render)
  schema.js       Tables + migration into the adventure tree
  seed.js         Sample NH adventure content
  routes/
    public.js     Guest API: bootstrap by location/year, scan, challenge
    game.js       Guest API for the game under /play: names, runs, leaderboards
    admin.js      Admin API + QR generation + printable sign sheet
public/
  index.html      Guest app shell
  app.css         Design system and every component style
  js/
    api.js        Store, guest token, adventure path, offline scan queue
    map.js        Leaflet wrapper + journey-mode filtering
    scanner.js    Camera QR scanning, falls back to typing the code
    app.js        Routing, sheet, panels, challenges, the award sequence
  admin/          Dashboard (own HTML/CSS/JS)
  play/           Winter Guardians Rescue, the 2D game (one page)
  vendor/         Leaflet + jsQR, self-hosted so the park works offline
  assets/         Placeholder park map artwork
```

### Location → Adventure

Each **location** (e.g. NH, Montreal) has yearly **adventures**. One adventure per
location is **active**. Public short URLs resolve to the active package:

- `/NHAdventure` → active NH adventure
- `/NHAdventure/2026` → that specific year (kept around as an archive)

Admin can create a new year, build its map/content, then **Set active** when the
season opens. Old adventures stay in the CMS and stay inert.

### The map, and why coordinates are pixels

The map is a single image rendered through Leaflet with `CRS.Simple`. Marker positions
are stored as **pixel coordinates on that image**, not lat/lng. A marker at `x=1420,
y=1060` sits on that pixel at every zoom level.

When the real park artwork replaces `public/assets/park-map.svg`, **keep the same
width and height** and every marker stays where you put it. Different dimensions?
Update them in Settings and re-drag.

Guests can toggle **trail mode** on the map to hide amenity pins and focus only on
stops that belong to an active hunt.

### Anonymous guests

On first load the app asks the server for a guest token, stores it in `localStorage`, and
sends it on every request. Progress lives server-side against that token, scoped to the
adventure they opened. No accounts, no email, no personal data.

### Activations (how a stop completes)

Trail stops are no longer scan-only. Each stop has a `challenge_type`:

- `scan` — physical QR / typed code (default)
- `acknowledge` — tap to confirm
- `code_entry` — enter a code from the stop
- `multiple_choice` — pick the right answer
- `reflection` — leave a short note

QR scan codes are never sent to the client for scan-type stops. Non-scan challenges
are completed through `POST /api/challenge`.

### Two kinds of QR entry

Physical signs encode `https://your-url/NHAdventure/s/ABC123` (or `/s/ABC123`, which
redirects into the right adventure). That means:

- **Phone camera app** → lands on the app with the scan already applied. No install step.
- **In-app scanner** → faster for guests already playing, keeps them in the loop.

Both paths hit the same endpoint. Scans are idempotent.

### Offline

Cell service in a field in New Hampshire is not a given. A service worker caches the shell
and the map artwork, and scans taken while offline queue in `localStorage` and replay the
moment signal returns.

### Winter Guardians Rescue (the game)

A 2D platformer served from `/play`, opened full screen over the guest app. It is one
self-contained page (`public/play/index.html`) for phones and computers.

- **A reward, not a way through.** The game is not offered at the Builder's Monument (it was
  until mid-December 2026; `builder_game_at` holds those older plays and is no longer written).
- **Realms open with the park quest.** Each guardian a guest awakens in the park opens that
  guardian's realm in the game. No realm is open before that. An awakened guardian's page has
  a button straight into their realm, and My Journey shows a game card once the first one is
  earned. Opened realms stay open for that guest at that park on later visits.
- **After the Throne.** A Winter Keeper gets the extended version of every realm (the realm
  itself followed by a longer, tougher stretch; `EXT_SCRIPTS` in the game page), along with
  the timed five-realm quest, the leaderboards and the secret realm. The timed quest and the
  boards use the standard realms.
- **Medals.** Each realm has gold, silver and bronze time targets (`MEDAL_S` in the game page).
  They are first guesses; tune them from the realm times in the `game_realm` and `game_score`
  events. Extended realms have their own targets and their own snowflake counts.
- **Music.** One looping piece per realm plus a title piece, written as notes in the game page
  and played by the browser's synthesiser. There are no sound files.
- **Who the player is.** The Castle Quest guest. The game sends the same `x-guest-token`
  and has no IDs of its own. Leaderboard names are generated by the server
  ("Brave Penguin 42"); guests pick again with the dice button and never type one.
- **Leaderboards.** Two boards (fastest quest, 100% completion) per adventure, so each park
  and each season has its own. The server keeps each guest's best time.
- **Checks on times.** Times come from the guest's browser. The server notes when a quest
  starts and refuses a time longer than the real time since then, any realm under ten
  seconds, and parts that don't add up. It is still an honor-system board, not a secure one.
- **Language.** The game is written in English and has a French layer (`FR` table at the top
  of the game page) that swaps text as it reaches the screen, the same way the site does. The
  app passes the guest's language with `?lang=`. Generated names are shown French-style
  ("Pingouin courageux 42"). A test fails if a story line, sign or name word lacks French.
- **Where it is offered.** `GAME_VENUES` (default `nh`). Set it to `nh,mtl` on the server to
  offer the game in Montreal.

Routes are in `server/routes/game.js` (`/api/game/...`), rules in `server/game.js`, tests in
`scripts/test-game.js`.

---

## Using the dashboard

Use the **Location / Adventure** selectors in the header. Everything you edit (map,
markers, trails, settings, signs) belongs to the selected adventure.

**Map tab** is the fast path. Click open ground to create a marker. Drag to move.
New markers start as **drafts**.

**Trails tab** builds hunts. Each stop has a token, hint, and activation type.
Trails can be paused without deleting guest progress.

**Signs tab** generates QR codes scoped to the adventure's location slug.

**Set active** makes the selected adventure the one `/NHAdventure` (etc.) serves.
**New year** creates a fresh empty adventure under the current location.

---

## What's deliberately not built yet

- **WKI storyline screens** (Threshold, Guardians, Builder's Monument, Heart of Winter badge) — content model + activations are ready to host them
- **Role-based admin users** — shared password is enough for a two-person ops team
- **File uploads** for marker photos — still URL fields
- **Nicknames** — API exists; nothing in the UI asks yet
- **Ordered hunts** — position stored, not enforced
- **Adventure duplication** — create a new year, then copy content by hand for now
