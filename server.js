#!/usr/bin/env node
/* Daily Checklist v2.5.8 — self-hosted server. Zero dependencies (Node 18+).
 *   node server.js                         start the server
 *   node server.js reset-password <name> <new-password>
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
// Prefer a durable private-storage mount when the host provides one (e.g. Airo's /private), so data survives redeploys.
const DATA = process.env.DATA_DIR || (fs.existsSync('/private') ? '/private' : path.join(__dirname, 'data'));
const PUB = path.join(__dirname, 'public');
const SESSION_DAYS = Number(process.env.SESSION_DAYS) || 60;
const FORCE_SECURE = process.env.COOKIE_SECURE === '1';

fs.mkdirSync(path.join(DATA, 'backups'), { recursive: true });
const F = {
  db: path.join(DATA, 'db.json'),
  users: path.join(DATA, 'users.json'),
  secret: path.join(DATA, 'secret.key'),
};

/* ---------- storage ---------- */
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
function writeAtomic(f, obj) { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(obj)); fs.renameSync(t, f); }

let docs = readJSON(F.db, null);          // { "<path>": <document body> }
let users = readJSON(F.users, []);        // [{id,name,role,salt,hash,ver,created,lastSeenAt}]
// roles: owner (shown as "Admin", only one), parent, viewer, player (only one)
if (users.some(u => u.role === 'admin')) { users.forEach(u => { if (u.role === 'admin') u.role = 'parent'; }); writeAtomic(F.users, users); }
let secret;
try { secret = fs.readFileSync(F.secret, 'utf8').trim(); }
catch { secret = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(F.secret, secret, { mode: 0o600 }); }

const dkey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

if (!docs) {
  // first run: load the starter template
  const seed = readJSON(path.join(__dirname, 'seed.json'), {});
  // seed with yesterday's date so a server in a later time zone (e.g. UTC) never starts tracking "tomorrow";
  // an admin's browser then corrects it to its own local date on first load.
  const y = new Date(Date.now() - 864e5); const today = dkey(y);
  docs = {};
  for (const [p, body] of Object.entries(seed)) {
    const b = JSON.parse(JSON.stringify(body).replace(/"__TODAY__"/g, JSON.stringify(today)));
    docs[p] = b;
  }
  if (docs['config/main']) docs['config/main'].startDate = null; // set by the first admin's browser, in their time zone
  writeAtomic(F.db, docs);
  console.log(`Seeded ${Object.keys(docs).length} starter documents.`);
}

let dbTimer = null;
function saveDb() { clearTimeout(dbTimer); dbTimer = setTimeout(flushDb, 250); }
function flushDb() { clearTimeout(dbTimer); dbTimer = null; writeAtomic(F.db, docs); }
function saveUsers() { writeAtomic(F.users, users); }

function backup() {
  try {
    const name = path.join(DATA, 'backups', `db-${dkey(new Date())}.json`);
    if (!fs.existsSync(name)) fs.copyFileSync(F.db, name);
    const files = fs.readdirSync(path.join(DATA, 'backups')).filter(f => f.startsWith('db-')).sort();
    for (const f of files.slice(0, Math.max(0, files.length - 30))) fs.unlinkSync(path.join(DATA, 'backups', f));
  } catch (e) { console.warn('backup failed', e.message); }
}

/* ---------- CLI ---------- */
if (process.argv[2] === 'reset-password') {
  const [, , , name, pw] = process.argv;
  const u = users.find(x => x.name.toLowerCase() === String(name || '').toLowerCase());
  if (!u || !pw) { console.error('Usage: node server.js reset-password <name> <new-password>'); process.exit(1); }
  Object.assign(u, hashPw(pw)); u.ver = (u.ver || 0) + 1; saveUsers();
  console.log(`Password reset for ${u.name}.`); process.exit(0);
}

/* ---------- password reset without a terminal ----------
 * Set the secret / environment variable RESET_PASSWORD (and optionally RESET_USER, default = the owner),
 * restart or republish, log in with it, then DELETE the secret and republish again. */
