/**
 * Name: Cansas (Canvas Sastra)
 * Creator: VaLen
 * Credit: Daxx https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * Sumber: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * Note: Eror? fix sendiri ya
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 */
// plugins/maker/cansas.js - canvas sastra dua warna kertas
const { createCanvas, GlobalFonts } = require("@napi-rs/canvas");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { downloadContentFromMessage } = require("@whiskeysockets/baileys");

const W = 1080, H = 1440, SPLIT = 720;
const KREM = "#f7f0de", BIRU = "#61778e";
const TEKS_ATAS = "#5a6d84", TEKS_BAWAH = "#f2ead8";
let fontSiap = false;
const bgCache = new Map();

async function siapkanFont() {
  if (fontSiap) return;
  const urls = [
    ["https://cdn.jsdelivr.net/fontsource/fonts/lato@latest/latin-400-italic.ttf", "Cansas"],
    ["https://cdn.jsdelivr.net/fontsource/fonts/lato@latest/latin-700-italic.ttf", "CansasBold"],
  ];
  for (const [url, nama] of urls) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
      if (r.ok) GlobalFonts.register(Buffer.from(await r.arrayBuffer()), nama);
    } catch {}
  }
  fontSiap = true;
}

// acak deterministik biar tekstur konsisten
function rng(seed) { let s = seed; return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); }

// --- tekstur kertas BERKERAK seperti foto referensi ---
// value-noise fbm multi-oktaf: bercak besar + kerak sedang + grain kasar
function hash2(x, y, seed) {
  let n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, seed) {
  let sum = 0, amp = 0.55, f = 1;
  for (let o = 0; o < 5; o++) { sum += amp * vnoise(x * f, y * f, seed + o * 13); f *= 2.13; amp *= 0.55; }
  return sum; // ~0..1.1
}
const clamp255 = (v) => v < 0 ? 0 : v > 255 ? 255 : v;

function tekstur(ctx, y0, h, palet, seed) {
  const img = ctx.createImageData(W, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < W; x++) {
      const nx = x / W, ny = (y0 + y) / H;
      const besar = fbm(nx * 3.2, ny * 3.2, seed);          // bercak cat air besar
      const kerak = fbm(nx * 14, ny * 14, seed + 40);        // kerak sedang
      const halus = fbm(nx * 55, ny * 55, seed + 80);        // pori kertas
      const ridge = 1 - Math.abs(2 * fbm(nx * 7, ny * 7, seed + 120) - 1); // tepi bercak
      const grain = hash2(x, y0 + y, seed + 200) - 0.5;     // grain kasar per piksel
      let t = (besar - 0.52) * palet.kuatBesar + (kerak - 0.52) * palet.kuatKerak
            + (halus - 0.52) * palet.kuatHalus;
      // noda: area fbm rendah jadi bercak gelap/coklat, tinggi jadi terang pucat
      const gr = grain * palet.grain;
      let r = palet.dasar[0] + t * palet.arah[0] + gr;
      let g = palet.dasar[1] + t * palet.arah[1] + gr;
      let b = palet.dasar[2] + t * palet.arah[2] + gr;
      if (besar < palet.nodaBawah) {
        const k = (palet.nodaBawah - besar) * palet.nodaKuat;
        r += (palet.noda[0] - r) * k; g += (palet.noda[1] - g) * k; b += (palet.noda[2] - b) * k;
      }
      if (ridge > 0.93) { const k = (ridge - 0.93) * palet.tepiKuat; r -= k; g -= k; b -= k * 0.8; }
      // serat kertas horizontal samar
      const serat = Math.sin((y0 + y) * 1.7 + fbm(nx * 20, ny * 20, seed + 160) * 9) * palet.serat;
      const i = (y * W + x) * 4;
      d[i] = clamp255(r + serat); d[i + 1] = clamp255(g + serat); d[i + 2] = clamp255(b + serat); d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, y0);
  const r = rng(seed + 999);
  // bintik kerak coklat/gelap + bintik terang
  for (let i = 0; i < palet.bintik; i++) {
    const x = r() * W, y = y0 + r() * h, rad = 0.6 + r() * 2.6;
    ctx.fillStyle = r() > 0.45 ? palet.bintikGelap : palet.bintikTerang;
    ctx.beginPath(); ctx.ellipse(x, y, rad, rad * (0.5 + r() * 0.7), r() * 3, 0, 7); ctx.fill();
  }
  // serat panjang kasar
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 450; i++) {
    const x = r() * W, y = y0 + r() * h, l = 6 + r() * 26, a = (r() - 0.5) * 0.9;
    ctx.strokeStyle = r() > 0.5 ? palet.bintikGelap : palet.bintikTerang;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  // bercak kerak besar tidak rata (tumpukan elips alpha)
  for (let i = 0; i < 38; i++) {
    const x = r() * W, y = y0 + r() * h, rad = 25 + r() * 130;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, r() > 0.5 ? palet.bercakGelap : palet.bercakTerang);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gr;
    ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.55 + r() * 0.6); ctx.translate(-x, -y);
    ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); ctx.restore();
  }
}
const PALET_KREM = {
  dasar: [244, 236, 216], arah: [120, 105, 70],
  kuatBesar: 0.42, kuatKerak: 0.34, kuatHalus: 0.20, grain: 22, serat: 3,
  nodaBawah: 0.42, nodaKuat: 0.65, noda: [214, 196, 158], tepiKuat: 45,
  bintik: 6500, bintikGelap: "rgba(175,152,108,0.22)", bintikTerang: "rgba(255,252,240,0.25)",
  bercakGelap: "rgba(202,182,140,0.16)", bercakTerang: "rgba(255,250,232,0.16)",
};
const PALET_BIRU = {
  dasar: [96, 118, 142], arah: [150, 155, 150],
  kuatBesar: 0.62, kuatKerak: 0.42, kuatHalus: 0.22, grain: 24, serat: 3,
  nodaBawah: 0.44, nodaKuat: 0.8, noda: [66, 84, 106], tepiKuat: 60,
  bintik: 6500, bintikGelap: "rgba(48,64,84,0.24)", bintikTerang: "rgba(198,214,228,0.22)",
  bercakGelap: "rgba(54,72,94,0.20)", bercakTerang: "rgba(172,192,212,0.18)",
};


