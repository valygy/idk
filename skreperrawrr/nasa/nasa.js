/**
 * Name: NASA Scraper
 * Creator: VaLen
 * Base: https://nasa.gov
 * Sumber: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * Credit: Daxx https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 * Note: Eror? fix sendiri ya
 *
 * Scraper NASA lengkap, 1 file CommonJS berdiri sendiri (Node 18+,
 * tanpa dependency, pakai fetch bawaan).
 *
 * Sumber data resmi:
 * - nasa.gov WP-JSON  : berita, rilis pers, misi, galeri, event, podcast, cari
 * - science.nasa.gov  : APOD (Astronomy Picture of the Day)
 * - ssd-api.jpl.nasa.gov: asteroid dekat bumi (JPL CAD)
 * - epic.gsfc.nasa.gov  : foto bumi EPIC/DSCOVR
 * - ccmc.gsfc.nasa.gov  : DONKI cuaca antariksa
 * - mars.nasa.gov       : InSight cuaca Mars (data arsip 2020)
 * - images-api.nasa.gov: NASA Image and Video Library
 * - eonet.gsfc.nasa.gov: kejadian alam bumi (EONET)
 *
 * Catatan: semua sumber di atas jalur publik resmi NASA, langsung
 * bisa dipakai tanpa daftar/registrasi apa pun. APOD diambil dari
 * jalur resmi barunya di science.nasa.gov.
 *
 * Contoh pakai:
 *   const nasa = require("./nasa");
 *   const berita = await nasa.getBeritaTerkini(5);
 *   const apod = await nasa.getAPOD();
 *   const foto = await nasa.getImageLibrary("artemis");
 *   const semua = await nasa.getSemua();
 *
 * Daftar fungsi lengkap:
 *   getBeritaTerkini(jumlah)   berita NASA paling baru
 *   getBerita({page,perPage})  daftar berita dengan halaman
 *   getRilisPers({page,perPage})       rilis pers resmi NASA
 *   getFitur({page,perPage})           artikel fitur/cerita NASA
 *   cariBerita(query, perPage)  cari berita & artikel pakai kata kunci
 *   getArtikel(url)            isi artikel penuh dari link nasa.gov
 *   getMisi(search, perPage)    daftar/cari misi NASA
 *   getGaleri({page,perPage})          galeri gambar nasa.gov
 *   getEvent({page,perPage})           event NASA
 *   getPodcast({page,perPage})         episode podcast NASA
 *   getAPOD(tanggal?)          foto astronomi hari ini (atau tanggal
 *                              tertentu format YYYY-MM-DD)
 *   getAPODArsip(jumlah)       APOD beberapa hari terakhir
 *   getImageLibrary(query)     cari foto/video NASA Image Library
 *   getAsteroid()              asteroid dekat bumi minggu ini
 *   getEPIC()                  foto bumi terbaru kamera EPIC/DSCOVR
 *   getCuacaAntariksa()        badai matahari & cuaca antariksa (DONKI)
 *   getCuacaMars()             cuaca Mars arsip InSight (terakhir 2020)
 *   getKejadianBumi()          kejadian alam bumi: badai, gunung, dll
 *   getSemua()                 ambil semuanya sekaligus dalam 1 objek
 *
 * Hasil tiap fungsi sudah dirapikan jadi objek/array bersih
 * (judul, ringkasan, tanggal, link, gambar, dst), HTML mentah
 * dibersihkan otomatis. Respons di-cache 5 menit di memori biar
 * nggak boros request, timeout 20 detik, error dilempar sebagai
 * Error dengan pesan jelas (termasuk kena rate limit 429).
 *
 * Versi bot sora (plugins/tools/nasa.js) command-nya:
 *   .nasa                 tata cara + 3 berita terkini
 *   .nasa berita          5 berita terkini
 *   .nasa cari <query>    cari berita, mis. .nasa cari artemis
 *   .nasa apod            foto astronomi hari ini
 *   .nasa asteroid        asteroid terdekat minggu ini
 *   .nasa bumi            foto bumi terbaru
 *   .nasa misi <nama>     cari misi
 *   .nasa galeri <query>  foto NASA Image Library
 */

"use strict";

const UA = "VaLen-NASA-Scraper/1.0 (+https://github.com/valygy/idk)";
const TIMEOUT_MS = 20000;
const CACHE_MS = 5 * 60 * 1000;
const cache = new Map();

