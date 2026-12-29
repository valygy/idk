/**
 * PLUGIN      : ezmaker
 * BASE        : https://api.ezmaker.ai/api/v1/aikit
 * NAME        : EzMaker AI All-in-One (Image)
 * VERSION     : 1.0.0
 * TYPE        : CommonJS (Node 18+)
 * AUTHOR      : VALYGY
 * SCRAPE      : true
 * KATEGORI    : image
 * DESK        : EzMaker AI image tools: objectremover, magiceraser, colorizer,
 *               removebgez, removewmez, enhanceez, upscaleez. Tanpa API key,
 *               tanpa login — pakai endpoint publik aikit dengan header
 *               signing (fp, fp1, x-guide, x-sign, nonce, theme-version).
 *               Kuota gratis harian per identitas bot.
 *
 * COMMAND     :
 *   objectremover <objek>     hapus objek dari foto
 *   magiceraser <objek>       hapus teks/objek
 *   colorizer                 warnai foto hitam putih
 *   removebgez                hapus background (PNG transparan)
 *   removewmez                hapus watermark
 *   enhanceez [0.01-1]        enhance foto (kreativitas)
 *   upscaleez [2/3/4]         upscale foto
 *
 * CARA PAKAI :
 *   Kirim/reply foto dengan caption .<cmd> [argumen]
 *   atau .<cmd> <url gambar> [argumen]
 *
 * Creator: VaLen And DAXXXXXXXXXXX
 * DAX: https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * Sumber: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * Backup: https://whatsapp.com/channel/0029VbExEzGLY6dDHmGgRT1p
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 */

const crypto = require("crypto");
const { URL } = require("url");