// --- warna background bawah (preset + hex bebas) ---
const WARNA_PRESET = {
  biru: "#61778e", hijau: "#5f7d5a", pink: "#b76e79", ungu: "#6b5b95",
  coklat: "#7a5c48", hitam: "#3a3a40", merah: "#9e4a4a", tosca: "#4f7d7a",
  abu: "#6e6e73", oranye: "#b0713f", kuning: "#b39a4a", navy: "#3d4e6b",
};
function hexKeRgb(hex) {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function gelapkan([r, g, b], f) { return [Math.round(r * f), Math.round(g * f), Math.round(b * f)]; }
function terangkan([r, g, b], f) { return [r, g, b].map((v) => Math.round(v + (255 - v) * f)); }
const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;
function paletDariWarna(hex) {
  if (hex === WARNA_PRESET.biru) return PALET_BIRU;
  const dasar = hexKeRgb(hex);
  const gelap = gelapkan(dasar, 0.62), terang = terangkan(dasar, 0.55);
  return {
    dasar, arah: [150, 150, 150],
    kuatBesar: 0.62, kuatKerak: 0.42, kuatHalus: 0.22, grain: 24, serat: 3,
    nodaBawah: 0.44, nodaKuat: 0.8, noda: gelap, tepiKuat: 60,
    bintik: 6500, bintikGelap: rgba(gelapkan(dasar, 0.5), 0.24), bintikTerang: rgba(terang, 0.22),
    bercakGelap: rgba(gelap, 0.20), bercakTerang: rgba(terang, 0.18),
  };
}
function warnaTeksBawah(hex) {
  const [r, g, b] = hexKeRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? "#4a4234" : TEKS_BAWAH;
}
function warnaTeksAtas(hex) {
  if (hex === WARNA_PRESET.biru) return TEKS_ATAS;
  const [r, g, b] = gelapkan(hexKeRgb(hex), 0.82);
  return `rgb(${r},${g},${b})`;
}
function parseWarna(isi) {
  let warna = WARNA_PRESET.biru, nama = "biru";
  const re = /--warna(?:=|\s+)(#[0-9a-fA-F]{6}|[a-zA-Z]+)/g;
  let cocok;
  while ((cocok = re.exec(isi))) {
    const v = cocok[1].toLowerCase();
    if (v.startsWith("#")) { warna = v; nama = v; }
    else if (WARNA_PRESET[v]) { warna = WARNA_PRESET[v]; nama = v; }
    else throw new Error(`warna "${v}" tidak dikenal. Pilihan: ${Object.keys(WARNA_PRESET).join(", ")}, atau hex mis. --warna #7a4a8e`);
  }
  isi = isi.replace(/--warna(?:=|\s+)(#[0-9a-fA-F]{6}|[a-zA-Z]+)/g, " ").replace(/\s+/g, " ").trim();
  return { isi, warna, nama };
}

const FONT = 41;
function ukur(ctx, seg) {
  ctx.font = `${seg.b ? "" : ""}${FONT}px ${seg.b ? "CansasBold" : "Cansas"}, sans-serif`;
  return ctx.measureText(seg.t).width;
}
// seg: {t, b:bold, u:underline}; x = kiri, atau kanan=true -> x = tepi kanan
function gambarBaris(ctx, segs, x, y, warna, kanan) {
  const lebar = segs.reduce((a, s) => a + ukur(ctx, s), 0);
  let cx = kanan ? x - lebar : x;
  ctx.fillStyle = warna; ctx.textBaseline = "alphabetic";
  for (const s of segs) {
    ctx.font = `${FONT}px ${s.b ? "CansasBold" : "Cansas"}, sans-serif`;
    ctx.fillText(s.t, cx, y);
    const w = ctx.measureText(s.t).width;
    if (s.u) {
      ctx.fillRect(cx + 1, y + 7, w - 2, 2.4);
    }
    cx += w;
  }
}
const S = (t, b, u) => ({ t, b: !!b, u: !!u });

// layout persis referensi (koordinat skala 1080x1440)
const CONTOH = [
  { x: 82, y: 128, s: [S("Bagaimana harimu", 0, 1), S("?")] },
  { x: 82, y: 190, s: [S("Di sini ada yang "), S("merindukanmu.", 1)] },
  { x: 278, y: 308, s: [S("Lucu, ya, "), S("bagaimana", 0, 1), S(" "), S("seseorang", 0, 1), S(" "), S("bisa", 0, 1)] },
  { x: 998, y: 370, kanan: 1, s: [S("begitu istimewa.", 1)] },
  { x: 82, y: 510, s: [S("Bahkan ", 1), S("tanpa melakukan apa-apa", 0, 1), S(",")] },
  { x: 278, y: 638, s: [S("kehadirannya saja sudah cukup "), S("membuat", 0, 1)] },
  { x: 998, y: 700, kanan: 1, s: [S("hari", 0, 1), S(" "), S("terasa berbeda.", 1)] },
  { x: 82, y: 828, s: [S("Aku "), S("harap", 0, 1), S(" kau "), S("tahu", 0, 1), S(",")] },
  { x: 278, y: 958, s: [S("ada "), S("seseorang ", 1), S("yang selalu punya alasan", 0, 1)] },
  { x: 998, y: 1020, kanan: 1, s: [S("untuk", 0, 1), S(" "), S("mengagumimu,", 1)] },
  { x: 82, y: 1162, s: [S("dan", 0, 1), S(" "), S("alasan ", 1), S("itu", 0, 1), S(" "), S("sederhana ", 1), S("saja", 0, 1), S(":")] },
  { x: 278, y: 1292, s: [S("sebab baginya", 0, 1), S(", tak ada yang lebih")] },
  { x: 998, y: 1354, kanan: 1, s: [S("istimewa ", 1), S("daripada", 0, 1), S(" "), S("dirimu.", 1)] },
];

function bungkus(ctx, teks, maks) {
  const kata = teks.split(/\s+/).filter(Boolean);
  const baris = []; let kini = [];
  for (const k of kata) {
    const coba = [...kini, k].join(" ");
    ctx.font = `${FONT}px Cansas, sans-serif`;
    if (ctx.measureText(coba).width > maks && kini.length) { baris.push(kini); kini = [k]; }
    else kini.push(k);
  }
  if (kini.length) baris.push(kini);
  return baris;
}

// pola bold/underline bergantian meniru referensi
function gayaKata(kata, i) {
  const bersih = kata.replace(/[^\p{L}-]/gu, "");
  if (i % 7 === 3 && bersih.length > 5) return { b: 1 };
  if (i % 4 === 1) return { u: 1 };
  return {};
}

function barisGenerik(ctx, teks) {
  // titik/tanda seru/tanya = kalimat baru (paragraf), koma = frasa lanjutan menjorok
  const kalimat = teks.replace(/\s+/g, " ").trim()
    .split(/(?<=[.?!])\s+/).filter(Boolean);
  const semua = [];
  let idx = 0;
  kalimat.forEach((kal, ki) => {
    const frasa = kal.split(/(?<=,)\s+/).filter(Boolean);
    frasa.forEach((fr, fi) => {
      const potong = bungkus(ctx, fr, W - 420 - 82);
      potong.forEach((kata, pi) => {
        const segs = [];
        kata.forEach((k, i) => {
          const g = gayaKata(k, idx++);
          segs.push(S(k, g.b, g.u));
          if (i < kata.length - 1) segs.push(S(" "));
        });
        const terakhir = fi === frasa.length - 1 && pi === potong.length - 1;
        semua.push({
          segs,
          indent: fi === 0 && pi === 0 ? (ki % 3 === 1 ? 278 : 82) : 278,
          kanan: terakhir && ki % 3 === 2,
        });
      });
    });
    semua.push({ jeda: 56 }); // pindah paragraf setelah titik
  });
  return semua;
}

async function renderCansas(teks, tanda, warna = WARNA_PRESET.biru) {
  await siapkanFont();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  if (!bgCache.has(warna)) {
    const bgBaru = createCanvas(W, H);
    const bctx = bgBaru.getContext("2d");
    tekstur(bctx, 0, SPLIT, PALET_KREM, 12345);
    tekstur(bctx, SPLIT, H - SPLIT, paletDariWarna(warna), 67890);
    // tepi bawah biru lebih gelap seperti foto
    const g = bctx.createLinearGradient(0, SPLIT, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(20,32,46,0.28)");
    bctx.fillStyle = g; bctx.fillRect(0, SPLIT, W, H - SPLIT);
    const g2 = bctx.createLinearGradient(0, 0, W, 0);
    g2.addColorStop(0, "rgba(90,70,40,0.10)"); g2.addColorStop(0.12, "rgba(0,0,0,0)");
    g2.addColorStop(0.88, "rgba(0,0,0,0)"); g2.addColorStop(1, "rgba(90,70,40,0.12)");
    bctx.fillStyle = g2; bctx.fillRect(0, 0, W, SPLIT);
    bgCache.set(warna, bgBaru);
  }
  ctx.drawImage(bgCache.get(warna), 0, 0);
  const teksAtas = warnaTeksAtas(warna), teksBawah = warnaTeksBawah(warna);

  if (!teks) {
    for (const b of CONTOH) gambarBaris(ctx, b.s, b.x, b.y, b.y < SPLIT ? teksAtas : teksBawah, b.kanan);
  } else {
    const baris = barisGenerik(ctx, teks);
    const isi = baris.filter((b) => b && b.segs).length;
    const jeda = baris.length - isi;
    const totalTinggi = isi * 62 + jeda * 56;
    let y = isi <= 6 ? 190 : Math.max(120, (H - totalTinggi) / 2 + 40);
    for (const b of baris) {
      if (!b || b.jeda) { y += (b && b.jeda) || 56; continue; }
      const warnaBaris = y < SPLIT ? teksAtas : teksBawah;
      if (b.kanan) gambarBaris(ctx, b.segs, 998, y, warnaBaris, true);
      else gambarBaris(ctx, b.segs, b.indent, y, warnaBaris, false);
      y += 62;
    }
  }
  ctx.font = `italic 30px Cansas, sans-serif`;
  ctx.fillStyle = teksBawah; ctx.textAlign = "right";
  ctx.fillText("-" + (tanda || "Skykys") + ".", W - 36, H - 30);
  ctx.textAlign = "left";
  return canvas.toBuffer("image/png");
}

// --- musik: reply audio -> video gambar cansas + audio ---
function ambilNodeAudio(m) {
  const utama = m?.message || {};
  const quoted =
    utama?.extendedTextMessage?.contextInfo?.quotedMessage ||
    Object.values(utama).find((v) => v?.contextInfo?.quotedMessage)?.contextInfo?.quotedMessage;
  const buka = (isi) => isi?.viewOnceMessageV2?.message || isi?.ephemeralMessage?.message || isi;
  for (const sumber of [buka(quoted), buka(utama)]) {
    if (!sumber) continue;
    if (sumber.audioMessage) return { node: sumber.audioMessage, tipe: "audio" };
    if (sumber.documentMessage && /^audio\//.test(sumber.documentMessage.mimetype || ""))
      return { node: sumber.documentMessage, tipe: "document" };
  }
  return null;
}
async function unduhAudio(m) {
  const ketemu = ambilNodeAudio(m);
  if (!ketemu) return null;
  const chunks = []; let total = 0;
  for await (const c of await downloadContentFromMessage(ketemu.node, ketemu.tipe)) {
    total += c.length;
    if (total > 20 * 1024 * 1024) throw new Error("audio maksimal 20 MB ya.");
    chunks.push(c);
  }
  const buf = Buffer.concat(chunks);
  if (!buf.length) throw new Error("audio tidak terbaca, coba kirim ulang.");
  return buf;
}
function ffmpegBin() {
  try { const b = require("ffmpeg-static"); if (b && fs.existsSync(b)) return b; } catch {}
  return "ffmpeg";
}

// --- crop audio: --mulai 0:30 --sampai 1:00 / --durasi 15 ---
function parseWaktu(v, nama) {
  const t = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(t)) return parseFloat(t);
  const m = t.match(/^(?:(\d+):)?([0-5]?\d):([0-5]\d(?:\.\d+)?)$/);
  if (m) return (parseInt(m[1] || "0", 10) * 3600) + (parseInt(m[2], 10) * 60) + parseFloat(m[3]);
  throw new Error(`format ${nama} salah, contoh --mulai 0:30 --sampai 1:00 atau --mulai 30 --sampai 60`);
}
function parseCrop(isi) {
  const crop = {};
  const re = /--(mulai|sampai|durasi)(?:=|\s+)([0-9:.]+)/g;
  let cocok;
  while ((cocok = re.exec(isi))) crop[cocok[1]] = parseWaktu(cocok[2], "--" + cocok[1]);
  if (/--(mulai|sampai|durasi)\b/.test(isi) && !Object.keys(crop).length)
    throw new Error("format crop salah, contoh --mulai 0:30 --sampai 1:00");
  isi = isi.replace(/--(mulai|sampai|durasi)(?:=|\s+)[0-9:.]+/g, " ").replace(/\s+/g, " ").trim();
  return { isi, crop: Object.keys(crop).length ? crop : null };
}
function durasiAudio(audPath) {
  return new Promise((resolve) => {
    const proc = spawn(ffmpegBin(), ["-i", audPath], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    proc.stderr.on("data", (d) => { err += d; });
    proc.on("error", () => resolve(null));
    proc.on("close", () => {
      const m = err.match(/Duration: (\d+):(\d+):([\d.]+)/);
      resolve(m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : null);
    });
  });
}
async function buatVideoMusik(imgPng, audioBuf, crop) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "cansas-"));
  try {
    const imgPath = path.join(dir, "cansas.png");
    const audPath = path.join(dir, "musik.audio");
    const outPath = path.join(dir, "cansas.mp4");
    await fs.promises.writeFile(imgPath, imgPng);
    await fs.promises.writeFile(audPath, audioBuf);
    const totalAudio = await durasiAudio(audPath);
    let mulai = 0, dur = totalAudio ? Math.min(totalAudio, 60) : 60;
    if (crop) {
      mulai = crop.mulai || 0;
      if (crop.sampai != null && crop.durasi != null)
        throw new Error("pakai --sampai atau --durasi saja, jangan dua-duanya.");
      const sampai = crop.sampai != null ? crop.sampai : (crop.durasi != null ? mulai + crop.durasi : null);
      if (sampai != null) dur = sampai - mulai;
      if (!(dur > 0)) throw new Error("--sampai harus lebih besar dari --mulai ya.");
      if (dur > 60) throw new Error("potongan audio maksimal 60 detik ya.");
      if (totalAudio && mulai >= totalAudio)
        throw new Error(`--mulai kelewatan, audionya cuma ${Math.round(totalAudio)} detik.`);
      if (totalAudio && mulai + dur > totalAudio + 0.5)
        throw new Error(`--sampai kelewatan, audionya cuma ${Math.round(totalAudio)} detik.`);
    }
    const fade = dur > 1.2
      ? `afade=t=in:st=0:d=0.5,afade=t=out:st=${Math.max(0, dur - 0.5).toFixed(2)}:d=0.5`
      : null;
    await new Promise((resolve, reject) => {
      const args = ["-y", "-loop", "1", "-framerate", "30", "-i", imgPath];
      if (mulai > 0) args.push("-ss", String(mulai));
      args.push("-i", audPath, "-t", String(dur),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k");
      if (fade) args.push("-af", fade);
      args.push("-shortest", "-movflags", "+faststart", outPath);
      const proc = spawn(ffmpegBin(), args, { stdio: ["ignore", "ignore", "pipe"] });
      let err = "";
      proc.stderr.on("data", (d) => { err += d; });
      proc.on("error", (e) => reject(new Error("ffmpeg tidak jalan: " + e.message)));
      proc.on("close", (code) => code === 0 ? resolve() : reject(new Error("ffmpeg gagal: " + err.slice(-300))));
    });
    return await fs.promises.readFile(outPath);
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const TATA_CARA = `📜 *Cansas (Canvas Sastra)*
Bikin gambar puisi kertas dua warna berkerak.

*Cara pakai:*
• .cansas contoh
  Puisi contoh seperti foto referensi.
• .cansas <teks kamu>
  Teks sendiri, maks 600 karakter.
• .cansas <teks> | Nama
  Tanda tangan pakai nama itu.
• .cansas <teks> --warna pink
  Ganti warna background bawah.
  Pilihan: ${Object.keys(WARNA_PRESET).join(", ")}
  Warna bebas: --warna #7a4a8e
• Reply audio/lagu + .cansas <teks>
  Hasilnya video gambar cansas + musiknya (maks 60 detik).
  Reply audio + .cansas contoh juga bisa.
• Crop musiknya: --mulai 0:30 --sampai 1:00
  Ambil potongan audio dari detik 30 sampai 1 menit.
  Bisa juga --mulai 30 --durasi 15 (mulai detik 30, panjang 15 detik).

*Aturan titik & koma:*
• Titik (.) di akhir kalimat = pindah baris/paragraf baru.
• Koma (,) = jeda, baris lanjutannya menjorok kayak puisi.
  Contoh: .cansas Bagaimana harimu? Di sini ada yang merindukanmu, dan selalu menunggumu.

*Contoh:*
.cansas Bagaimana harimu? Di sini ada yang merindukanmu. | VaLen
.cansas selamat malam, semoga mimpimu indah --warna ungu

© Creator: VaLen`;

const jedaUser = new Map();
module.exports = {
  cmd: ["cansas", "canvassastra"],
  desc: "canvas sastra, .cansas contoh/<teks> [--warna pink] [| nama], reply audio jadi video",
  owner: false,
  group: false,
  renderCansas,
  buatVideoMusik,
  parseWarna,
  parseCrop,
  run: async ({ sock, m, jid, balas, text }) => {
    const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
    let isiAwal = (text || "").trim();
    const adaAudio = !!ambilNodeAudio(m);
    // tanpa argumen dan tanpa reply audio -> tata cara, bukan foto
    if (!isiAwal && !adaAudio) return balas(TATA_CARA);
    const who = m.key.participant || m.key.remoteJid;
    const sisa = (jedaUser.get(who) || 0) - Date.now();
    if (sisa > 0) { await react("❌"); return balas(`Tunggu ${Math.ceil(sisa / 1000)} detik lagi ya.`); }
    try {
      await react("⏳");
      jedaUser.set(who, Date.now() + 10000);
      const { isi: tanpaWarna, warna } = parseWarna(isiAwal);
      const { isi: tanpaCrop, crop } = parseCrop(tanpaWarna);
      if (crop && !adaAudio) throw new Error("--mulai/--sampai buat crop musik, reply audionya dulu ya.");
      let isi = tanpaCrop;
      let tanda = null;
      if (isi.includes("|")) {
        const [a, b] = isi.split("|");
        isi = a.trim(); tanda = (b || "").trim().slice(0, 30) || null;
      }
      const contoh = /^contoh$/i.test(isi) || (!isi && adaAudio);
      if (!contoh && !isi) { await react("✅"); return balas(TATA_CARA); }
      if (isi.length > 600) throw new Error("teks maksimal 600 karakter ya.");
      const img = await renderCansas(contoh ? null : isi, tanda || (contoh ? "Skykys" : "VaLen"), warna);
      const audio = adaAudio ? await unduhAudio(m) : null;
      if (audio) {
        const video = await buatVideoMusik(img, audio, crop);
        await sock.sendMessage(jid, { video, mimetype: "video/mp4", caption: "📜 Cansas\n© Creator: VaLen" }, { quoted: m });
      } else {
        await sock.sendMessage(jid, { image: img, caption: "📜 Cansas\n© Creator: VaLen" }, { quoted: m });
      }
      await react("✅");
    } catch (err) {
      console.error("[CANSAS]", err);
      await react("❌");
      return balas(`Gagal bikin cansas: ${err?.message || err}`);
    }
  },
};