async function ambil(url, opsi = {}) {
  const kunci = url;
  const tersimpan = cache.get(kunci);
  if (!opsi.tanpaCache && tersimpan && Date.now() - tersimpan.waktu < CACHE_MS) {
    return tersimpan.data;
  }
  const kontrol = new AbortController();
  const timer = setTimeout(() => kontrol.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json, text/html;q=0.9, */*;q=0.8" },
      signal: kontrol.signal,
    });
    if (res.status === 429) {
      throw new Error("Kena rate limit NASA (429). Tunggu sebentar lalu coba lagi");
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} saat ambil ${url.split("?")[0]}`);
    const teks = await res.text();
    let data;
    try { data = JSON.parse(teks); } catch { data = teks; }
    cache.set(kunci, { waktu: Date.now(), data });
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function bersihHtml(html = "") {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#8217;/g, "’").replace(/&#8216;/g, "‘")
    .replace(/&#8220;/g, "“").replace(/&#8221;/g, "”")
    .replace(/&#8211;/g, "–").replace(/&#8212;/g, "—").replace(/&#8230;/g, "…")
    .replace(/\s+/g, " ")
    .trim();
}

function gambarDariPost(post) {
  const media = post?._embedded?.["wp:featuredmedia"]?.[0];
  return media?.media_details?.sizes?.large?.source_url
    || media?.media_details?.sizes?.medium_large?.source_url
    || media?.source_url || null;
}

function rapikanPost(post, tipe) {
  return {
    id: post.id,
    tipe: tipe || post.type || "post",
    judul: bersihHtml(post.title?.rendered || ""),
    ringkasan: bersihHtml(post.excerpt?.rendered || ""),
    tanggal: post.date_gmt ? post.date_gmt + "Z" : post.date,
    link: post.link,
    gambar: gambarDariPost(post),
  };
}

const WP = "https://www.nasa.gov/wp-json/wp/v2";
const FIELDS = "_fields=id,date,date_gmt,link,title,excerpt,type,_links,_embedded&_embed=wp:featuredmedia";

async function ambilTipe(tipe, { page = 1, perPage = 10, search = "" } = {}) {
  // Server NASA menyaring post terjadwal SETELAH pagination, jadi
  // per_page=10 bisa balik cuma 1-3 item. Minta lebih lalu potong.
  const minta = Math.min(perPage * 5, 100);
  const q = new URLSearchParams({ page, per_page: minta, orderby: "date", order: "desc" });
  if (search) q.set("search", search);
  const data = await ambil(`${WP}/${tipe}?${q}&${FIELDS}`);
  return (Array.isArray(data) ? data : []).slice(0, perPage).map((p) => rapikanPost(p, tipe));
}

/** Berita terkini nasa.gov (post terbaru). */
async function getBeritaTerkini(limit = 10) {
  return ambilTipe("posts", { perPage: limit });
}

/** Daftar berita nasa.gov dengan pagination. */
async function getBerita({ page = 1, perPage = 10 } = {}) {
  return ambilTipe("posts", { page, perPage });
}

/** Rilis pers resmi NASA. */
async function getRilisPers({ page = 1, perPage = 10 } = {}) {
  return ambilTipe("press-release", { page, perPage });
}

/** Fitur/artikel unggulan NASA. */
async function getFitur({ page = 1, perPage = 10 } = {}) {
  return ambilTipe("feature", { page, perPage });
}

/** Daftar misi NASA, bisa dicari: getMisi("artemis"). */
async function getMisi(search = "", perPage = 10) {
  return ambilTipe("mission", { perPage, search });
}

/** Galeri foto NASA. */
async function getGaleri({ page = 1, perPage = 10 } = {}) {
  return ambilTipe("gallery", { page, perPage });
}

/** Event NASA. */
async function getEvent({ page = 1, perPage = 10 } = {}) {
  return ambilTipe("event", { page, perPage });
}

/** Podcast NASA. */
async function getPodcast({ page = 1, perPage = 10 } = {}) {
  return ambilTipe("podcast", { page, perPage });
}

/** Cari berita/artikel/misi di nasa.gov. */
async function cariBerita(query, perPage = 10) {
  if (!query) throw new Error("cariBerita butuh kata kunci");
  const q = new URLSearchParams({ search: query, per_page: Math.min(perPage, 100), type: "post" });
  const data = await ambil(`${WP}/search?${q}`);
  return (Array.isArray(data) ? data : [])
    .filter((x) => x.subtype !== "hdsnav")
    .map((x) => ({ id: x.id, tipe: x.subtype, judul: bersihHtml(x.title), link: x.url }));
}

/**
 * Ambil isi artikel penuh dari URL nasa.gov / science.nasa.gov
 * (scrape HTML: judul, deskripsi, gambar utama, isi paragraf).
 */
async function getArtikel(url) {
  if (!/^https:\/\/(www\.|science\.)?nasa\.gov\//.test(url || "")) {
    throw new Error("getArtikel hanya menerima URL nasa.gov / science.nasa.gov");
  }
  const html = await ambil(url);
  const meta = (nama) => {
    const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${nama}["'][^>]+content=["']([^"']*)["']`, "i"))
      || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${nama}["']`, "i"));
    return m ? bersihHtml(m[1]) : null;
  };
  const judul = meta("og:title") || bersihHtml((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
  const paragraf = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => bersihHtml(m[1]))
    .filter((t) => t.length > 60);
  return {
    judul,
    deskripsi: meta("og:description") || meta("description"),
    gambar: meta("og:image"),
    tanggal: meta("article:published_time"),
    link: url,
    isi: [...new Set(paragraf)].join("\n\n"),
  };
}

/** APOD hari ini (atau tanggal tertentu "YYYY-MM-DD" dari arsip terbaru). */
async function getAPOD(tanggal) {
  const data = await ambil("https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=25");
  const daftar = Array.isArray(data) ? data : [];
  const item = tanggal ? daftar.find((x) => x.date === tanggal) : daftar[0];
  if (!item) throw new Error(`APOD tanggal ${tanggal} tidak ada di 25 arsip terbaru`);
  return {
    tanggal: item.date,
    judul: bersihHtml(item.title),
    penjelasan: bersihHtml(item.explanation),
    tipeMedia: item.media_type,
    gambar: item.hdurl || null,
    kredit: bersihHtml(item.credit || item.copyright || "") || null,
    link: item.permalink,
  };
}

/** Arsip APOD terbaru (maks 25). */
async function getAPODArsip(jumlah = 10) {
  const data = await ambil("https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=25");
  return (Array.isArray(data) ? data : []).slice(0, jumlah).map((item) => ({
    tanggal: item.date,
    judul: bersihHtml(item.title),
    tipeMedia: item.media_type,
    gambar: item.hdurl || null,
    link: item.permalink,
  }));
}

/** Cari di NASA Image and Video Library. mediaType: image|video|audio */
async function getImageLibrary(query, { mediaType = "image", pageSize = 10 } = {}) {
  if (!query) throw new Error("getImageLibrary butuh kata kunci");
  const q = new URLSearchParams({ q: query, media_type: mediaType, page_size: Math.min(pageSize, 100) });
  const data = await ambil(`https://images-api.nasa.gov/search?${q}`);
  return (data?.collection?.items || []).map((item) => {
    const d = item.data?.[0] || {};
    return {
      id: d.nasa_id,
      judul: d.title,
      deskripsi: bersihHtml(d.description || "").slice(0, 500),
      tanggal: d.date_created,
      pusat: d.center,
      tipeMedia: d.media_type,
      gambar: item.links?.find((l) => l.rel === "preview")?.href || item.links?.[0]?.href || null,
      arsip: item.href,
    };
  });
}

/** Asteroid dekat bumi minggu ini (JPL Close Approach Data). */
async function getAsteroid({ startDate, endDate } = {}) {
  const hari = (d) => d.toISOString().slice(0, 10);
  const mulai = startDate || hari(new Date());
  const akhir = endDate || hari(new Date(Date.now() + 7 * 86400000));
  const dasar = "https://ssd-api.jpl.nasa.gov/cad.api";
  const q = new URLSearchParams({
    "date-min": mulai, "date-max": akhir, "dist-max": "0.05",
    sort: "dist", fullname: "true",
  });
  const [data, pha] = await Promise.all([
    ambil(`${dasar}?${q}`),
    ambil(`${dasar}?${q}&pha=true`).catch(() => null),
  ]);
  const baris = (d) => (d?.data || []).map((r) =>
    Object.fromEntries((d.fields || []).map((f, i) => [f, r[i]])));
  const setPha = new Set(baris(pha).map((x) => x.des));
  const AU_KM = 149597870.7;
  return baris(data).map((a) => {
    const h = Number(a.h);
    // Perkiraan diameter dari magnitudo absolut (albedo 0,14).
    const diameterMeter = Number.isFinite(h)
      ? Math.round((1329 / Math.sqrt(0.14)) * Math.pow(10, -h / 5) * 1000) : 0;
    return {
      tanggal: a.cd,
      id: a.des,
      nama: (a.fullname || a.des || "").trim(),
      berbahaya: setPha.has(a.des),
      diameterMeter,
      kecepatanKmJam: Math.round(Number(a.v_rel || 0) * 3600),
      jarakKm: Math.round(Number(a.dist || 0) * AU_KM),
      link: `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${encodeURIComponent(a.des)}`,
    };
  }).sort((a, b) => a.jarakKm - b.jarakKm);
}

/** Foto bumi full-disc DSCOVR/EPIC terbaru. tipe: natural|enhanced */
async function getEPIC({ tipe = "natural" } = {}) {
  const data = await ambil(`https://epic.gsfc.nasa.gov/api/${tipe}`);
  return (Array.isArray(data) ? data : []).map((x) => {
    const [y, m, d] = x.date.slice(0, 10).split("-");
    return {
      tanggal: x.date,
      keterangan: x.caption,
      gambar: `https://epic.gsfc.nasa.gov/archive/${tipe}/${y}/${m}/${d}/png/${x.image}.png`,
      koordinat: x.centroid_coordinates,
    };
  });
}

/** Notifikasi cuaca antariksa DONKI terbaru. */
async function getCuacaAntariksa() {
  const hari = (d) => d.toISOString().slice(0, 10);
  const q = new URLSearchParams({
    startDate: hari(new Date(Date.now() - 30 * 86400000)),
    endDate: hari(new Date()),
    type: "all",
  });
  const data = await ambil(`https://ccmc.gsfc.nasa.gov/DONKI-API/get/notifications?${q}`);
  return (Array.isArray(data) ? data : [])
    .sort((a, b) => String(b.messageIssueTime).localeCompare(String(a.messageIssueTime)))
    .slice(0, 10).map((x) => ({
    tipe: x.messageType,
    waktu: x.messageIssueTime,
    isi: bersihHtml(x.messageBody || "").slice(0, 800),
    link: x.messageURL,
  }));
}

/** Cuaca Mars InSight (arsip, data terakhir Okt 2020). */
async function getCuacaMars() {
  const data = await ambil("https://mars.nasa.gov/rss/api/?feed=weather&category=insight_temperature&feedtype=json&ver=1.0");
  return (data.sol_keys || []).map((sol) => ({
    sol: Number(sol),
    musim: data[sol]?.Season,
    suhuRataC: data[sol]?.AT?.av ?? null,
    suhuMinC: data[sol]?.AT?.mn ?? null,
    suhuMaxC: data[sol]?.AT?.mx ?? null,
    anginRataMs: data[sol]?.HWS?.av ?? null,
    tekananPa: data[sol]?.PRE?.av ?? null,
    waktuUTC: data[sol]?.First_UTC,
  }));
}

/** Kejadian alam bumi aktif (EONET): badai, kebakaran, gunung, dll. */
async function getKejadianBumi(limit = 10) {
  const data = await ambil(`https://eonet.gsfc.nasa.gov/api/v3/events?limit=${limit}&status=open`);
  return (data.events || []).map((e) => ({
    id: e.id,
    judul: e.title,
    kategori: e.categories?.map((c) => c.title),
    tanggal: e.geometry?.[e.geometry.length - 1]?.date,
    koordinat: e.geometry?.[e.geometry.length - 1]?.coordinates,
    link: e.link,
    sumber: e.sources?.[0]?.url || null,
  }));
}

/** Ambil semuanya sekaligus (yang gagal jadi null + pesan error). */
async function getSemua(opsi = {}) {
  const tugas = {
    beritaTerkini: () => getBeritaTerkini(5),
    rilisPers: () => getRilisPers({ perPage: 5 }),
    apod: () => getAPOD(),
    asteroid: () => getAsteroid(opsi),
    epic: () => getEPIC(opsi),
    cuacaAntariksa: () => getCuacaAntariksa(opsi),
    kejadianBumi: () => getKejadianBumi(5),
  };
  const hasil = {};
  await Promise.all(Object.entries(tugas).map(async ([nama, fn]) => {
    try { hasil[nama] = await fn(); }
    catch (e) { hasil[nama] = { error: e.message }; }
  }));
  return hasil;
}

module.exports = {
  getBeritaTerkini,
  getBerita,
  getRilisPers,
  getFitur,
  getMisi,
  getGaleri,
  getEvent,
  getPodcast,
  cariBerita,
  getArtikel,
  getAPOD,
  getAPODArsip,
  getImageLibrary,
  getAsteroid,
  getEPIC,
  getCuacaAntariksa,
  getCuacaMars,
  getKejadianBumi,
  getSemua,
};

if (require.main === module) {
  (async () => {
    const berita = await getBeritaTerkini(3);
    console.log("BERITA TERKINI:");
    berita.forEach((b) => console.log("-", b.judul, "|", b.link));
    const apod = await getAPOD();
    console.log("\nAPOD:", apod.tanggal, "-", apod.judul, "|", apod.gambar);
  })().catch((e) => { console.error("Error:", e.message); process.exit(1); });
}