const API = "https://api.ezmaker.ai/api/v1/aikit";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const PUB = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCwlO+boC6cwRo3UfXVBadaYwcX
0zKS2fuVNY2qZ0dgwb1NJ+/Q9FeAosL4ONiosD71on3PVYqRUlL5045mvH2K9i8b
AFVMEip7E6RMK6tKAAif7xzZrXnP1GZ5Rijtqdgwh+YmzTo39cuBCsZqK9oEoeQ3
r/myG9S+9cR5huTuFQIDAQAB
-----END PUBLIC KEY-----`;
const BRAND = crypto.createHash("md5").update("ezmaker.ai").digest("hex").substring(8, 24);
const THEME_VERSION = "83EmcUoQTUv50LhNx0VrdcK8rcGexcP35FcZDcpgWsAXEyO4xqL5shCY6sFIWB2Q";
const MAX_BYTES = 20 * 1024 * 1024;
const POLL_INTERVAL = 3000;
const POLL_MAX = 60;

const judul = (t) => `ପ ｡ : ˚ ⊹ ⁺  *${t}* ˚`;
const baris = (t) => `୨ৎ ｡ ˚ ${t}`;
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

function acak() {
  const s = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from({ length: 16 }, () => s[Math.floor(Math.random() * 62)]).join("");
}

function aesCbc(plain, key) {
  const c = crypto.createCipheriv("aes-128-cbc", Buffer.from(key), Buffer.from(key));
  return Buffer.concat([c.update(plain, "utf8"), c.final()]).toString("base64");
}

function rsaEncrypt(secret) {
  return crypto.publicEncrypt(
    { key: PUB, padding: crypto.constants.RSA_PKCS1_PADDING },
    Buffer.from(secret)
  ).toString("base64");
}

function fpBot(config) {
  const owner = config?.owner || config?.ownerNumber || config?.owners?.[0] || "";
  const nomor = config?.nomorBot || config?.botNumber || config?.phoneNumber || config?.botLid || "";
  const id = `sora-ezmaker:${owner}:${nomor}`;
  return crypto.createHash("md5").update(id).digest("hex");
}

function headerFp(config) {
  const secret = acak();
  const fp = fpBot(config);
  return {
    fp,
    fp1: aesCbc(`pixnova:${fp}`, secret),
    "x-guide": rsaEncrypt(secret),
  };
}

function headerUpload() {
  const secret = acak();
  const enc = rsaEncrypt(secret);
  return {
    "x-guide": enc,
    "x-sign": aesCbc(`pixnova:${crypto.randomUUID()}:${enc}`, secret),
  };
}

async function fetchTimeout(url, opts = {}, ms = 60000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

function tipeGambar(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) return { mime: "image/jpeg", ext: "jpg" };
  if (buf[0] === 0x89 && buf[1] === 0x50) return { mime: "image/png", ext: "png" };
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

function bongkar(isi) {
  let cur = isi;
  for (let i = 0; i < 5 && cur && typeof cur === "object"; i++) {
    const dalam = cur.ephemeralMessage?.message || cur.viewOnceMessage?.message
      || cur.viewOnceMessageV2?.message || cur.documentWithCaptionMessage?.message;
    if (!dalam) break;
    cur = dalam;
  }
  return cur || {};
}

function cariMedia(isi) {
  const utama = bongkar(isi);
  const quoted = Object.values(utama).map((v) => v?.contextInfo?.quotedMessage).find(Boolean);
  for (const sumber of [utama, bongkar(quoted)]) {
    if (!sumber || typeof sumber !== "object") continue;
    if (sumber.imageMessage) return { pesan: sumber.imageMessage, jenis: "image" };
    if (sumber.stickerMessage) return { pesan: sumber.stickerMessage, jenis: "sticker" };
    const dok = sumber.documentMessage;
    if (dok && /^image\//i.test(dok.mimetype || "")) return { pesan: dok, jenis: "document" };
  }
  return null;
}

async function loadDownloader() {
  const paths = [
    "@whiskeysockets/baileys",
    "@daxxcloud/baileys",
    "baileys",
    "../../../lib/baileys.js",
    "../../../lib/sora.js",
    "../../../lib/whatsapp.js",
  ];
  for (const p of paths) {
    try {
      const mod = require(p);
      if (mod?.downloadContentFromMessage) return mod.downloadContentFromMessage;
      if (mod?.default?.downloadContentFromMessage) return mod.default.downloadContentFromMessage;
      if (mod?.Utils?.downloadContentFromMessage) return mod.Utils.downloadContentFromMessage;
    } catch {}
  }
  return null;
}

async function unduhMedia(media) {
  const downloadContentFromMessage = await loadDownloader();
  if (!downloadContentFromMessage) {
    throw new Error("tidak bisa load downloadContentFromMessage dari baileys");
  }
  const bagian = [];
  for await (const c of await downloadContentFromMessage(media.pesan, media.jenis)) {
    bagian.push(c);
  }
  const buf = Buffer.concat(bagian);
  if (!buf.length) throw new Error("foto gagal diunduh dari WhatsApp, kirim ulang ya");
  return buf;
}

async function unduhUrl(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { throw new Error("URL-nya tidak valid"); }
  if (host === "localhost" || host.endsWith(".local") || host === "169.254.169.254"
      || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(host)) {
    throw new Error("URL lokal/privat diblokir demi keamanan, kasih URL publik ya");
  }
  const res = await fetchTimeout(url, {
    headers: { "User-Agent": UA, Accept: "image/*,*/*" },
  }, 45000);
  if (!res.ok) throw new Error(`unduh URL HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > MAX_BYTES) throw new Error("gambar dari URL kosong / kegedean (maks 20 MB)");
  return buf;
}

async function unggah(buf, tipe, fnName) {
  const fd = new FormData();
  fd.append("file", new Blob([buf], { type: tipe.mime }), `sora.${tipe.ext}`);
  fd.append("fn_name", fnName);
  fd.append("request_from", "37");
  fd.append("origin_from", BRAND);

  const res = await fetchTimeout(`${API}/upload-img-cdn`, {
    method: "POST",
    headers: {
      Origin: "https://ezmaker.ai",
      Referer: "https://ezmaker.ai/",
      "brand-key": BRAND,
      "User-Agent": UA,
      ...headerUpload(),
    },
    body: fd,
  }, 90000);
  const data = await res.json().catch(() => ({}));
  const path = data?.data?.url || data?.data?.path;
  if (!res.ok || data.code !== 200 || !path) {
    throw new Error(data?.message || `upload gambar HTTP ${res.status}`);
  }
  return path;
}

