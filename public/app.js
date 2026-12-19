/* Lurkology-style app — vanilla JS, hash routing, SVG charts */
'use strict';

const $app = document.getElementById('app');
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const METRICS = {
  avgViewers: { label: 'Avg Viewers', fmt: 'num' },
  peakViewers: { label: 'Peak Viewers', fmt: 'num' },
  hoursWatched: { label: 'Hours Watched', fmt: 'num' },
  hoursLive: { label: 'Hours Live', fmt: 'num' },
  followersGained: { label: 'Followers Gained', fmt: 'num' },
  chatMessages: { label: 'Chat Messages', fmt: 'num' },
  chatters: { label: 'Chatters', fmt: 'num' },
};

/* ---------------- utilities ---------------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fmtNum(n) {
  if (n == null) return '—';
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(1) + 'B';
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return String(Math.round(n));
}
function fmtFull(n) { return n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
function fmtDate(iso) { if (!iso) return '—'; const d = new Date(iso); return d.toISOString().slice(0, 10); }
function fmtDateTime(iso) { if (!iso) return '—'; const d = new Date(iso); return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC'; }
function fmtDur(sec) {
  if (sec == null) return '—';
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
function ago(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 0) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}

async function api(path) {
  const res = await fetch(path);
  const json = await res.json();
  if (json && json.error) throw new Error(json.error);
  return json;
}

function setTitle(t) { document.title = t ? `${t} — Lurkology` : 'Lurkology — Twitch & Kick Stats'; }
function setLoading(msg = 'Loading…') { $app.innerHTML = `<div class="loading"><div class="spinner"></div>${esc(msg)}</div>`; }
function setError(err) {
  $app.innerHTML = `<div class="error-box" role="alert"><span><b>Something went wrong:</b> ${esc(err.message || err)}</span><button class="btn" onclick="route()">Try again</button></div>`;
}

/* ---------------- floating chart tooltip + chart wiring ---------------- */
function ensureTip() {
  let t = document.getElementById('chartTip');
  if (!t) {
    t = document.createElement('div');
    t.id = 'chartTip'; t.className = 'chart-tip'; t.hidden = true;
    document.body.appendChild(t);
  }
  return t;
}
function tipAt(x, y, html) {
  const t = ensureTip();
  t.innerHTML = html;
  t.hidden = false;
  const r = t.getBoundingClientRect();
  let left = x + 14, top = y + 14;
  if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
  if (top + r.height > window.innerHeight - 8) top = y - r.height - 14;
  t.style.left = left + 'px';
  t.style.top = top + 'px';
}
function hideTip() { const t = document.getElementById('chartTip'); if (t) t.hidden = true; }

const DAILY_W = 1000, DAILY_PAD = { l: 56, r: 12 };
function wireDailyChart(host, days, metric, onClickDay) {
  const svg = host && host.querySelector('svg.chart-svg');
  if (!svg || !days.length) return;
  const iw = DAILY_W - DAILY_PAD.l - DAILY_PAD.r;
  const idxAt = e => {
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * DAILY_W;
    return Math.max(0, Math.min(days.length - 1, Math.floor((x - DAILY_PAD.l) / iw * days.length)));
  };
  let hot = null;
  svg.addEventListener('pointermove', e => {
    const i = idxAt(e), d = days[i];
    if (!d) return hideTip();
    if (hot !== i) { svg.querySelector('.bar.hot')?.classList.remove('hot'); svg.querySelector(`.bar[data-i="${i}"]`)?.classList.add('hot'); hot = i; }
    const v = d[metric] ?? 0;
    tipAt(e.clientX, e.clientY,
      `<b>${fmtDate(d.day)}</b><br>${esc(METRICS[metric]?.label || metric)}: <b>${fmtFull(v)}</b>` +
      (onClickDay ? '<br><span class="tip-hint">Click to open that day&rsquo;s chat logs</span>' : ''));
  });
  svg.addEventListener('pointerleave', () => { hideTip(); svg.querySelector('.bar.hot')?.classList.remove('hot'); hot = null; });
  if (onClickDay) svg.addEventListener('click', e => {
    const d = days[idxAt(e)];
    if (d) { hideTip(); onClickDay(d.day); }
  });
}

const TL_W = 980, TL_H = 240, TL_PAD = { l: 56, r: 12, t: 14, b: 30 };
function wireTimeline(host, points, onClickPoint, unit = '') {
  const svg = host && host.querySelector('svg.chart-svg');
  if (!svg || !points || points.length < 2) return;
  const max = Math.max(...points.map(p => p.v)) || 1;
  const iw = TL_W - TL_PAD.l - TL_PAD.r, ih = TL_H - TL_PAD.t - TL_PAD.b;
  const idxAt = e => {
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * TL_W;
    return Math.max(0, Math.min(points.length - 1, Math.round((x - TL_PAD.l) / iw * (points.length - 1))));
  };
  const cross = svg.querySelector('.tl-cross'), dot = svg.querySelector('.tl-dot');
  svg.addEventListener('pointermove', e => {
    const i = idxAt(e), p = points[i];
    if (!p) return hideTip();
    const x = TL_PAD.l + (i / (points.length - 1)) * iw;
    const y = TL_PAD.t + ih - (p.v / max) * ih;
    if (cross) { cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('opacity', '1'); }
    if (dot) { dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('opacity', '1'); }
    tipAt(e.clientX, e.clientY,
      `<b>${esc(String(p.t || '').slice(11, 19))} UTC</b><br>${fmtFull(p.v)}${esc(unit)}` +
      (onClickPoint ? '<br><span class="tip-hint">click to open the VOD at this moment</span>' : ''));
  });
  svg.addEventListener('pointerleave', () => {
    hideTip();
    if (cross) cross.setAttribute('opacity', '0');
    if (dot) dot.setAttribute('opacity', '0');
  });
  if (onClickPoint) svg.addEventListener('click', e => {
    const p = points[idxAt(e)];
    if (p) { hideTip(); onClickPoint(p); }
  });
}

/* ---------------- SVG charts ---------------- */
function sparkline(values, w = 220, h = 48, color = '#a970ff') {
  if (!values || values.length < 2) return '';
  const max = Math.max(...values), min = Math.min(...values);
  const range = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1) * w).toFixed(1)},${(h - 6 - ((v - min) / range) * (h - 12)).toFixed(1)}`);
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" role="img" aria-label="Viewer trend">
    <polygon points="0,${h} ${pts.join(' ')} ${w},${h}" fill="${color}" opacity=".16"/>
    <polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
  </svg>`;
}

function dailyBars(days, metric) {
  const w = DAILY_W, h = 300, pad = { l: DAILY_PAD.l, r: DAILY_PAD.r, t: 14, b: 34 };
  const data = days.map(d => ({ x: d.day, v: d[metric] || 0 }));
  if (!data.length) return '<div class="empty">No data for this period</div>';
  const max = Math.max(...data.map(d => d.v)) || 1;
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const bw = iw / data.length;
  const gap = data.length > 60 ? 0.1 : 0.2;
  const bars = data.map((d, i) => {
    const bh = (d.v / max) * ih;
    return `<rect class="bar" data-i="${i}" x="${(pad.l + i * bw + bw * gap / 2).toFixed(1)}" y="${(pad.t + ih - bh).toFixed(1)}" width="${(bw * (1 - gap)).toFixed(1)}" height="${Math.max(bh, 1.5).toFixed(1)}" rx="${bw > 8 ? 3 : 1}"/>`;
  }).join('');
  const grid = Array.from({ length: 5 }, (_, i) => {
    const y = pad.t + ih - (i / 4) * ih;
    return `<line class="gridline" x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}"/><text x="${pad.l - 10}" y="${y + 4}" text-anchor="end">${fmtNum((i / 4) * max)}</text>`;
  }).join('');
  const every = Math.ceil(data.length / 10);
  const labels = data.map((d, i) => i % every ? '' :
    `<text x="${pad.l + i * bw + bw / 2}" y="${h - 10}" text-anchor="middle">${esc(fmtDate(d.x).slice(5))}</text>`).join('');
  return `<svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(METRICS[metric]?.label || metric)} per day">${grid}${bars}${labels}</svg>`;
}

