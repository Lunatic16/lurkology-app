// Lurkology-style webapp server — zero dependencies (Node >= 24, Node 26 compatible)
// Serves static frontend + proxies api.lurkology.com with in-memory caching.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const UPSTREAM = process.env.LURK_API || 'https://api.lurkology.com';
const LOGS_UPSTREAM = process.env.LURK_LOGS || 'https://bestlogs.lurkology.com';
const PUBLIC_DIR = path.join(__dirname, 'public');
const LOGS_CACHE_DIR = path.join(os.tmpdir(), 'lurk-logs-cache');
const LOGS_DISK_LIMIT = 5;   // max cached day-files on disk (each can be ~100MB)
const LOGS_MEM_LIMIT = 2;    // max parsed day-files kept in memory

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// ---------------- cache ----------------
const cache = new Map(); // key -> { body, headers, expires }
const inflight = new Map(); // key -> Promise

function getCached(key) {
  const e = cache.get(key);
  if (e && e.expires > Date.now()) return e;
  if (e) cache.delete(key);
  return null;
}

async function fetchUpstreamJSON(url, ttlMs) {
  const key = url;
  const hit = getCached(key);
  if (hit) return { status: hit.status, body: hit.body };

  if (inflight.has(key)) return inflight.get(key);

  const p = (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, {
          headers: {
            accept: 'application/json',
            'user-agent': 'Mozilla/5.0 (compatible; lurkology-app/1.0)',
          },
          signal: AbortSignal.timeout(15000),
        });
        const body = await res.text();
        const status = res.status === 404 ? 200 : res.status; // pass through 404 bodies as 200 with error field
        if (res.status === 429) {
          // upstream rate limit: back off and retry once-ish
          await new Promise(r => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        const payload = { status, body };
        cache.set(key, { ...payload, expires: Date.now() + ttlMs });
        if (cache.size > 600) cache.delete(cache.keys().next().value);
        return payload;
      } catch (err) {
        if (attempt === 2) {
          return { status: 502, body: JSON.stringify({ error: 'upstream unreachable: ' + err.message }) };
        }
        await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
      }
    }
  })().finally(() => inflight.delete(key));

  inflight.set(key, p);
  return p;
}

// ---------------- chat logs (bestlogs.lurkology.com) ----------------
// Day files are large (up to ~100MB), so they are cached on disk, parsed once,
// and searched server-side. Only matching messages go over the wire.
fs.mkdirSync(LOGS_CACHE_DIR, { recursive: true });

function sweepLogsDiskCache() {
  try {
    const files = fs.readdirSync(LOGS_CACHE_DIR)
      .filter(f => f.endsWith('.json'))
      .map(f => ({ f, m: fs.statSync(path.join(LOGS_CACHE_DIR, f)).mtimeMs }))
      .sort((a, b) => b.m - a.m);
    for (const old of files.slice(LOGS_DISK_LIMIT)) fs.unlinkSync(path.join(LOGS_CACHE_DIR, old.f));
  } catch { /* ignore */ }
}

const logsMem = new Map(); // "login|date" -> messages array (LRU)
const logsInflight = new Map();

async function loadDayLogs(login, date) {
  const key = `${login}|${date}`;
  if (logsMem.has(key)) return logsMem.get(key);
  if (logsInflight.has(key)) return logsInflight.get(key);

  const p = (async () => {
    const file = path.join(LOGS_CACHE_DIR, `${login}-${date}.json`);
    const isToday = date === new Date().toISOString().slice(0, 10);
    let text;
    if (!isToday && fs.existsSync(file)) {
      text = fs.readFileSync(file, 'utf8');
    } else {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const [y, m, d] = date.split('-');
          const res = await fetch(`${LOGS_UPSTREAM}/channel/${encodeURIComponent(login)}/${y}/${m}/${d}?jsonBasic=1`, {
            headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; lurkology-app/1.0)' },
            signal: AbortSignal.timeout(120000),
          });
          if (!res.ok) return { notFound: true };
          text = await res.text();
          fs.writeFileSync(file, text);
          sweepLogsDiskCache();
          break;
        } catch (err) {
          if (attempt === 1) return { error: 'upstream unreachable: ' + err.message };
          await new Promise(r => setTimeout(r, 800));
        }
      }
    }
    let parsed;
    try { parsed = JSON.parse(text); } catch { return { error: 'bad upstream payload' }; }
    const messages = Array.isArray(parsed?.messages) ? parsed.messages : [];
    // memory LRU
    if (logsMem.size >= LOGS_MEM_LIMIT) {
      const oldest = logsMem.keys().next().value;
      logsMem.delete(oldest);
    }
    logsMem.set(key, messages);
    return messages;
  })().finally(() => logsInflight.delete(key));

  logsInflight.set(key, p);
  return p;
}

