/**
 * MyCode — REST API publik buat bot WhatsApp
 * Domain utama: https://valenygy.cv (docs + API)
 * Alias: https://mycode.style.dev, https://valygy.sitey.my
 * Creator: VaLen
 * Standalone Node.js, tanpa dependency, tanpa API key.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { renderCard } = require('./og');

const PORT = process.env.PORT || process.env.SERVER_PORT || 3017;
const START = Date.now();
const QUOTES = [
  'Hidup itu sederhana, yang rumit cara kita menjalaninya.',
  'Jangan menunggu waktu yang tepat, buat waktunya jadi tepat.',
  'Kegagalan adalah guru terbaik, asal mau belajar.',
  'Sedikit demi sedikit, lama-lama jadi bukit.',
  'Kerja keras mengalahkan bakat yang malas.',
  'Hari ini lebih baik dari kemarin, besok lebih baik dari hari ini.',
  'Mimpi tanpa aksi cuma jadi angan-angan.',
  'Tetap tenang, semua ada waktunya.',
];
const hits = new Map(); // ip -> [timestamps]

function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 120;
}
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  });
  res.end(body);
}
const ok = (res, result, extra = {}) => sendJson(res, 200, { status: true, creator: 'VaLen', ...extra, result });
const fail = (res, code, message) => sendJson(res, code, { status: false, creator: 'VaLen', message });

async function getJson(url, timeout = 12000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { 'user-agent': 'MyCode/1.0' } });
  if (!r.ok) throw new Error('upstream ' + r.status);
  return r.json();
}
const TIKWM_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'application/json', referer: 'https://www.tikwm.com/',
};
async function tikwm(pathname, params) {
  const r = await fetch('https://www.tikwm.com' + pathname, {
    method: 'POST', headers: { ...TIKWM_HEADERS, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error('tikwm ' + r.status);
  return r.json();
}

const routes = {
  '/api/status': async (req, res) => ok(res, {
    online: true,
    uptime_detik: Math.floor((Date.now() - START) / 1000),
    waktu: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB',
    node: process.version,
  }),
  '/api/quote': async (req, res) => ok(res, { quote: QUOTES[Math.floor(Math.random() * QUOTES.length)] }),
  '/api/cuaca': async (req, res, q) => {
    const kota = q.get('kota');
    if (!kota) return fail(res, 400, 'Parameter kota wajib. Contoh: /api/cuaca?kota=Jakarta');
    let geo;
    try {
      geo = await getJson('https://geocoding-api.open-meteo.com/v1/search?count=1&language=id&name=' + encodeURIComponent(kota));
    } catch {
      const wt = await getJson('https://wttr.in/' + encodeURIComponent(kota) + '?format=j1');
      const c = wt.current_condition?.[0], a = wt.nearest_area?.[0];
      if (!c) return fail(res, 404, 'Kota tidak ditemukan: ' + kota);
      return ok(res, {
        kota: a?.areaName?.[0]?.value || kota, provinsi: a?.region?.[0]?.value || null, negara: a?.country?.[0]?.value || null,
        suhu_c: Number(c.temp_C), kelembapan_persen: Number(c.humidity),
        angin_kmh: Number(c.windspeedKmph), kondisi: c.lang_id?.[0]?.value || c.weatherDesc?.[0]?.value,
        waktu: c.localObsDateTime,
      });
    }
    if (!geo.results?.length) return fail(res, 404, 'Kota tidak ditemukan: ' + kota);
    const g = geo.results[0];
    const w = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=Asia%2FJakarta`);
    const kode = { 0: 'Cerah', 1: 'Cerah berawan', 2: 'Berawan', 3: 'Mendung', 45: 'Berkabut', 51: 'Gerimis ringan', 53: 'Gerimis', 55: 'Gerimis lebat', 61: 'Hujan ringan', 63: 'Hujan', 65: 'Hujan lebat', 80: 'Hujan lokal ringan', 81: 'Hujan lokal', 82: 'Hujan lokal lebat', 95: 'Badai petir' };
    ok(res, {
      kota: g.name, provinsi: g.admin1 || null, negara: g.country,
      suhu_c: w.current.temperature_2m,
      kelembapan_persen: w.current.relative_humidity_2m,
      angin_kmh: w.current.wind_speed_10m,
      kondisi: kode[w.current.weather_code] || 'Kode ' + w.current.weather_code,
      waktu: w.current.time,
    });
  },
  '/api/kurs': async (req, res, q) => {
    const dari = (q.get('dari') || 'USD').toUpperCase();
    const ke = (q.get('ke') || 'IDR').toUpperCase();
    const jumlah = Number(q.get('jumlah') || 1);
    if (!/^[A-Z]{3}$/.test(dari) || !/^[A-Z]{3}$/.test(ke) || !(jumlah > 0))
      return fail(res, 400, 'Contoh: /api/kurs?dari=USD&ke=IDR&jumlah=10');
    if (dari === ke) return ok(res, { dari, ke, jumlah, hasil: jumlah, kurs: 1 });
    const d = await getJson(`https://api.frankfurter.app/latest?from=${dari}&to=${ke}`);
    const kurs = d.rates?.[ke];
    if (!kurs) return fail(res, 404, 'Mata uang tidak didukung');
    ok(res, { dari, ke, jumlah, kurs, hasil: Math.round(jumlah * kurs * 100) / 100, tanggal: d.date });
  },
  '/api/wa-link': async (req, res, q) => {
    let nomor = (q.get('nomor') || '').replace(/\D/g, '');
    if (!nomor) return fail(res, 400, 'Parameter nomor wajib. Contoh: /api/wa-link?nomor=6281234567890&teks=halo');
    if (nomor.startsWith('0')) nomor = '62' + nomor.slice(1);
    const teks = q.get('teks') || '';
    ok(res, { nomor, link: 'https://wa.me/' + nomor + (teks ? '?text=' + encodeURIComponent(teks) : '') });
  },
  '/api/qr': async (req, res, q) => {
    const teks = q.get('teks');
    if (!teks) return fail(res, 400, 'Parameter teks wajib. Contoh: /api/qr?teks=halo');
    const size = Math.min(1000, Math.max(100, Number(q.get('size') || 512)));
    const r = await fetch(`https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(teks)}`, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) return fail(res, 502, 'Gagal membuat QR');
    const buf = Buffer.from(await r.arrayBuffer());
    res.writeHead(200, { 'content-type': 'image/png', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=86400' });
    res.end(buf);
  },
  '/api/tiktok/search': async (req, res, q) => {
    const query = q.get('q');
    if (!query) return fail(res, 400, 'Parameter q wajib. Contoh: /api/tiktok/search?q=hindia');
    // Jalur hashtag (challenge) TikWM — feed/search sering 403 dari IP server.
    // Hashtag Indonesia dicoba dulu, video region ID diurutkan ke depan.
    const bersih = query.replace(/^#/, '').trim();
    const gabung = bersih.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
    const nama = c => String(c?.cha_name || c?.title || '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
    async function challengeVideos(keywords, pilih) {
      const r = await fetch('https://www.tikwm.com/api/challenge/search?keywords=' + encodeURIComponent(keywords) + '&count=10',
        { headers: TIKWM_HEADERS, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error('tikwm ' + r.status);
      const daftar = (await r.json())?.data?.challenge_list || [];
      const cocok = pilih(daftar);
      const id = cocok?.id || cocok?.challenge_id;
      if (!id) return [];
      const r2 = await fetch('https://www.tikwm.com/api/challenge/posts?challenge_id=' + encodeURIComponent(id) + '&count=30&cursor=0',
        { headers: TIKWM_HEADERS, signal: AbortSignal.timeout(20000) });
      if (!r2.ok) throw new Error('tikwm ' + r2.status);
      return (await r2.json())?.data?.videos || [];
    }
    let videos = [];
    try {
      videos = await challengeVideos(bersih + ' indonesia',
        d => d.filter(c => nama(c).includes('indo'))
          .sort((a, b) => {
            const tepat = c => (nama(c) === gabung + 'indonesia' || nama(c) === gabung + 'indo') ? 1 : 0;
            return tepat(b) - tepat(a) || (b.view_count || 0) - (a.view_count || 0);
          })[0]);
    } catch (e) { console.log("[mycode] challenge gagal:", e.message); }
    if (videos.length < 10) {
      try {
        const global = await challengeVideos(bersih, d => d.find(c => nama(c) === gabung) || d[0]);
        const seen = new Set(videos.map(v => v.video_id));
        videos = [...videos, ...global.filter(v => !seen.has(v.video_id))];
      } catch (e) { console.log("[mycode] challenge gagal:", e.message); }
    }
    if (!videos.length) {
      const d = await tikwm('/api/feed/search', { keywords: query, count: 20, cursor: 0, web: 1, hd: 1 });
      videos = d?.data?.videos || [];
    }
    videos.sort((a, b) => (b.region === 'ID') - (a.region === 'ID'));
    ok(res, videos.slice(0, 20).map(v => ({
      id: v.video_id, judul: v.title, author: v.author?.unique_id,
      region: v.region, durasi_detik: v.duration,
      play: v.play_count, like: v.digg_count,
      cover: v.cover, video: v.play,
      link: 'https://www.tiktok.com/@' + (v.author?.unique_id || '') + '/video/' + v.video_id,
    })));
  },
  '/api/tiktok/download': async (req, res, q) => {
    const url = q.get('url');
    if (!url) return fail(res, 400, 'Parameter url wajib. Contoh: /api/tiktok/download?url=https://vt.tiktok.com/xxxx');
    const d = await tikwm('/api/', { url, hd: 1 });
    if (!d?.data) return fail(res, 404, 'Video tidak ditemukan');
    const v = d.data;
    ok(res, {
      id: v.id, judul: v.title, author: v.author?.unique_id,
      cover: v.cover, video_nowm: v.play, video_hd: v.hdplay || null,
      audio: v.music, durasi_detik: v.duration,
      foto: v.images || null,
    });
  },
};

const docs = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

// --- Snippet store: 1 file JSON per snippet di data/snippets ---
const SNIP_DIR = process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'snippets') : path.join(__dirname, 'data', 'snippets');
fs.mkdirSync(SNIP_DIR, { recursive: true });
const EXT_LANG = { js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', html: 'html', htm: 'html', xml: 'html', vue: 'html', css: 'css', scss: 'css', json: 'json', sh: 'bash', bash: 'bash', zsh: 'bash', env: 'bash', php: 'php', java: 'java', go: 'go', rs: 'rust', sql: 'sql', md: 'markdown', markdown: 'markdown', yml: 'yaml', yaml: 'yaml', toml: 'yaml', ini: 'yaml', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', cs: 'csharp', rb: 'ruby', lua: 'lua', kt: 'kotlin', kts: 'kotlin', swift: 'swift', r: 'r', pl: 'perl', txt: 'text', valen: 'javascript', val: 'text' };
const snipHits = new Map();
function snipRateLimited(ip) {
  const now = Date.now();
  const arr = (snipHits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now); snipHits.set(ip, arr);
  if (snipHits.size > 5000) snipHits.clear();
  return arr.length > 20;
}
function newId() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 20; tries++) {
    let id = '';
    for (const b of crypto.randomBytes(7)) id += chars[b % chars.length];
    if (!fs.existsSync(path.join(SNIP_DIR, id + '.json'))) return id;
  }
  throw new Error('gagal bikin id');
}
function loadSnippet(id) {
  if (!/^[A-Za-z0-9_-]{4,32}$/.test(id)) return null;
  try {
    const s = JSON.parse(fs.readFileSync(path.join(SNIP_DIR, id + '.json'), 'utf8'));
    if (s.expires && Date.now() > s.expires) { fs.unlinkSync(path.join(SNIP_DIR, id + '.json')); return null; }
    return s;
  } catch { return null; }
}
function allSnippets() {
  return fs.readdirSync(SNIP_DIR).filter(f => f.endsWith('.json'))
    .map(f => { try { const x = JSON.parse(fs.readFileSync(path.join(SNIP_DIR, f), 'utf8')); return x.expires && Date.now() > x.expires ? null : x; } catch { return null; } })
    .filter(Boolean).sort((a, b) => b.created - a.created);
}
function snippetMeta(x) {
  const op = typeof ownerProfile === 'function' ? ownerProfile(x) : null;
  return { id: x.id, title: x.title, filename: x.filename, language: x.language, created: x.created,
    expires: x.expires || null, owner: x.owner || null, ownerId: x.ownerId || null,
    ownerDisplayName: op ? op.displayName : null, ownerVerified: op ? op.verified : false,
    ownerAvatar: op ? op.avatar : null,
    visibility: x.visibility || 'public', bytes: Buffer.byteLength(x.content || ''),
    lines: (x.content || '').split('\n').length };
}
const canViewSnippet = (x, me) => x.visibility !== 'private' || (me && (x.ownerId === me.id || isAdmin(me)));
function adminLog(action, detail) {
  try {
    const f = path.join(DATA_ROOT, 'admin-log.json');
    let log = []; try { log = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
    log.push({ at: Date.now(), action, detail });
    fs.writeFileSync(f, JSON.stringify(log.slice(-500), null, 2), { mode: 0o600 });
    try { fs.chmodSync(f, 0o600); } catch {}
  } catch {}
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { req.destroy(); reject(new Error('body kegedean')); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// --- Auth: user, session cookie, reset password ---
// Password di-hash scrypt+salt, session/reset token disimpan sebagai hash SHA-256.
const DATA_ROOT = process.env.DATA_DIR || path.join(__dirname, 'data');
const AUTH_FILE = path.join(DATA_ROOT, 'auth.json');
fs.mkdirSync(DATA_ROOT, { recursive: true });
let authDb = { users: [], sessions: [], resets: [] };
try { authDb = { ...authDb, ...JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')) }; } catch {}
function saveAuth() {
  const tmp = AUTH_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(authDb), { mode: 0o600 });
  fs.renameSync(tmp, AUTH_FILE);
  try { fs.chmodSync(AUTH_FILE, 0o600); } catch {}
}
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return 'scrypt$16384$8$1$' + salt.toString('base64') + '$' + hash.toString('base64');
}
function verifyPassword(pw, stored) {
  try {
    const [, N, r, p, saltB64, hashB64] = String(stored).split('$');
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length,
      { N: Number(N), r: Number(r), p: Number(p) });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch { return false; }
}
const ADMIN_USERNAME = 'valen';
const isAdmin = u => !!u && u.username.toLowerCase() === ADMIN_USERNAME;
const AVATAR_DIR = path.join(DATA_ROOT, 'avatars');
fs.mkdirSync(AVATAR_DIR, { recursive: true });
function avatarUrl(u) {
  return u && u.avatar ? '/avatar/' + encodeURIComponent(u.username) + '?v=' + (u.avatarUpdated || 0) : null;
}
function profileOf(u) {
  if (!u) return null;
  return { username: u.username, displayName: u.displayName || u.username, bio: u.bio || '',
    verified: !!u.verified || isAdmin(u), isAdmin: isAdmin(u), avatar: avatarUrl(u), created: u.created };
}
const publicUser = u => u ? { id: u.id, username: u.username, email: u.email, created: u.created,
  displayName: u.displayName || u.username, bio: u.bio || '', verified: !!u.verified || isAdmin(u),
  avatar: avatarUrl(u), isAdmin: isAdmin(u) } : null;
function ownerProfile(x) {
  const u = (x.ownerId && authDb.users.find(y => y.id === x.ownerId)) ||
    (x.owner && authDb.users.find(y => y.username.toLowerCase() === String(x.owner).toLowerCase())) || null;
  return u ? profileOf(u) : null;
}
function saveAvatar(user, dataUrl) {
  const m = String(dataUrl || '').match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error('Foto harus PNG, JPG, atau WebP.');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > 400 * 1024) throw new Error('Foto kegedean, maks 400 KB.');
  const magic = { png: [0x89, 0x50, 0x4e, 0x47], jpeg: [0xff, 0xd8, 0xff] }[m[1]];
  if (magic && !magic.every((b, i) => buf[i] === b)) throw new Error('File foto tidak valid.');
  if (m[1] === 'webp' && buf.toString('ascii', 0, 4) !== 'RIFF') throw new Error('File foto tidak valid.');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  for (const e of ['png', 'jpg', 'webp']) { try { fs.unlinkSync(path.join(AVATAR_DIR, user.id + '.' + e)); } catch {} }
  fs.writeFileSync(path.join(AVATAR_DIR, user.id + '.' + ext), buf);
  user.avatar = ext; user.avatarUpdated = Date.now();
}
function removeAvatar(user) {
  for (const e of ['png', 'jpg', 'webp']) { try { fs.unlinkSync(path.join(AVATAR_DIR, user.id + '.' + e)); } catch {} }
  user.avatar = null; user.avatarUpdated = Date.now();
}
// Migrasi: valen = admin terverifikasi (centang merah); snippet lama tanpa owner -> milik valen.
(function migrateProfiles() {
  let changed = false;
  for (const u of authDb.users) {
    if (!u.displayName) { u.displayName = u.username; changed = true; }
    if (u.bio === undefined) { u.bio = ''; changed = true; }
    if (isAdmin(u) && !u.verified) { u.verified = true; changed = true; }
  }
  const valen = authDb.users.find(u => isAdmin(u));
  if (valen) {
    for (const x of allSnippets()) {
      if (!x.ownerId) {
        x.ownerId = valen.id; x.owner = valen.username;
        fs.writeFileSync(path.join(SNIP_DIR, x.id + '.json'), JSON.stringify(x));
        changed = true;
      }
    }
  }
  if (changed) saveAuth();
})();
function findUser(identifier) {
  const key = String(identifier || '').trim().toLowerCase();
  return authDb.users.find(u => u.username.toLowerCase() === key || u.email.toLowerCase() === key) || null;
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function currentUser(req) {
  const token = parseCookies(req).mycode_session;
  if (!token) return null;
  const hash = sha256(token);
  const sess = authDb.sessions.find(s => s.hash === hash);
  if (!sess || sess.expires < Date.now()) return null;
  return authDb.users.find(u => u.id === sess.userId) || null;
}
function sessionCookie(req, token, maxAge) {
  const proto = String(req.headers['x-forwarded-proto'] || '');
  const host = String(req.headers.host || '');
  const secure = proto.includes('https') || /\.(cv|dev|my)$/.test(host.split(':')[0]);
  return 'mycode_session=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + (secure ? '; Secure' : '');
}
function startSession(req, res, user) {
  const token = crypto.randomBytes(32).toString('base64url');
  authDb.sessions = authDb.sessions.filter(s => s.expires > Date.now());
  authDb.sessions.push({ hash: sha256(token), userId: user.id, created: Date.now(), expires: Date.now() + 30 * 86400000 });
  saveAuth();
  res.setHeader('set-cookie', sessionCookie(req, token, 30 * 86400));
}
function sameOrigin(req) {
  const origin = req.headers.origin || req.headers.referer;
  if (!origin) return true;
  try {
    const host = new URL(origin).host;
    return host === req.headers.host || ['valenygy.cv', 'www.valenygy.cv', 'mycode.style.dev', 'valygy.sitey.my'].includes(host);
  } catch { return false; }
}
const authHits = new Map();
function authRateLimited(key) {
  const now = Date.now();
  const arr = (authHits.get(key) || []).filter(t => now - t < 15 * 60000);
  arr.push(now); authHits.set(key, arr);
  if (authHits.size > 5000) authHits.clear();
  return arr.length > 10;
}
async function readJson(req, limit = 64 * 1024) {
  return JSON.parse(await readBody(req, limit));
}
// Kirim email reset bila provider dikonfigurasi di env server (RESEND_API_KEY / MAIL_FROM).
// Gmail terhubung di agent tidak bisa dipakai server VPS, jadi tanpa provider
// link reset dicatat ke data/reset-outbox.json (chmod 600) buat diambil admin.
async function sendResetEmail(user, link) {
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || 'MyCode <noreply@valenygy.cv>',
        to: [user.email],
        subject: 'Reset password MyCode',
        text: 'Halo ' + user.username + ',\n\nKlik link ini buat bikin password baru (berlaku 1 jam):\n' + link + '\n\nKalau bukan kamu yang minta, abaikan email ini.',
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error('resend ' + r.status);
    return 'email';
  }
  const outboxFile = path.join(DATA_ROOT, 'reset-outbox.json');
  let outbox = [];
  try { outbox = JSON.parse(fs.readFileSync(outboxFile, 'utf8')); } catch {}
  outbox.push({ email: user.email, username: user.username, link, created: Date.now() });
  fs.writeFileSync(outboxFile, JSON.stringify(outbox.slice(-50), null, 2), { mode: 0o600 });
  try { fs.chmodSync(outboxFile, 0o600); } catch {}
  console.log('[mycode] reset password diminta buat ' + user.username + ' (email provider belum dikonfigurasi, link di reset-outbox)');
  return 'outbox';
}


// --- OG preview: meta + gambar kartu dinamis per snippet ---
const ogCache = new Map();
function escAttr(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function snippetDescription(s) {
  const lines = String(s.content || '').split('\n');
  const picked = [];
  let inBlock = false;
  for (const raw of lines.slice(0, 40)) {
    const line = raw.trim();
    if (!line && !picked.length) continue;
    if (line.startsWith('#!')) continue;
    if (line.startsWith('/*')) { inBlock = true; }
    let text = null;
    if (inBlock) {
      text = line.replace(/^\/\*+/, '').replace(/\*+\/$/, '').replace(/^\*\s?/, '').trim();
      if (line.includes('*/')) inBlock = false;
    } else if (line.startsWith('//')) text = line.slice(2).trim();
    else if (line.startsWith('#')) text = line.slice(1).trim();
    else if (line.startsWith('<!--')) text = line.replace(/^<!--/, '').replace(/-->$/, '').trim();
    else break;
    if (!text) continue;
    if (/^(creator|chval|chdax|chbackup|sumber|backup|base|note|name)\s*:/i.test(text)) continue;
    if (/whatsapp\.com\/channel|plis jangan hapus/i.test(text)) continue;
    picked.push(text.replace(/https?:\/\/\S+/g, '').trim());
    if (picked.join(' ').length > 150) break;
  }
  let desc = picked.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const lang = s.language || 'text';
  const nLines = lines.length;
  const bytes = Buffer.byteLength(s.content || '');
  const size = bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB';
  if (desc.length < 24) {
    desc = 'Snippet ' + lang + (s.filename ? ' ' + s.filename : '') + ' di MyCode — ' + nLines + ' baris, ' + size + '. Buka, salin, raw, atau download.';
  }
  if (desc.length > 180) desc = desc.slice(0, 177).trim() + '...';
  return desc;
}
function pageWithMeta(meta) {
  let html = docs.toString('utf8');
  html = html.replace(/<title>[\s\S]*?<\/title>/, '<title>' + escAttr(meta.title) + '</title>');
  html = html.replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + escAttr(meta.description) + '">');
  html = html.replace(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + escAttr(meta.url) + '">');
  html = html.replace(/<meta (?:property="og:[^"]*"|name="twitter:[^"]*") content="[^"]*">\n?/g, '');
  const tags = [
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="MyCode">',
    '<meta property="og:title" content="' + escAttr(meta.title) + '">',
    '<meta property="og:description" content="' + escAttr(meta.description) + '">',
    '<meta property="og:url" content="' + escAttr(meta.url) + '">',
    '<meta property="og:image" content="' + escAttr(meta.image) + '">',
    '<meta property="og:image:type" content="image/png">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="' + escAttr(meta.title) + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + escAttr(meta.title) + '">',
    '<meta name="twitter:description" content="' + escAttr(meta.description) + '">',
    '<meta name="twitter:image" content="' + escAttr(meta.image) + '">',
  ].join('\n');
  return html.replace('</head>', tags + '\n</head>');
}
function sendPage(req, res, meta, code = 200) {
  const body = pageWithMeta(meta);
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'SAMEORIGIN',
    vary: 'accept-encoding',
  };
  if (req.method === 'HEAD') { res.writeHead(code, headers); return res.end(); }
  if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    const gz = zlib.gzipSync(body);
    headers['content-encoding'] = 'gzip';
    headers['content-length'] = gz.length;
    res.writeHead(code, headers);
    return res.end(gz);
  }
  headers['content-length'] = Buffer.byteLength(body);
  res.writeHead(code, headers);
  res.end(body);
}
function sendOg(req, res, key, card) {
  let png = ogCache.get(key);
  if (!png) {
    png = renderCard(card);
    if (ogCache.size > 200) ogCache.clear();
    ogCache.set(key, png);
  }
  res.writeHead(200, {
    'content-type': 'image/png',
    'content-length': png.length,
    'cache-control': 'public, max-age=86400',
    'access-control-allow-origin': '*',
  });
  res.end(req.method === 'HEAD' ? undefined : png);
}
const DEFAULT_CARD = {
  title: 'Tempel code, langsung jadi link.',
  filename: 'halo.js', language: 'javascript', id: '...',
  description: 'MyCode nyimpan potongan code atau file teks jadi halaman sendiri, syntax highlight ngikutin ekstensi file-nya.',
  content: "// halo.js\nconst sapa = (nama) => {\n  return `Halo, ${nama}!`;\n};\n\nconst teman = ['VaLen', 'Dax'];\nfor (const nama of teman) {\n  console.log(sapa(nama));\n}",
};

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'access-control-allow-headers': 'content-type' });
      return res.end();
    }
    if (u.pathname === '/og.png' && (req.method === 'GET' || req.method === 'HEAD')) {
      return sendOg(req, res, 'default', DEFAULT_CARD);
    }
    const ogMatch = u.pathname.match(/^\/og\/([A-Za-z0-9_-]+)\.png$/);
    if (ogMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const s = loadSnippet(ogMatch[1]);
      if (!s || !canViewSnippet(s, currentUser(req)))
        return fail(res, 404, 'Snippet tidak ditemukan atau sudah kadaluarsa.');
      return sendOg(req, res, s.id, {
        title: s.title || s.filename || 'Tanpa judul',
        filename: s.filename, language: s.language,
        description: snippetDescription(s), content: s.content, id: s.id,
      });
    }
    const avatarMatch = u.pathname.match(/^\/avatar\/([A-Za-z0-9_.-]+)$/);
    if (avatarMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const target = authDb.users.find(y => y.username.toLowerCase() === decodeURIComponent(avatarMatch[1]).toLowerCase());
      if (!target || !target.avatar) return fail(res, 404, 'Foto tidak ditemukan.');
      try {
        const buf = fs.readFileSync(path.join(AVATAR_DIR, target.id + '.' + target.avatar));
        res.writeHead(200, { 'content-type': target.avatar === 'jpg' ? 'image/jpeg' : 'image/' + target.avatar,
          'content-length': buf.length, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' });
        return res.end(req.method === 'HEAD' ? undefined : buf);
      } catch { return fail(res, 404, 'Foto tidak ditemukan.'); }
    }
    if (['/', '/docs', '/new', '/snippets', '/login', '/daftar', '/lupa', '/reset', '/akun', '/admin'].includes(u.pathname) || /^\/s\/[A-Za-z0-9_-]+$/.test(u.pathname) || /^\/u\/[A-Za-z0-9_.-]+$/.test(u.pathname)) {
      const base = 'https://valenygy.cv';
      // Buat snippet wajib login: tamu diarahkan masuk dulu, balik lagi ke /new sesudahnya.
      if (u.pathname === '/admin') {
        const me = currentUser(req);
        if (!me) { res.writeHead(302, { location: '/login?next=' + encodeURIComponent('/admin'), 'cache-control': 'no-store' }); return res.end(); }
        if (!isAdmin(me)) return sendPage(req, res, {
          title: 'Admin — MyCode', description: 'Panel admin MyCode.',
          url: base + '/admin', image: base + '/og.png',
        }, 403);
      }
      if (u.pathname === '/new' && !currentUser(req)) {
        res.writeHead(302, { location: '/login?next=' + encodeURIComponent('/new'), 'cache-control': 'no-store' });
        return res.end();
      }
      if (u.pathname.startsWith('/u/')) {
        const uname = decodeURIComponent(u.pathname.slice(3));
        const target = authDb.users.find(y => y.username.toLowerCase() === uname.toLowerCase());
        if (!target) return sendPage(req, res, {
          title: 'Profil tidak ditemukan — MyCode', description: 'User ini tidak ada di MyCode.',
          url: base + u.pathname, image: base + '/og.png',
        }, 404);
        const prof = profileOf(target);
        return sendPage(req, res, {
          title: prof.displayName + ' (@' + target.username + ') — MyCode',
          description: prof.bio || ('Snippet oleh ' + prof.displayName + ' (@' + target.username + ') di MyCode.'),
          url: base + '/u/' + target.username, image: base + '/og.png',
        });
      }
      if (u.pathname.startsWith('/s/')) {
        const id = u.pathname.slice(3);
        const s = loadSnippet(id);
        if (!s || !canViewSnippet(s, currentUser(req))) return sendPage(req, res, {
          title: 'Snippet tidak ditemukan — MyCode',
          description: 'Snippet ini tidak ada atau sudah kadaluarsa. Buat snippet baru di MyCode.',
          url: base + u.pathname, image: base + '/og.png',
        }, 404);
        const name = s.title || s.filename || 'Tanpa judul';
        return sendPage(req, res, {
          title: name + ' — MyCode',
          description: snippetDescription(s),
          url: base + '/s/' + s.id, image: base + '/og/' + s.id + '.png',
        });
      }
      const pages = {
        '/': ['MyCode — Tempel code, dapat link', 'MyCode: tempel code atau upload file, simpan jadi snippet, bagikan link pendek dengan syntax highlight.', '/'],
        '/docs': ['MyCode — Tempel code, dapat link', 'MyCode: tempel code atau upload file, simpan jadi snippet, bagikan link pendek dengan syntax highlight.', '/'],
        '/new': ['Buat snippet — MyCode', 'Tempel code atau upload file teks, simpan jadi snippet dengan link pendek di valenygy.cv.', '/new'],
        '/snippets': ['Semua snippet — MyCode', 'Daftar snippet yang sudah tersimpan di MyCode, terbaru di atas.', '/snippets'],
        '/login': ['Masuk — MyCode', 'Masuk ke akun MyCode pakai username atau email.', '/login'],
        '/daftar': ['Daftar — MyCode', 'Bikin akun MyCode, snippet kamu tersimpan atas namamu.', '/daftar'],
        '/lupa': ['Lupa password — MyCode', 'Minta link reset password MyCode lewat email.', '/lupa'],
        '/reset': ['Password baru — MyCode', 'Bikin password baru buat akun MyCode kamu.', '/reset'],
        '/akun': ['Akun saya — MyCode', 'Snippet milikmu di MyCode.', '/akun'],
        '/admin': ['Admin — MyCode', 'Panel admin MyCode.', '/admin'],
      };
      const [title, description, urlPath] = pages[u.pathname];
      return sendPage(req, res, { title, description, url: base + urlPath, image: base + '/og.png' });
    }
    // --- Auth endpoints ---
    if (u.pathname.startsWith('/api/auth/')) {
      if (req.method !== 'GET' && !sameOrigin(req)) return fail(res, 403, 'Origin tidak dikenal.');
      if (u.pathname === '/api/auth/me' && req.method === 'GET') {
        return ok(res, { user: publicUser(currentUser(req)) });
      }
      if (u.pathname === '/api/auth/register' && req.method === 'POST') {
        if (authRateLimited('reg:' + ip)) return fail(res, 429, 'Terlalu sering daftar, coba lagi nanti.');
        let data; try { data = await readJson(req); } catch { return fail(res, 400, 'Body harus JSON.'); }
        const username = String(data.username || '').trim();
        const email = String(data.email || '').trim().toLowerCase();
        const password = String(data.password || '');
        if (!/^[A-Za-z0-9_.-]{3,24}$/.test(username))
          return fail(res, 400, 'Username 3-24 karakter: huruf, angka, titik, strip, underscore.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120)
          return fail(res, 400, 'Email tidak valid.');
        if (password.length < 8 || password.length > 200)
          return fail(res, 400, 'Password minimal 8 karakter.');
        if (authDb.users.some(u2 => u2.username.toLowerCase() === username.toLowerCase()))
          return fail(res, 409, 'Username sudah dipakai, coba yang lain.');
        if (authDb.users.some(u2 => u2.email === email))
          return fail(res, 409, 'Email sudah terdaftar, coba masuk atau lupa password.');
        const user = {
          id: crypto.randomBytes(9).toString('base64url'),
          username, email, passwordHash: hashPassword(password), created: Date.now(),
          displayName: String(data.displayName || username).trim().slice(0, 40) || username,
          bio: '', verified: username.toLowerCase() === ADMIN_USERNAME, avatar: null, avatarUpdated: 0,
        };
        authDb.users.push(user);
        startSession(req, res, user);
        return ok(res, { user: publicUser(user) });
      }
      if (u.pathname === '/api/auth/login' && req.method === 'POST') {
        let data; try { data = await readJson(req); } catch { return fail(res, 400, 'Body harus JSON.'); }
        const identifier = String(data.identifier || data.username || data.email || '').trim();
        const password = String(data.password || '');
        if (authRateLimited('login:' + ip + ':' + identifier.toLowerCase()))
          return fail(res, 429, 'Terlalu banyak percobaan masuk, coba lagi 15 menit lagi.');
        const user = findUser(identifier);
        if (!user || !verifyPassword(password, user.passwordHash))
          return fail(res, 401, 'Username/email atau password salah.');
        startSession(req, res, user);
        return ok(res, { user: publicUser(user) });
      }
      if (u.pathname === '/api/auth/logout' && req.method === 'POST') {
        const token = parseCookies(req).mycode_session;
        if (token) {
          authDb.sessions = authDb.sessions.filter(s => s.hash !== sha256(token));
          saveAuth();
        }
        res.setHeader('set-cookie', sessionCookie(req, '', 0));
        return ok(res, { user: null });
      }
      if (u.pathname === '/api/auth/forgot' && req.method === 'POST') {
        let data; try { data = await readJson(req); } catch { return fail(res, 400, 'Body harus JSON.'); }
        const email = String(data.email || '').trim().toLowerCase();
        if (authRateLimited('forgot:' + ip + ':' + email))
          return fail(res, 429, 'Terlalu sering minta reset, coba lagi nanti.');
        const user = authDb.users.find(u2 => u2.email === email);
        if (user) {
          const token = crypto.randomBytes(32).toString('base64url');
          authDb.resets = authDb.resets.filter(r => r.userId !== user.id && r.expires > Date.now());
          authDb.resets.push({ hash: sha256(token), userId: user.id, created: Date.now(), expires: Date.now() + 3600000 });
          saveAuth();
          try { await sendResetEmail(user, 'https://valenygy.cv/reset?token=' + token); }
          catch (e) { console.log('[mycode] kirim email reset gagal:', e.message); }
        }
        // Jawaban selalu sama biar email terdaftar/tidak tidak ketahuan.
        return ok(res, { pesan: 'Kalau email itu terdaftar, link reset sudah dikirim. Cek inbox/spam ya.' });
      }
      if (u.pathname === '/api/auth/reset' && req.method === 'POST') {
        let data; try { data = await readJson(req); } catch { return fail(res, 400, 'Body harus JSON.'); }
        const token = String(data.token || '');
        const password = String(data.password || '');
        if (password.length < 8 || password.length > 200)
          return fail(res, 400, 'Password minimal 8 karakter.');
        const entry = authDb.resets.find(r => r.hash === sha256(token));
        if (!entry || entry.expires < Date.now())
          return fail(res, 400, 'Link reset tidak valid atau sudah kadaluarsa, minta lagi ya.');
        const user = authDb.users.find(u2 => u2.id === entry.userId);
        if (!user) return fail(res, 400, 'Link reset tidak valid.');
        user.passwordHash = hashPassword(password);
        authDb.resets = authDb.resets.filter(r => r.userId !== user.id);
        authDb.sessions = authDb.sessions.filter(s => s.userId !== user.id);
        saveAuth();
        startSession(req, res, user);
        return ok(res, { user: publicUser(user) });
      }
      return fail(res, 404, 'Endpoint auth tidak ditemukan.');
    }
    if (u.pathname === '/api/profile' && (req.method === 'PUT' || req.method === 'PATCH')) {
      const me = currentUser(req);
      if (!me) return fail(res, 401, 'Masuk dulu ya.');
      if (!sameOrigin(req)) return fail(res, 403, 'Origin tidak dikenal.');
      let data; try { data = await readJson(req, 700 * 1024); } catch { return fail(res, 400, 'Body harus JSON.'); }
      if (data.displayName !== undefined) {
        const dn = String(data.displayName || '').trim();
        if (!dn || dn.length > 40) return fail(res, 400, 'Display name 1-40 karakter.');
        me.displayName = dn;
      }
      if (data.bio !== undefined) me.bio = String(data.bio || '').trim().slice(0, 160);
      try {
        if (data.avatar) saveAvatar(me, data.avatar);
        else if (data.avatar === null) removeAvatar(me);
      } catch (e) { return fail(res, 400, e.message); }
      saveAuth();
      return ok(res, { user: publicUser(me) });
    }
    const userProfileMatch = u.pathname.match(/^\/api\/users\/([A-Za-z0-9_.-]+)$/);
    if (userProfileMatch && req.method === 'GET') {
      const target = authDb.users.find(y => y.username.toLowerCase() === decodeURIComponent(userProfileMatch[1]).toLowerCase());
      if (!target) return fail(res, 404, 'User tidak ditemukan.');
      const me = currentUser(req);
      const snips = allSnippets()
        .filter(x => (x.ownerId === target.id || (x.owner && x.owner.toLowerCase() === target.username.toLowerCase())) && canViewSnippet(x, me))
        .map(snippetMeta);
      return ok(res, { profile: profileOf(target), snippets: snips, total_snippet: snips.length });
    }
    if (u.pathname.startsWith('/api/admin/')) {
      const me = currentUser(req);
      if (!me) return fail(res, 401, 'Masuk dulu ya.');
      if (!isAdmin(me)) return fail(res, 403, 'Khusus admin.');
      if (req.method !== 'GET' && !sameOrigin(req)) return fail(res, 403, 'Origin tidak dikenal.');
      if (u.pathname === '/api/admin/overview' && req.method === 'GET') {
        const snips = allSnippets();
        return ok(res, {
          total_user: authDb.users.length,
          total_snippet: snips.length,
          snippet_publik: snips.filter(x => x.visibility !== 'private').length,
          snippet_privat: snips.filter(x => x.visibility === 'private').length,
          session_aktif: authDb.sessions.filter(x => x.expires > Date.now()).length,
          total_bytes: snips.reduce((a, x) => a + Buffer.byteLength(x.content || ''), 0),
          admin: me.username,
        });
      }
      if (u.pathname === '/api/admin/users' && req.method === 'GET') {
        const snips = allSnippets();
        const list = [...authDb.users].sort((a, b) => b.created - a.created).map(u2 => ({
          id: u2.id, username: u2.username, email: u2.email, created: u2.created,
          displayName: u2.displayName || u2.username, bio: u2.bio || '',
          verified: !!u2.verified || isAdmin(u2), avatar: avatarUrl(u2),
          isAdmin: isAdmin(u2),
          snippet: snips.filter(x => x.ownerId === u2.id).length,
          session_aktif: authDb.sessions.filter(x => x.userId === u2.id && x.expires > Date.now()).length,
        }));
        return ok(res, list);
      }
      const adminUserMatch = u.pathname.match(/^\/api\/admin\/users\/([A-Za-z0-9_-]+)$/);
      if (adminUserMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
        const target = authDb.users.find(u2 => u2.id === adminUserMatch[1]);
        if (!target) return fail(res, 404, 'User tidak ditemukan.');
        let data; try { data = await readJson(req, 700 * 1024); } catch { return fail(res, 400, 'Body harus JSON.'); }
        if (data.displayName !== undefined) {
          const dn = String(data.displayName || '').trim();
          if (!dn || dn.length > 40) return fail(res, 400, 'Display name 1-40 karakter.');
          target.displayName = dn;
        }
        if (data.bio !== undefined) target.bio = String(data.bio || '').trim().slice(0, 160);
        if (data.email !== undefined) {
          const email = String(data.email || '').trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return fail(res, 400, 'Email tidak valid.');
          if (authDb.users.some(u2 => u2.id !== target.id && u2.email === email)) return fail(res, 409, 'Email sudah dipakai user lain.');
          target.email = email;
        }
        if (data.username !== undefined && String(data.username).trim() !== target.username) {
          if (isAdmin(target)) return fail(res, 403, 'Username admin valen tidak bisa diganti.');
          const username = String(data.username || '').trim();
          if (!/^[A-Za-z0-9_.-]{3,24}$/.test(username)) return fail(res, 400, 'Username 3-24 karakter: huruf, angka, titik, strip, underscore.');
          if (authDb.users.some(u2 => u2.id !== target.id && u2.username.toLowerCase() === username.toLowerCase()))
            return fail(res, 409, 'Username sudah dipakai, coba yang lain.');
          const old = target.username; target.username = username;
          for (const x of allSnippets()) if (x.ownerId === target.id) {
            x.owner = username; fs.writeFileSync(path.join(SNIP_DIR, x.id + '.json'), JSON.stringify(x));
          }
          adminLog('ganti-username-user', { dari: old, ke: username });
        }
        if (data.verified !== undefined) {
          if (isAdmin(target) && !data.verified) return fail(res, 403, 'Centang merah admin tidak bisa dicabut.');
          target.verified = !!data.verified;
        }
        try {
          if (data.avatar) saveAvatar(target, data.avatar);
          else if (data.avatar === null) removeAvatar(target);
        } catch (e) { return fail(res, 400, e.message); }
        saveAuth();
        adminLog('setting-user', { username: target.username, verified: !!target.verified });
        return ok(res, { user: { ...publicUser(target), email: target.email } });
      }
      if (adminUserMatch && req.method === 'DELETE') {
        const target = authDb.users.find(u2 => u2.id === adminUserMatch[1]);
        if (!target) return fail(res, 404, 'User tidak ditemukan.');
        if (isAdmin(target)) return fail(res, 403, 'Akun admin tidak bisa dihapus.');
        const milik = allSnippets().filter(x => x.ownerId === target.id);
        for (const x of milik) { try { fs.unlinkSync(path.join(SNIP_DIR, x.id + '.json')); } catch {} ogCache.delete(x.id); }
        removeAvatar(target);
        authDb.users = authDb.users.filter(u2 => u2.id !== target.id);
        authDb.sessions = authDb.sessions.filter(x => x.userId !== target.id);
        authDb.resets = authDb.resets.filter(x => x.userId !== target.id);
        saveAuth();
        adminLog('hapus-user', { username: target.username, snippet_ikut_dihapus: milik.length });
        return ok(res, { dihapus: target.username, snippet_ikut_dihapus: milik.length });
      }
      const adminPwMatch = u.pathname.match(/^\/api\/admin\/users\/([A-Za-z0-9_-]+)\/password$/);
      if (adminPwMatch && req.method === 'POST') {
        const target = authDb.users.find(u2 => u2.id === adminPwMatch[1]);
        if (!target) return fail(res, 404, 'User tidak ditemukan.');
        let data; try { data = await readJson(req); } catch { return fail(res, 400, 'Body harus JSON.'); }
        const password = String(data.password || '');
        if (password.length < 8 || password.length > 200) return fail(res, 400, 'Password minimal 8 karakter.');
        target.passwordHash = hashPassword(password);
        authDb.sessions = authDb.sessions.filter(x => x.userId !== target.id);
        authDb.resets = authDb.resets.filter(x => x.userId !== target.id);
        saveAuth();
        adminLog('reset-password-user', { username: target.username });
        return ok(res, { username: target.username, pesan: 'Password diganti, semua session user itu dimatikan.' });
      }
      if (u.pathname === '/api/admin/snippets' && req.method === 'GET') {
        return ok(res, allSnippets().map(snippetMeta));
      }
      const adminSnipMatch = u.pathname.match(/^\/api\/admin\/snippet\/([A-Za-z0-9_-]+)$/);
      if (adminSnipMatch && req.method === 'GET') {
        const x = loadSnippet(adminSnipMatch[1]);
        if (!x) return fail(res, 404, 'Snippet tidak ditemukan.');
        return ok(res, x);
      }
      if (adminSnipMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
        const x = loadSnippet(adminSnipMatch[1]);
        if (!x) return fail(res, 404, 'Snippet tidak ditemukan.');
        let data; try { data = JSON.parse(await readBody(req, 700 * 1024)); } catch { return fail(res, 400, 'Body harus JSON, maks 512 KB isi.'); }
        if (typeof data.content === 'string') {
          if (!data.content.trim()) return fail(res, 400, 'Isi code masih kosong.');
          if (Buffer.byteLength(data.content) > 512 * 1024) return fail(res, 413, 'Isi kegedean, maks 512 KB.');
          if (data.content.includes('\0')) return fail(res, 400, 'Cuma file teks/code yang bisa disimpan.');
          x.content = data.content;
        }
        if (data.title !== undefined) x.title = String(data.title || '').slice(0, 120);
        if (data.filename !== undefined) x.filename = String(data.filename || '').replace(/[^\w.\- ]/g, '').slice(0, 120);
        if (data.language !== undefined) x.language = String(data.language || 'text').slice(0, 30);
        if (data.visibility !== undefined) x.visibility = data.visibility === 'private' ? 'private' : 'public';
        if (data.expires_days !== undefined) {
          const days = [0, 1, 7, 30].includes(Number(data.expires_days)) ? Number(data.expires_days) : 0;
          x.expires = days ? Date.now() + days * 86400000 : null;
        }
        x.updated = Date.now();
        fs.writeFileSync(path.join(SNIP_DIR, x.id + '.json'), JSON.stringify(x));
        ogCache.delete(x.id);
        adminLog('edit-snippet', { id: x.id, title: x.title, owner: x.owner || null });
        return ok(res, snippetMeta(x));
      }
      if (adminSnipMatch && req.method === 'DELETE') {
        const x = loadSnippet(adminSnipMatch[1]);
        if (!x) return fail(res, 404, 'Snippet tidak ditemukan.');
        fs.unlinkSync(path.join(SNIP_DIR, x.id + '.json'));
        ogCache.delete(x.id);
        adminLog('hapus-snippet', { id: x.id, title: x.title, owner: x.owner || null });
        return ok(res, { dihapus: x.id });
      }
      return fail(res, 404, 'Endpoint admin tidak ditemukan.');
    }
    if (u.pathname === '/api/my/snippets' && req.method === 'GET') {
      const me = currentUser(req);
      if (!me) return fail(res, 401, 'Masuk dulu ya.');
      const list = fs.readdirSync(SNIP_DIR).filter(f => f.endsWith('.json'))
        .map(f => { try { return JSON.parse(fs.readFileSync(path.join(SNIP_DIR, f), 'utf8')); } catch { return null; } })
        .filter(s => s && s.ownerId === me.id && !(s.expires && Date.now() > s.expires))
        .sort((a, b) => b.created - a.created)
        .map(s => snippetMeta({ ...s, owner: me.username }));
      return ok(res, list);
    }
    if (u.pathname === '/api/snippet' && req.method === 'POST') {
      const me = currentUser(req);
      if (!me) return fail(res, 401, 'Masuk dulu ya, buat snippet harus login.');
      if (!sameOrigin(req)) return fail(res, 403, 'Origin tidak dikenal.');
      if (snipRateLimited(ip)) return fail(res, 429, 'Terlalu sering simpan, coba lagi sebentar.');
      let data;
      try { data = JSON.parse(await readBody(req, 700 * 1024)); } catch { return fail(res, 400, 'Body harus JSON, maks 512 KB isi.'); }
      const content = typeof data.content === 'string' ? data.content : '';
      if (!content.trim()) return fail(res, 400, 'Isi code masih kosong.');
      if (Buffer.byteLength(content) > 512 * 1024) return fail(res, 413, 'Isi kegedean, maks 512 KB.');
      if (content.includes('\0')) return fail(res, 400, 'Cuma file teks/code yang bisa disimpan.');
      const filename = String(data.filename || '').replace(/[^\w.\- ]/g, '').slice(0, 120);
      const ext = (filename.split('.').pop() || '').toLowerCase();
      const days = [0, 1, 7, 30].includes(Number(data.expires_days)) ? Number(data.expires_days) : 0;
      const visibility = data.visibility === 'private' ? 'private' : 'public';
      const s = {
        id: newId(),
        title: String(data.title || '').slice(0, 120),
        filename,
        language: String(data.language || EXT_LANG[ext] || 'text').slice(0, 30),
        content,
        created: Date.now(),
        expires: days ? Date.now() + days * 86400000 : null,
        ownerId: me ? me.id : null,
        owner: me ? me.username : null,
        visibility,
      };
      fs.writeFileSync(path.join(SNIP_DIR, s.id + '.json'), JSON.stringify(s));
      return ok(res, { id: s.id, url: 'https://valenygy.cv/s/' + s.id, raw: 'https://valenygy.cv/raw/' + s.id });
    }
    if (u.pathname === '/api/snippets' && req.method === 'GET') {
      const me = currentUser(req);
      const list = fs.readdirSync(SNIP_DIR).filter(f => f.endsWith('.json'))
        .map(f => { try { const s = JSON.parse(fs.readFileSync(path.join(SNIP_DIR, f), 'utf8')); return s.expires && Date.now() > s.expires ? null : s; } catch { return null; } })
        .filter(s => s && (s.visibility !== 'private' || (me && s.ownerId === me.id)))
        .sort((a, b) => b.created - a.created).slice(0, 100)
        .map(s => snippetMeta(s));
      return ok(res, list);
    }
    const snipMatch = u.pathname.match(/^\/api\/snippet\/([A-Za-z0-9_-]+)$/);
    if (snipMatch && req.method === 'GET') {
      const s = loadSnippet(snipMatch[1]);
      if (!s || !canViewSnippet(s, currentUser(req)))
        return fail(res, 404, 'Snippet tidak ditemukan atau sudah kadaluarsa.');
      const { ownerId, ...pub } = s;
      const op = ownerProfile(s);
      return ok(res, { ...pub, ownerDisplayName: op ? op.displayName : null,
        ownerVerified: op ? op.verified : false, ownerAvatar: op ? op.avatar : null });
    }
    if (snipMatch && req.method === 'DELETE') {
      if (!sameOrigin(req)) return fail(res, 403, 'Origin tidak dikenal.');
      const me = currentUser(req);
      if (!me) return fail(res, 401, 'Masuk dulu ya.');
      const s = loadSnippet(snipMatch[1]);
      if (!s) return fail(res, 404, 'Snippet tidak ditemukan.');
      if (s.ownerId !== me.id && !isAdmin(me)) return fail(res, 403, 'Itu bukan snippet kamu.');
      fs.unlinkSync(path.join(SNIP_DIR, s.id + '.json'));
      ogCache.delete(s.id);
      return ok(res, { dihapus: s.id });
    }
    const rawMatch = u.pathname.match(/^\/(raw|dl)\/([A-Za-z0-9_-]+)$/);
    if (rawMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const s = loadSnippet(rawMatch[2]);
      if (!s || !canViewSnippet(s, currentUser(req)))
        return fail(res, 404, 'Snippet tidak ditemukan atau sudah kadaluarsa.');
      const name = s.filename || (s.id + '.txt');
      res.writeHead(200, {
        'content-type': 'text/plain; charset=utf-8',
        'content-disposition': (rawMatch[1] === 'dl' ? 'attachment' : 'inline') + '; filename="' + name.replace(/"/g, '') + '"',
        'access-control-allow-origin': '*', 'cache-control': 'no-store',
      });
      return res.end(s.content);
    }
    if (u.pathname === '/api' || u.pathname === '/api/') {
      return ok(res, {
        nama: 'MyCode', versi: '1.0.0',
        endpoint: Object.keys(routes),
        base_url: 'https://valenygy.cv',
        docs: 'https://valenygy.cv/',
        alias: 'https://mycode.style.dev/',
      });
    }
    if (u.pathname === '/api/echo' && req.method === 'POST') {
      let body = '';
      req.on('data', c => { body += c; if (body.length > 100000) req.destroy(); });
      req.on('end', () => {
        let parsed = body;
        try { parsed = JSON.parse(body); } catch {}
        ok(res, { method: 'POST', body: parsed });
      });
      return;
    }
    const route = routes[u.pathname];
    if (!route) return fail(res, 404, 'Endpoint tidak ditemukan. Lihat https://valenygy.cv/');
    if (rateLimited(ip)) return fail(res, 429, 'Terlalu banyak request, coba lagi sebentar.');
    await route(req, res, u.searchParams);
  } catch (e) {
    fail(res, 502, 'Error: ' + e.message);
  }
});
server.listen(PORT, '0.0.0.0', () => console.log('MyCode jalan di port ' + PORT));