function timelineArea(points, w = TL_W, h = TL_H) {
  if (!points || points.length < 2) return '<div class="empty">No timeline data</div>';
  const pad = TL_PAD;
  const max = Math.max(...points.map(p => p.v)) || 1;
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const xy = points.map((p, i) => [pad.l + (i / (points.length - 1)) * iw, pad.t + ih - (p.v / max) * ih]);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${pad.l},${pad.t + ih} ${line} ${pad.l + iw},${pad.t + ih}`;
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const grid = Array.from({ length: 5 }, (_, i) => {
    const y = pad.t + ih - (i / 4) * ih;
    return `<line class="gridline" x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}"/><text x="${pad.l - 10}" y="${y + 4}" text-anchor="end">${fmtNum((i / 4) * max)}</text>`;
  }).join('');
  return `<svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Timeline">
    ${grid}
    <polygon points="${area}" fill="rgba(169,112,255,.18)"/>
    <polyline points="${line}" fill="none" stroke="#a970ff" stroke-width="2" stroke-linejoin="round"/>
    <text x="${pad.l}" y="${h - 8}">${esc(fmtDateTime(t0).slice(11, 16))}</text>
    <text x="${w - pad.r}" y="${h - 8}" text-anchor="end">${esc(fmtDateTime(t1).slice(11))}</text>
    <line class="tl-cross" y1="${pad.t}" y2="${pad.t + ih}" stroke="#c9b3ff" stroke-width="1" stroke-dasharray="3 3" opacity="0"/>
    <circle class="tl-dot" r="4.5" fill="#fff" stroke="#a970ff" stroke-width="2" opacity="0"/>
  </svg>`;
}

function heatmap(matrix) {
  if (!matrix.length) return '<div class="empty">No schedule data</div>';
  const max = Math.max(...matrix.flat()) || 1;
  let html = '<div class="heat-scroll"><div class="heat" role="img" aria-label="Weekly live schedule heatmap"><div></div>';
  for (let hIdx = 0; hIdx < 24; hIdx++) html += `<div class="hourlabel">${hIdx % 3 === 0 ? String(hIdx).padStart(2, '0') : ''}</div>`;
  matrix.forEach((row, di) => {
    html += `<div class="daylabel">${DAY_NAMES[di]}</div>`;
    row.forEach((v, hi) => {
      const t = v / max;
      const bg = t < 0.02 ? 'var(--surface-2)' : `rgba(169,112,255,${(0.15 + t * 0.85).toFixed(2)})`;
      html += `<div class="cell" style="background:${bg}" data-tip="${DAY_NAMES[di]} ${String(hi).padStart(2, '0')}:00 · live ${Math.round(v * 100)}% of days"></div>`;
    });
  });
  return html + '</div></div><div class="heat-legend"><span>Rarely</span><span class="ramp"></span><span>Often</span></div>';
}

function heatmapLocal(matrix) {
  // API hours are UTC; shift columns so rows read in the visitor's local time
  const offset = -new Date().getTimezoneOffset() / 60;
  if (!Array.isArray(matrix)) return [];
  return matrix.map(row => {
    if (!Array.isArray(row)) return [];
    const r = [];
    for (let lh = 0; lh < 24; lh++) r.push(row[((lh - offset) % 24 + 24) % 24] || 0);
    return r;
  });
}

/* ---------------- chat message rendering (logs) ---------------- */
const DEFAULT_COLORS = ['#ff7f50', '#1e90ff', '#00ff7f', '#9acd32', '#ff4500', '#daa520', '#5f9ea0', '#b22222', '#5f9cad'];
function userColor(name, tags) {
  if (tags && tags.color) return tags.color;
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return DEFAULT_COLORS[h % DEFAULT_COLORS.length];
}

function badgeChips(badges) {
  if (!badges) return '';
  return badges.split(',').filter(Boolean).map(b => {
    const [name, tier] = b.split('/');
    if (name === 'broadcaster') return '<span class="badge-chip badge-broadcaster">HOST</span>';
    if (name === 'moderator') return '<span class="badge-chip badge-moderator">MOD</span>';
    if (name === 'vip') return '<span class="badge-chip badge-vip">VIP</span>';
    if (name === 'subscriber') return `<span class="badge-chip badge-subscriber">SUB${tier && tier !== '1' ? ' ' + tier : ''}</span>`;
    if (name === 'premium') return '<span class="badge-chip badge-premium">PRIME</span>';
    if (name === 'staff' || name === 'admin' || name === 'global_mod') return '<span class="badge-chip badge-staff">' + name.toUpperCase() + '</span>';
    if (name === 'founder' || name === 'artist-badge') return `<span class="badge-chip badge-other">${esc(name.toUpperCase())}</span>`;
    return '';
  }).join('');
}

function renderMsgText(text, emotesTag, highlightTerms = []) {
  // emotesTag: "emotesv2_x:0-6,22-29/emotesv2_y:9-20" — char offsets into `text`
  const ems = [];
  if (emotesTag) {
    for (const group of emotesTag.split('/')) {
      const [id, pos] = group.split(':');
      if (!id || !pos) continue;
      for (const p of pos.split(',')) {
        const [a, b] = p.split('-').map(Number);
        if (!Number.isNaN(a) && !Number.isNaN(b)) ems.push({ id, start: a, end: b });
      }
    }
    ems.sort((x, y) => x.start - y.start);
  }
  const escSeg = s => {
    let h = esc(s);
    for (const t of highlightTerms) {
      const safe = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      h = h.replace(new RegExp(safe.replace(/^\\b|\\b$/, ''), 'gi'), m2 => `<mark>${m2}</mark>`);
    }
    return h.replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  };
  let html = '', cursor = 0;
  for (const e of ems) {
    if (e.start > cursor) html += escSeg(text.slice(cursor, e.start));
    const url = `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(e.id)}/default/dark/2.0`;
    html += `<img class="emote" loading="lazy" src="${url}" alt="${esc(text.slice(e.start, e.end + 1))}" title="${esc(text.slice(e.start, e.end + 1))}" onerror="this.replaceWith(document.createTextNode('${esc(text.slice(e.start, e.end + 1)).replace(/'/g, '&#39;')}'))">`;
    cursor = e.end + 1;
  }
  if (cursor < text.length) html += escSeg(text.slice(cursor));
  return html;
}

/* ---------------- chat logs view ---------------- */
let logsState = { mode: 'filter', order: 'desc', streams: [], q: '' };

function vodLinkFor(m, streams) {
  // film icon: open the Twitch VOD at the exact second (only if the broadcast is archived)
  if (!streams.length) return null;
  const ts = m.timestamp; if (!ts) return null;
  const t = Date.parse(ts);
  for (const s of streams) {
    if (!s.vodId) continue;
    const start = Date.parse(s.startedAt);
    const end = s.endedAt ? Date.parse(s.endedAt) : Date.now();
    if (t >= start && t <= end + 120000) {
      const sec = Math.max(0, Math.floor((t - start) / 1000));
      const h = Math.floor(sec / 3600), mi = Math.floor((sec % 3600) / 60), se = sec % 60;
      const tParam = `${h}h${mi}m${se}s`;
      return `https://www.twitch.tv/videos/${s.vodId}?t=${tParam}`;
    }
  }
  return null;
}

