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
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { req.destroy(); reject(new Error('body kegedean')); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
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
  res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
  res.end(req.method === 'HEAD' ? undefined : body);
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
      res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' });
      return res.end();
    }
    if (u.pathname === '/og.png' && (req.method === 'GET' || req.method === 'HEAD')) {
      return sendOg(req, res, 'default', DEFAULT_CARD);
    }
    const ogMatch = u.pathname.match(/^\/og\/([A-Za-z0-9_-]+)\.png$/);
    if (ogMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const s = loadSnippet(ogMatch[1]);
      if (!s) return fail(res, 404, 'Snippet tidak ditemukan atau sudah kadaluarsa.');
      return sendOg(req, res, s.id, {
        title: s.title || s.filename || 'Tanpa judul',
        filename: s.filename, language: s.language,
        description: snippetDescription(s), content: s.content, id: s.id,
      });
    }
    if (u.pathname === '/' || u.pathname === '/docs' || u.pathname === '/new' || u.pathname === '/snippets' || /^\/s\/[A-Za-z0-9_-]+$/.test(u.pathname)) {
      const base = 'https://valenygy.cv';
      if (u.pathname.startsWith('/s/')) {
        const id = u.pathname.slice(3);
        const s = loadSnippet(id);
        if (!s) return sendPage(req, res, {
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
      };
      const [title, description, urlPath] = pages[u.pathname];
      return sendPage(req, res, { title, description, url: base + urlPath, image: base + '/og.png' });
    }
    if (u.pathname === '/api/snippet' && req.method === 'POST') {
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
      const s = {
        id: newId(),
        title: String(data.title || '').slice(0, 120),
        filename,
        language: String(data.language || EXT_LANG[ext] || 'text').slice(0, 30),
        content,
        created: Date.now(),
        expires: days ? Date.now() + days * 86400000 : null,
      };
      fs.writeFileSync(path.join(SNIP_DIR, s.id + '.json'), JSON.stringify(s));
      return ok(res, { id: s.id, url: 'https://valenygy.cv/s/' + s.id, raw: 'https://valenygy.cv/raw/' + s.id });
    }
    if (u.pathname === '/api/snippets' && req.method === 'GET') {
      const list = fs.readdirSync(SNIP_DIR).filter(f => f.endsWith('.json'))
        .map(f => { try { const s = JSON.parse(fs.readFileSync(path.join(SNIP_DIR, f), 'utf8')); return s.expires && Date.now() > s.expires ? null : s; } catch { return null; } })
        .filter(Boolean).sort((a, b) => b.created - a.created).slice(0, 100)
        .map(s => ({ id: s.id, title: s.title, filename: s.filename, language: s.language, created: s.created, expires: s.expires || null, bytes: Buffer.byteLength(s.content || ''), lines: (s.content || '').split('\n').length }));
      return ok(res, list);
    }
    const snipMatch = u.pathname.match(/^\/api\/snippet\/([A-Za-z0-9_-]+)$/);
    if (snipMatch && req.method === 'GET') {
      const s = loadSnippet(snipMatch[1]);
      if (!s) return fail(res, 404, 'Snippet tidak ditemukan atau sudah kadaluarsa.');
      return ok(res, s);
    }
    const rawMatch = u.pathname.match(/^\/(raw|dl)\/([A-Za-z0-9_-]+)$/);
    if (rawMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const s = loadSnippet(rawMatch[2]);
      if (!s) return fail(res, 404, 'Snippet tidak ditemukan atau sudah kadaluarsa.');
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