if (process.env.RESET_PASSWORD) {
  const who = String(process.env.RESET_USER || '').trim().toLowerCase();
  const u = who ? users.find(x => x.name.toLowerCase() === who) : users.find(x => x.role === 'owner');
  if (u) {
    Object.assign(u, hashPw(process.env.RESET_PASSWORD)); u.ver = (u.ver || 0) + 1; saveUsers();
    console.log(`RESET_PASSWORD applied to "${u.name}". Remove the RESET_PASSWORD secret now.`);
  } else {
    console.log(`RESET_PASSWORD set, but no matching account (${users.length} account(s) on file: ${users.map(x => x.name).join(', ') || 'none'}).`);
  }
}

/* ---------- auth ---------- */
function hashPw(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(pw), salt, 64).toString('hex') };
}
function checkPw(u, pw) {
  const h = crypto.scryptSync(String(pw), u.salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(u.hash, 'hex'));
}
const sign = s => crypto.createHmac('sha256', secret).update(s).digest('base64url');
function makeToken(u) {
  const body = `${u.id}.${u.ver || 0}.${Date.now() + SESSION_DAYS * 864e5}`;
  return `${body}.${sign(body)}`;
}
function readToken(tok) {
  if (!tok) return null;
  const parts = tok.split('.'); if (parts.length !== 4) return null;
  const body = parts.slice(0, 3).join('.');
  const sig = Buffer.from(parts[3]); const good = Buffer.from(sign(body));
  if (sig.length !== good.length || !crypto.timingSafeEqual(sig, good)) return null;
  const [id, ver, exp] = parts;
  if (Date.now() > Number(exp)) return null;
  const u = users.find(x => x.id === id);
  if (!u || String(u.ver || 0) !== ver) return null;
  return u;
}
function cookies(req) {
  const o = {}; (req.headers.cookie || '').split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); });
  return o;
}
function isHttps(req) { return FORCE_SECURE || req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https'; }
function setSession(req, res, u) {
  res.setHeader('Set-Cookie', `pd_session=${makeToken(u)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${isHttps(req) ? '; Secure' : ''}`);
}
function clearSession(req, res) { res.setHeader('Set-Cookie', `pd_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? '; Secure' : ''}`); }
const isAdmin = u => u && (u.role === 'owner' || u.role === 'parent');   // may edit tasks, sections, settings
const isOwner = u => u && u.role === 'owner';                            // may manage the team
const ROLES = ['parent', 'viewer', 'player'];
const playerTaken = except => users.find(u => u.role === 'player' && u !== except);
const publicUser = u => ({ id: u.id, name: u.name, role: u.role, lastSeenAt: u.lastSeenAt || null, created: u.created || null });

const fails = new Map(); // ip -> [timestamps]
function throttled(ip) { const now = Date.now(); const a = (fails.get(ip) || []).filter(t => now - t < 10 * 60e3); fails.set(ip, a); return a.length >= 8; }
function noteFail(ip) { const a = fails.get(ip) || []; a.push(Date.now()); fails.set(ip, a); }

/* ---------- db rules ---------- */
const ADMIN_PATHS = new Set(['config', 'tasks', 'rewards', 'adjustments']); // parents' setup; the player's own lists live in psections/ & ptasks/
const SEG = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;
function validDocPath(p) {
  if (typeof p !== 'string' || p.length > 1000) return false;
  const s = p.split('/');
  return s.length % 2 === 0 && s.length <= 16 && s.every(x => SEG.test(x) && x !== '.' && x !== '..');
}
function merge(a, b) {
  for (const k of Object.keys(b)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    const v = b[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], v);
    else a[k] = v;
  }
  return a;
}
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

/* ---------- live updates (SSE) ---------- */
const streams = new Set();
function broadcast(changes) {
  const msg = `event: change\ndata: ${JSON.stringify(changes)}\n\n`;
  for (const s of streams) { try { s.write(msg); } catch { } }
}
setInterval(() => { for (const s of streams) { try { s.write(': ping\n\n'); } catch { } } }, 25000);