// parse a query like:  hello "exact phrase" from:hasanabi has:link !badge:moderator regex:^yo+
// Supports negation with a leading !, multiple from: names separated by commas,
// id:<userId>, badge:<name>, subtier:<N>, regex:<pattern>, is:first-msg, has:link|emote|mention
function parseQuery(raw) {
  const tokens = [];
  const re = /(?:"([^"]{1,120})")|(\S{1,150})/g;
  let m;
  while ((m = re.exec(raw || '')) !== null) {
    if (m[1] != null) { tokens.push({ phrase: m[1].toLowerCase() }); continue; }
    const tok = m[2];
    let negate = false;
    let lower = tok.toLowerCase();
    if (lower.startsWith('!')) { negate = true; lower = lower.slice(1); }
    const base = { negate };
    if (lower.startsWith('from:')) {
      const users = lower.slice(5).split(',').map(s => s.trim().replace(/^@/, '')).filter(Boolean);
      if (!users.length) continue;
      tokens.push({ ...base, users });
    } else if (lower.startsWith('id:')) {
      const id = lower.slice(3).trim();
      if (!id) continue;
      if (!/^\d{1,20}$/.test(id)) return { error: 'id: must be a numeric user id' };
      tokens.push({ ...base, userId: id });
    } else if (lower.startsWith('badge:')) {
      const b = lower.slice(6).trim();
      if (!b) continue;
      tokens.push({ ...base, badge: b });
    } else if (lower.startsWith('subtier:')) {
      const s = lower.slice(8).trim();
      if (!/^\d{1,3}$/.test(s)) return { error: 'subtier: must be a number' };
      tokens.push({ ...base, badge: 'subscriber', tier: s });
    } else if (lower.startsWith('regex:')) {
      const p = tok.slice(6);
      if (!p) return { error: 'regex: needs a pattern' };
      if (p.length > 100) return { error: 'regex pattern too long' };
      try {
        const rx = new RegExp(p, 'i');
        // safety: guard against catastrophic backtracking on huge inputs via limited source size
        tokens.push({ ...base, regex: rx, regexSrc: p });
      } catch (e) {
        return { error: 'invalid regex: ' + e.message };
      }
    } else if (lower.startsWith('has:')) {
      const kind = lower.slice(4);
      if (kind === 'link') tokens.push({ ...base, link: true });
      else if (kind === 'emote') tokens.push({ ...base, emote: true });
      else if (kind === 'mention') tokens.push({ ...base, mention: true });
      else return { error: `unsupported filter "${lower}" (basic logs support has:link, has:emote, has:mention)` };
    } else if (lower.startsWith('is:')) {
      const kind = lower.slice(3);
      if (kind === 'first-msg') tokens.push({ ...base, firstMsg: true });
      else return { error: `unsupported filter "${lower}" (these archives only contain normal chat messages, no mod/sub/raid events)` };
    } else if (tok.length >= 1) {
      tokens.push({ ...base, word: lower });
    }
  }
  return { tokens };
}

const LINK_RE = /(https?:\/\/[^\s<]+)/;

function msgMatches(msg, q) {
  const tags = msg.tags || {};
  const text = msg.text || '';
  const lowerText = text.toLowerCase();
  const login = (tags['display-name'] || tags.login || msg.displayName || '').toLowerCase();
  const badges = String(tags.badges || '').split(',').filter(Boolean);
  let ok = true; // all positive tokens must match; any negated token that matches fails the message
  for (const tok of q.tokens) {
    let hit;
    if (tok.users) hit = tok.users.includes(login);
    else if (tok.userId !== undefined) hit = String(tags['user-id'] || '') === tok.userId;
    else if (tok.link) hit = LINK_RE.test(text);
    else if (tok.emote) hit = !!tags.emotes;
    else if (tok.mention) hit = text.includes('@');
    else if (tok.firstMsg) hit = tags['first-msg'] === '1';
    else if (tok.badge) hit = badges.some(b => b.startsWith(tok.badge + '/') && (tok.tier === undefined || b === `${tok.badge}/${tok.tier}`));
    else if (tok.regex) hit = tok.regex.test(text) && (tok.regex.lastIndex = 0) === 0;
    else if (tok.phrase !== undefined) hit = lowerText.includes(tok.phrase);
    else hit = lowerText.includes(tok.word);
    if (tok.negate) { if (hit) return false; }
    else if (!hit) ok = false;
  }
  return ok;
}