function logLine(m, opts = {}) {
  const tags = m.tags || {};
  const name = m.displayName || tags['display-name'] || 'unknown';
  const ts = (m.timestamp || '').slice(11, 19);
  const vod = vodLinkFor(m, logsState.streams);
  const cls = `logline${opts.match ? ' match-line' : ''}`;
  const hl = opts.highlight || [];
  return `<div class="${cls}" id="logmsg-${esc(m.id || '')}">
    <span class="ts">${esc(ts)}</span>
    <span class="body">${badgeChips(tags.badges)}<button class="who" style="color:${userColor(name, tags)}" data-user="${esc(name.toLowerCase())}" title="Open chatter profile">${esc(name)}</button><span class="msg">${renderMsgText(m.text || '', tags.emotes, hl)}</span></span>
    ${vod ? `<a class="vod-link" href="${esc(vod)}" target="_blank" rel="noopener" title="Open the VOD at this exact moment" aria-label="Open VOD at this moment">&#127916;</a>` : '<span></span>'}
  </div>`;
}

async function viewLogs(platform, login, date, params) {
  const today = new Date().toISOString().slice(0, 10);
  if (!date) date = today;
  const q = params.get('q') || '';
  const hour = params.get('hour') || '';
  logsState = { mode: params.get('mode') === 'jump' ? 'jump' : 'filter', order: params.get('order') === 'asc' ? 'asc' : 'desc', streams: [], q };

  // archived broadcasts for VOD jump links
  let streamsLoaded = Promise.resolve();
  if (platform === 'twitch') {
    streamsLoaded = api(`/api/channels/${platform}/${login}/streams?limit=50`)
      .then(d => { logsState.streams = (d.streams || []).filter(s => s.vodId); })
      .catch(() => {});
  }

  setTitle(`${login} chat logs`);
  const EXAMPLES = ['from:name', '"exact phrase"', 'badge:moderator', 'subtier:3', 'has:link', 'has:emote', 'has:mention', 'is:first-msg', 'regex:^yo+', 'id:12345678', '!word'];
  $app.innerHTML = `
    <div class="page-head"><div>
      <h1>${esc(login)} <span class="pill ${platform === 'kick' ? 'kick' : 'accent'}">${esc(platform)}</span></h1>
      <p class="muted"><a href="#/channel/${esc(platform)}/${esc(login)}">← Channel stats</a> · chat logs</p>
    </div></div>
    <div class="logs-bar">
      <div class="datebar">
        <button class="btn icon" id="prevDay" aria-label="Previous day">&larr;</button>
        <input class="field" type="date" id="dateInput" value="${esc(date)}" min="2016-01-01" max="${esc(today)}" aria-label="Date">
        <button class="btn icon" id="nextDay" aria-label="Next day" ${date >= today ? 'disabled' : ''}>&rarr;</button>
        <button class="btn" id="todayBtn" ${date >= today ? 'disabled' : ''}>Today</button>
        <span class="grow"></span>
        <button class="btn" id="chattersBtn" aria-expanded="false" title="Search chatters who were active on this day">Chatters</button>
        <button class="btn" id="statsBtn" aria-expanded="false" title="Count messages and list top chatters">Stats</button>
        <button class="btn" id="orderBtn" title="Flip message order">${logsState.order === 'desc' ? 'Newest first &darr;' : 'Oldest first &uarr;'}</button>
        <button class="btn ${logsState.mode === 'jump' ? 'on' : ''}" id="modeBtn" title="Jump mode shows the surrounding chat around each match">${logsState.mode === 'jump' ? 'Jump mode' : 'Filter mode'}</button>
      </div>
      <form class="logsearch" id="logSearchForm" role="search">
        <input class="field" id="logQuery" type="search" aria-label="Search chat logs" placeholder='Search this day… e.g. from:name "exact phrase" has:link' value="${esc(q)}" autocomplete="off" spellcheck="false">
        <button class="btn primary" type="submit">Search</button>
      </form>
      <div class="hour-chips" id="hourChips" role="group" aria-label="Hour (UTC)">
        <button data-hour="" class="${hour === '' ? 'active' : ''}">All day</button>
        ${Array.from({ length: 24 }, (_, h) => `<button data-hour="${h}" class="${String(h) === hour ? 'active' : ''}">${String(h).padStart(2, '0')}</button>`).join('')}
      </div>
    </div>
    <details class="syntax">
      <summary>Search syntax</summary>
      <div class="syntax-grid">${EXAMPLES.map(x => `<code tabindex="0" role="button" data-ex="${esc(x)}" title="Add to search">${esc(x)}</code>`).join('')}</div>
      <p>Filters combine. Prefix any filter with <code>!</code> to exclude it. Click a name to open that chatter’s profile; &#127916; jumps to the VOD moment.</p>
    </details>
    <div class="chatter-panel" id="chatterPanel" hidden>
      <input class="field" id="chatterInput" type="search" aria-label="Search chatters" placeholder="Search chatters by name&hellip;" autocomplete="off">
      <div class="chatter-list" id="chatterList"><div class="muted small" style="padding:4px 10px">Loading chatters&hellip;</div></div>
    </div>
    <div class="log-summary" id="logSummary" aria-live="polite">Loading logs…</div>
    <div class="logbox" id="logBox"><div class="loading"><div class="spinner"></div>Loading logs…</div></div>
    <div id="logMore"></div>
    <div class="stats-panel" id="statsPanel"></div>`;

  const $ = id => document.getElementById(id);
  let lastTokens = [];

  function highlightTerms(rawQ) {
    const terms = [];
    const re = /(?:\"([^\"]{1,120})\")|(\S{1,150})/g;
    let m;
    while ((m = re.exec(rawQ)) !== null) {
      if (m[1] != null) { terms.push(m[1].toLowerCase()); continue; }
      const t = m[2].toLowerCase();
      if (t.startsWith('!')) t.slice(1);
      if (/^(from:|id:|badge:|subtier:|regex:|has:|is:)/.test(t)) continue;
      if (t && !t.includes(':')) terms.push(t);
    }
    return terms;
  }

  // ---------- chatter profile modal (click any username) ----------
  function closeModal() {
    document.querySelectorAll('.modal-ov').forEach(m => m.remove());
    document.body.style.overflow = '';
    document.removeEventListener('keydown', escClose);
  }
  function escClose(e) { if (e.key === 'Escape') closeModal(); }

  async function openUserModal(rawName) {
    closeModal();
    const name = String(rawName).toLowerCase().replace(/^@/, '');
    const ov = document.createElement('div');
    ov.className = 'modal-ov';
    const opener = document.activeElement;
    ov.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true" aria-label="Chatter profile"><div class="loading"><div class="spinner"></div>Loading chatter&hellip;</div></div>';
    document.body.appendChild(ov);
    document.addEventListener('keydown', escClose);
    document.body.style.overflow = 'hidden';
    ov.addEventListener('click', e => { if (e.target === ov) closeModal(); });
    const card = ov.querySelector('.modal-card');
    try {
      const ps = new URLSearchParams({ user: name });
      if (hour !== '') ps.set('hour', hour);
      const d = await api(`/api/logs/${platform}/${login}/${date}?${ps}`);
      const u = d.user || {};
      card.innerHTML = `
        <div class="modal-head">
          <span class="who-big" style="color:${userColor(u.name || name, { color: u.color })}">${badgeChips((u.badges || []).join(','))}${esc(u.name || name)}</span>
          <button class="modal-x" title="Close (Esc)" aria-label="Close">&times;</button>
        </div>
        <div class="user-meta">
          ${statCard('Messages', fmtFull(u.count))}
          ${statCard('First message', esc((u.first || '').slice(11, 19)) || '&mdash;')}
          ${statCard('Last message', esc((u.last || '').slice(11, 19)) || '&mdash;')}
        </div>
        <div class="muted small">${esc(d.date)} &middot; ${fmtFull(d.totalMessages)} messages in the whole log${u.userId ? ` &middot; user id <code>${esc(u.userId)}</code>` : ''}</div>
        <div class="modal-actions">
          <button class="btn" id="umFilter">Search only this chatter</button>
          <button class="btn" id="umMention">Search @${esc(name)} mentions</button>
        </div>
        <div class="modal-log">${(d.messages || []).map(m => logLine(m, { highlight: lastTokens })).join('') || '<div class="empty">No messages in this range</div>'}</div>`;
      card.querySelector('.modal-x').onclick = closeModal;
      card.querySelector('.modal-x').focus();
      card.querySelector('#umFilter').onclick = () => {
        const input = $('logQuery');
        input.value = 'from:' + name;
        chatterPanel.hidden = true;
        closeModal();
        liveSearch();
      };
      card.querySelector('#umMention').onclick = () => {
        const input = $('logQuery');
        input.value = '@' + name;
        closeModal();
        liveSearch();
      };
    } catch (e) {
      card.innerHTML = `<div class="error-box">${esc(e.message || e)}</div>`;
      const x = document.createElement('button');
      x.className = 'modal-x'; x.textContent = 'close';
      x.onclick = closeModal;
      card.appendChild(x);
    }
  }

  // ---------- chatter search panel ----------
  const chatterPanel = $('chatterPanel');
  let chatterDebounce = null;
  async function loadChatters(prefix) {
    const list = $('chatterList');
    try {
      const ps = new URLSearchParams({ chatters: '1' });
      if (prefix) ps.set('prefix', prefix);
      if (hour !== '') ps.set('hour', hour);
      const d = await api(`/api/logs/${platform}/${login}/${date}?${ps}`);
      if ($('chatterInput').value.trim() !== prefix) return; // stale response
      const rows = (d.chatters || []).map(c => `
        <button class="chatter-row" data-name="${esc(c.name)}">
          <span class="who-mini" style="color:${userColor(c.name, { color: c.color })}">${badgeChips((c.badges || []).join(','))}${esc(c.name)}</span>
          <span class="muted small">${fmtFull(c.count)} msgs &middot; ${esc((c.first || '').slice(11, 16))}&ndash;${esc((c.last || '').slice(11, 16))} UTC</span>
        </button>`).join('');
      list.innerHTML =
        `<div class="muted small chatter-count">${fmtFull(d.matched)} of ${fmtFull(d.uniqueChatters)} chatters ${prefix ? 'match' : '&middot; top 300 by message count'} &middot; ${fmtFull(d.counted)} messages scanned</div>` +
        (rows || '<div class="empty">No chatters match</div>');
      list.querySelectorAll('.chatter-row').forEach(row => {
        row.onclick = () => openUserModal(row.dataset.name);
      });
    } catch (e) {
      list.innerHTML = `<div class="error-box">${esc(e.message || e)}</div>`;
    }
  }
  $('chattersBtn').onclick = () => {
    if (chatterPanel.hidden) {
      chatterPanel.hidden = false;
      $('chattersBtn').setAttribute('aria-expanded', 'true'); $('chattersBtn').classList.add('on');
      $('chatterInput').value = '';
      loadChatters('');
      $('chatterInput').focus();
    } else {
      chatterPanel.hidden = true;
      $('chattersBtn').setAttribute('aria-expanded', 'false'); $('chattersBtn').classList.remove('on');
    }
  };
  $('chatterInput').addEventListener('input', () => {
    clearTimeout(chatterDebounce);
    const v = $('chatterInput').value.trim();
    chatterDebounce = setTimeout(() => loadChatters(v), 250);
  });

  async function load(offset = 0, queryOverride = null) {
    const box = $('logBox');
    const more = $('logMore');
    const summary = $('logSummary');
    const qv = queryOverride !== null ? queryOverride : $('logQuery').value.trim();
    logsState.q = qv;
    lastTokens = highlightTerms(qv);
    if (offset === 0) { box.innerHTML = '<div class="loading">Loading logs…</div>'; more.innerHTML = ''; }
    try {
      const ps = new URLSearchParams();
      if (qv) ps.set('q', qv);
      if (hour !== '') ps.set('hour', hour);
      ps.set('order', logsState.order);
      ps.set('limit', '300');
      if (logsState.mode === 'jump' && qv) ps.set('context', '5');
      if (offset) ps.set('offset', String(offset));
      const d = await api(`/api/logs/${platform}/${login}/${date}?${ps}`);
      await streamsLoaded;

      if (logsState.mode === 'jump' && qv && d.blocksData) {
        summary.textContent = `${fmtFull(d.totalMessages)} messages on ${d.date} · ${fmtFull(d.matches)} matches in ${fmtFull(d.blocks)} blocks · scanned in ${d.tookMs}ms`;
        const html = d.blocksData.map(blk => {
          const parts = blk.messages.map((m, i) => logLine(m, { match: blk.matchPos.includes(i), highlight: lastTokens }));
          return `<div class="log-block">${parts.join('')}</div>`;
        }).join('<div class="log-gap"></div>');
        if (offset === 0) box.innerHTML = html || '<div class="empty">No messages match this search</div>';
        else box.insertAdjacentHTML('beforeend', html);
      } else {
        summary.textContent = `${fmtFull(d.totalMessages)} messages logged on ${d.date} · ${fmtFull(d.matches)}${qv || hour !== '' ? ' matching' : ''} · scanned in ${d.tookMs}ms`;
        const hl = logsState.mode === 'filter' ? lastTokens : [];
        const html = d.messages.map(m => logLine(m, { highlight: hl })).join('');
        if (offset === 0) box.innerHTML = html || '<div class="empty">No messages match this search</div>';
        else box.insertAdjacentHTML('beforeend', html);
      }
      more.innerHTML = d.nextOffset != null ? `<button class="btn block" id="moreLogs">Load more (${fmtFull((d.matches || d.blocks) - d.nextOffset)} left)</button>` : '';
      const mb = $('moreLogs');
      if (mb) mb.onclick = () => load(d.nextOffset);

      box.querySelectorAll('.who').forEach(el => {
        el.onclick = () => openUserModal(el.dataset.user);
      });
    } catch (e) {
      box.innerHTML = `<div class="error-box" role="alert"><span>${esc(e.message || e)}</span></div>`;
      if (offset === 0) summary.textContent = '';
    }
  }

  // live narrowing as you type (like the original site)
  let debounceTimer = null;
  function liveSearch() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => load(0), 350);
  }
  $('logQuery').addEventListener('input', () => {
    if (logsState.mode === 'filter') liveSearch();
  });

  function goTo(extra) {
    const ps = new URLSearchParams({
      q: $('logQuery').value.trim(),
      hour: $('hourChips').querySelector('.active')?.dataset.hour || '',
      mode: logsState.mode === 'jump' ? 'jump' : '',
      order: logsState.order === 'asc' ? 'asc' : '',
    });
    for (const [k, v] of Object.entries(extra || {})) {
      if (v === null || v === '') ps.delete(k); else ps.set(k, v);
    }
    [...ps.entries()].forEach(([k, v]) => { if (!v) ps.delete(k); });
    const qs = ps.toString();
    location.hash = `#/logs/${platform}/${login}/${date}${qs ? '?' + qs : ''}`;
  }

  $('logSearchForm').addEventListener('submit', e => { e.preventDefault(); goTo({}); });
  $('hourChips').querySelectorAll('button').forEach(b => {
    b.onclick = () => goTo({ hour: b.dataset.hour });
  });
  $('prevDay').onclick = () => {
    const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1);
    location.hash = `#/logs/${platform}/${login}/${d.toISOString().slice(0, 10)}?hour=${hour}`;
  };
  $('nextDay').onclick = () => {
    const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1);
    location.hash = `#/logs/${platform}/${login}/${d.toISOString().slice(0, 10)}?hour=${hour}`;
  };
  $('todayBtn').onclick = () => {
    location.hash = `#/logs/${platform}/${login}/${today}?hour=${hour}`;
  };
  $('dateInput').onchange = e => {
    location.hash = `#/logs/${platform}/${login}/${e.target.value}?hour=${hour}`;
  };
  $('orderBtn').onclick = () => {
    logsState.order = logsState.order === 'desc' ? 'asc' : 'desc';
    $('orderBtn').innerHTML = logsState.order === 'desc' ? 'Newest first &darr;' : 'Oldest first &uarr;';
    load(0);
  };
  $('modeBtn').onclick = () => {
    logsState.mode = logsState.mode === 'filter' ? 'jump' : 'filter';
    $('modeBtn').textContent = logsState.mode === 'jump' ? 'Jump mode' : 'Filter mode';
    $('modeBtn').classList.toggle('on', logsState.mode === 'jump');
    load(0);
  };
  $('statsBtn').onclick = async () => {
    const panel = $('statsPanel');
    if (panel.innerHTML) { panel.innerHTML = ''; $('statsBtn').classList.remove('on'); $('statsBtn').setAttribute('aria-expanded', 'false'); return; }
    $('statsBtn').classList.add('on'); $('statsBtn').setAttribute('aria-expanded', 'true');
    panel.innerHTML = '<div class="loading"><div class="spinner"></div>Counting…</div>';
    try {
      const ps = new URLSearchParams();
      if ($('logQuery').value.trim()) ps.set('q', $('logQuery').value.trim());
      if (hour !== '') ps.set('hour', hour);
      ps.set('stats', '1');
      const d = await api(`/api/logs/${platform}/${login}/${date}?${ps}`);
      panel.innerHTML = `
        <div class="card">
          <h2>Chat stats — ${esc(d.date)}</h2>
          <div class="stat-cards three">
            ${statCard('Messages', fmtFull(d.counted))}
            ${statCard('Unique chatters', fmtFull(d.uniqueChatters))}
            ${statCard('Messages in log', fmtFull(d.totalMessages))}
          </div>
          <h2 style="font-size:15px;margin-top:20px">Top chatters</h2>
          <div class="top-chatters">
            ${d.top.map(t => `<button data-user="${esc(t.name)}"><b>${esc(t.name)}</b> · ${fmtFull(t.count)} msgs</button>`).join('')}
          </div>
        </div>`;
      panel.querySelectorAll('[data-user]').forEach(el => {
        el.onclick = () => openUserModal(el.dataset.user);
      });
    } catch (e) {
      panel.innerHTML = `<div class="error-box">${esc(e.message || e)}</div>`;
    }
  };

  document.querySelectorAll('.syntax code[data-ex]').forEach(c => {
    const add = () => {
      const input = $('logQuery');
      const ex = c.dataset.ex;
      input.value = (input.value.trim() + ' ' + ex).trim() + ' ';
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    };
    c.onclick = add;
    c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(); } };
  });

  await streamsLoaded;
  await load(0);
}