async function buatTugas(config, input, fnName, callType) {
  const res = await fetchTimeout(`${API}/create`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://ezmaker.ai",
      Referer: "https://ezmaker.ai/",
      "brand-key": BRAND,
      nonce: fnName,
      "theme-version": THEME_VERSION,
      "X-code": String(Date.now()),
      "User-Agent": UA,
      ...headerFp(config),
    },
    body: JSON.stringify({
      fn_name: fnName,
      call_type: callType,
      input,
      request_from: 37,
      origin_from: BRAND,
    }),
  }, 60000);
  const data = await res.json().catch(() => ({}));
  if (data.code === 637) throw new Error("kuota gratis EzMaker hari ini habis, coba lagi besok (reset UTC) ya");
  if (!res.ok || data.code !== 200 || !data.data?.task_id) {
    throw new Error(data?.detail?.message || data?.message || data?.msg || `create HTTP ${res.status}`);
  }
  return data.data;
}

async function tungguHasil(config, tugas, fnName, callTypeBawaan) {
  const callType = tugas.call_type ?? callTypeBawaan;
  const consume = tugas.points_type ?? tugas.point_type ?? 0;
  for (let i = 0; i < POLL_MAX; i++) {
    await tidur(POLL_INTERVAL);
    const res = await fetchTimeout(`${API}/check-status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://ezmaker.ai",
        Referer: "https://ezmaker.ai/",
        "brand-key": BRAND,
        "User-Agent": UA,
        ...headerFp(config),
      },
      body: JSON.stringify({
        task_id: tugas.task_id,
        fn_name: fnName,
        call_type: callType,
        consume_type: consume,
        request_from: 37,
        origin_from: BRAND,
      }),
    }, 30000);
    const data = await res.json().catch(() => ({}));
    if (data.code !== 200) throw new Error(data?.message || `check-status HTTP ${res.status}`);
    const status = data.data?.status;
    if (status === 2) {
      const hasil = Array.isArray(data.data.result_image) ? data.data.result_image[0] : data.data.result_image;
      if (!hasil) throw new Error("EzMaker tidak mengembalikan gambar hasil");
      return /^https?:\/\//.test(hasil) ? hasil : `https://temp.ezmaker.ai/${hasil}`;
    }
    if (status === 3 || status === -1) throw new Error(data.data?.error || "proses di EzMaker gagal");
  }
  throw new Error("timeout menunggu hasil EzMaker (3 menit), coba lagi ya");
}

function dimensiPng(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    return `${buf.readUInt32BE(16)}×${buf.readUInt32BE(20)}`;
  }
  return null;
}