function searchDayLogs(messages, q, order = 'asc') {
  const t0 = Date.now();
  let out = [];
  const n = messages.length;
  if (order === 'desc') {
    for (let i = n - 1; i >= 0; i--) out.push(messages[i]);
  } else {
    out = messages.slice();
  }
  out = out.filter(msg => msgMatches(msg, q));
  return { matches: out, tookMs: Date.now() - t0 };
}

async function handleLogsApi(res, platform, login, date, params, send) {
  if (!/^[a-zA-Z0-9_]{2,40}$/.test(login)) return send(400, JSON.stringify({ error: 'invalid channel login' }));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return send(400, JSON.stringify({ error: 'date must be YYYY-MM-DD' }));
  const today = new Date().toISOString().slice(0, 10);
  if (date > today) return send(400, JSON.stringify({ error: 'date is in the future' }));

  const rawQ = params.get('q') || '';
  const hour = params.get('hour');
  const limit = Math.min(Math.max(parseInt(params.get('limit') || '300', 10) || 300, 1), 2000);
  const offset = Math.max(parseInt(params.get('offset') || '0', 10) || 0, 0);
  const order = params.get('order') === 'desc' ? 'desc' : 'asc';
  const stats = params.get('stats') === '1';
  const contextN = Math.min(Math.max(parseInt(params.get('context') || '0', 10) || 0, 0), 15);
  const parsed = parseQuery(rawQ);
  if (parsed.error) return send(400, JSON.stringify({ error: parsed.error }));

  const logs = await loadDayLogs(login, date);
  if (logs.notFound) return send(404, JSON.stringify({ error: 'no chat logs for that channel/day' }));
  if (logs.error) return send(502, JSON.stringify({ error: logs.error }));

  let pool = logs;
  if (hour != null && /^\d{1,2}$/.test(hour)) {
    const h = String(parseInt(hour, 10)).padStart(2, '0');
    pool = logs.filter(m => (m.timestamp || '').slice(11, 13) === h);
  }

  // Stats mode: message counts + top chatters (over the pool, narrowed by user/id-type filters if present)
  if (stats) {
    const idTokens = { tokens: parsed.tokens.filter(t => t.users || t.userId !== undefined) };
    const base = idTokens.tokens.length ? pool.filter(m => msgMatches(m, idTokens)) : pool;
    const counts = new Map();
    for (const m of base) {
      const name = (m.tags?.['display-name'] || m.displayName || 'unknown').toLowerCase();
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 50)
      .map(([name, count]) => ({ name, count }));
    return send(200, JSON.stringify({
      platform, login, date,
      totalMessages: logs.length,
      counted: base.length,
      uniqueChatters: counts.size,
      top,
    }));
  }

  // Chatter directory: per-chatter aggregates over the pool, searchable by name (prefix or substring)
  if (params.get('chatters') === '1') {
    const prefix = (params.get('prefix') || '').toLowerCase().replace(/^@/, '').slice(0, 40);
    const map = new Map();
    for (const m of pool) {
      const t = m.tags || {};
      const name = t['display-name'] || m.displayName || 'unknown';
      const key = name.toLowerCase();
      let e = map.get(key);
      if (!e) {
        e = { name, count: 0, badges: new Map(), color: t.color || '', userId: t['user-id'] || '', first: m.timestamp, last: m.timestamp };
        map.set(key, e);
      }
      e.count++;
      if (m.timestamp) {
        if (m.timestamp < e.first) e.first = m.timestamp;
        if (m.timestamp > e.last) e.last = m.timestamp;
      }
      if (!e.color && t.color) e.color = t.color;
      for (const b of String(t.badges || '').split(',').filter(Boolean)) {
        const [bn, bt] = b.split('/');
        const prev = e.badges.get(bn);
        if (prev === undefined || Number(bt) > Number(prev)) e.badges.set(bn, bt === undefined ? '' : bt);
      }
    }
    let list = [...map.values()];
    if (prefix) list = list.filter(c => c.name.toLowerCase().includes(prefix));
    list.sort((a, b) => {
      const pa = prefix && a.name.toLowerCase().startsWith(prefix) ? 0 : 1;
      const pb = prefix && b.name.toLowerCase().startsWith(prefix) ? 0 : 1;
      return pa - pb || b.count - a.count || a.name.localeCompare(b.name);
    });
    const matched = list.length;
    const top = list.slice(0, 300).map(c => ({
      name: c.name, count: c.count, color: c.color, userId: c.userId,
      first: c.first, last: c.last,
      badges: [...c.badges.entries()].map(([n, t]) => t !== '' ? `${n}/${t}` : n),
    }));
    return send(200, JSON.stringify({
      platform, login, date,
      totalMessages: logs.length,
      counted: pool.length,
      uniqueChatters: map.size,
      matched,
      chatters: top,
    }));
  }

  // Single chatter profile: meta + every message they sent that day
  const userName = (params.get('user') || '').toLowerCase().replace(/^@/, '').slice(0, 40);
  if (userName) {
    const msgs = pool.filter(m => ((m.tags?.['display-name'] || m.displayName || '')).toLowerCase() === userName);
    const badges = new Map(); let color = '', userId = '';
    for (const m of msgs) {
      const t = m.tags || {};
      if (!color && t.color) color = t.color;
      if (!userId && t['user-id']) userId = t['user-id'];
      for (const b of String(t.badges || '').split(',').filter(Boolean)) {
        const [bn, bt] = b.split('/');
        const prev = badges.get(bn);
        if (prev === undefined || Number(bt) > Number(prev)) badges.set(bn, bt === undefined ? '' : bt);
      }
    }
    const asc = msgs.slice().sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
    const page = order === 'desc' ? asc.slice().reverse() : asc;
    return send(200, JSON.stringify({
      platform, login, date, totalMessages: logs.length,
      user: {
        name: msgs[0]?.tags?.['display-name'] || msgs[0]?.displayName || userName,
        count: msgs.length, color, userId,
        first: asc[0]?.timestamp || null,
        last: asc[asc.length - 1]?.timestamp || null,
        badges: [...badges.entries()].map(([n, t]) => t !== '' ? `${n}/${t}` : n),
      },
      messages: page.slice(0, 400),
    }));
  }

  const { matches, tookMs } = searchDayLogs(pool, parsed, order);

  // Jump/context mode: return each match with surrounding messages merged into blocks
  if (contextN > 0) {
    const n = pool.length;
    const matchSet = new Set(matches);
    const ranges = [];
    for (let i = 0; i < n; i++) {
      if (matchSet.has(pool[i])) ranges.push([Math.max(0, i - contextN), Math.min(n - 1, i + contextN)]);
    }
    // merge overlapping/adjacent ranges
    const merged = [];
    for (const [a, b] of ranges) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    const built = merged.map(([a, b]) => {
      const messages = [];
      const matchPos = [];
      for (let i = a; i <= b; i++) {
        messages.push(pool[i]);
        if (matchSet.has(pool[i])) matchPos.push(messages.length - 1);
      }
      return { messages, matchPos };
    });
    const pageBlocks = built.slice(offset, offset + limit);
    return send(200, JSON.stringify({
      platform, login, date,
      totalMessages: logs.length,
      matches: matches.length,
      blocks: built.length,
      returned: pageBlocks.length,
      offset,
      nextOffset: offset + pageBlocks.length < built.length ? offset + pageBlocks.length : null,
      tookMs,
      context: contextN,
      blocksData: pageBlocks,
    }));
  }

  const page = matches.slice(offset, offset + limit);
  send(200, JSON.stringify({
    platform, login, date,
    totalMessages: logs.length,
    scanned: pool.length,
    matches: matches.length,
    returned: page.length,
    offset,
    nextOffset: offset + page.length < matches.length ? offset + page.length : null,
    tookMs,
    messages: page,
  }));
}

