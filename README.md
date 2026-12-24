# Daily Checklist v2.5.4 (self-hosted)

A calm daily checklist with color-coded sections, priorities (High / Med / Low) and drag-to-rank. No points, streaks or penalties.

**Upgrading from v1 (Points Dashboard):** tasks, sections, accounts and history carry over. Old points, rewards and bonus data stay in the backup file but are no longer shown.
 It's one small Node.js server with **no dependencies**. Data is stored as JSON files in `data/`.

## Quick start

### Option A: Docker (recommended)

```bash
docker compose up -d --build
```

Open `http://<your-server>:3000`. The first visit asks you to create the **owner** (parent) account.

Change `TZ` in `docker-compose.yml` if you're not in Pacific time. The clock that matters most is on the devices people use, because tasks roll over at *their* local midnight.

### Option B: Plain Node (18 or newer)

```bash
node server.js
# or: PORT=8080 DATA_DIR=/var/lib/points node server.js
```

Keep it running with systemd, pm2 or similar. Here's a systemd example (`/etc/systemd/system/points.service`):

```ini
[Unit]
Description=Points Dashboard
After=network.target

[Service]
WorkingDirectory=/opt/points-dashboard
ExecStart=/usr/bin/node server.js
Environment=PORT=3000
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

## Accounts (the Team tab)

- **Admin**: created on first visit (the owner). Full control, and the only account that can manage the team.
- **Parent**: edits tasks, sections and settings, and handles parent checks.
- **Viewer**: sees the checklist and history; can't change anything.
- **Player**: the one person the checklist is for. Only one Player account is allowed. The Player can add and edit their own sections and tasks under **My Lists**, but can't change the ones parents set up.

Accounts that were "admin" in earlier versions become **Parent** automatically.

If you're locked out: `node server.js reset-password <name> <new-password>` (with Docker: `docker compose exec points node server.js reset-password Robin newpass`).

## HTTPS (strongly recommended if it's reachable from the internet)

Put it behind a reverse proxy. With [Caddy](https://caddyserver.com), this two-line `Caddyfile` gets you automatic HTTPS:

```
points.example.com {
  reverse_proxy localhost:3000
}
```

For nginx, proxy to `localhost:3000` and add `proxy_buffering off;` so live updates stream. Session cookies are marked `Secure` automatically when the proxy sends `X-Forwarded-Proto: https`. You can also force this with `COOKIE_SECURE=1`.

## Settings (environment variables)

| Variable | Default | |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` | Interface to bind (use `127.0.0.1` behind a proxy) |
| `DATA_DIR` | `./data` | Where `db.json`, `users.json`, the session key and backups live |
| `SESSION_DAYS` | `60` | How long a login lasts |
| `COOKIE_SECURE` | — | Set to `1` to always mark cookies Secure |

## Data & backups

- `data/db.json`: tasks, sections and checklist history.
- On Airo AI Builder the data folder is `/private` (Private Storage) automatically, so it survives redeploys.
- `data/users.json`: accounts (passwords are hashed with scrypt).
- `data/backups/`: a daily copy of `db.json`, keeping the last 30.
- **Admin → Settings → Download backup** saves a JSON export.

To start over, stop the server and delete `data/db.json`. It will re-seed the starter tasks on the next start. Accounts are kept unless you delete `users.json`.

## Notes

- **Quick add:** tap **+ Add** at the right end of the tabs to open it (it closes with the same button, the ×, or Escape). It stays open so you can add several.

- Icons live in `public/` (`favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `icon-512.png`). Replace them with your own at the same names to rebrand. The home-screen name is set in `public/site.webmanifest`.

- Fonts (JetBrains Mono, Share Tech Mono) and the drag-and-drop library ship in `public/fonts` and `public/vendor`, so the page makes no outside requests. Safari privacy settings and content blockers can't strip them.
- Check-offs come from the player's own browser, so a determined teen could fake one using browser developer tools. The "parent check" option on a task and the History tab are your safeguards.
