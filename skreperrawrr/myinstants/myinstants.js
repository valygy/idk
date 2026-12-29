/**
 * Name: MyInstants Scraper
 * Creator: VaLen
 * Base: https://www.myinstants.com
 * Sumber: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * Credit: Daxx https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 * Note: Eror? fix sendiri ya
 *
 * Scraper MyInstants (web sound meme / instant buttons), 1 file
 * CommonJS berdiri sendiri (Node 18+, tanpa dependency, pakai
 * fetch bawaan, tanpa API key).
 *
 * Sumber data: halaman publik myinstants.com (search, trending,
 * recent, categories, halaman detail sound). Link MP3 langsung
 * diambil dari tombol play tiap sound.
 *
 * Contoh pakai:
 *   const myins = require("./myinstants");
 *   const hasil = await myins.cariSound("meme");
 *   const trending = await myins.getTrending();
 *   const buffer = await myins.downloadSound(hasil[0]);
 *
 * Daftar fungsi lengkap:
 *   cariSound(query, page?)    cari sound pakai kata kunci
 *   getTrending(page?)         sound trending sekarang
 *   getTerbaru(page?)          sound paling baru diupload
 *   getTerpopuler(page?)       sound populer (halaman trending lanjutan)
 *   getKategori()              daftar semua kategori
 *   getSoundKategori(nama, page?)  sound di dalam kategori
 *   getDetail(urlAtauSlug)     detail sound + link MP3 + uploader
 *   downloadSound(sound)       download MP3 jadi Buffer
 *   getSemua()                 trending + terbaru + kategori sekaligus
 *
 * Hasil tiap sound: { judul, slug, url, mp3, warna }.
 * Respons di-cache 5 menit, timeout 20 detik, jeda antar request
 * dijaga biar nggak kena rate limit.
 */

const BASE = "https://www.myinstants.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const cache = new Map();
let lastFetch = 0;

async function ambil(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < 5 * 60 * 1000) return hit.v;
  const jeda = 400 - (Date.now() - lastFetch);
  if (jeda > 0) await new Promise((r) => setTimeout(r, jeda));
  lastFetch = Date.now();
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`MyInstants HTTP ${res.status} buat ${url}`);
  const teks = await res.text();
  cache.set(url, { t: Date.now(), v: teks });
  return teks;
}

function bersih(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}

function parseSound(html) {
  const hasil = [];
  const blok = html.split('class="instant"').slice(1);
  for (const b of blok) {
    const play = b.match(/onclick="play\('([^']+\.mp3)'/);
    const link = b.match(/href="\/en\/instant\/([^"/]+)\/" class="instant-link[^"]*">([^<]+)</);
    if (!play || !link) continue;
    const warna = (b.match(/background-color:(#[0-9a-fA-F]{3,8})/) || [])[1] || null;
    hasil.push({
      judul: bersih(link[2]),
      slug: link[1],
      url: `${BASE}/en/instant/${link[1]}/`,
      mp3: play[1].startsWith("http") ? play[1] : BASE + play[1],
      warna,
    });
  }
  return hasil;
}

async function cariSound(query, page = 1) {
  if (!query) throw new Error("Kata kuncinya kosong");
  const html = await ambil(`${BASE}/en/search/?name=${encodeURIComponent(query)}&page=${page}`);
  return parseSound(html);
}

async function getTrending(page = 1) {
  return parseSound(await ambil(`${BASE}/en/index/us/?page=${page}`));
}

async function getTerbaru(page = 1) {
  return parseSound(await ambil(`${BASE}/en/recent/?page=${page}`));
}

async function getTerpopuler(page = 1) {
  return getTrending(page + 1);
}

async function getKategori() {
  const html = await ambil(`${BASE}/en/index/us/`);
  const set = new Map();
  for (const m of html.matchAll(/href="\/en\/categories\/([^"/]+)\/"/g)) {
    const nama = decodeURIComponent(m[1].replace(/&amp;/g, "&"));
    set.set(nama, { nama, url: `${BASE}/en/categories/${m[1]}/us/` });
  }
  return [...set.values()];
}

async function getSoundKategori(nama, page = 1) {
  const slug = encodeURIComponent(String(nama).toLowerCase());
  return parseSound(await ambil(`${BASE}/en/categories/${slug}/us/?page=${page}`));
}

async function getDetail(urlAtauSlug) {
  const url = /^https?:/.test(urlAtauSlug) ? urlAtauSlug : `${BASE}/en/instant/${urlAtauSlug}/`;
  const html = await ambil(url);
  const judul = bersih((html.match(/<title>([^<]+)/) || [])[1] || "").replace(/\s*-\s*Instant Sound.*$/i, "");
  const mp3Path = (html.match(/onclick="play\('([^']+\.mp3)'/) || [])[1];
  const uploader = bersih((html.match(/Uploaded by ([^.<]+)/) || [])[1] || "") || null;
  const deskripsi = bersih((html.match(/<meta name="description" content="([^"]+)"/) || [])[1] || "") || null;
  return {
    judul,
    url,
    mp3: mp3Path ? (mp3Path.startsWith("http") ? mp3Path : BASE + mp3Path) : null,
    uploader,
    deskripsi,
    terkait: parseSound(html).slice(0, 10),
  };
}

async function downloadSound(sound) {
  const mp3 = typeof sound === "string" ? sound : sound && sound.mp3;
  if (!mp3) throw new Error("Link MP3-nya nggak ada");
  const res = await fetch(mp3, { headers: { "User-Agent": UA, Referer: BASE + "/" }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Download MP3 gagal HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function getSemua() {
  const [trending, terbaru, kategori] = await Promise.all([getTrending(), getTerbaru(), getKategori()]);
  return { trending, terbaru, kategori };
}

module.exports = { cariSound, getTrending, getTerbaru, getTerpopuler, getKategori, getSoundKategori, getDetail, downloadSound, getSemua };