const FITUR = {
  objectremover: {
    judul: "AI Object Remover",
    fn: "demo-object-remover-v1",
    callType: 3,
    modeSumber: "url",
    cara: "Kirim/reply foto dengan caption *.objectremover* <objek yang mau dihapus>, atau *.objectremover* <url gambar> <objek>. Contoh: *.objectremover* hapus orang di belakang",
    ekstra: (sisa) => ({ type: "remover", prompt: sisa || "remove unwanted objects from the photo" }),
  },
  magiceraser: {
    judul: "Magic Eraser AI",
    fn: "demo-magic-eraser",
    callType: 3,
    modeSumber: "url",
    cara: "Kirim/reply foto dengan caption *.magiceraser* <yang mau dihapus>, atau *.magiceraser* <url gambar> <yang mau dihapus>. Contoh: *.magiceraser* hapus tulisan di pojok",
    ekstra: (sisa) => ({ type: "objects", prompt: sisa || "remove unwanted objects and text from the photo" }),
  },
  colorizer: {
    judul: "AI Photo Colorizer",
    fn: "demo-photo-colorizer",
    callType: 3,
    modeSumber: "url",
    cara: "Kirim/reply foto hitam-putih dengan caption *.colorizer*, atau *.colorizer* <url gambar>.",
    ekstra: () => ({}),
  },
  removebgez: {
    judul: "Remove Background EzMaker",
    fn: "remove-bg",
    callType: 3,
    modeSumber: "path",
    cara: "Kirim/reply foto dengan caption *.removebgez*, atau *.removebgez* <url gambar>. Hasil PNG transparan dikirim sebagai gambar + dokumen.",
    ekstra: () => ({}),
    dokumenPng: true,
  },
  removewmez: {
    judul: "Watermark Remover EzMaker",
    fn: "remove-mark",
    callType: 3,
    modeSumber: "url",
    cara: "Kirim/reply foto dengan caption *.removewmez*, atau *.removewmez* <url gambar>.",
    ekstra: () => ({ type: "mark" }),
  },
  enhanceez: {
    judul: "Photo Enhancer EzMaker",
    fn: "enhance-img",
    callType: 1,
    modeSumber: "path",
    cara: "Kirim/reply foto dengan caption *.enhanceez*, atau *.enhanceez* <url gambar>. Opsional angka kreatif 0.01-1, contoh *.enhanceez* 0.5",
    ekstra: (sisa) => {
      const angka = parseFloat(sisa);
      return { creative: Number.isFinite(angka) ? Math.min(1, Math.max(0.01, angka)) : 0.35 };
    },
  },
  upscaleez: {
    judul: "Image Upscaler EzMaker",
    fn: "demo-image-upscaler",
    callType: 3,
    modeSumber: "path",
    cara: "Kirim/reply foto dengan caption *.upscaleez*, atau *.upscaleez* <url gambar>. Opsional skala 2/3/4, contoh *.upscaleez* 4",
    ekstra: (sisa) => {
      const skala = parseFloat(sisa);
      return { scale: [2, 3, 4].includes(skala) ? skala : 2 };
    },
  },
};

function deteksiM(ctx) {
  return ctx?.m || ctx?.msg || ctx?.message || null;
}

function deteksiIsi(ctx) {
  if (ctx?.isi) return ctx.isi;
  const m = deteksiM(ctx);
  if (m?.message) return m.message;
  if (ctx?.quoted) return ctx.quoted;
  return null;
}

function deteksiJid(ctx) {
  return ctx?.jid || ctx?.chat || ctx?.from || deteksiM(ctx)?.key?.remoteJid || null;
}

function deteksiSock(ctx) {
  const cand = [ctx?.sock, ctx?.conn, ctx?.client, ctx?.bot, ctx?.wa, ctx?.waSock];
  for (const s of cand) if (s && typeof s.sendMessage === "function") return s;
  const g = [global?.sock, global?.conn, global?.client, global?.bot, global?.wa, global?.__sock__];
  for (const s of g) if (s && typeof s.sendMessage === "function") return s;
  return null;
}

function deteksiCmd(ctx) {
  const cand = [ctx?.cmd, ctx?.command, ctx?.used, ctx?.trigger, ctx?.cmdName, ctx?.commandName];
  for (const c of cand) {
    if (typeof c === "string" && c.trim()) {
      const cleaned = c.trim().toLowerCase().replace(/^[^\p{L}\p{N}_]+/u, "");
      if (FITUR[cleaned]) return cleaned;
    }
  }
  const m = deteksiM(ctx);
  const body = String(m?.body || m?.text || m?.message?.conversation || m?.message?.extendedTextMessage?.text || "").trim();
  if (body) {
    const firstTok = body.split(/\s+/)[0] || "";
    const cleaned = firstTok.toLowerCase().replace(/^[^\p{L}\p{N}_]+/u, "");
    if (FITUR[cleaned]) return cleaned;
  }
  return "objectremover";
}