// ---------------- routing ----------------
const CHANNEL_PATHS = new Set(['', 'streams', 'vods', 'clips', 'chat', 'schedule', 'stats']);
const VALID_PERIODS = new Set(['7d', '30d', '90d', 'all']);

function isPlatform(p) { return p === 'twitch' || p === 'kick'; }

async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  parts.shift();
  res.setHeader('content-type', 'application/json; charset=utf-8');

  const send = (status, body) => { res.statusCode = status; res.end(body); };

  // /api/channels/:platform/:login/:resource?period=..&limit=..&offset=..
  if (parts[0] === 'channels' && parts.length >= 3) {
    const [, platform, login, resource = ''] = parts;
    if (!isPlatform(platform)) return send(400, JSON.stringify({ error: 'platform must be twitch or kick' }));
    if (!/^[a-zA-Z0-9_]{2,40}$/.test(login)) return send(400, JSON.stringify({ error: 'invalid channel login' }));
    const base = `${UPSTREAM}/v1/channels/${encodeURIComponent(login)}`;

    // /api/channels/:platform/:login/streams/:streamId (must be checked before the list route)
    if (parts.length === 5 && parts[3] === 'streams') {
      const streamId = parts[4];
      if (/^[0-9a-zA-Z-]{6,40}$/.test(streamId)) {
        const out = await fetchUpstreamJSON(`${base}/streams/${streamId}`, 120_000);
        return send(out.status, out.body);
      }
      return send(400, JSON.stringify({ error: 'invalid stream id' }));
    }

    if (resource === '' || CHANNEL_PATHS.has(resource)) {
      let u = resource === '' ? `${base}` : `${base}/${resource}`;
      const params = new URLSearchParams(url.search);
      if (resource === 'stats') {
        const period = params.get('period') || '30d';
        if (!VALID_PERIODS.has(period)) return send(400, JSON.stringify({ error: `unknown period "${period}"` }));
        u += `?period=${period}`;
      } else if (resource === 'streams' || resource === 'vods' || resource === 'clips') {
        const q = new URLSearchParams();
        const limit = Math.min(Math.max(parseInt(params.get('limit') || '12', 10) || 12, 1), 50);
        const offset = Math.max(parseInt(params.get('offset') || '0', 10) || 0, 0);
        q.set('limit', String(limit));
        if (offset) q.set('offset', String(offset));
        u += `?${q}`;
      } else if (resource === 'schedule') {
        const days = Math.min(Math.max(parseInt(params.get('days') || '90', 10) || 90, 7), 365);
        u += `?days=${days}`;
      }
      const ttl = resource === '' ? 20_000 : (resource === 'stats' || resource === 'schedule') ? 600_000 : 300_000;
      const out = await fetchUpstreamJSON(u, ttl);
      return send(out.status, out.body);
    }
    if (parts[4]) {
      // /api/channels/:platform/:login/streams/:streamId
      const streamId = parts[4];
      if (/^[0-9]{6,20}$/.test(streamId) && parts[3] === 'streams') {
        const out = await fetchUpstreamJSON(`${base}/streams/${streamId}`, 120_000);
        return send(out.status, out.body);
      }
      return send(400, JSON.stringify({ error: 'invalid stream id' }));
    }
    return send(404, JSON.stringify({ error: 'not found' }));
  }

  // /api/logs/:platform/:login/:date?q=..&hour=..&limit=..&offset=..
  if (parts[0] === 'logs' && parts.length >= 4) {
    const [, platform, login, dateRaw] = parts;
    if (!isPlatform(platform)) return send(400, JSON.stringify({ error: 'platform must be twitch or kick' }));
    const date = dateRaw.replace(/-/g, '-');
    return await handleLogsApi(res, platform, login, date, url.searchParams, send);
  }

  if (parts[0] === 'live') {
    const out = await fetchUpstreamJSON(`${UPSTREAM}/v1/live`, 25_000);
    return send(out.status, out.body);
  }
  if (parts[0] === 'categories') {
    const out = await fetchUpstreamJSON(`${UPSTREAM}/v1/categories`, 120_000);
    return send(out.status, out.body);
  }
  if (parts[0] === 'health') {
    return send(200, JSON.stringify({ ok: true, uptime: process.uptime(), cacheSize: cache.size }));
  }
  return send(404, JSON.stringify({ error: 'not found' }));
}

function serveStatic(req, res, url) {
  let file = url.pathname === '/' ? '/index.html' : url.pathname;
  file = path.normalize(file).replace(/^(\.\.[/\\])+/, '');
  let full = path.join(PUBLIC_DIR, file);
  if (!full.startsWith(PUBLIC_DIR)) { res.statusCode = 403; return res.end('forbidden'); }
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    // SPA fallback -> hash routing is client-side, serve index for unknown non-asset paths
    if (!path.extname(file)) full = path.join(PUBLIC_DIR, 'index.html');
    else { res.statusCode = 404; return res.end('not found'); }
  }
  const ext = path.extname(full).toLowerCase();
  res.setHeader('content-type', MIME[ext] || 'application/octet-stream');
  res.setHeader('cache-control', 'no-cache');
  fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, url);
    } else {
      res.statusCode = 405; res.end('method not allowed');
    }
  } catch (err) {
    if (!res.headersSent) { res.statusCode = 500; res.setHeader('content-type', 'application/json'); }
    res.end(JSON.stringify({ error: 'internal error' }));
    console.error(err);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`lurkology-app listening on http://0.0.0.0:${PORT}`);
});
