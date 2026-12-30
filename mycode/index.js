/**
 * MyCode — REST API publik buat bot WhatsApp
 * Domain utama: https://mycode.style.dev (docs + API, DNS reachable Indonesia)
 * Alias: https://valygy.sitey.my
 * Creator: VaLen
 * Standalone Node.js, tanpa dependency, tanpa API key.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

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

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' });
      return res.end();
    }
    if (u.pathname === '/' || u.pathname === '/docs') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(docs);
    }
    if (u.pathname === '/api' || u.pathname === '/api/') {
      return ok(res, {
        nama: 'MyCode', versi: '1.0.0',
        endpoint: Object.keys(routes),
        base_url: 'https://mycode.style.dev',
        docs: 'https://mycode.style.dev/',
        alias: 'https://valygy.sitey.my/',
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
    if (!route) return fail(res, 404, 'Endpoint tidak ditemukan. Lihat https://mycode.style.dev/');
    if (rateLimited(ip)) return fail(res, 429, 'Terlalu banyak request, coba lagi sebentar.');
    await route(req, res, u.searchParams);
  } catch (e) {
    fail(res, 502, 'Error: ' + e.message);
  }
});
server.listen(PORT, '0.0.0.0', () => console.log('MyCode jalan di port ' + PORT));