/* ---------------- shared components ---------------- */
function platformSeg(name, id) {
  return `<div class="seg" role="radiogroup" aria-label="Platform">
    <input type="radio" name="${name}" id="${id}-twitch" value="twitch" checked><label for="${id}-twitch">Twitch</label>
    <input type="radio" name="${name}" id="${id}-kick" value="kick"><label for="${id}-kick">Kick</label>
  </div>`;
}
const pickPlatform = name => (document.querySelector(`input[name="${name}"]:checked`) || {}).value || 'twitch';
const platformUrl = (p, login) => p === 'kick' ? `https://kick.com/${encodeURIComponent(login)}` : `https://www.twitch.tv/${encodeURIComponent(login)}`;

function streamCard(s) {
  const ch = s.channel || {};
  const platform = ch.platform || 'twitch';
  const live = s.viewers != null;
  const thumb = s.thumbnailUrl ? esc(s.thumbnailUrl.replace('{width}', '640').replace('{height}', '360')) : '';
  return `<a class="card stream-card" href="#/channel/${esc(platform)}/${esc(ch.login)}" aria-label="${esc(ch.displayName || ch.login)}${live ? ', ' + fmtNum(s.viewers) + ' viewers' : ''}">
    <div class="thumb-wrap">
      ${thumb ? `<img loading="lazy" src="${thumb}" alt="" onerror="this.style.display='none'">` : ''}
      ${live ? `<span class="live-badge">LIVE</span><span class="viewers-badge">${fmtFull(s.viewers)} viewers</span>` : ''}
      <span class="platform-badge ${platform === 'kick' ? 'kick' : ''}">${esc(platform)}</span>
    </div>
    <div class="stream-meta">
      ${ch.avatarUrl ? `<img class="avatar" loading="lazy" src="${esc(ch.avatarUrl)}" alt="" onerror="this.style.display='none'">` : ''}
      <div style="min-width:0">
        <p class="stream-title">${esc(s.title || '(no title)')}</p>
        <div class="stream-sub"><b>${esc(ch.displayName || ch.login || '')}</b>${s.category ? ' · ' + esc(s.category.name) : ''}${s.startedAt ? ' · ' + esc(ago(s.startedAt)) : ''}</div>
      </div>
    </div>
  </a>`;
}

