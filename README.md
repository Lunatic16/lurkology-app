<div align="center">

<img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23a970ff'/%3E%3Cpath d='M14 40l10-12 8 8 14-18' fill='none' stroke='%23fff' stroke-width='6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E" width="64" height="64" alt="Lurkology logo" />

# Lurkology.

**Live Twitch & Kick stats, schedules, stream timelines, and blazing-fast searchable chat logs — powered by zero-dependency Node.js.**

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A524-339933?style=flat-square&logo=node.js&logoColor=white)
![Dependencies](https://img.shields.io/badge/dependencies-0-a970ff?style=flat-square)
![Frontend](https://img.shields.io/badge/frontend-Vanilla_JS_%2B_SVG-2ee59d?style=flat-square)
![Platforms](https://img.shields.io/badge/platforms-Twitch_%7C_Kick-53fc18?style=flat-square&labelColor=16161c)
![API](https://img.shields.io/badge/upstream-api.lurkology.com-1e1e26?style=flat-square)

<br />

<img src="docs/screenshots/home.png" alt="Lurkology home page showing live stream count, viewer count, search bar, and top live Twitch and Kick streams" width="100%" />

</div>

---

## ✨ Overview

**Lurkology** is an unofficial, self-hostable web app for inspecting live streams, historical channel analytics, weekly schedules, VODs, clips, emotes, and full-day chat logs across **Twitch** and **Kick**.

It ships as a single **zero-dependency Node.js server** (`server.js`) paired with a lightweight, dark-mode **vanilla JS single-page app** (`public/`). No bundler, no `npm install`, no database, and no client-side charting library required — charts are rendered as crisp, interactive inline SVGs.

---

## 📸 Screenshots

Explore every view of the interface captured directly from live data:

### 🔴 Live Directory & Categories

| Live Now (`#/live`) | Categories (`#/categories`) |
| :---: | :---: |
| <img src="docs/screenshots/live-now.png" alt="Live Now view with All, Twitch, and Kick platform filter tabs and real-time search" /> | <img src="docs/screenshots/categories.png" alt="Categories grid ranked by live viewers with box art, viewer counts, and active channel counts" /> |
| Filter live streams by platform (**All**, **Twitch**, **Kick**) with live counts, search by title/category/channel, and paginate through results. | Browse categories ranked by current viewers with box art, active channel counts, and instant filtering. |

### 📊 Channel Analytics & Schedules

<img src="docs/screenshots/channel-overview.png" alt="Channel overview page for summit1g showing live status, viewer sparkline, followers, and 30-day stats with period deltas" width="100%" />

> Live channel header with **Partner / Platform / Live** badges, real-time viewer sparkline, and **7d / 30d / 90d / All time** KPI cards comparing against the previous period.

<br />

| Daily Breakdown (`#/channel/:platform/:login`) | Weekly Schedule & Stream Timeline |
| :---: | :---: |
| <img src="docs/screenshots/channel-analytics.png" alt="Daily breakdown SVG bar chart with switchable metric pills including Avg Viewers, Peak Viewers, Hours Watched, and Chat Messages" /> | <img src="docs/screenshots/channel-schedule-streams.png" alt="90-day weekly live schedule heatmap in local time above an expanded recent stream viewer timeline chart" /> |
| Switch between **7 metrics** (`Avg Viewers`, `Peak Viewers`, `Hours Watched`, `Hours Live`, `Followers Gained`, `Chat Messages`, `Chatters`). Click any bar to jump straight to that day's chat logs. | 90-day weekday × hour heatmap auto-shifted to **your local timezone**, plus expandable recent streams with **Viewers** / **Chat rate** timelines and VOD timestamp links. |

### 💬 Searchable Chat Logs

<img src="docs/screenshots/chat-logs.png" alt="Chat logs viewer for summit1g showing search query wow !from:fossabot, expanded syntax pills, badges, highlighted matches, emotes, and VOD jump links" width="100%" />

> Full-day archive search executed server-side (scanning tens of thousands of messages in milliseconds) with clickable syntax pills, **SUB / MOD / VIP / PRIME** badges, inline Twitch emotes, match highlighting, and one-click **VOD jump links** (`🎬`).

### 📱 Responsive Mobile Layout

<p align="center">
  <img src="docs/screenshots/mobile-home.png" alt="Mobile responsive view of Lurkology home page at 390px width" width="320" />
</p>

---

## 🚀 Key Features

- **⚡ Zero Dependencies & Zero Build Step** — Pure Node.js ES modules (`node:http`, `node:fs`, `fetch`, `AbortSignal.timeout`) and vanilla HTML/CSS/JS. Clone and run in seconds.
- **🌐 Twitch & Kick Discovery** — Live directory with platform tabs (`All`, `Twitch`, `Kick`), viewer counts, category box art, and instant client-side filtering.
- **📈 Interactive SVG Analytics** — Hover tooltips, crosshairs, sparklines, daily bar charts (7 switchable metrics), and period-over-period delta indicators across `7d`, `30d`, `90d`, and `All time`.
- **🗓️ Local-Timezone Schedule Heatmap** — 90-day live-probability matrix converted automatically from UTC into your browser's local timezone.
- **🎬 Stream Timelines & Events** — Expand any recent stream to inspect viewer and chat-rate timelines, raids, category/title changes, and click anywhere on the chart to jump straight to that exact second in the Twitch VOD.
- **🔍 Power-User Chat Log Search** — Server-side filtering over large day-files (up to ~100 MB each) with regex, negation (`!`), exact phrases, sender/user-ID filters, badges, subscriber tiers, `has:link`/`emote`/`mention`, and `is:first-msg`.
- **🧭 Filter Mode & Jump Mode** — Narrow to matching lines live as you type, or toggle **Jump mode** to view 5 messages of surrounding conversation context around every match.
- **👥 Chatter Directory & Profile Modal** — Browse/search every chatter active on a given day, inspect daily chat stats & top 50 chatters, and click any username to see their badges, user ID, first/last seen timestamps, and full message history for that day.
- **💾 Smart Multi-Layer Caching** — In-memory TTL cache + in-flight request deduplication for API calls, plus bounded LRU memory and disk caching for large chat log day-files.
- **♿ Accessible & Responsive** — Dark-mode design tokens with AA contrast, skip-to-content link, keyboard shortcut (`/` to search, `Esc` to close modals), ARIA live regions/tabs, shimmer skeletons, and `prefers-reduced-motion` support.

---

## 🛠️ Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Runtime** | Node.js `>= 24` (ES Modules, Node 26 compatible) |
| **Backend Server** | Built-in `node:http`, `node:fs`, `node:path`, `node:os`, `node:url` |
| **Frontend** | Vanilla HTML5, CSS3 custom properties, ES6+ JavaScript |
| **Routing** | Client-side hash router (`#/`, `#/live`, `#/categories`, `#/channel/...`, `#/logs/...`) |
| **Data Visualization** | Custom interactive inline SVG (sparklines, bar charts, area timelines, CSS grid heatmap) |
| **Upstream APIs** | `api.lurkology.com` (channel/live/category stats) & `bestlogs.lurkology.com` (chat archives) |
| **Dependencies** | **None** (`0` npm packages) |

---

## 📋 Prerequisites

You only need:

- **Node.js `24` or newer** (check with `node -v`)
- Outbound HTTPS access to `api.lurkology.com` and `bestlogs.lurkology.com` (or custom upstream mirrors via environment variables)

No `npm install`, Docker daemon, database, or API keys are required to run locally.

---

## 🏁 Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Lunatic16/lurkology-app.git
cd lurkology-app
```

### 2. Start the server

```bash
npm start
```

Or run Node directly:

```bash
node server.js
```

You'll see:

```text
lurkology-app listening on http://0.0.0.0:3000
```

### 3. Open the app

Visit **[http://localhost:3000](http://localhost:3000)** in your browser.

> **💡 Tip:** Press `/` anywhere outside an input field to instantly focus the channel search bar.

### Optional: Run on a custom port or upstream

```bash
PORT=8080 LURK_API=https://api.lurkology.com LURK_LOGS=https://bestlogs.lurkology.com npm start
```

---

## ⚙️ Environment Variables

All configuration is optional and falls back to sensible defaults in `server.js`:

| Variable | Description | Default |
| :--- | :--- | :--- |
| `PORT` | TCP port the HTTP server binds to on `0.0.0.0` | `3000` |
| `LURK_API` | Upstream base URL for channel, live, and category stats | `https://api.lurkology.com` |
| `LURK_LOGS` | Upstream base URL for daily chat log JSON archives | `https://bestlogs.lurkology.com` |

---

## 💬 Chat Log Search Syntax

The chat log viewer (`#/logs/:platform/:login/:date`) parses and evaluates queries server-side so only matching lines travel over the wire. Combine multiple tokens with spaces; prefix any token with **`!`** to exclude it.

| Syntax | Description | Example |
| :--- | :--- | :--- |
| `word` | Case-insensitive substring match | `pog` |
| `"phrase"` | Exact phrase match (up to 120 characters) | `"lets go"` |
| `from:user` | Match sender display name/login (comma-separated for multiple) | `from:alice,bob` |
| `id:<digits>` | Match numeric user ID | `id:12345678` |
| `badge:<name>` | Match a chat badge prefix (`broadcaster`, `moderator`, `vip`, `subscriber`, `premium`, etc.) | `badge:moderator` |
| `subtier:<N>` | Match a specific subscriber badge tier | `subtier:3` |
| `has:link` | Messages containing an `http://` or `https://` URL | `has:link` |
| `has:emote` | Messages containing Twitch emote tags | `has:emote` |
| `has:mention` | Messages containing `@` | `has:mention` |
| `is:first-msg` | First-time chatter messages (`first-msg=1`) | `is:first-msg` |
| `regex:<pat>` | Case-insensitive regular expression (max 100 chars) | `regex:^yo+` |
| `!<filter>` | Negate any filter or word | `!from:fossabot` |

**Example combined query:**

```text
wow !from:fossabot has:emote
```

> **Note:** Daily chat archives (`?jsonBasic=1`) only contain standard chat messages — moderation, subscription, and raid event records are not present, so filters like other `is:` flags return a clear `400` error.

---

## 🏗️ Architecture

### Directory Structure

```text
lurkology-app/
├── package.json              # Package metadata, ESM config, Node >=24 engine constraint
├── server.js                 # Zero-dependency HTTP server, API proxy, cache, and log search engine
├── public/
│   ├── index.html            # SPA shell, header navigation, search bar, inline SVG favicon
│   ├── style.css             # Dark-mode design tokens, layout grid, chat/modal/chart styles, responsive CSS
│   └── app.js                # Vanilla JS hash router, views, SVG charts, tooltips, chat UI
└── docs/
    └── screenshots/          # README screenshots captured from the live app
```

### Request & Data Flow

```text
Browser (public/app.js hash SPA)
   │
   ├── Static assets ──────────▶ serveStatic() (public/*)
   │
   ├── /api/live, /categories,
   │   /api/channels/* ────────▶ fetchUpstreamJSON()
   │                               ├── In-memory TTL cache (max 600 entries)
   │                               ├── In-flight request deduplication
   │                               ├── 3x retry + 429 backoff (15s timeout)
   │                               └── Upstream: api.lurkology.com/v1/*
   │
   └── /api/logs/* ────────────▶ handleLogsApi()
                                   ├── Disk cache (os.tmpdir()/lurk-logs-cache, max 5 files)
                                   ├── Memory LRU cache (max 2 parsed day-files)
                                   ├── Today's logs always re-fetched fresh
                                   ├── Server-side parseQuery() / stats / chatters / context blocks
                                   └── Upstream: bestlogs.lurkology.com/channel/:login/:y/:m/:d?jsonBasic=1
```

### Caching Strategy

| Resource | Cache Layer | TTL / Limit |
| :--- | :--- | :--- |
| Channel profile (`/api/channels/:platform/:login`) | Memory (`Map`) | `20s` |
| Live streams (`/api/live`) | Memory (`Map`) | `25s` |
| Categories (`/api/categories`) | Memory (`Map`) | `120s` |
| Stream detail (`/streams/:streamId`) | Memory (`Map`) | `120s` |
| Streams, VODs, clips, emotes | Memory (`Map`) | `300s` (5 min) |
| Channel stats & schedule | Memory (`Map`) | `600s` (10 min) |
| Total upstream JSON cache cap | Memory (`Map`) | `600` entries (FIFO eviction) |
| Parsed chat log day-files | Memory LRU | `2` day-files |
| Raw chat log day-files | Disk (`os.tmpdir()/lurk-logs-cache`) | `5` newest files (past days cached; today refreshed) |

---

## 🔌 API Reference

All endpoints are served under `/api` and return `application/json; charset=utf-8`.

### Core Endpoints

| Endpoint | Description |
| :--- | :--- |
| `GET /api/health` | Health check returning `{ ok, uptime, cacheSize }` |
| `GET /api/live` | Currently live Twitch & Kick streams and aggregate counts |
| `GET /api/categories` | Live categories ranked by viewer count |

### Channel Endpoints

`:platform` must be `twitch` or `kick`. `:login` must match `^[a-zA-Z0-9_]{2,40}$`.

| Endpoint | Query Parameters | Description |
| :--- | :--- | :--- |
| `GET /api/channels/:platform/:login` | — | Channel profile and current live snapshot (with viewer sparkline) |
| `GET /api/channels/:platform/:login/stats` | `period` = `7d` \| `30d` \| `90d` \| `all` (default `30d`) | Period KPIs with deltas and daily breakdown series |
| `GET /api/channels/:platform/:login/streams` | `limit` = `1..50` (default `12`), `offset` = `0..` | Paginated recent broadcast history |
| `GET /api/channels/:platform/:login/streams/:streamId` | — | Viewer/chat-rate timeline and events for a single broadcast |
| `GET /api/channels/:platform/:login/vods` | `limit` = `1..50` (default `12`), `offset` = `0..` | Recent VODs |
| `GET /api/channels/:platform/:login/clips` | `limit` = `1..50` (default `12`), `offset` = `0..` | Top clips |
| `GET /api/channels/:platform/:login/chat` | — | Channel emote metadata |
| `GET /api/channels/:platform/:login/schedule` | `days` = `7..365` (default `90`) | Weekday × hour live-share matrix (UTC) |

### Chat Log Endpoint

```http
GET /api/logs/:platform/:login/:date
```

`:date` must be `YYYY-MM-DD` and cannot be in the future.

| Query Param | Values / Default | Purpose |
| :--- | :--- | :--- |
| `q` | Search query string | Filter messages using the [search syntax](#-chat-log-search-syntax) |
| `hour` | `0`–`23` (UTC) | Restrict pool to a single UTC hour |
| `order` | `asc` \| `desc` (server default `asc`; UI defaults to `desc`) | Sort chronological order |
| `limit` | `1`–`2000` (default `300`) | Page size (messages or context blocks) |
| `offset` | `0..` (default `0`) | Pagination offset |
| `context` | `0`–`15` (default `0`; UI Jump mode uses `5`) | Include surrounding messages merged into contiguous blocks |
| `stats` | `1` | Return total/counted messages, unique chatters, and top 50 chatters |
| `chatters` | `1` (+ optional `prefix`) | Return searchable per-chatter directory (top 300 by message count) |
| `user` | `<username>` | Return profile metadata and up to 400 messages for one chatter |

> **Implementation note:** Channel requests are currently forwarded to `${LURK_API}/v1/channels/:login` without a platform segment in the upstream path, and VOD timestamp jump links in chat logs are generated for Twitch broadcasts only.

---

## 🧭 Client Routes

| Hash Route | View |
| :--- | :--- |
| `#/` | Home hero, live totals, top 12 live streams, top 12 categories |
| `#/live` | Filterable live stream directory (`All` / `Twitch` / `Kick`) |
| `#/categories` | Live categories ranked by viewer count |
| `#/category/:platform/:slug` | Category header and live channels streaming in it |
| `#/channel/:platform/:login` | Full channel analytics, schedule heatmap, streams, VODs, clips, emotes |
| `#/logs` | Chat logs channel picker |
| `#/logs/:platform/:login/:date` | Daily chat log explorer (accepts `?q=&hour=&mode=jump&order=asc`) |

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `/` | Focus the top-bar channel search input (when not typing in a field) |
| `Enter` / `Space` | Append a focused search syntax chip on the Chat Logs page |
| `Esc` | Close the chatter profile modal |

---

## 🚢 Deployment

Because there are no external dependencies or build steps, deploying is straightforward anywhere Node.js `>= 24` runs.

### Option 1: Direct Node.js / systemd / PM2

```bash
NODE_ENV=production PORT=3000 node server.js
```

### Option 2: Docker (recommended for containerized hosts)

```dockerfile
FROM node:26-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.js"]
```

```bash
docker build -t lurkology-app .
docker run -d -p 3000:3000 --name lurkology lurkology-app
```

> **Note:** Mount a writable `/tmp` (or ensure the container has room for up to ~500 MB) if users query multiple large daily chat log archives, since `server.js` stores up to `5` cached day-files in `os.tmpdir()/lurk-logs-cache`.

### Option 3: Reverse proxy (Caddy / Nginx)

Proxy requests to `http://127.0.0.1:3000`. The server already serves static assets with `cache-control: no-cache` and SPA fallback routing for unknown non-asset paths.

---

## 🔧 Troubleshooting

| Symptom | Cause & Fix |
| :--- | :--- |
| `SyntaxError` or missing `fetch` / `AbortSignal.timeout` | Upgrade Node.js to **`>= 24`** (`node -v`). |
| `upstream unreachable` (`502`) | Verify outbound HTTPS connectivity to `api.lurkology.com` / `bestlogs.lurkology.com`, or point `LURK_API` / `LURK_LOGS` to reachable mirrors. |
| `no chat logs for that channel/day` (`404`) | The upstream archive does not have logs for that channel on the selected UTC date. Try another day or channel. |
| `invalid regex` or `regex pattern too long` (`400`) | Check regex syntax and keep patterns at or under `100` characters. |
| `unsupported filter` (`400`) | Only `has:link`, `has:emote`, `has:mention`, and `is:first-msg` are supported by the basic log archives. |
| Disk space growing in `/tmp/lurk-logs-cache` | The cache automatically retains only the 5 newest `.json` files (each up to ~100 MB). You can safely delete `/tmp/lurk-logs-cache` anytime. |
| Port `3000` already in use | Start on a different port: `PORT=3001 npm start`. |

---

## ⚠️ Disclaimer

This project is an **unofficial** community stats viewer built on top of the Lurkology APIs (`api.lurkology.com` and `bestlogs.lurkology.com`). It is not affiliated with, endorsed by, or officially connected to Twitch, Kick, or Lurkology. All channel names, thumbnails, emotes, and chat content belong to their respective owners and platforms.

---

<div align="center">

**Built with ❤️, zero dependencies, and way too many inline SVGs.**

</div>
