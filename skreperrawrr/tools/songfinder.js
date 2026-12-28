/**
© 𝗡𝗮𝗺𝗲 : Song Finder
© 𝗖𝗿𝗲𝗮𝘁𝗼𝗿 : VaLen
© 𝗕𝗮𝘀𝗲 : https://www.shazam(.)com
© 𝗦𝘂𝗺𝗯𝗲𝗿 : https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
✎ 𝗡𝗼𝘁𝗲 : Eror? fix sendiri ya
**/

// Song Finder: reply audio/VN/video berisi lagu, bot mengidentifikasi
// lagunya via fingerprint Shazam (shazamio-core) lalu mengirim info +
// link Spotify/YouTube/Apple Music/Deezer/Shazam.
// Command: xsongfinder (reply audio) | alias xfindsong, xshazam, xlaguapa
import axios from "axios";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { randomUUID } from "crypto";
import { recognizeBytes } from "shazamio-core";
import ffmpegPath from "ffmpeg-static";
import { downloadContentFromMessage } from "../../lib/baileys.valen";
import { contextInfo } from "../../lib/tools.valen";

const MAKS_BYTES = 25 * 1024 * 1024;
const JEDA_MS = 10000;
const terakhirPakai = new Map();

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- ambil media dari reply / pesan sendiri ---------------- */

function unwrapPesan(msg) {
  let p = msg;
  for (let i = 0; i < 5; i++) {
    const n =
      p?.ephemeralMessage?.message ||
      p?.viewOnceMessage?.message ||
      p?.viewOnceMessageV2?.message ||
      p?.viewOnceMessageV2Extension?.message ||
      p?.documentWithCaptionMessage?.message ||
      p?.editedMessage?.message;
    if (!n) break;
    p = n;
  }
  return p;
}

function cariMedia(rawMsg) {
  const b = unwrapPesan(rawMsg);
  if (!b) return null;
  if (b.audioMessage)
    return { type: "audio", node: b.audioMessage, mime: b.audioMessage.mimetype || "audio/ogg" };
  if (b.videoMessage)
    return { type: "video", node: b.videoMessage, mime: b.videoMessage.mimetype || "video/mp4" };
  if (b.ptvMessage)
    return { type: "video", node: b.ptvMessage, mime: b.ptvMessage.mimetype || "video/mp4" };
  if (b.documentMessage) {
    const doc = b.documentMessage;
    const mime = String(doc.mimetype || "");
    const nama = String(doc.fileName || "");
    if (mime.startsWith("audio/") || /\.(mp3|m4a|ogg|opus|wav|flac|aac)$/i.test(nama))
      return { type: "document", node: doc, mime: mime || "audio/mpeg", nama };
    if (mime.startsWith("video/") || /\.(mp4|mkv|webm|mov)$/i.test(nama))
      return { type: "document", node: doc, mime: mime || "video/mp4", nama };
  }
  return null;
}

function ekstrakMedia(m) {
  const quoted = contextInfo(m)?.quotedMessage;
  if (quoted) {
    const dariReply = cariMedia(quoted);
    if (dariReply) return dariReply;
  }
  return cariMedia(m?.message);
}