/* ---------- http helpers ---------- */
function send(res, code, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
const fail = (res, code, error, ecode) => send(res, code, { error, code: ecode || (code === 401 ? 'unauthenticated' : code === 403 ? 'invalid_argument' : code === 429 ? 'resource_exhausted' : 'invalid_argument') });
function body(req) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > 1e6) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8' };
function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err && path.extname(p)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    if (err) { // SPA fallback
      return fs.readFile(path.join(PUB, 'index.html'), (e2, d2) => { if (e2) { res.writeHead(404); return res.end('Not found'); } res.writeHead(200, { 'Content-Type': MIME['.html'] }); res.end(d2); });
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': path.extname(file) === '.html' ? 'no-cache' : /\.(woff2?|js)$/.test(file) ? 'public, max-age=604800' : 'public, max-age=3600' });
    res.end(data);
  });
}

/* ---------- routes ---------- */
async function api(req, res, url) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
  const route = `${req.method} ${url.pathname}`;
  const me = readToken(cookies(req).pd_session);
  if (me) { const now = Date.now(); if (!me.lastSeenAt || now - me.lastSeenAt > 5 * 60e3) { me.lastSeenAt = now; delete me.lastSeen; saveUsers(); } } // timestamp; shown in each viewer's local time

  // public
  if (route === 'GET /api/me') {
    if (!users.length) return send(res, 401, { error: 'setup required', code: 'unauthenticated', setup: true });
    if (!me) return fail(res, 401, 'not signed in');
    return send(res, 200, publicUser(me));
  }
  if (route === 'POST /api/setup') {
    if (users.length) return fail(res, 403, 'already set up');
    const b = await body(req);
    const name = String(b.name || '').trim().slice(0, 40);
    if (!name || String(b.password || '').length < 6) return fail(res, 400, 'Name and a password of at least 6 characters are required.');
    const u = { id: 'u' + crypto.randomBytes(6).toString('hex'), name, role: 'owner', ver: 0, created: Date.now(), ...hashPw(b.password) };
    users.push(u); saveUsers(); setSession(req, res, u);
    return send(res, 200, publicUser(u));
  }
  if (route === 'POST /api/login') {
    if (throttled(ip)) return fail(res, 429, 'Too many attempts. Try again in a few minutes.');
    const b = await body(req);
    const u = users.find(x => x.name.toLowerCase() === String(b.name || '').trim().toLowerCase());
    if (!u || !checkPw(u, b.password || '')) { noteFail(ip); return fail(res, 401, 'Wrong name or password.'); }
    setSession(req, res, u); return send(res, 200, publicUser(u));
  }
  if (route === 'POST /api/logout') { clearSession(req, res); return send(res, 200, { ok: true }); }

  // signed in
  if (!me) return fail(res, 401, 'not signed in');

  if (route === 'GET /api/db') return send(res, 200, { docs });
  if (route === 'GET /api/names') return send(res, 200, Object.fromEntries(users.map(u => [u.id, u.name])));
  if (route === 'GET /api/stream') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    streams.add(res); req.on('close', () => streams.delete(res));
    return;
  }
  if (route === 'POST /api/db/write') {
    if (me.role === 'viewer') return fail(res, 403, 'View-only account.');
    const b = await body(req);
    const ops = Array.isArray(b.ops) ? b.ops : [];
    if (!ops.length || ops.length > 50) return fail(res, 400, 'ops must be 1-50 items');
    for (const o of ops) {
      if (!['set', 'update', 'delete'].includes(o.op) || !validDocPath(o.path)) return fail(res, 400, 'bad op or path');
      if (ADMIN_PATHS.has(o.path.split('/')[0]) && !isAdmin(me)) return fail(res, 403, 'Only the Admin or a Parent can do that.');
      if (o.op !== 'delete' && !isObj(o.data)) return fail(res, 400, 'data must be an object');
      if (o.op === 'update' && !(o.path in docs)) return fail(res, 400, 'document does not exist');
      if (o.op !== 'delete' && JSON.stringify(o.data).length > 256 * 1024) return fail(res, 400, 'document too large');
    }
    if (Object.keys(docs).length > 25000 && ops.some(o => o.op === 'set' && !(o.path in docs))) return fail(res, 507, 'storage full', 'quota_exceeded');
    const changes = [];
    for (const o of ops) {
      if (o.op === 'set') docs[o.path] = JSON.parse(JSON.stringify(o.data));
      else if (o.op === 'update') docs[o.path] = merge(docs[o.path], JSON.parse(JSON.stringify(o.data)));
      else delete docs[o.path];
      changes.push({ path: o.path, data: o.path in docs ? docs[o.path] : null });
    }
    saveDb(); broadcast(changes);
    return send(res, 200, { ok: true });
  }

  // admin: accounts & export
  if (!isAdmin(me)) return fail(res, 403, 'Only the Admin or a Parent can do that.');
  if (route === 'GET /api/export') {
    return send(res, 200, { exportedAt: new Date().toISOString(), docs }, { 'Content-Disposition': `attachment; filename="points-backup-${dkey(new Date())}.json"` });
  }
  if (!isOwner(me)) return fail(res, 403, 'Only the Admin can manage the team.');
  if (route === 'GET /api/users') return send(res, 200, users.map(publicUser));
  if (route === 'POST /api/users') {
    const b = await body(req);
    const name = String(b.name || '').trim().slice(0, 40);
    const role = ROLES.includes(b.role) ? b.role : 'viewer';
    if (role === 'player' && playerTaken()) return fail(res, 400, `${playerTaken().name} is already the player. There can only be one.`);
    if (!name || String(b.password || '').length < 4) return fail(res, 400, 'Name and a password of at least 4 characters are required.');
    if (users.some(u => u.name.toLowerCase() === name.toLowerCase())) return fail(res, 400, 'That name is already taken.');
    const u = { id: 'u' + crypto.randomBytes(6).toString('hex'), name, role, ver: 0, created: Date.now(), ...hashPw(b.password) };
    users.push(u); saveUsers(); return send(res, 200, publicUser(u));
  }
  const m = url.pathname.match(/^\/api\/users\/([A-Za-z0-9]+)$/);
  if (m) {
    const u = users.find(x => x.id === m[1]); if (!u) return fail(res, 404, 'no such user');
    if (u.role === 'owner' && me.id !== u.id) return fail(res, 403, 'Only the Admin can change the Admin account.');
    if (req.method === 'PATCH') {
      const b = await body(req);
      if (b.role && u.role !== 'owner') {
        if (!ROLES.includes(b.role)) return fail(res, 400, 'Unknown role.');
        if (b.role === 'player' && playerTaken(u)) return fail(res, 400, `${playerTaken(u).name} is already the player. There can only be one.`);
        u.role = b.role;
      }
      if (b.name) { const n = String(b.name).trim().slice(0, 40); if (n && !users.some(x => x !== u && x.name.toLowerCase() === n.toLowerCase())) u.name = n; }
      if (b.password) { if (String(b.password).length < 4) return fail(res, 400, 'Password too short.'); Object.assign(u, hashPw(b.password)); u.ver = (u.ver || 0) + 1; if (u.id === me.id) setSession(req, res, u); }
      saveUsers(); return send(res, 200, publicUser(u));
    }
    if (req.method === 'DELETE') {
      if (u.role === 'owner' || u.id === me.id) return fail(res, 403, "You can't remove this account.");
      users = users.filter(x => x !== u); saveUsers(); return send(res, 200, { ok: true });
    }
  }
  return fail(res, 404, 'not found');
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) {
      // basic CSRF guard: state-changing calls must come from this origin
      if (req.method !== 'GET' && req.headers.origin) {
        const host = req.headers['x-forwarded-host'] || req.headers.host;
        try { if (new URL(req.headers.origin).host !== host) return fail(res, 403, 'cross-origin request refused'); } catch { return fail(res, 403, 'bad origin'); }
      }
      return await api(req, res, url);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) fail(res, 400, e.message || 'error');
  }
});

backup(); setInterval(backup, 6 * 3600e3);
const shutdown = () => { try { if (dbTimer) flushDb(); } catch { } process.exit(0); };
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
server.listen(PORT, HOST, () => console.log(`Daily Checklist v2.5.8 running on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}  (data: ${DATA})`));