module.exports = {
  cmd: ["objectremover", "magiceraser", "colorizer", "removebgez", "removewmez", "enhanceez", "upscaleez"],
  desc: "EzMaker AI image tools: objectremover, magiceraser, colorizer, removebgez, removewmez, enhanceez, upscaleez",
  owner: false,
  group: false,
  run: async (ctx) => {
    const sock = deteksiSock(ctx);
    const m = deteksiM(ctx);
    const jid = deteksiJid(ctx);
    const isi = deteksiIsi(ctx);
    const text = String(ctx?.text || "").trim();
    const balas = ctx?.balas;
    const config = ctx?.config || {};

    const p = config?.prefix || ".";
    const cmdDaxx = deteksiCmd(ctx);
    const fitur = FITUR[cmdDaxx] || FITUR.objectremover;

    const reaksi = async (e) => {
      if (!sock || !jid || !m?.key) return;
      await sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
    };

    const media = isi ? cariMedia(isi) : null;
    const url = text.split(/\s+/).find((t) => /^https?:\/\//i.test(t));
    const sisaTeks = text.replace(url || "", "").trim();

    if (!media && !url) {
      await reaksi("❓");
      if (balas) {
        return balas([
          judul(fitur.judul),
          baris(`Fitur *.${cmdDaxx}* butuh foto dulu ya.`),
          "",
          "Cara pakai:",
          fitur.cara.replaceAll(`.${cmdDaxx}`, `${p}${cmdDaxx}`),
        ].join("\n"));
      }
      return;
    }

    if (balas) {
      await balas(`⏳ *Sedang diproses, mohon tunggu sebentar ya...*\nFitur *.${cmdDaxx}* lagi dikerjakan.`).catch(() => {});
    }

    try {
      const mentah = media ? await unduhMedia(media) : await unduhUrl(url);
      if (mentah.length > MAX_BYTES) throw new Error("fotonya kegedean (maks 20 MB), kompres dulu ya");
      const tipe = tipeGambar(mentah);
      if (!tipe) throw new Error("file-nya bukan gambar yang dikenali (jpg/png/webp)");

      const path = await unggah(mentah, tipe, fitur.fn);
      const sumber = fitur.modeSumber === "path" ? path : `https://temp.ezmaker.ai/${path}`;
      const input = { source_image: sumber, ...fitur.ekstra(sisaTeks), request_from: 37 };

      const tugas = await buatTugas(config, input, fitur.fn, fitur.callType);
      const urlHasil = await tungguHasil(config, tugas, fitur.fn, fitur.callType);

      const resHasil = await fetchTimeout(urlHasil, { headers: { "User-Agent": UA } }, 90000);
      if (!resHasil.ok) throw new Error(`unduh hasil HTTP ${resHasil.status}`);
      const hasil = Buffer.from(await resHasil.arrayBuffer());
      if (!tipeGambar(hasil)) throw new Error("hasil dari EzMaker bukan gambar valid");

      const dim = dimensiPng(hasil);
      const footer = [
        judul(fitur.judul),
        baris(`🖼️ Hasil : *${dim ? dim + " " : ""}PNG*`),
        baris(fitur.dokumenPng
          ? "📎 File PNG asli dikirim sebagai dokumen biar transparansinya tidak hilang"
          : "🛠️ Jalur : *EzMaker*"),
        "",
        `✅ *${fitur.judul}* berhasil dieksekusi.`,
      ].filter(Boolean).join("\n");

      if (!sock || !jid) throw new Error("sock/jid tidak tersedia, tidak bisa kirim gambar");

      await sock.sendMessage(jid, {
        image: hasil,
        caption: footer,
      }, m ? { quoted: m } : {});

      if (fitur.dokumenPng) {
        await sock.sendMessage(jid, {
          document: hasil,
          mimetype: "image/png",
          fileName: `sora-${cmdDaxx}.png`,
          caption: `✅ *${fitur.judul}* — PNG transparan${dim ? " " + dim : ""}`,
        }, m ? { quoted: m } : {}).catch(() => {});
      }

      await reaksi("✅");
    } catch (e) {
      await reaksi("❌");
      if (balas) {
        await balas([
          judul(fitur.judul),
          baris(`❌ *${fitur.judul}* gagal dieksekusi.`),
          "",
          `Error: ${String(e.message || e).slice(0, 400)}`,
          "",
          "Coba lagi nanti ya, atau pakai foto lain.",
        ].join("\n")).catch(() => {});
      }
    }
  },
  _internal: { FITUR, tipeGambar, bongkar, cariMedia, dimensiPng },
};