async function unduhBuffer(media) {
  const stream = await downloadContentFromMessage(media.node, media.type);
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > MAKS_BYTES) throw new Error("File terlalu besar (maks 25 MB). Kirim potongan lagunya saja ya.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/* ---------------- fingerprint Shazam ---------------- */

function signatureDari(buffer, offsetDetik) {
  const sigs = recognizeBytes(new Uint8Array(buffer), offsetDetik, 12);
  if (!sigs?.length) return null;
  const sig = sigs[0];
  const hasil = { uri: sig.uri, samplems: sig.samplems };
  for (const s of sigs) { try { s.free(); } catch {} }
  if (!hasil.uri || hasil.samplems < 3000) return null;
  return hasil;
}

async function konversiWav(buffer) {
  // Audio WhatsApp (opus/ogg) dan video sering tidak bisa dibaca langsung
  // oleh fingerprint, jadi dikonversi ke WAV mono 16 kHz maks 60 detik.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "songfinder-"));
  const masuk = path.join(dir, "masuk.bin");
  const keluar = path.join(dir, "keluar.wav");
  try {
    fs.writeFileSync(masuk, buffer);
    await new Promise((resolve, reject) => {
      const ff = spawn(ffmpegPath || "ffmpeg", [
        "-y", "-v", "error", "-i", masuk,
        "-t", "60", "-vn", "-ac", "1", "-ar", "16000", keluar,
      ]);
      let err = "";
      ff.stderr.on("data", (d) => (err += d));
      ff.on("error", reject);
      ff.on("close", (code) =>
        code === 0 ? resolve() : reject(new Error("ffmpeg gagal: " + err.slice(0, 200)))
      );
    });
    return fs.readFileSync(keluar);
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

async function tanyaShazam(sig) {
  const url =
    `https://amp.shazam.com/discovery/v5/en/US/android/-/tag/${randomUUID()}/${randomUUID()}` +
    "?sync=true&webv3=true&sampling=true&connected=&shazamapiversion=v3" +
    "&sharehub=true&hubv5minorversion=v5.1&hidelb=true&video=v3";
  const { data } = await axios.post(
    url,
    {
      timezone: "Asia/Jakarta",
      signature: { uri: sig.uri, samplems: sig.samplems },
      timestamp: Date.now(),
      context: {},
      geolocation: {},
    },
    {
      timeout: 30000,
      headers: {
        "Content-Type": "application/json",
        "X-Shazam-Platform": "IPHONE",
        "X-Shazam-AppVersion": "14.1.0",
        Accept: "*/*",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": "Shazam/3685 CFNetwork/1333.0.4 Darwin/21.5.0",
      },
      validateStatus: () => true,
    }
  );
  return data;
}

async function identifikasi(buffer) {
  // Coba beberapa titik sampel: awal, lalu agak tengah (reff biasanya di
  // tengah), supaya potongan pendek maupun panjang sama-sama kena.
  const kandidat = [];
  try {
    const sig = signatureDari(buffer, 0);
    if (sig) kandidat.push(sig);
  } catch {}
  if (!kandidat.length) {
    const wav = await konversiWav(buffer);
    for (const offset of [0, 10, 25]) {
      try {
        const sig = signatureDari(wav, offset);
        if (sig) kandidat.push(sig);
      } catch {}
    }
  } else {
    // Sampel tambahan dari hasil konversi untuk cadangan bila sampel
    // pertama tidak match (mis. intro kosong).
    try {
      const wav = await konversiWav(buffer);
      for (const offset of [10, 25]) {
        try {
          const sig = signatureDari(wav, offset);
          if (sig) kandidat.push(sig);
        } catch {}
      }
    } catch {}
  }
  if (!kandidat.length)
    throw new Error("Audio tidak bisa dibaca. Kirim potongan lagu yang lebih jelas ya.");

  let kenaLimit = false;
  for (const sig of kandidat) {
    for (let coba = 0; coba < 3; coba++) {
      let data;
      try {
        data = await tanyaShazam(sig);
      } catch {
        await tidur(2000);
        continue;
      }
      if (data?.track?.title) return data.track;
      // 429 dari Shazam datang sebagai HTML, bukan JSON track.
      if (typeof data === "string" && /429|Too Many/i.test(data)) {
        kenaLimit = true;
        await tidur(3000 * (coba + 1));
        continue;
      }
      break; // tidak match di sampel ini, lanjut sampel berikutnya
    }
  }
  if (kenaLimit)
    throw new Error("Layanan identifikasi lagi penuh (rate limit). Coba lagi sebentar lagi ya.");
  return null;
}

/* ---------------- lengkapi info + link ---------------- */

async function lengkapiItunes(judul, artis) {
  try {
    const { data } = await axios.get("https://itunes.apple.com/search", {
      params: { term: `${judul} ${artis}`, media: "music", limit: 1, country: "ID" },
      timeout: 15000,
    });
    const r = data?.results?.[0];
    if (!r) return null;
    return {
      album: r.collectionName,
      tahun: r.releaseDate ? String(r.releaseDate).slice(0, 4) : "",
      genre: r.primaryGenreName,
      apple: r.trackViewUrl,
      cover: (r.artworkUrl100 || "").replace("100x100", "600x600"),
    };
  } catch {
    return null;
  }
}

function linkDariHub(track) {
  const link = {};
  const providers = track?.hub?.providers || [];
  for (const p of providers) {
    for (const a of p.actions || []) {
      const uri = String(a.uri || "");
      if (/open\.spotify\.com/i.test(uri)) link.spotify = uri;
      else if (/youtube\.com|youtu\.be/i.test(uri)) link.youtube = uri;
      else if (/deezer\.com/i.test(uri)) link.deezer = uri;
      else if (/music\.apple\.com/i.test(uri)) link.apple = uri;
    }
  }
  return link;
}

function metadataSection(track) {
  const hasil = {};
  for (const s of track?.sections || []) {
    for (const meta of s.metadata || []) {
      if (meta.title && meta.text) hasil[meta.title.toLowerCase()] = meta.text;
    }
  }
  return hasil;
}

export default {
  cmd: ["songfinder", "findsong", "shazam", "laguapa"],
  desk: "Cari judul lagu dari audio — reply audio/VN/video lalu xsongfinder",
  run: async ({ sock, m, jid, config, balas, pengirim, h }) => {
    const reaksi = async (emoji) => {
      try {
        if (h?.reaksi) await h.reaksi(sock, jid, m, emoji);
        else if (sock?.sendMessage && m?.key)
          await sock.sendMessage(jid, { react: { text: emoji, key: m.key } });
      } catch {}
    };

    const media = ekstrakMedia(m);
    if (!media) {
      return balas(
        `🎵 *Song Finder*\n\n` +
          `Reply audio / VN / video berisi lagu dengan *${config.prefix}songfinder*, ` +
          `atau kirim audionya dengan caption *${config.prefix}songfinder*.\n\n` +
          `Tips biar akurat: potongan 10-30 detik bagian reff, suara jelas, bukan live/noise.`
      );
    }

    const kunciUser = pengirim || jid;
    if (Date.now() - (terakhirPakai.get(kunciUser) || 0) < JEDA_MS) {
      await reaksi("❌");
      return balas("Sabar sebentar, tunggu 10 detik sebelum cari lagu lagi.");
    }
    terakhirPakai.set(kunciUser, Date.now());

    await reaksi("⏳");
    try {
      const buffer = await unduhBuffer(media);
      const track = await identifikasi(buffer);
      if (!track) {
        await reaksi("❌");
        return balas(
          "❌ Lagunya tidak teridentifikasi.\n" +
            "Coba potongan yang lebih panjang/jelas, bagian reff biasanya paling akurat. " +
            "Lagu live, remix, atau cover juga lebih susah dikenali."
        );
      }

      const judul = track.title;
      const artis = track.subtitle || "";
      const meta = metadataSection(track);
      const hub = linkDariHub(track);
      const itunes = await lengkapiItunes(judul, artis);
      const q = encodeURIComponent(`${artis} ${judul}`.trim());

      const album = meta.album || itunes?.album || "";
      const tahun = (meta.released || "").match(/\d{4}/)?.[0] || itunes?.tahun || "";
      const genre = track.genres?.primary || itunes?.genre || "";
      const cover = track.images?.coverarthq || track.images?.coverart || itunes?.cover || "";

      const baris = [
        `🎵 *${judul}*`,
        `👤 ${artis}`,
      ];
      if (album) baris.push(`💿 Album: ${album}`);
      if (tahun) baris.push(`📅 Tahun: ${tahun}`);
      if (genre) baris.push(`🎧 Genre: ${genre}`);
      baris.push("", "🔗 *Dengarkan di:*");
      baris.push(`• Spotify: ${hub.spotify || `https://open.spotify.com/search/${q}`}`);
      baris.push(`• YouTube: ${hub.youtube || `https://www.youtube.com/results?search_query=${q}`}`);
      if (hub.apple || itunes?.apple) baris.push(`• Apple Music: ${hub.apple || itunes.apple}`);
      baris.push(
        `• Deezer: ${/^https?:/i.test(hub.deezer || "") ? hub.deezer : `https://www.deezer.com/search/${q}`}`
      );
      if (track.share?.href || track.url)
        baris.push(`• Shazam: ${track.share?.href || track.url}`);
      const teks = baris.join("\n");

      if (cover) {
        try {
          await sock.sendMessage(
            jid,
            { image: { url: cover }, caption: teks },
            { quoted: m }
          );
        } catch {
          await balas(teks);
        }
      } else {
        await balas(teks);
      }
      await reaksi("✅");
    } catch (e) {
      await reaksi("❌");
      return balas("❌ Gagal mengidentifikasi lagu: " + (e?.message || e));
    }
  },
};
