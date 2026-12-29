/**
 * Name: EzMaker AI Scraper
 * Creator: VaLen
 * Base: https://ezmaker.ai
 * Sumber: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * Backup: https://whatsapp.com/channel/0029VbExEzGLY6dDHmGgRT1p
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 * Note: Eror? fix sendiri ya
 *
 * Detail code:
 * EzMaker AI adalah editor foto/video AI online gratis (tanpa sign-up di web):
 * hapus background, enhance, upscale, hapus objek/watermark, ganti baju/rambut,
 * foto ke anime/sketsa, image/video generator, talking photo, dll.
 *
 * CATATAN JUJUR: endpoint generate-nya (api.ezmaker.ai /aikit/create) dilindungi
 * tanda tangan fingerprint + Cloudflare Turnstile dari browser, jadi generate
 * TIDAK bisa dipanggil dari scraper/bot tanpa bypass (dan memang tidak dibypass).
 * Yang diambil scraper ini semua data publiknya: daftar tool, detail tool
 * (judul, deskripsi, FAQ, contoh gambar), pencarian tool, dan harga.
 * Buat generate, buka link tool-nya di browser (gratis, tanpa sign-up).
 *
 * Fungsi:
 * - getTools()              daftar semua tool dari sitemap resmi
 * - cariTool(query)         cari tool berdasarkan kata kunci
 * - getToolDetail(slug)     detail tool: judul, deskripsi, FAQ, contoh gambar, link
 * - getPricing()            info halaman harga (judul + deskripsi + link)
 * - getSemua()              semuanya sekaligus
 *
 * Tanpa API key, tanpa dependency (Node 18+, fetch bawaan), cache 10 menit.
 * Contoh:
 *   const ez = require('./ezmaker');
 *   const tools = await ez.getTools();
 *   const detail = await ez.getToolDetail('ai-background-remover');
 */

const BASE = 'https://ezmaker.ai';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const cache = new Map();

async function ambil(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < 10 * 60 * 1000) return hit.v;
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} saat ambil ${url}`);
  const v = await res.text();
  cache.set(url, { t: Date.now(), v });
  return v;
}

const bersih = (s = '') => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const judulDariSlug = (slug) => slug.split('/').pop().replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

async function getTools() {
  const xml = await ambil(`${BASE}/sitemap/en.xml`);
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  return urls
    .map(u => u.replace(BASE, '').replace(/^\/|\/$/g, ''))
    .filter(s => s && !['pricing', 'create'].includes(s))
    .map(slug => ({ slug, nama: judulDariSlug(slug), link: `${BASE}/${slug}/` }));
}

async function cariTool(query) {
  const q = String(query || '').toLowerCase();
  const tools = await getTools();
  return tools.filter(t => t.slug.includes(q.replace(/\s+/g, '-')) || t.nama.toLowerCase().includes(q));
}

async function getToolDetail(slug) {
  slug = String(slug || '').replace(/^\/|\/$/g, '');
  const html = await ambil(`${BASE}/${slug}/`);
  const judul = bersih((html.match(/<title>([^<]*)<\/title>/) || [])[1] || judulDariSlug(slug));
  const deskripsi = bersih((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  let faq = [];
  const faqMatch = html.match(/"@type":"FAQPage"[\s\S]*?"mainEntity":(\[[\s\S]*?\])\s*[,}]/);
  if (faqMatch) {
    try {
      faq = JSON.parse(faqMatch[1]).map(q => ({ tanya: bersih(q.name || ''), jawab: bersih(q.acceptedAnswer?.text || '') })).filter(q => q.tanya);
    } catch {}
  }
  const contoh = [...new Set([...html.matchAll(/https:\/\/temp\.ezmaker\.ai\/[^"'\s)]+/g)].map(m => m[0]))].slice(0, 10);
  return { slug, judul, deskripsi, faq, contoh, link: `${BASE}/${slug}/` };
}

async function getPricing() {
  const html = await ambil(`${BASE}/pricing/`);
  return {
    judul: bersih((html.match(/<title>([^<]*)<\/title>/) || [])[1] || 'Pricing'),
    deskripsi: bersih((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || ''),
    link: `${BASE}/pricing/`,
  };
}

async function getSemua() {
  const [tools, pricing] = await Promise.all([getTools(), getPricing()]);
  return { tools, pricing };
}

module.exports = { getTools, cariTool, getToolDetail, getPricing, getSemua };
