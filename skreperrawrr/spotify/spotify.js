/**
 * Creator: VaLen&Dax
 * ChVal: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * ChDax: https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * ChBackupVal: https://whatsapp.com/channel/0029VbExEzGLY6dDHmGgRT1p
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 *
 * PLUGIN      : spotify
 * NAME        : Spotify Search, Play & Downloader (Full Scrape)
 * VERSION     : 1.3.0 (standalone 1 file)
 * TYPE        : CommonJS (Node 18+)
 * KATEGORI    : Tools / Musik
 * DESK        : Scraper Spotify publik TANPA API key: metadata
 *               diambil dari halaman embed Spotify (__NEXT_DATA__:
 *               judul, artis, durasi, cover, preview, trackList
 *               album/playlist/artist), search gabungan token
 *               anonim Spotify + iTunes katalog Indonesia +
 *               Deezer, di-ranking relevansi judul+artis dan
 *               hasil tak relevan DIBUANG (token anonim sering
 *               429 dan Deezer mentah ngasih lagu Prancis/Brasil
 *               buat query Indonesia, 2026-12-30); scrape
 *               Brave/DuckDuckGo cuma bila hasil relevan <3.
 *               Audio FULL pakai jalur valen2:
 *               spotidown.org -> spotidown.app -> davidcyril,
 *               baru cadangan YouTube (@xazepysk/scrapers Search)
 *               via Invidious -> Cobalt -> yt-dlp; preview 30 detik cuma
 *               cadangan terakhir. Cover ditanam ke metadata MP3
 *               (ID3 attached_pic + judul/artis) lalu audio dikirim
 *               POLOS satu pesan — externalAdReply terbukti bikin
 *               WhatsApp membuang audio diam-diam (react ✅ tapi
 *               audio tidak sampai, 2026-12-30). Gagal kirim audio
 *               -> fallback dokumen MP3.
 *
 * TATA CARA   :
 * .spotify <judul>              — search, keluar list bernomor
 * Reply list pakai nomor        — langsung play lagu nomor itu
 * .spotify play <judul/link>    — play audio full + cover 1 pesan
 * .spotify dl <link/judul>      — download MP3 (dokumen) + cover
 * .spotify album <link/judul>   — isi album, list bernomor
 * .spotify playlist <link/judul>— isi playlist, list bernomor
 * .spotify artist <link/nama>   — top tracks artis, list bernomor
 * .spotify top                  — Top 50 Indonesia
 * .spotify top global           — Top 50 Global
 * .spotify info <link>          — info track/album/playlist/artist
 * .spotify lirik <judul>        — lirik lagu
 * Alias: .spoti, .spotifydl, .spdl
 * Contoh: .spotify hindia evaluasi
 *         .spotify play https://open.spotify.com/track/xxxx
 * Jeda 10 detik per user buat play/dl, reaction ⏳/✅/❌.
 *
 * DEPENDENCY  : standalone 1 file. Paket npm opsional yang dipakai
 *               bila ada: @xazepysk/scrapers (search YouTube).
 *               Binary sistem python3/ffmpeg dicari otomatis
 *               (env PYTHON_PATH/FFMPEG_PATH, PATH, .sysroot).
 *               yt-dlp diunduh otomatis ke tmp/spotify.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MAX_BYTES = 64 * 1024 * 1024;
const ROOT = path.join(__dirname, "..", "..");
const CACHE_DIR = (() => {
  if (process.env.SPOTIFY_CACHE) return process.env.SPOTIFY_CACHE;
  try {
    const st = fs.statfsSync(os.tmpdir());
    if (st.bavail * st.bsize > 400 * 1024 * 1024) return path.join(os.tmpdir(), "spotify-cache");
  } catch {}
  return path.join(ROOT, "tmp", "spotify");
})();
const SYSROOT = [path.join(ROOT, ".sysroot"), "/home/container/.sysroot"]
  .find((p) => { try { return fs.existsSync(path.join(p, "usr", "lib")); } catch { return false; } }) || null;
const envSysroot = () => {
  const env = { ...process.env };
  if (SYSROOT) {
    env.LD_LIBRARY_PATH = [path.join(SYSROOT, "usr", "lib"), path.join(SYSROOT, "lib"),
      process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");
  }
  return env;
};

const judul = (t) => `ପ ｡ : ˚ ⊹ ⁺  *${t}* ˚`;
const baris = (t) => `୨ৎ ｡ ˚ ${t}`;
const bersih = (s, max = 200) =>
  String(s || "").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const fmtDurasi = (ms) => {
  const s = Math.round((Number(ms) || 0) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const cooldown = new Map();
const lists = new Map(); // stanzaId -> { tracks, t }
const listTerakhir = new Map(); // jid|who -> { tracks, t }
const EXPIRY_MS = 30 * 60 * 1000;

// ---------- fetch dasar ----------
async function ambilTeks(url, headers = {}, ms = 45000) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, "Accept-Language": "id-ID,id;q=0.9,en;q=0.8", ...headers },
    redirect: "follow",
    signal: AbortSignal.timeout(ms),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { teks: await r.text(), url: r.url };
}
async function ambilJson(url, headers = {}, ms = 45000) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json", ...headers },
    redirect: "follow",
    signal: AbortSignal.timeout(ms),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(`HTTP ${r.status}`);
  return j;
}
async function ambilBuffer(url, maks = MAX_BYTES) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "*/*" },
    redirect: "follow",
    signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error(`Unduh HTTP ${r.status}`);
  const len = Number(r.headers.get("content-length") || 0);
  if (len > maks) return { terlaluBesar: true, ukuran: len };
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > maks) return { terlaluBesar: true, ukuran: buf.length };
  if (buf.length < 500) throw new Error("File hasil unduhan tidak valid/kekecilan");
  return { buf };
}

// ---------- scrape Spotify (embed publik, tanpa API key) ----------
function parseSpotifyLink(s) {
  const t = String(s || "").trim();
  let m = t.match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|album|playlist|artist)\/([A-Za-z0-9]{22})/i);
  if (m) return { type: m[1].toLowerCase(), id: m[2] };
  m = t.match(/spotify:(track|album|playlist|artist):([A-Za-z0-9]{22})/i);
  if (m) return { type: m[1].toLowerCase(), id: m[2] };
  return null;
}
const linkSpotify = (type, id) => `https://open.spotify.com/${type}/${id}`;

