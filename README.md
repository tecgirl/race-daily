# Race Daily

A self-hosted daily checklist for a teen, with parents as admins, styled as a cyberpunk HUD: near-black screens, neon yellow and cyan, notched panels and monospace type throughout. Tasks are grouped into color-coded sections, ranked by priority and drag order, and checked off each day. It's deliberately low-pressure: no points, streaks or penalties.

It's one small Node.js server with **no dependencies** and no build step. The page loads nothing from other sites: fonts and the drag-and-drop library ship with the app. Data is saved as JSON files on the server.

Current version: **2.5.8** (see [CHANGELOG.md](CHANGELOG.md)).

## Screenshot

![Race Daily checklist](docs/screenshots/race-daily-checklist.png)

*Shown on a demo install with sample data.*

## Look and feel

Inspired by Cyberpunk 2077's interface, kept clean rather than busy.

- **Dark HUD:** a near-black background with a faint cyan grid and a light scanline overlay.
- **Neon accents:** signal yellow for titles and key numbers, with a slight red and cyan offset on the headline like a misaligned screen. Cyan, magenta, green, orange and purple mark the sections, and each section's color runs down its cards.
- **Hard edges:** panels, cards and buttons have clipped corners instead of rounded ones, with thin outlined borders.
- **Monospace everywhere:** [Share Tech Mono](https://fonts.google.com/specimen/Share+Tech+Mono) for the headline and big numbers, [JetBrains Mono](https://www.jetbrains.com/lp/mono/) for everything else. Labels are uppercase with wide letter spacing, like readouts.
- **System-status details:** a blinking green light beside a "NET LINK // ONLINE" status line, and an "R" in a notched yellow frame as the browser-tab and home-screen icon.
- **No alarm colors on the list:** high priority is yellow and past-due is orange. Red is kept for actions like Log out and Delete, never for the teen's own progress.
- **Responsive:** long labels switch to short forms ("WEDNESDAY" → "WED") only when the screen runs out of room, and the tab bar tightens on small phones.

## Features

- **Checklist:** color-coded sections of task cards. Tap to check off; checkmarks reset at midnight on each device's own clock.
- **Priorities and ranking:** High / Med / Low tags (tap to change) and drag-to-rank within a section. Switch between **My order** and **Priority**.
- **Today card and Up next:** "5 of 13 done" with a progress bar, plus the three highest-priority things still to do.
- **One-off to-dos with due dates:** stay on the list until checked off. Due labels read "Due today", "Due Thu" or "Past due · Nov 27", and urgent ones move to the top. Finished ones go to the **Done** view, where they can be restored or deleted.
- **Quick add:** the **+ Add** button at the right end of the tabs opens it. It closes with the same button, the ×, or Escape, and stays open while you add several.
- **Section types:** each section is a *Daily checklist* or a *To-do list*.
- **Optional tasks:** show every day but don't count toward the daily total.
- **Parent checks:** a task can require a parent to confirm it before it counts.
- **Vacation mode:** pauses chosen sections (school, chores…) with an optional end date. Paused days never count against the player.
- **The player's own lists:** the player can create and edit their own sections and tasks under **My Lists**, without being able to change the parents' setup.
- **History:** a **Trends** view (2, 4 or 12 weeks: best days, time of day, most consistent sections, written to point out good patterns only) and a **Day by day** view.
- **Roles:** Admin, Parent, Viewer and one Player (see below). "View as <player>" previews exactly what the player sees.
- **Works on any browser,** desktop or phone, and can be saved to a phone's home screen with its own icon.

## Accounts and roles

Managed by the Admin on the **Team** tab (shown as "Team <player name>").

| Role | Can do |
|---|---|
| **Admin** | Everything. Created on first visit; the only account that can add, remove or change accounts. |
| **Parent** | Edit tasks, sections and settings; handle parent checks. |
| **Viewer** | See the checklist and history; can't change anything. |
| **Player** | The one person the checklist is for (only one allowed). Checks things off, sets priorities and order, quick-adds and edits their own lists. |

## Running it

Needs **Node.js 18 or newer**. Nothing to install.

```bash
npm start          # same as: node server.js
```

Open `http://localhost:3000`. The first visit shows **First boot**: create the Admin account right away, then add the others under **Admin → Team**.

### On a host (GoDaddy or any Node host)

1. Upload the project files (everything in this repository).
2. Point the host's Node app at `server.js`.
3. Make sure the `data` folder is kept between deploys. That's where accounts and history live. If the host provides a durable `/private` folder, the app uses it automatically.

### With Docker

```bash
docker compose up -d --build
```

Data is kept in `./data` next to the compose file. Change `TZ` in `docker-compose.yml` if you're not in Pacific time.

### With systemd

```ini
[Unit]
Description=Race Daily
After=network.target

[Service]
WorkingDirectory=/opt/race-daily
ExecStart=/usr/bin/node server.js
Environment=PORT=3000
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

### HTTPS

Use HTTPS whenever the app is reachable from the internet. Behind a reverse proxy, session cookies are marked `Secure` automatically when the proxy sends `X-Forwarded-Proto: https` (or set `COOKIE_SECURE=1`). A two-line [Caddy](https://caddyserver.com) config:

```
daily.example.com {
  reverse_proxy localhost:3000
}
```

For nginx, add `proxy_buffering off;` so live updates stream.

## Settings (environment variables)

| Variable | Default | |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` | Interface to bind (`127.0.0.1` behind a proxy) |
| `DATA_DIR` | `/private` if it exists, else `./data` | Where data, the login key and backups are saved |
| `SESSION_DAYS` | `60` | How long a login lasts |
| `COOKIE_SECURE` | — | `1` always marks cookies Secure |
| `RESET_PASSWORD` | — | Resets a password on start (see below). Remove it afterwards. |
| `RESET_USER` | the Admin | Whose password `RESET_PASSWORD` resets |

## Data, backups and updates

Everything lives in the data folder, which is **never committed to Git** (see `.gitignore`):

| File | Holds |
|---|---|
| `db.json` | Sections, tasks, check-offs and settings |
| `users.json` | Accounts (passwords hashed with scrypt) |
| `secret.key` | Signs logins. Deleting it logs everyone out. |
| `backups/` | A daily copy of `db.json`, last 30 kept |

**Admin → Settings → Download backup** saves a JSON export at any time.

**Updating:** replace the code files (or `git pull` on the server) and restart. Leave the data folder alone; deleting the app folder first would erase it if the data lives inside it.

**Starting over:** stop the server and delete `db.json`; the starter sections in `seed.json` load on the next start. Accounts stay unless you delete `users.json`.

**Locked out:**
- With a terminal: `node server.js reset-password <name> <new-password>`
- Without one: set `RESET_PASSWORD` (and `RESET_USER` for someone other than the Admin), restart, log in, then remove the variable and restart again.

## Project layout

```
server.js            HTTP server, accounts, data API, live updates (no dependencies)
seed.json            Starter sections and tasks for a fresh install
public/
  index.html         The whole app: markup, styles and script
  fonts/             JetBrains Mono, Share Tech Mono (WOFF2, Latin)
  vendor/            Sortable.js 1.15.2 (drag-to-rank)
  favicon.svg, favicon.ico, apple-touch-icon.png, icon-512.png, site.webmanifest
Dockerfile, docker-compose.yml
CHANGELOG.md         Version history
LICENSE              MIT license, plus notices for bundled fonts and SortableJS
```

To rebrand, replace the icon files at the same names and edit the name in `public/site.webmanifest`. The title, subtitle and player name are set in **Admin → Settings**.

## Versioning

Each release bumps the version in `package.json`, `server.js`, `public/index.html` (the `VERSION` constant and the comment at the top) and this README, and gets an entry in `CHANGELOG.md`. Tag releases in Git as `v2.5.8` and so on.

## Notes

- Check-offs come from the player's own browser, so a determined teen could fake one with developer tools. The **Parent check** option and **History** are the safeguards.

## License

[MIT](LICENSE) © 2026 Robin Andersen. The bundled fonts (SIL Open Font License) and SortableJS (MIT) keep their own licenses, noted in the same file.