function catCard(c) {
  return `<a class="card cat-card" href="#/category/${esc(c.platform)}/${esc(c.slug)}">
    <img loading="lazy" src="${esc(c.boxArtUrl || '')}" alt="" onerror="this.style.visibility='hidden'">
    <div class="name" title="${esc(c.name)}">${esc(c.name)}</div>
    <div class="sub">${fmtNum(c.viewers)} viewers</div><div class="sub">${fmtNum(c.channels)} channels</div>
  </a>`;
}

function statCard(label, value, delta, prevLabel) {
  let deltaHtml = '';
  if (delta != null) {
    const pct = Math.abs(delta * 100).toFixed(0);
    const cls = delta >= 0 ? 'up' : 'down';
    deltaHtml = `<div class="delta ${cls}"><span>${delta >= 0 ? '▲' : '▼'} ${pct}%</span><span class="vs">vs prev ${esc(prevLabel || 'period')}</span></div>`;
  }
  return `<div class="stat-card"><div class="label" title="${esc(label)}">${esc(label)}</div><div class="value" title="${esc(typeof value === 'number' ? fmtFull(value) : value)}">${esc(value)}</div>${deltaHtml}</div>`;
}

const skStreams = n => `<div class="grid streams">${'<div class="skeleton card-sk"></div>'.repeat(n)}</div>`;
const skCats = n => `<div class="grid cats">${'<div class="skeleton" style="aspect-ratio:3/4.4"></div>'.repeat(n)}</div>`;
const skRows = n => `<div class="row-list">${'<div class="skeleton row-sk"></div>'.repeat(n)}</div>`;
const sectionHead = (title, right = '') => `<div class="section-head"><h2>${title}</h2>${right}</div>`;

function retryBox(e, fn) {
  const id = 'retry' + Math.random().toString(36).slice(2, 7);
  setTimeout(() => { const b = document.getElementById(id); if (b) b.onclick = fn; }, 0);
  return `<div class="error-box" role="alert"><span><b>Couldn’t load this.</b> ${esc(e.message || e)}</span><button class="btn" id="${id}">Try again</button></div>`;
}

/* ---------------- views ---------------- */
async function viewHome() {
  setTitle('');
  $app.innerHTML = `
    <section class="hero">
      <h1>Know every <span class="grad">stream</span>.</h1>
      <p class="lead">Live viewer stats, rankings, schedules and searchable chat history for every Twitch &amp; Kick channel.</p>
      <form class="searchform" id="heroSearch" role="search">
        ${platformSeg('heroPlatform', 'hp')}
        <label class="sr-only" for="heroInput">Channel name</label>
        <input class="field" id="heroInput" type="text" placeholder="Search a channel…" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button class="btn primary" type="submit">Search</button>
      </form>
      <div class="statsline" id="heroStats"></div>
    </section>
    <section class="section">${sectionHead('Top live streams', '<a class="link" href="#/live">View all →</a>')}<div id="homeStreams">${skStreams(8)}</div></section>
    <section class="section">${sectionHead('Top categories', '<a class="link" href="#/categories">View all →</a>')}<div id="homeCats">${skCats(12)}</div></section>`;
  document.getElementById('heroSearch').addEventListener('submit', e => {
    e.preventDefault();
    const login = document.getElementById('heroInput').value.trim().toLowerCase();
    if (login) location.hash = `#/channel/${pickPlatform('heroPlatform')}/${encodeURIComponent(login)}`;
  });
  const run = async () => {
    try {
      const [live, cats] = await Promise.all([api('/api/live'), api('/api/categories')]);
      const top = (live.streams || []).slice().sort((a, b) => (b.viewers || 0) - (a.viewers || 0)).slice(0, 12);
      const topCats = (cats.categories || []).slice().sort((a, b) => (b.viewers || 0) - (a.viewers || 0)).slice(0, 12);
      document.getElementById('heroStats').innerHTML = live.matched
        ? `<span class="chip"><span class="pulse"></span><b>${fmtFull(live.matched.streams)}</b> streams live</span><span class="chip"><b>${fmtFull(live.matched.viewers)}</b> viewers watching</span>` : '';
      document.getElementById('homeStreams').innerHTML = top.length ? `<div class="grid streams">${top.map(streamCard).join('')}</div>` : '<div class="empty">No live streams right now</div>';
      document.getElementById('homeCats').innerHTML = topCats.length ? `<div class="grid cats">${topCats.map(catCard).join('')}</div>` : '<div class="empty">No categories</div>';
    } catch (e) {
      const h = document.getElementById('homeStreams'); if (!h) return;
      h.innerHTML = retryBox(e, () => viewHome());
      document.getElementById('homeCats').innerHTML = '';
    }
  };
  run();
}