let tokenCache = { token: null, t: 0 };
async function embedEntity(type, id) {
  const { teks } = await ambilTeks(`https://open.spotify.com/embed/${type}/${id}`);
  const m = teks.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("Halaman embed Spotify tidak terbaca");
  const nd = JSON.parse(m[1]);
  const entity = nd?.props?.pageProps?.state?.data?.entity;
  const token = nd?.props?.pageProps?.state?.settings?.session?.accessToken;
  if (token) tokenCache = { token, t: Date.now() };
  if (!entity) throw new Error("Data Spotify kosong (link salah/privat?)");
  return entity;
}
function coverDari(entity) {
  const sumber = [
    ...(entity?.coverArt?.sources || []),
    ...(entity?.visualIdentity?.image || []),
  ].filter((s) => s?.url);
  sumber.sort((a, b) => (b.maxWidth || b.width || 0) - (a.maxWidth || a.width || 0));
  return sumber[0]?.url || null;
}
function trackDariEntity(e) {
  return {
    id: e.id || String(e.uri || "").split(":").pop(),
    title: bersih(e.title || e.name),
    artists: (e.artists || []).map((a) => a.name).filter(Boolean).join(", ") ||
      bersih(e.subtitle || ""),
    durationMs: e.duration || 0,
    cover: coverDari(e),
    preview: e.audioPreview?.url || null,
    release: e.releaseDate?.isoString?.slice(0, 10) || null,
    explicit: !!e.isExplicit,
    url: linkSpotify("track", e.id || String(e.uri || "").split(":").pop()),
  };
}
function tracksDariList(entity) {
  return (entity.trackList || []).map((t) => ({
    id: String(t.uri || "").split(":").pop(),
    title: bersih(t.title),
    artists: bersih(t.subtitle || ""),
    durationMs: t.duration || 0,
    cover: coverDari(entity),
    preview: t.audioPreview?.url || null,
    explicit: !!t.isExplicit,
    url: linkSpotify("track", String(t.uri || "").split(":").pop()),
  })).filter((t) => t.id && t.title);
}