async function viewLive() {
  setTitle('Live now');
  $app.innerHTML = `
    <div class="page-head"><div><h1>Live now</h1><p class="muted" id="liveSub">&nbsp;</p></div></div>
    <div class="toolbar">
      <div class="tabs" role="tablist" id="liveTabs" aria-label="Platform filter"></div>
      <label class="sr-only" for="liveFilter">Filter streams</label>
      <input class="field grow" id="liveFilter" type="search" placeholder="Filter by channel, title or category…" autocomplete="off">
    </div>
    <div id="liveGrid">${skStreams(12)}</div>`;
  try {
    const d = await api('/api/live');
    const all = (d.streams || []).slice().sort((a, b) => (b.viewers || 0) - (a.viewers || 0));
    const PAGE = 24;
    const st = { platform: 'all', q: '', shown: PAGE };
    const count = p => p === 'all' ? all.length : all.filter(s => (s.channel?.platform || 'twitch') === p).length;
    document.getElementById('liveSub').textContent =
      `${fmtFull(d.matched?.streams ?? all.length)} streams · ${fmtFull(d.matched?.viewers)} viewers · updated ${ago(d.updatedAt) || 'just now'}`;
    const tabs = document.getElementById('liveTabs');
    const drawTabs = () => {
      tabs.innerHTML = [['all', 'All'], ['twitch', 'Twitch'], ['kick', 'Kick']]
        .map(([k, l]) => `<button role="tab" aria-selected="${st.platform === k}" data-p="${k}" class="${st.platform === k ? 'active' : ''}">${l}<span class="n">${count(k)}</span></button>`).join('');
      tabs.querySelectorAll('button').forEach(b => b.onclick = () => { st.platform = b.dataset.p; st.shown = PAGE; drawTabs(); draw(); });
    };
    const draw = () => {
      const q = st.q.toLowerCase();
      const rows = all.filter(s => (st.platform === 'all' || (s.channel?.platform || 'twitch') === st.platform) &&
        (!q || [s.title, s.channel?.displayName, s.channel?.login, s.category?.name].some(v => String(v || '').toLowerCase().includes(q))));
      const box = document.getElementById('liveGrid');
      if (!rows.length) { box.innerHTML = '<div class="empty">No streams match your filter.</div>'; return; }
      box.innerHTML = `<div class="grid streams">${rows.slice(0, st.shown).map(streamCard).join('')}</div>` +
        (rows.length > st.shown ? `<button class="btn block" id="moreBtn">Show more <span class="muted">(${rows.length - st.shown} left)</span></button>` : '');
      const more = document.getElementById('moreBtn');
      if (more) more.onclick = () => { st.shown += PAGE; draw(); };
    };
    drawTabs(); draw();
    document.getElementById('liveFilter').addEventListener('input', e => { st.q = e.target.value.trim(); st.shown = PAGE; draw(); });
  } catch (e) { document.getElementById('liveGrid').innerHTML = retryBox(e, () => viewLive()); }
}

async function viewCategories() {
  setTitle('Categories');
  $app.innerHTML = `
    <div class="page-head"><div><h1>Categories</h1><p class="muted">Ranked by current viewers</p></div></div>
    <div class="toolbar"><label class="sr-only" for="catFilter">Filter categories</label><input class="field grow" id="catFilter" type="search" placeholder="Filter categories…" autocomplete="off"></div>
    <div id="catGrid">${skCats(18)}</div>`;
  try {
    const d = await api('/api/categories');
    const cats = (d.categories || []).slice().sort((a, b) => (b.viewers || 0) - (a.viewers || 0));
    const draw = q => {
      const rows = cats.filter(c => !q || c.name.toLowerCase().includes(q.toLowerCase()));
      document.getElementById('catGrid').innerHTML = rows.length ? `<div class="grid cats">${rows.map(catCard).join('')}</div>` : '<div class="empty">No categories match.</div>';
    };
    draw('');
    document.getElementById('catFilter').addEventListener('input', e => draw(e.target.value.trim()));
  } catch (e) { document.getElementById('catGrid').innerHTML = retryBox(e, () => viewCategories()); }
}

async function viewChannel(platform, login) {
  setTitle(login);
  $app.innerHTML = `<div class="skeleton" style="height:140px"></div><div class="stat-cards" style="margin-top:16px">${'<div class="skeleton stat-sk"></div>'.repeat(4)}</div>`;
  try {
    const ch = await api(`/api/channels/${platform}/${login}`);
    setTitle(ch.displayName || login);
    renderChannelShell(platform, login, ch);
    if (ch.live && ch.live.spark) {
      const box = document.getElementById('sparkBox');
      if (box) box.innerHTML = `<div class="small muted" style="margin-bottom:6px">Viewers · last ${ch.live.spark.length} minutes</div>` + sparkline(ch.live.spark, 460, 90);
    }
    loadStats(platform, login, '30d');
    loadSchedule(platform, login);
    loadStreams(platform, login);
    loadVodsAndClips(platform, login);
    loadEmotes(platform, login);
  } catch (e) { $app.innerHTML = retryBox(e, () => viewChannel(platform, login)); }
}

function renderChannelShell(platform, login, ch) {
  const live = ch.live;
  const name = ch.displayName || login;
  $app.innerHTML = `
    <div class="card channel-head">
      ${ch.avatarUrl ? `<img class="avatar" src="${esc(ch.avatarUrl)}" alt="" onerror="this.style.display='none'">` : ''}
      <div class="info">
        <h1>${esc(name)}
          ${live ? '<span class="pill live">Live</span>' : '<span class="pill">Offline</span>'}
          <span class="pill ${ch.platform === 'kick' ? 'kick' : 'accent'}">${esc(ch.platform || platform)}</span>
          ${ch.partner ? '<span class="pill accent">Partner</span>' : ''}
        </h1>
        <div class="channel-meta">
          <span><b>${fmtFull(ch.followers)}</b> followers</span>
          ${ch.lastLiveAt && !live ? `<span>last live ${esc(ago(ch.lastLiveAt))}</span>` : ''}
          <span>created ${esc(fmtDate(ch.createdAt))}</span>
          ${ch.language ? `<span>${esc(String(ch.language).toUpperCase())}</span>` : ''}
        </div>
        ${ch.description ? `<p class="channel-desc">${esc(ch.description)}</p>` : ''}
      </div>
      <div class="actions">
        <a class="btn primary" href="#/logs/${esc(platform)}/${esc(login)}">Chat logs</a>
        <a class="btn" href="${platformUrl(platform, login)}" target="_blank" rel="noopener">Open on ${platform === 'kick' ? 'Kick' : 'Twitch'} ↗</a>
      </div>
    </div>

    ${live ? `
    <div class="live-now">
      <div class="card live-card">
        ${live.thumbnailUrl ? `<div class="thumb-wrap"><img src="${esc(live.thumbnailUrl.replace('{width}', '1280').replace('{height}', '720'))}" alt="" onerror="this.style.display='none'"><span class="live-badge">LIVE</span></div>` : ''}
        <div class="live-card-body">
          <p class="stream-title" style="font-size:16px">${esc(live.title || '')}</p>
          <div class="stream-sub">${live.category ? esc(live.category.name) + ' · ' : ''}started ${esc(ago(live.startedAt))}</div>
        </div>
      </div>
      <div class="card live-side">
        <div class="stat-cards two">
          ${statCard('Viewers now', fmtNum(live.viewers))}
          ${statCard('Peak today', fmtNum(live.peak))}
        </div>
        <div class="spark-box" id="sparkBox"></div>
      </div>
    </div>` : ''}

    <section class="section">
      ${sectionHead('Stats')}
      <div class="period-bar" id="periodBar" role="group" aria-label="Period">
        ${['7d', '30d', '90d', 'all'].map(p => `<button data-period="${p}">${p === 'all' ? 'All time' : p}</button>`).join('')}
      </div>
      <div id="statsBox"></div>
    </section>

    <section class="section">
      ${sectionHead(`When is ${esc(name)} usually live?`)}
      <div id="scheduleBox"><div class="skeleton" style="height:240px"></div></div>
    </section>

    <section class="section">
      ${sectionHead('Recent streams', '<span class="muted small">Click a stream for its viewer timeline</span>')}
      <div class="row-list" id="streamsBox">${skRows(4)}</div>
    </section>

    <div class="two-col">
      <section class="section"><div class="section-head"><h2>VODs</h2></div><div id="vodsBox">${skRows(3)}</div></section>
      <section class="section"><div class="section-head"><h2>Top clips</h2></div><div id="clipsBox">${skRows(3)}</div></section>
    </div>

    <section class="section">
      ${sectionHead('Chat emotes')}
      <div id="emotesBox"><div class="skeleton row-sk"></div></div>
    </section>`;
  document.querySelectorAll('#periodBar button').forEach(b => { b.onclick = () => loadStats(platform, login, b.dataset.period); });
}

async function loadStats(platform, login, period) {
  const box = document.getElementById('statsBox');
  if (!box) return;
  document.querySelectorAll('#periodBar button').forEach(b => {
    const on = b.dataset.period === period;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', on);
  });
  box.innerHTML = `<div class="stat-cards">${'<div class="skeleton stat-sk"></div>'.repeat(8)}</div><div class="skeleton chart-sk" style="margin-top:16px"></div>`;
  try {
    const s = await api(`/api/channels/${platform}/${login}/stats?period=${period}`);
    if (!document.getElementById('statsBox')) return;
    const prev = s.period?.name || period;
    const days = s.days || [];
    box.innerHTML = `
      <div class="stat-cards">
        ${statCard('Avg viewers', fmtNum(s.avgViewers?.value), s.avgViewers?.delta, prev)}
        ${statCard('Peak viewers', fmtFull(s.peakViewers?.value), s.peakViewers?.delta, prev)}
        ${statCard('Hours watched', fmtNum(s.hoursWatched?.value), s.hoursWatched?.delta, prev)}
        ${statCard('Hours streamed', fmtNum(s.hoursStreamed?.value), s.hoursStreamed?.delta, prev)}
        ${statCard('Streams', fmtFull(s.streams))}
        ${statCard('Followers gained', fmtFull(s.followersGained?.value), s.followersGained?.delta, prev)}
        ${statCard('Chat messages', fmtNum(s.chatMessages?.value), s.chatMessages?.delta, prev)}
        ${statCard('Unique chatters', fmtNum(s.uniqueChatters?.value), s.uniqueChatters?.delta, prev)}
        ${statCard('Returning chatters', s.returningChatters != null ? Math.round(s.returningChatters * 100) + '%' : '—')}
      </div>
      <div class="section-head" style="margin-top:28px"><h2>Daily breakdown</h2></div>
      <div class="metric-bar period-bar scroll" id="metricBar" role="group" aria-label="Metric">
        ${Object.entries(METRICS).filter(([k]) => days.some(d => d[k] != null)).map(([k, m]) => `<button data-metric="${k}" aria-pressed="${k === 'avgViewers'}" class="${k === 'avgViewers' ? 'active' : ''}">${m.label}</button>`).join('')}
      </div>
      <div class="chart-card" id="dailyChart">${dailyBars(days, 'avgViewers')}<p class="chart-hint">Hover a bar for details · click to open that day’s chat logs</p></div>`;
    const draw = m => {
      const c = document.getElementById('dailyChart');
      c.innerHTML = dailyBars(days, m) + '<p class="chart-hint">Hover a bar for details · click to open that day’s chat logs</p>';
      wireDailyChart(c, days, m, day => { location.hash = `#/logs/${platform}/${login}/${String(day).slice(0, 10)}`; });
    };
    draw('avgViewers');
    document.querySelectorAll('#metricBar button').forEach(b => {
      b.onclick = () => {
        document.querySelectorAll('#metricBar button').forEach(x => { x.classList.remove('active'); x.setAttribute('aria-pressed', 'false'); });
        b.classList.add('active'); b.setAttribute('aria-pressed', 'true');
        draw(b.dataset.metric);
      };
    });
  } catch (e) { box.innerHTML = retryBox(e, () => loadStats(platform, login, period)); }
}

async function loadSchedule(platform, login) {
  const box = document.getElementById('scheduleBox');
  if (!box) return;
  try {
    const d = await api(`/api/channels/${platform}/${login}/schedule?days=90`);
    const from = d.usualFrom, to = d.usualTo;
    const hh = h => h == null ? '—' : String(h).padStart(2, '0') + ':00';
    box.innerHTML = `
      <div class="chart-card">
        <p class="muted small" style="margin:0 0 14px">Share of the last ${esc(d.days)} days the channel was live, by weekday and hour, in <b>your local time</b>.${from != null ? ` Usually goes live around <b>${hh(from)}</b> UTC and wraps up around <b>${hh(to)}</b> UTC.` : ''}</p>
        ${heatmap(heatmapLocal(d.share || []))}
      </div>`;
  } catch (e) { box.innerHTML = retryBox(e, () => loadSchedule(platform, login)); }
}

async function loadStreams(platform, login, offset = 0) {
  const box = document.getElementById('streamsBox');
  if (!box) return;
  try {
    const d = await api(`/api/channels/${platform}/${login}/streams?limit=10&offset=${offset}`);
    const old = box.querySelector('.more-wrap'); if (old) old.remove();
    if (offset === 0) box.innerHTML = '';
    if (offset === 0 && !(d.streams || []).length) { box.innerHTML = '<div class="empty">No recent streams recorded.</div>'; return; }
    box.insertAdjacentHTML('beforeend', (d.streams || []).map(s => `
      <div class="stream-row" data-stream="${esc(s.id)}">
        <button class="head" aria-expanded="false" aria-controls="detail-${esc(s.id)}">
          <svg class="chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span class="date">${esc(fmtDate(s.startedAt))}</span>
          <span class="title">${esc(s.title || '(no title)')}</span>
          <span class="nums">
            <span class="num" title="Average viewers"><i>avg</i>${fmtNum(s.avgViewers)}</span>
            <span class="num" title="Peak viewers"><i>peak</i>${fmtNum(s.peakViewers)}</span>
            <span class="num" title="Duration">${esc(fmtDur(s.durationSeconds))}</span>
          </span>
        </button>
        <div class="detail-box" id="detail-${esc(s.id)}" hidden></div>
      </div>`).join('') +
      (d.nextOffset != null ? '<div class="more-wrap"><button class="btn block" id="moreStreams">Load older streams</button></div>' : ''));
    box.querySelectorAll('.stream-row:not([data-bound])').forEach(row => {
      row.dataset.bound = '1';
      row.querySelector('.head').onclick = () => toggleStreamDetail(platform, login, row.dataset.stream);
    });
    const more = document.getElementById('moreStreams');
    if (more) more.onclick = () => { more.disabled = true; more.textContent = 'Loading…'; loadStreams(platform, login, d.nextOffset); };
  } catch (e) { if (offset === 0) box.innerHTML = retryBox(e, () => loadStreams(platform, login, 0)); else { const m = document.getElementById('moreStreams'); if (m) { m.disabled = false; m.textContent = 'Retry loading older streams'; } } }
}

async function toggleStreamDetail(platform, login, streamId) {
  const box = document.getElementById(`detail-${streamId}`);
  if (!box) return;
  const row = box.closest('.stream-row'), head = row.querySelector('.head');
  if (!box.hidden) { box.hidden = true; row.classList.remove('open'); head.setAttribute('aria-expanded', 'false'); return; }
  box.hidden = false; row.classList.add('open'); head.setAttribute('aria-expanded', 'true');
  if (box.dataset.loaded) return;
  box.innerHTML = '<div class="skeleton chart-sk" style="height:200px"></div>';
  try {
    const s = await api(`/api/channels/${platform}/${login}/streams/${streamId}`);
    const events = (s.events || []).slice(0, 12).map(ev => {
      const when = fmtDateTime(ev.at).slice(11, 16);
      let what = esc(ev.kind);
      if (ev.kind === 'raid') what = `Raid — ${fmtNum(ev.data?.chatPeak ?? ev.data?.viewers)} chat peak`;
      if (ev.kind === 'category') what = `Category changed to <b>${esc(ev.data?.category || ev.data?.name || '')}</b>`;
      if (ev.kind === 'title') what = 'Title changed';
      if (ev.kind === 'start') what = `Stream started${ev.data?.category ? ' · ' + esc(ev.data.category) : ''}`;
      if (ev.kind === 'end') what = 'Stream ended';
      return `<li><span class="when">${esc(when)}</span><span>${what}</span></li>`;
    }).join('');
    box.innerHTML = `
      <div class="metric-bar period-bar" id="tl-${esc(streamId)}" role="group" aria-label="Timeline metric">
        <button data-k="viewers" class="active">Viewers</button>
        <button data-k="chat">Chat rate</button>
      </div>
      <div class="chart-card" id="tlc-${esc(streamId)}">${timelineArea(s.viewers)}</div>
      ${events ? `<h3>Events</h3><ul class="events-list">${events}</ul>` : ''}
      ${s.vodId ? `<p class="small muted" style="margin:14px 0 0">VOD: <a href="https://www.twitch.tv/videos/${esc(s.vodId)}" target="_blank" rel="noopener">twitch.tv/videos/${esc(s.vodId)} ↗</a> · click the chart to jump to that moment</p>` : ''}`;
    box.dataset.loaded = '1';
    const tbox = box.querySelector(`#tlc-${CSS.escape(streamId)}`);
    const vodJump = p => {
      if (!s.vodId || !s.startedAt || !p?.t) return;
      const sec = Math.max(0, Math.floor((Date.parse(p.t) - Date.parse(s.startedAt)) / 1000));
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), ss = sec % 60;
      window.open(`https://www.twitch.tv/videos/${s.vodId}?t=${h}h${m}m${ss}s`, '_blank', 'noopener');
    };
    const wireTl = key => wireTimeline(tbox, s[key], s.vodId ? vodJump : null, key === 'viewers' ? ' viewers' : ' msgs/min');
    wireTl('viewers');
    box.querySelectorAll('.metric-bar button').forEach(b => {
      b.onclick = () => {
        box.querySelectorAll('.metric-bar button').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        tbox.innerHTML = timelineArea(s[b.dataset.k]);
        wireTl(b.dataset.k);
      };
    });
  } catch (e) { box.innerHTML = retryBox(e, () => { box.hidden = true; row.classList.remove('open'); toggleStreamDetail(platform, login, streamId); }); }
}