// ---------- search ----------
async function searchApiSpotify(query, type = "track") {
  // Token anonim dari halaman embed; kuotanya dibagi-bagi jadi sering
  // 429, makanya ini cuma jalur pertama, bukan satu-satunya.
  if (!tokenCache.token || Date.now() - tokenCache.t > 30 * 60 * 1000) {
    await embedEntity("track", "2dIBMHByUGcNPzmYBJ6OAj").catch(() => {});
  }
  if (!tokenCache.token) throw new Error("token anonim kosong");
  const j = await ambilJson(
    `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=${type}&limit=10&market=ID`,
    { Authorization: `Bearer ${tokenCache.token}` }, 30000);
  const items = j?.[type + "s"]?.items || [];
  if (!items.length) throw new Error("API search kosong");
  return items;
}
async function searchDdg(query, type = "track", maks = 8) {
  // Scrape mesin pencari buat link open.spotify.com/<type>/<id>.
  // Brave paling awet dari IP server; DuckDuckGo cadangan (sering
  // kena captcha kalau keseringan).
  const pola = new RegExp(`open\\.spotify\\.com(?:%2F|\\/)${type}(?:%2F|\\/)([A-Za-z0-9]{22})`, "g");
  const percobaan = [
    ["https://search.brave.com/search?source=web&q=", `open.spotify.com ${type} ${query}`],
    ["https://search.brave.com/search?source=web&q=", `${query} spotify ${type}`],
    ["https://html.duckduckgo.com/html/?q=", `site:open.spotify.com/${type} ${query}`],
    ["https://lite.duckduckgo.com/lite/?q=", `spotify ${type} ${query}`],
  ];
  for (const [host, q] of percobaan) {
    try {
      const { teks } = await ambilTeks(host + encodeURIComponent(q));
      const bersihTeks = teks.replace(/%2F/gi, "/").replace(/\\\//g, "/");
      const ids = [...new Set([...bersihTeks.matchAll(pola)].map((m) => m[1]))].slice(0, maks);
      if (ids.length) return ids;
    } catch {}
  }
  throw new Error("Mesin pencari tidak memberi hasil Spotify");
}
// ---------- relevansi search ----------
// Token anonim Spotify sering 429 dan Brave/DDG ikut rate-limit dari
// IP server, jadi search TIDAK boleh jatuh ke satu sumber mentah:
// Deezer mentah ngasih Hatik/Álvaro Díaz buat "tulus hati-hati di
// jalan" dan eaJ buat "hindia" (user, 2026-12-30). Semua sumber
// digabung, di-skor judul+artis, yang tak relevan dibuang.
const normTeks = (s) => String(s || "").toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, " ").trim();
const tokenDari = (s) => [...new Set(normTeks(s).split(" ").filter(Boolean))];
const PENALTI = [
  [/\bkaraoke\b|originally performed|tribute/, 70, "karaoke"],
  [/\binstrumental\b|\binst\b/, 45, "instrumental"],
  [/sped up|slowed|nightcore|8d audio/, 45, "sped"],
  [/\bcover\b/, 35, "cover"],
  [/^dj\b|\bdj remix\b/, 60, "dj"],
  [/\bremix\b/, 25, "remix"],
  [/\blive\b/, 18, "live"],
];
function skorTrack(query, t, sumber, urutan) {
  const qTokens = tokenDari(query);
  const judulTokens = tokenDari(t.title);
  const artisTokens = tokenDari(t.artists);
  const albumTokens = tokenDari(t.album);
  const cocokJudul = qTokens.filter((x) => judulTokens.includes(x));
  const cocokArtis = qTokens.filter((x) => artisTokens.includes(x));
  const cocokAlbum = qTokens.filter((x) => albumTokens.includes(x));
  const cocok = [...new Set([...cocokJudul, ...cocokArtis])];
  if (!cocok.length) return null; // tak ada token query di judul/artis
  const cakupan = cocok.length / qTokens.length;
  const judulNorm = normTeks(t.title), artisNorm = normTeks(t.artists);
  const qNorm = normTeks(query);
  if (cakupan < 0.66 && judulNorm !== qNorm && artisNorm !== qNorm) return null;
  let skor = cakupan * 40 + cocokJudul.length * 18 + cocokArtis.length * 16;
  // Pas sempurna: semua kata judul & artis ada di query (mis.
  // "Evaluasi - Hindia" buat "hindia evaluasi") ngalahin versi
  // Reprise/Remix/DJ yang judulnya nambah kata di luar query.
  if (judulTokens.every((x) => qTokens.includes(x)) &&
      artisTokens.every((x) => qTokens.includes(x))) skor += 70;
  skor -= judulTokens.filter((x) => !qTokens.includes(x)).length * 6;
  if (judulNorm === qNorm) skor += 100;
  if (artisNorm === qNorm) skor += 90;
  if (qTokens.every((x) => judulTokens.includes(x))) skor += 50;
  if (qTokens.every((x) => artisTokens.includes(x))) skor += 45;
  if ((judulNorm + " " + artisNorm).includes(qNorm) ||
      (artisNorm + " " + judulNorm).includes(qNorm)) skor += 50;
  skor += sumber === "spotify" ? 25 : sumber === "itunes" ? 12 : 0;
  skor += Math.max(0, 10 - urutan);
  if (t.popularity) skor += Math.min(20, t.popularity / 5);
  if (t.rank) skor += Math.min(30, Math.log10(t.rank + 1) * 4);
  const gabungan = judulNorm + " " + artisNorm;
  for (const [pola, potong, kata] of PENALTI) {
    if (pola.test(gabungan) && !qNorm.includes(kata)) skor -= potong;
  }
  return skor;
}
function rankingTracks(query, kandidat) {
  const terbaik = new Map();
  for (const { track, sumber, urutan } of kandidat) {
    if (!track?.title) continue;
    const skor = skorTrack(query, track, sumber, urutan);
    if (skor === null) continue;
    const artisUtama = normTeks(String(track.artists || "").split(",")[0]).split(" ")[0];
    const kunci = normTeks(track.title) + "|" + artisUtama;
    const lama = terbaik.get(kunci);
    if (!lama || skor > lama.skor) terbaik.set(kunci, { track, skor });
  }
  return [...terbaik.values()].sort((a, b) => b.skor - a.skor)
    .slice(0, 10).map((x) => x.track);
}
async function searchItunes(query) {
  const j = await ambilJson("https://itunes.apple.com/search?term=" +
    encodeURIComponent(query) + "&country=ID&media=music&entity=song&limit=25", {}, 30000);
  return (j.results || []).filter((t) => t.trackName).map((t) => ({
    id: null,
    title: bersih(t.trackName),
    artists: bersih(t.artistName || ""),
    album: bersih(t.collectionName || ""),
    durationMs: t.trackTimeMillis || 0,
    cover: String(t.artworkUrl100 || "").replace("100x100bb", "600x600bb") || null,
    preview: t.previewUrl || null,
    explicit: t.trackExplicitness === "explicit",
    url: null,
    sumberList: "iTunes",
  }));
}
async function searchDeezer(query) {
  const j = await ambilJson(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=25`, {}, 30000);
  return (j.data || []).map((t) => ({
    id: null,
    title: bersih(t.title),
    artists: bersih(t.artist?.name || ""),
    album: bersih(t.album?.title || ""),
    durationMs: (t.duration || 0) * 1000,
    cover: t.album?.cover_xl || t.album?.cover_big || null,
    preview: t.preview || null,
    explicit: !!t.explicit_lyrics,
    url: null,
    rank: t.rank || 0,
    sumberList: "Deezer",
  }));
}
async function searchTrack(query) {
  const [sp, it, dz] = await Promise.allSettled([
    (async () => (await searchApiSpotify(query, "track")).map((t) => ({
      id: t.id,
      title: bersih(t.name),
      artists: (t.artists || []).map((a) => a.name).join(", "),
      album: bersih(t.album?.name || ""),
      durationMs: t.duration_ms || 0,
      cover: t.album?.images?.[0]?.url || null,
      preview: t.preview_url || null,
      explicit: !!t.explicit,
      popularity: t.popularity || 0,
      url: linkSpotify("track", t.id),
    })))(),
    searchItunes(query),
    searchDeezer(query),
  ]);
  const kandidat = [];
  const hitung = {};
  for (const [nama, hasil] of [["spotify", sp], ["itunes", it], ["deezer", dz]]) {
    hitung[nama] = hasil.status === "fulfilled" ? hasil.value.length : 0;
    if (hasil.status === "fulfilled") {
      hasil.value.forEach((track, urutan) => kandidat.push({ track, sumber: nama, urutan }));
    }
  }
  let tracks = rankingTracks(query, kandidat);
  if (!tracks.length) {
    // Cadangan terakhir: scrape mesin pencari -> embed Spotify.
    try {
      const ids = await searchDdg(query, "track", 8);
      const hasil = await Promise.allSettled(ids.map(async (id) =>
        trackDariEntity(await embedEntity("track", id))));
      hasil.filter((h) => h.status === "fulfilled")
        .forEach((track, urutan) => kandidat.push({ track: track.value, sumber: "spotify", urutan }));
      tracks = rankingTracks(query, kandidat);
    } catch {}
  }
  console.log(`[SPOTIFY] search "${String(query).slice(0, 60)}" spotify=${hitung.spotify} ` +
    `itunes=${hitung.itunes} deezer=${hitung.deezer} relevan=${tracks.length}` +
    (tracks[0] ? ` top="${tracks[0].title} - ${tracks[0].artists}"` : ""));
  if (!tracks.length) throw new Error(`Lagu "${query}" tidak ditemukan`);
  return tracks;
}
async function deezerList(type, query) {
  // Cadangan stabil buat query artist/album/playlist bila scrape
  // Spotify (API anonim/mesin pencari) lagi rate-limit. Link Spotify
  // tetap selalu lewat embed Spotify di cariEntity.
  const cari = await ambilJson(
    `https://api.deezer.com/search/${type}?q=${encodeURIComponent(query)}&limit=10`);
  const qTokens = tokenDari(query);
  const item = (cari.data || [])
    .map((x, i) => {
      const namaTokens = tokenDari(x.title || x.name);
      const cocok = qTokens.filter((t) => namaTokens.includes(t)).length;
      return { x, skor: cocok * 20 - i + (normTeks(x.title || x.name) === normTeks(query) ? 50 : 0), cocok };
    })
    .filter((x) => x.cocok > 0)
    .sort((a, b) => b.skor - a.skor)[0]?.x;
  if (!item) throw new Error(`${type} "${query}" tidak ditemukan`);
  let tracksMentah = [];
  let nama = item.title || item.name;
  if (type === "artist") {
    const top = await ambilJson(`https://api.deezer.com/artist/${item.id}/top?limit=20`);
    tracksMentah = top.data || [];
  } else {
    const detail = await ambilJson(`https://api.deezer.com/${type}/${item.id}`);
    nama = detail.title || nama;
    tracksMentah = detail.tracks?.data || [];
  }
  const tracks = tracksMentah.map((t) => ({
    id: null,
    title: bersih(t.title),
    artists: bersih(t.artist?.name || (type === "artist" ? nama : "")),
    album: bersih(t.album?.title || (type === "album" ? nama : "")),
    durationMs: (t.duration || 0) * 1000,
    cover: t.album?.cover_xl || t.album?.cover_big || item.cover_xl || item.picture_xl || null,
    preview: t.preview || null,
    explicit: !!t.explicit_lyrics,
    url: t.link || null,
  })).filter((t) => t.title);
  if (type === "artist") {
    const sendiri = tracks.filter((t) =>
      t.artists.toLowerCase().includes(String(nama).toLowerCase()));
    if (sendiri.length >= 5) tracks.splice(0, tracks.length, ...sendiri);
  }
  if (!tracks.length) throw new Error(`Tracklist ${type} "${query}" kosong`);
  return { nama: bersih(nama), tracks, catatan: "Sumber list: Deezer (Spotify lagi rate-limit)" };
}
async function cariEntity(type, queryAtauLink) {
  const link = parseSpotifyLink(queryAtauLink);
  if (link) {
    if (link.type !== type) throw new Error(`Link itu ${link.type}, bukan ${type}`);
    return embedEntity(type, link.id);
  }
  try {
    const items = await searchApiSpotify(queryAtauLink, type);
    return embedEntity(type, items[0].id);
  } catch {}
  try {
    const ids = await searchDdg(queryAtauLink, type, 3);
    let errorTerakhir = null;
    for (const id of ids) {
      try { return await embedEntity(type, id); } catch (e) { errorTerakhir = e; }
    }
    if (errorTerakhir) throw errorTerakhir;
  } catch {}
  if (type === "artist") {
    // Dari track hasil search, ambil artist id-nya di embed track.
    const tracks = await searchTrack(queryAtauLink);
    for (const t of tracks.slice(0, 3)) {
      let trackId = t.id;
      if (!trackId) {
        trackId = (await searchDdg(`${t.title} ${t.artists}`, "track", 3).catch(() => []))[0];
      }
      if (!trackId) continue;
      const entityTrack = await embedEntity("track", trackId).catch(() => null);
      const artistId = String(entityTrack?.artists?.[0]?.uri || "").split(":").pop();
      if (artistId) return embedEntity("artist", artistId);
    }
  }
  throw new Error(`${type} "${queryAtauLink}" tidak ditemukan`);
}

// ---------- audio full (YouTube) ----------
function xaze() { try { return require("@xazepysk/scrapers"); } catch { return null; } }
const idYouTube = (s) =>
  String(s || "").match(/[?&]v=([\w-]{11})/)?.[1] ||
  String(s || "").match(/(?:youtu\.be|shorts|live|embed)\/([\w-]{11})/)?.[1] || null;
function durasiDetik(s) {
  const bagian = String(s || "").split(":").map(Number);
  if (bagian.some(isNaN) || !bagian.length) return null;
  return bagian.reduce((a, b) => a * 60 + b, 0);
}
async function cariYouTube(query, durasiTargetMs) {
  const x = xaze();
  if (!x?.Search?.youtube) return [];
  const hasil = await x.Search.youtube(query);
  const daftar = (Array.isArray(hasil) ? hasil : [])
    .map((v) => ({ url: v.url, id: v.id || idYouTube(v.url), judul: v.title, durasi: durasiDetik(v.duration) }))
    .filter((v) => v.id);
  if (durasiTargetMs) {
    const target = durasiTargetMs / 1000;
    daftar.sort((a, b) => Math.abs((a.durasi ?? 1e9) - target) - Math.abs((b.durasi ?? 1e9) - target));
  }
  return daftar;
}

async function jalankanFfmpeg(args) {
  for (const bin of [process.env.FFMPEG_PATH, "/usr/bin/ffmpeg", "ffmpeg",
    SYSROOT && path.join(SYSROOT, "usr", "bin", "ffmpeg")].filter(Boolean)) {
    try {
      await execFileAsync(bin, ["-hide_banner", "-loglevel", "error", "-y", ...args],
        { timeout: 240000, env: envSysroot() });
      return;
    } catch (e) {
      if (e.code === "ENOENT") continue;
      throw new Error(`ffmpeg gagal: ${String(e.stderr || e.message).slice(0, 200)}`);
    }
  }
  throw new Error("ffmpeg tidak ketemu");
}

const INVIDIOUS = [
  "https://yt.chocolatemoo53.com",
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://invidious.tiekoetter.com",
];
async function viaInvidious(videoId) {
  const errors = [];
  for (const base of INVIDIOUS) {
    try {
      const j = await ambilJson(`${base}/api/v1/videos/${videoId}?local=true`, {}, 30000);
      const audio = (j.adaptiveFormats || [])
        .filter((f) => /^audio\//.test(f.type || "") && f.url)
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      if (!audio) throw new Error("tidak ada stream audio");
      const d = await ambilBuffer(audio.url);
      if (d.terlaluBesar) throw new Error("audio >64 MB");
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      const kerja = fs.mkdtempSync(path.join(CACHE_DIR, "inv-"));
      try {
        const masuk = path.join(kerja, "audio.m4a");
        const keluar = path.join(kerja, "audio.mp3");
        fs.writeFileSync(masuk, d.buf);
        await jalankanFfmpeg(["-i", masuk, "-vn", "-codec:a", "libmp3lame", "-q:a", "2", keluar]);
        return { buf: fs.readFileSync(keluar), sumber: "Invidious" };
      } catch {
        return { buf: d.buf, sumber: "Invidious" };
      } finally { try { fs.rmSync(kerja, { recursive: true, force: true }); } catch {} }
    } catch (e) { errors.push(`${base.replace("https://", "")}: ${String(e.message).slice(0, 60)}`); }
  }
  throw new Error(`Invidious gagal (${errors.join("; ")})`);
}

const COBALT = [
  "https://api.cobalt.liubquanti.click",
  "https://rue-cobalt.xenon.zone",
  "https://cobalt.cloudwaddie.com",
];
async function viaCobalt(url) {
  const errors = [];
  for (const base of COBALT) {
    try {
      const r = await fetch(base + "/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA },
        body: JSON.stringify({ url, downloadMode: "audio", audioFormat: "mp3" }),
        signal: AbortSignal.timeout(60000),
      });
      const j = await r.json().catch(() => null);
      if (!j || j.status === "error" || !j.url) throw new Error(j?.error?.code || `HTTP ${r.status}`);
      const d = await ambilBuffer(j.url);
      if (d.terlaluBesar) throw new Error("audio >64 MB");
      return { buf: d.buf, sumber: "Cobalt" };
    } catch (e) { errors.push(`${base.replace("https://", "")}: ${String(e.message).slice(0, 60)}`); }
  }
  throw new Error(`Cobalt gagal (${errors.join("; ")})`);
}

const YTDLP_FILE = path.join(CACHE_DIR, "yt-dlp");
let ytdlpSiap = null;
async function viaYtDlp(url) {
  if (!ytdlpSiap) {
    ytdlpSiap = (async () => {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      // Pakai cache alldown bila sudah ada, biar tidak unduh dua kali.
      const cacheAlldown = path.join(ROOT, "tmp", "alldown", "yt-dlp");
      if (!fs.existsSync(YTDLP_FILE) && fs.existsSync(cacheAlldown)) {
        try { fs.copyFileSync(cacheAlldown, YTDLP_FILE); } catch {}
      }
      if (!fs.existsSync(YTDLP_FILE) || fs.statSync(YTDLP_FILE).size < 1000000) {
        const r = await fetch("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp",
          { redirect: "follow", signal: AbortSignal.timeout(120000) });
        if (!r.ok) throw new Error(`Unduh yt-dlp HTTP ${r.status}`);
        fs.writeFileSync(YTDLP_FILE, Buffer.from(await r.arrayBuffer()));
      }
      for (const py of [process.env.PYTHON_PATH,
        SYSROOT && path.join(SYSROOT, "usr", "bin", "python3"), "python3", "python"].filter(Boolean)) {
        try {
          await execFileAsync(py, [YTDLP_FILE, "--version"], { timeout: 30000, env: envSysroot() });
          return py;
        } catch {}
      }
      throw new Error("Python buat yt-dlp tidak ketemu");
    })().catch((e) => { ytdlpSiap = null; throw e; });
  }
  const py = await ytdlpSiap;
  const kerja = fs.mkdtempSync(path.join(CACHE_DIR, "job-"));
  try {
    await execFileAsync(py, [YTDLP_FILE, "--no-playlist", "--no-warnings",
      "--max-filesize", "64M", "--socket-timeout", "30",
      "-x", "--audio-format", "mp3", "--audio-quality", "0",
      "-f", "ba[ext=m4a]/ba/b",
      "-o", path.join(kerja, "%(title).60s.%(ext)s"), url],
      { timeout: 300000, maxBuffer: 16 * 1024 * 1024, env: envSysroot() });
    const file = fs.readdirSync(kerja).map((f) => path.join(kerja, f))
      .filter((f) => fs.statSync(f).isFile())
      .sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
    if (!file) throw new Error("yt-dlp tidak menghasilkan file");
    return { buf: fs.readFileSync(file), sumber: "yt-dlp" };
  } finally { try { fs.rmSync(kerja, { recursive: true, force: true }); } catch {} }
}


// ---------- audio jalur valen2 (spotidown) ----------
async function viaSpotiDownApp(trackUrl) {
  const BASE = "https://spotidown.app", PAGE = BASE + "/en7";
  let cookies = "";
  const simpan = (res) => {
    const sc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (!sc.length) return;
    const map = new Map(cookies.split("; ").filter(Boolean).map((x) => [x.split("=")[0], x]));
    for (const c of sc) { const pair = String(c).split(";")[0]; map.set(pair.split("=")[0], pair); }
    cookies = [...map.values()].join("; ");
  };
  const spFetch = async (url, opts = {}) => {
    const res = await fetch(url, { ...opts, headers: { "User-Agent": UA, "Accept-Language": "id-ID,id;q=0.9", Referer: PAGE, Origin: BASE, ...(cookies ? { Cookie: cookies } : {}) }, signal: AbortSignal.timeout(30000) });
    simpan(res);
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: res.status, json };
  };
  const postToken = async (endpoint, fields) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, String(v));
    fd.set("lang", "en");
    if (endpoint === "/action") fd.set("include_messages", "1");
    const tok = await spFetch(BASE + endpoint + "/token", { method: "POST", body: fd });
    if (tok.json?.turnstile) throw new Error("spotidown.app kena Turnstile");
    if (!tok.json?.token) throw new Error("spotidown.app token gagal HTTP " + tok.status);
    fd.delete("include_messages"); fd.set("request_token", tok.json.token);
    const res = await spFetch(BASE + endpoint, { method: "POST", body: fd });
    if (res.json?.turnstile) throw new Error("spotidown.app kena Turnstile");
    if (!res.json || res.json.error) throw new Error(res.json?.message || "spotidown.app HTTP " + res.status);
    return res.json.data;
  };
  const decode = (x) => String(x || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");
  const html = await postToken("/action", { url: trackUrl });
  const form = String(html || "").match(/<form name="submitspurl"[^>]*>([\s\S]*?)<\/form>/i);
  if (!form) throw new Error("spotidown.app form track tidak ada");
  const fields = {};
  for (const inp of form[1].matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gi)) fields[inp[1]] = decode(inp[2]);
  const dlHtml = await postToken("/action/track", fields);
  const links = [...String(dlHtml || "").matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ url: decode(m[1]), label: m[2].replace(/<[^>]+>/g, " ").trim() }))
    .filter((l) => /rapid\.spotidown\.app|\.mp3(\?|$)/i.test(l.url));
  const mp3 = links.find((l) => /mp3/i.test(l.label)) || links[0];
  if (!mp3) throw new Error("spotidown.app link MP3 tidak ada");
  const d = await ambilBuffer(mp3.url);
  if (d.terlaluBesar) throw new Error("audio >64 MB");
  return { buf: d.buf, sumber: "SpotiDown (jalur valen2)" };
}
async function viaSpotiDownOrg(trackUrl) {
  const r = await fetch("https://spotidown.org/wp-json/test-spotify-downloader/v1/download", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, application/octet-stream, */*", Origin: "https://spotidown.org", Referer: "https://spotidown.org/", "User-Agent": UA },
    body: JSON.stringify({ spotify_url: trackUrl }),
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error("spotidown.org HTTP " + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  const ct = r.headers.get("content-type") || "";
  if (/audio|octet-stream/.test(ct) && buf.length > 10000) return { buf, sumber: "spotidown.org (jalur valen2)" };
  let j = null; try { j = JSON.parse(buf.toString("utf8")); } catch {}
  const dl = j?.download_url || j?.downloadUrl || j?.url || j?.data?.download_url;
  if (!dl) throw new Error("spotidown.org tidak kasih link");
  const d = await ambilBuffer(dl);
  if (d.terlaluBesar) throw new Error("audio >64 MB");
  return { buf: d.buf, sumber: "spotidown.org (jalur valen2)" };
}
async function viaDavidCyril(trackUrl) {
  const j = await ambilJson(`https://apis.davidcyriltech.my.id/spotifydl?url=${encodeURIComponent(trackUrl)}`, {}, 30000);
  const dl = j?.DownloadLink || j?.downloadLink || j?.download_url || j?.url;
  if (!j?.success || !dl) throw new Error(j?.message || "davidcyril tidak kasih link");
  const d = await ambilBuffer(dl);
  if (d.terlaluBesar) throw new Error("audio >64 MB");
  return { buf: d.buf, sumber: "davidcyril (jalur valen2)" };
}

async function audioFull(track) {
  const errorsAwal = [];
  const idTrack = track.id ||
    String(track.url || "").match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?track\/([A-Za-z0-9]{22})/)?.[1];
  if (idTrack) {
    // Link kanonis tanpa ?si=/intl-xx: varian itu bikin spotidown.org
    // menjawab HTTP 400 (log 2026-12-30 16:30 WIB). Hasil search
    // iTunes/Deezer tidak punya id Spotify: langsung cadangan
    // YouTube, jangan buang waktu nembak spotidown pakai link lain.
    const urlBersih = `https://open.spotify.com/track/${idTrack}`;
    for (const [nama, fn] of [
      ["spotidown.org", async () => {
        try { return await viaSpotiDownOrg(urlBersih); }
        catch (e) {
          if (!/HTTP (400|429|5\d\d)/.test(e.message)) throw e;
          await new Promise((r) => setTimeout(r, 3000));
          return viaSpotiDownOrg(urlBersih);
        }
      }],
      ["spotidown.app", () => viaSpotiDownApp(urlBersih)],
      ["davidcyril", () => viaDavidCyril(urlBersih)],
    ]) {
      try {
        const hasil = await fn();
        if (hasil.buf && hasil.buf.length > 500000) return hasil;
        errorsAwal.push(`${nama}: audio kekecilan`);
      } catch (e) { errorsAwal.push(`${nama}: ${String(e.message).slice(0, 80)}`); }
    }
    console.error("[SPOTIFY] jalur valen2 gagal, cadangan YouTube:", errorsAwal.join("; "));
  }
  const kandidat = await cariYouTube(`${track.title} ${track.artists} audio`, track.durationMs)
    .catch(() => []);
  const errors = [];
  for (const k of kandidat.slice(0, 3)) {
    for (const [nama, fn] of [
      ["Invidious", () => viaInvidious(k.id)],
      ["Cobalt", () => viaCobalt(k.url || `https://www.youtube.com/watch?v=${k.id}`)],
      ["yt-dlp", () => viaYtDlp(k.url || `https://www.youtube.com/watch?v=${k.id}`)],
    ]) {
      try {
        const hasil = await fn();
        if (hasil.buf && hasil.buf.length > 500000) return hasil;
        errors.push(`${nama}: audio kekecilan`);
      } catch (e) { errors.push(`${nama}: ${String(e.message).slice(0, 100)}`); }
    }
  }
  if (track.preview) {
    const a = await ambilBuffer(track.preview);
    if (!a.terlaluBesar) return { buf: a.buf, sumber: "preview Spotify 30 detik" };
  }
  throw new Error(errors.join("; ").slice(0, 350) || "Audio full tidak ketemu");
}

// ---------- kirim audio + cover jadi 1 ----------
// Cover ditanam ke ID3 MP3 (attached_pic), audio dikirim POLOS.
// JANGAN pakai externalAdReply: WhatsApp membuangnya diam-diam
// (sendMessage resolve + react ✅, tapi audio tidak pernah sampai).
async function tanamCover(buf, track) {
  let coverBuf = null;
  if (track.cover) {
    try {
      const c = await ambilBuffer(track.cover, 2 * 1024 * 1024);
      if (!c.terlaluBesar) coverBuf = c.buf;
    } catch {}
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spotify-cover-"));
  try {
    const masuk = path.join(dir, "masuk.mp3");
    const keluar = path.join(dir, "keluar.mp3");
    fs.writeFileSync(masuk, buf);
    const args = ["-i", masuk];
    if (coverBuf) {
      const coverPath = path.join(dir, "cover.jpg");
      fs.writeFileSync(coverPath, coverBuf);
      args.push("-i", coverPath, "-map", "0:a", "-map", "1:v",
        "-disposition:v", "attached_pic");
    }
    // spotidown.org ngirim M4A (ftyp), bukan MP3: -c copy ke .mp3
    // gagal/ditolak WhatsApp, jadi encode ulang. MP3 asli tetap copy.
    const mp3Asli = buf.slice(0, 3).toString("latin1") === "ID3" ||
      (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
    if (mp3Asli) args.push("-c", "copy");
    else args.push("-c:a", "libmp3lame", "-b:a", "192k",
      ...(coverBuf ? ["-c:v", "copy"] : []));
    args.push("-id3v2_version", "3",
      "-metadata", `title=${track.title || ""}`,
      "-metadata", `artist=${track.artists || ""}`,
      ...(track.album ? ["-metadata", `album=${track.album}`] : []),
      keluar);
    await jalankanFfmpeg(args);
    const hasil = fs.readFileSync(keluar);
    if (hasil.length < 10000) throw new Error("MP3 hasil tanam cover kekecilan");
    return hasil;
  } catch (e) {
    console.error("[SPOTIFY] tanam cover gagal, pakai audio asli:",
      String(e.message || e).slice(0, 200));
    return buf;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function kirimAudioCover(sock, jid, m, track, hasil, sebagaiDokumen) {
  const buf = await tanamCover(hasil.buf, track);
  const fileName = `${track.artists ? track.artists + " - " : ""}${track.title}.mp3`
    .replace(/[\\/:*?"<>|]/g, "").slice(0, 120);
  const dokumen = { document: buf, mimetype: "audio/mpeg", fileName };
  if (sebagaiDokumen || buf.length > 20 * 1024 * 1024) {
    const r = await sock.sendMessage(jid, dokumen, { quoted: m });
    console.log(`[SPOTIFY] dokumen terkirim ${buf.length} byte id=${r?.key?.id || "-"}`);
    return r;
  }
  try {
    const r = await sock.sendMessage(jid,
      { audio: buf, mimetype: "audio/mpeg", ptt: false, fileName }, { quoted: m });
    console.log(`[SPOTIFY] audio polos terkirim ${buf.length} byte id=${r?.key?.id || "-"}`);
    return r;
  } catch (e) {
    console.error("[SPOTIFY] kirim audio polos gagal, fallback dokumen:",
      String(e.message || e).slice(0, 300));
    return sock.sendMessage(jid, dokumen, { quoted: m });
  }
}

// ---------- tampilan ----------
function teksList(daftarJudul, tracks, prefix, catatan) {
  const isi = [judul(daftarJudul), ""];
  tracks.forEach((t, i) => {
    isi.push(`┃ *${i + 1}.* ${t.title}${t.explicit ? " 🅴" : ""}`);
    isi.push(`┃     ${t.artists || "-"} · ${fmtDurasi(t.durationMs)}${t.album ? " · " + t.album : ""}`);
  });
  isi.push("", baris(`Reply list ini pakai nomor buat play, atau ${prefix}spotify play <nomor>`));
  if (catatan) isi.push(baris(catatan));
  return isi.join("\n");
}
function teksBantuan(prefix) {
  return [
    judul("SPOTIFY"),
    "",
    baris("*Search & Play*"),
    `┃ ${prefix}spotify <judul>`,
    `┃ ${prefix}spotify play <judul/link>`,
    `┃ ${prefix}spotify dl <link/judul>`,
    "",
    baris("*Jelajah*"),
    `┃ ${prefix}spotify album <link/judul>`,
    `┃ ${prefix}spotify playlist <link/judul>`,
    `┃ ${prefix}spotify artist <link/nama>`,
    `┃ ${prefix}spotify top · ${prefix}spotify top global`,
    `┃ ${prefix}spotify info <link>`,
    `┃ ${prefix}spotify lirik <judul>`,
    "",
    baris(`Contoh: ${prefix}spotify hindia evaluasi`),
  ].join("\n");
}

async function simpanList(sock, jid, m, who, teks, tracks) {
  const terkirim = await sock.sendMessage(jid, { text: teks }, { quoted: m });
  const data = { tracks, t: Date.now() };
  if (terkirim?.key?.id) lists.set(terkirim.key.id, data);
  listTerakhir.set(`${jid}|${who}`, data);
  return terkirim;
}

async function playTrack(sock, jid, m, balas, track, sebagaiDokumen) {
  if (track.durationMs > 20 * 60 * 1000) throw new Error("Lagunya kepanjangan, maks 20 menit.");
  const hasil = await audioFull(track);
  await kirimAudioCover(sock, jid, m, track, hasil, sebagaiDokumen);
  return hasil;
}

// Reply list pakai nomor tanpa prefix (dipanggil hook index.js).
global.__spotifyReply = async ({ sock, m, jid, teks, balas }) => {
  const ctx = m.message?.extendedTextMessage?.contextInfo;
  const stanzaId = ctx?.stanzaId;
  if (!stanzaId || !lists.has(stanzaId)) return false;
  const data = lists.get(stanzaId);
  if (Date.now() - data.t > EXPIRY_MS) {
    lists.delete(stanzaId);
    await balas("List-nya sudah kedaluwarsa, ketik .spotify lagi ya.");
    return true;
  }
  const nomor = parseInt(String(teks).trim(), 10);
  const track = data.tracks[nomor - 1];
  const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
  if (!track) { await react("❌"); await balas(`Nomornya 1-${data.tracks.length} aja.`); return true; }
  await react("⏳");
  try {
    await playTrack(sock, jid, m, balas, track, false);
    await react("✅");
  } catch (e) {
    console.error("[SPOTIFY]", String(e.message || e).slice(0, 300));
    await react("❌");
    await balas(`❌ Gagal play: ${String(e.message || e).slice(0, 300)}`);
  }
  return true;
};

module.exports = {
  cmd: ["spotify", "spoti", "spotifydl", "spdl"],
  desc: "Spotify search, play, download audio+cover, album/playlist/artist/top",
  owner: false,
  group: false,
  run: async ({ sock, m, jid, text, balas, config }) => {
    const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
    const prefix = config?.prefix || ".";
    const arg = String(text || "").trim();
    if (!arg || /^(help|menu)$/i.test(arg)) return balas(teksBantuan(prefix));
    const who = m.key.participant || m.key.remoteJid;
    const [subMentah, ...sisa] = arg.split(/\s+/);
    const sub = subMentah.toLowerCase();
    const query = sisa.join(" ").trim();
    const SUB = ["play", "dl", "download", "album", "playlist", "artist", "artis",
      "top", "info", "lirik", "lyrics", "search", "cari"];
    const mode = SUB.includes(sub) ? sub : "search";
    const q = mode === "search" && sub !== "search" && sub !== "cari" ? arg : query;

    await react("⏳");
    try {
      if (mode === "search" || mode === "cari") {
        const tracks = await searchTrack(q);
        await simpanList(sock, jid, m, who,
          teksList("SPOTIFY SEARCH", tracks.slice(0, 10), prefix), tracks.slice(0, 10));
      } else if (mode === "album" || mode === "playlist" || mode === "artist" || mode === "artis") {
        const type = mode === "artis" ? "artist" : mode;
        if (!q) { await react("❌"); return balas(`Contoh: ${prefix}spotify ${type} <link/judul>`); }
        let nama, tracks, catatan = null;
        try {
          const entity = await cariEntity(type, q);
          tracks = tracksDariList(entity).slice(0, 20);
          if (!tracks.length) throw new Error("Tracklist-nya kosong");
          nama = bersih(entity.title || entity.name);
          const subJudul = bersih(entity.subtitle || "");
          if (subJudul && type !== "artist") catatan = subJudul;
        } catch (e) {
          if (parseSpotifyLink(q)) throw e;
          ({ nama, tracks, catatan } = await deezerList(type, q));
        }
        await simpanList(sock, jid, m, who,
          teksList(`${type.toUpperCase()} · ${nama}`, tracks, prefix, catatan), tracks);
      } else if (mode === "top") {
        const global_ = /global|dunia/i.test(q);
        const entity = await embedEntity("playlist",
          global_ ? "37i9dQZEVXbMDoHDwVN2tF" : "37i9dQZEVXbObFQZ3JLcXt")
          .catch(() => embedEntity("playlist", "37i9dQZF1DXcBWIGoYBM5M"));
        const tracks = tracksDariList(entity).slice(0, 20);
        await simpanList(sock, jid, m, who,
          teksList(bersih(entity.title || entity.name || "TOP 50"), tracks, prefix), tracks);
      } else if (mode === "info") {
        const link = parseSpotifyLink(q);
        if (!link) { await react("❌"); return balas(`Kasih link Spotify-nya. Contoh: ${prefix}spotify info https://open.spotify.com/track/xxxx`); }
        const entity = await embedEntity(link.type, link.id);
        const cover = coverDari(entity);
        const isi = [judul("SPOTIFY INFO"), "",
          `┃ Tipe    : ${link.type}`,
          `┃ Judul   : ${bersih(entity.title || entity.name)}`];
        if (link.type === "track") {
          const t = trackDariEntity(entity);
          isi.push(`┃ Artis   : ${t.artists}`, `┃ Durasi  : ${fmtDurasi(t.durationMs)}`);
          if (t.release) isi.push(`┃ Rilis   : ${t.release}`);
        } else {
          isi.push(`┃ Oleh    : ${bersih(entity.subtitle || "-")}`,
            `┃ Lagu    : ${(entity.trackList || []).length} track`);
        }
        isi.push(`┃ Link    : ${linkSpotify(link.type, link.id)}`);
        if (cover) {
          await sock.sendMessage(jid, { image: { url: cover }, caption: isi.join("\n") }, { quoted: m })
            .catch(() => balas(isi.join("\n")));
        } else await balas(isi.join("\n"));
      } else if (mode === "lirik" || mode === "lyrics") {
        if (!q) { await react("❌"); return balas(`Contoh: ${prefix}spotify lirik hindia evaluasi`); }
        const x = xaze();
        if (!x?.Search?.lyrics) throw new Error("Pencari lirik tidak tersedia");
        const hasilMentah = await x.Search.lyrics(q);
        const hasil = Array.isArray(hasilMentah) ? hasilMentah[0] : hasilMentah;
        const lirik = String(hasil?.lyrics || hasil?.text || "").trim().slice(0, 3500);
        if (!lirik) throw new Error(`Lirik "${q}" tidak ditemukan`);
        await balas([judul("LIRIK"), "", baris(bersih(hasil.title || q)), "", lirik].join("\n"));
      } else if (mode === "play" || mode === "dl" || mode === "download") {
        if (!q) { await react("❌"); return balas(`Contoh: ${prefix}spotify play hindia evaluasi`); }
        const sisaCd = 10000 - (Date.now() - (cooldown.get(who) || 0));
        if (sisaCd > 0) { await react("❌"); return balas(`Tunggu ${Math.ceil(sisaCd / 1000)} detik lagi ya.`); }
        cooldown.set(who, Date.now());
        let track = null;
        if (/^\d{1,2}$/.test(q)) {
          const data = listTerakhir.get(`${jid}|${who}`);
          track = data && Date.now() - data.t <= EXPIRY_MS ? data.tracks[Number(q) - 1] : null;
          if (!track) { await react("❌"); return balas(`List terakhir tidak ada/kedaluwarsa. Search dulu: ${prefix}spotify <judul>`); }
        } else {
          const link = parseSpotifyLink(q);
          if (link) {
            if (link.type !== "track") {
              const entity = await embedEntity(link.type, link.id);
              const tracks = tracksDariList(entity).slice(0, 20);
              await simpanList(sock, jid, m, who,
                teksList(bersih(entity.title || entity.name), tracks, prefix), tracks);
              await react("✅");
              return;
            }
            track = trackDariEntity(await embedEntity("track", link.id));
          } else {
            track = (await searchTrack(q))[0];
          }
        }
        await playTrack(sock, jid, m, balas, track, mode !== "play");
      }
      await react("✅");
    } catch (e) {
      console.error("[SPOTIFY]", String(e.message || e).slice(0, 300));
      await react("❌");
      return balas(`❌ Spotify gagal: ${String(e.message || e).slice(0, 300)}`);
    }
  },
};