async function loadVodsAndClips(platform, login) {
  const vodsBox = document.getElementById('vodsBox');
  const clipsBox = document.getElementById('clipsBox');
  try {
    const [v, c] = await Promise.all([
      api(`/api/channels/${platform}/${login}/vods?limit=6`),
      api(`/api/channels/${platform}/${login}/clips?limit=6`),
    ]);
    if (vodsBox) {
      const vods = v.vods || [];
      vodsBox.innerHTML = vods.length ? `<div class="row-list">${vods.map(vd => `
        <div class="stream-row"><div class="head static-head">
          <span class="date">${esc(fmtDate(vd.createdAt || vd.publishedAt || vd.startedAt))}</span>
          <span class="title">${vd.url ? `<a href="${esc(vd.url)}" target="_blank" rel="noopener">${esc(vd.title || '(no title)')}</a>` : esc(vd.title || '(no title)')}</span>
          <span class="nums"><span class="num">${esc(fmtDur(vd.durationSeconds))}</span></span>
        </div></div>`).join('')}</div>` : '<div class="empty">No VODs found</div>';
    }
    if (clipsBox) {
      const clips = c.clips || [];
      clipsBox.innerHTML = clips.length ? `<div class="grid clips">${clips.map(cl => `
        <a class="card stream-card" ${cl.url ? `href="${esc(cl.url)}" target="_blank" rel="noopener"` : ''}>
          <div class="thumb-wrap">
            ${cl.thumbnailUrl ? `<img loading="lazy" src="${esc(cl.thumbnailUrl)}" alt="" onerror="this.style.display='none'">` : ''}
            <span class="viewers-badge">${fmtNum(cl.views)} views</span>
          </div>
          <div class="stream-meta"><div style="min-width:0">
            <p class="stream-title">${esc(cl.title || '(no title)')}</p>
            <div class="stream-sub">${esc(fmtDate(cl.createdAt))}${cl.creator ? ' · by ' + esc(cl.creator) : ''}</div>
          </div></div>
        </a>`).join('')}</div>` : '<div class="empty">No clips found</div>';
    }
  } catch (e) {
    if (vodsBox) vodsBox.innerHTML = retryBox(e, () => loadVodsAndClips(platform, login));
    if (clipsBox) clipsBox.innerHTML = '';
  }
}

async function loadEmotes(platform, login) {
  const box = document.getElementById('emotesBox');
  if (!box) return;
  try {
    const d = await api(`/api/channels/${platform}/${login}/chat`);
    const emotes = d.emotes || [];
    box.innerHTML = emotes.length ? `<div class="emote-grid">${emotes.map(e => `
      <div class="emote"><img loading="lazy" src="${esc(e.url)}" alt="" onerror="this.style.display='none'"><span>${esc(e.name)}</span></div>`).join('')}</div>`
      : '<div class="empty">No emote data</div>';
  } catch (e) { box.innerHTML = retryBox(e, () => loadEmotes(platform, login)); }
}

async function viewCategory(platform, slug) {
  setTitle('Category');
  $app.innerHTML = `<div class="skeleton" style="height:130px"></div><div style="margin-top:28px">${skStreams(6)}</div>`;
  try {
    const [cats, live] = await Promise.all([api('/api/categories'), api('/api/live')]);
    const cat = (cats.categories || []).find(c => c.slug === slug && c.platform === platform);
    if (!cat) { $app.innerHTML = '<div class="empty">Category not found. <a href="#/categories">Browse all categories</a></div>'; return; }
    setTitle(cat.name);
    const inCat = (live.streams || []).filter(s => s.category && s.category.slug === slug).sort((a, b) => (b.viewers || 0) - (a.viewers || 0));
    $app.innerHTML = `
      <div class="card channel-head">
        ${cat.boxArtUrl ? `<img src="${esc(cat.boxArtUrl)}" alt="" style="width:84px;border-radius:10px" onerror="this.style.display='none'">` : ''}
        <div class="info">
          <h1>${esc(cat.name)} <span class="pill ${cat.platform === 'kick' ? 'kick' : 'accent'}">${esc(cat.platform)}</span></h1>
          <div class="channel-meta"><span><b>${fmtFull(cat.viewers)}</b> viewers</span><span><b>${fmtFull(cat.channels)}</b> live channels</span>${cat.tags?.length ? `<span>${cat.tags.map(esc).join(', ')}</span>` : ''}</div>
        </div>
        <div class="actions"><a class="btn" href="#/categories">← All categories</a></div>
      </div>
      <section class="section">${sectionHead(`Top live channels in ${esc(cat.name)}`)}
      ${inCat.length ? `<div class="grid streams">${inCat.slice(0, 24).map(streamCard).join('')}</div>` : '<div class="empty">Nobody live here right now</div>'}</section>`;
  } catch (e) { $app.innerHTML = retryBox(e, () => viewCategory(platform, slug)); }
}

async function viewLogsHome() {
  setTitle('Chat logs');
  $app.innerHTML = `
    <section class="hero">
      <h1>Chat <span class="grad">logs</span></h1>
      <p class="lead">Search the chat history of any Twitch or Kick channel by day, chatter and keyword.</p>
      <form class="searchform" id="logChannelForm" role="search">
        ${platformSeg('logPlatform', 'lp')}
        <label class="sr-only" for="logChannelInput">Channel name</label>
        <input class="field" id="logChannelInput" type="text" placeholder="Channel name…" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button class="btn primary" type="submit">Open logs</button>
      </form>
    </section>`;
  document.getElementById('logChannelForm').addEventListener('submit', e => {
    e.preventDefault();
    const login = document.getElementById('logChannelInput').value.trim().toLowerCase();
    if (login) location.hash = `#/logs/${pickPlatform('logPlatform')}/${encodeURIComponent(login)}`;
  });
  document.getElementById('logChannelInput').focus();
}

/* ---------------- router ---------------- */
let lastPath = null;
async function route() {
  const hash = location.hash || '#/';
  document.querySelectorAll('nav.mainnav a').forEach(a => {
    const h = a.getAttribute('href');
    const on = hash.startsWith(h) && (h !== '#/' || hash === '#/');
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const [pathPart, queryPart] = hash.slice(1).split('?');
  const parts = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
  const params = new URLSearchParams(queryPart || '');
  hideTip();
  document.querySelectorAll('.modal-ov').forEach(m => m.remove());
  if (pathPart !== lastPath) window.scrollTo(0, 0);
  lastPath = pathPart;

  if (parts.length === 0) return viewHome();
  if (parts[0] === 'live') return viewLive();
  if (parts[0] === 'categories') return viewCategories();
  if (parts[0] === 'channel' && parts.length >= 3) return viewChannel(parts[1], parts[2]);
  if (parts[0] === 'category' && parts.length >= 3) return viewCategory(parts[1], parts[2]);
  if (parts[0] === 'logs') {
    if (parts.length === 1) return viewLogsHome();
    if (parts.length === 2) return viewLogs('twitch', parts[1], '', params);
    if (parts.length === 3) return viewLogs(parts[1], parts[2], '', params);
    if (parts.length >= 4) return viewLogs(parts[1], parts[2], parts[3], params);
  }
  viewHome();
}

window.addEventListener('hashchange', route);

/* top-bar search */
document.getElementById('searchForm').addEventListener('submit', e => {
  e.preventDefault();
  const input = document.getElementById('searchInput');
  const login = input.value.trim().toLowerCase().replace(/^@/, '');
  if (login) { location.hash = `#/channel/${pickPlatform('searchPlatform')}/${encodeURIComponent(login)}`; input.blur(); }
});
/* "/" focuses search */
document.addEventListener('keydown', e => {
  if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); document.getElementById('searchInput').focus(); }
});

route();
