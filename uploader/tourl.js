/**
 * Creator: VaLen&Dax
 * ChVal: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * ChDax: https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * ChBackupVal: https://whatsapp.com/channel/0029VbExEzGLY6dDHmGgRT1p
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 *
 * PLUGIN      : tourl
 * NAME        : Tourl — Uploader All Provider (tanpa API key)
 * VERSION     : 1.2.0 (standalone 1 file)
 * KATEGORI    : Tools / Uploader
 * DESK        : Upload media/file ke hosting publik kayak Catbox,
 *               semua provider publik tanpa API key, diuji satu-satu.
 *               Provider gambar saja: sxcu, imgbb, im.ge.
 *
 * TATA CARA   :
 * .tourl               — tata cara + list provider
 * .tourl list         — list provider
 * Reply media/file + .tourl             — upload ke SEMUA provider
 *                                         sekaligus paralel, tampil
 *                                         semua link + yang dilewati
 * Reply media/file + .tourl <provider> — upload ke provider itu
 * Alias: .upload, .uploader, .catbox
 * Provider (15):
 *   catbox · quax · pone · pomf · nekohime
 *   tempsh · filebin · sxcu · buzzheavier · gofile
 *   imgbb · imge · dosya · fichier · tmpfiles
 * Contoh: reply foto + .tourl catbox
 * Maks 50 MB, jeda 10 detik per user, reaction ⏳/✅/❌.
 *
 * DEPENDENCY  : standalone, cuma @whiskeysockets/baileys (download
 *               media) + fetch bawaan Node 18+.
 */

const { downloadContentFromMessage } = require("@whiskeysockets/baileys");

const MAKS_MB = 50;
const UA = "Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36";
const cooldown = new Map();
const judul = (t) => `ପ ｡ : ˚ ⊹ ⁺  *${t}* ˚`;
const baris = (t) => `୨ৎ ｡ ˚ ${t}`;

function form(field, buf, nama, mime, ekstra = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries(ekstra)) f.append(k, v);
  f.append(field, new Blob([buf], { type: mime }), nama);
  return f;
}
async function post(url, body, headers = {}, ms = 60000) {
  const r = await fetch(url, { method: "POST", body, headers: { "user-agent": UA, ...headers }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r;
}
const teksUrl = async (r) => { const u = (await r.text()).trim(); if (!u.startsWith("http")) throw new Error("Respon tidak valid"); return u; };
const jsonUrl = async (r, ambil) => { const d = await r.json(); const u = ambil(d); if (!u || typeof u !== "string") throw new Error("Respon tidak valid"); return u; };
const acak = (n = 10) => Math.random().toString(36).slice(2, 2 + n);
const gambarSaja = (mime) => { if (!String(mime).startsWith("image/")) throw new Error("Provider ini gambar saja"); };

const PROVIDERS = [
  { id: "catbox", nama: "Catbox", exp: "Permanen", fn: async (b, n, m) => teksUrl(await post("https://catbox.moe/user/api.php", form("fileToUpload", b, n, m, { reqtype: "fileupload" }))) },
  { id: "quax", nama: "Qu.ax", exp: "Sementara", fn: async (b, n, m) => jsonUrl(await post("https://qu.ax/upload.php", form("files[]", b, n, m)), d => d?.files?.[0]?.url) },
  { id: "pone", nama: "Pone", exp: "Permanen", fn: async (b, n, m) => jsonUrl(await post("https://pone.rs/upload.php", form("files[]", b, n, m), { origin: "https://pone.rs", referer: "https://pone.rs/" }), d => d?.files?.[0]?.url?.replaceAll("\\/", "/")) },
  { id: "pomf", nama: "Pomf", exp: "Permanen", fn: async (b, n, m) => jsonUrl(await post("https://pomf.lain.la/upload.php", form("files[]", b, n, m)), d => d?.files?.[0]?.url) },
  { id: "nekohime", nama: "Nekohime", exp: "Permanen", fn: async (b, n, m) => jsonUrl(await post("https://cdn.nekohime.site/upload", form("file", b, n, m)), d => d?.files?.[0]?.url || d?.files?.url || (Array.isArray(d?.files) ? d.files[0] : d?.files)) },
  { id: "tempsh", nama: "Temp.sh", exp: "Sementara", fn: async (b, n, m) => teksUrl(await post("https://temp.sh/upload", form("file", b, n, m))) },
  { id: "filebin", nama: "Filebin", exp: "5 hari", fn: async (b, n, m) => {
      const url = `https://filebin.net/sora${acak(8)}/${encodeURIComponent(n)}`;
      const r = await fetch(url, { method: "PUT", body: b, headers: { "user-agent": UA, "content-type": m }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error("HTTP " + r.status); return url;
    } },
  { id: "sxcu", nama: "Sxcu", exp: "Permanen · gambar", fn: async (b, n, m) => { gambarSaja(m); return jsonUrl(await post("https://sxcu.net/api/files/create", form("file", b, n, m)), d => d?.url); } },
  { id: "buzzheavier", nama: "Buzzheavier", exp: "±3 hari", fn: async (b, n, m) => {
      const r = await fetch(`https://w.buzzheavier.com/${encodeURIComponent(n)}`, { method: "PUT", body: b, headers: { "user-agent": UA, "content-type": m }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json(); const id = d?.data?.id; if (!id) throw new Error("Respon tidak valid");
      return `https://buzzheavier.com/${id}`;
    } },
  { id: "gofile", nama: "GoFile", exp: "Sementara", fn: async (b, n, m) => jsonUrl(await post("https://upload.gofile.io/uploadFile", form("file", b, n, m)), d => d?.data?.downloadPage) },
  { id: "imgbb", nama: "ImgBB", exp: "Permanen · gambar", fn: async (b, n, m) => {
      gambarSaja(m);
      const home = await (await fetch("https://imgbb.com", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) })).text();
      const token = home.match(/auth_token\s*=\s*"([^"]+)"/)?.[1] || home.match(/"auth_token":"([^"]+)"/)?.[1];
      if (!token) throw new Error("Token guest tidak ketemu");
      return jsonUrl(await post("https://imgbb.com/json", form("source", b, n, m, { action: "upload", type: "file", auth_token: token }), { origin: "https://imgbb.com", referer: "https://imgbb.com/" }), d => d?.image?.url);
    } },
  { id: "imge", nama: "Im.ge", exp: "Permanen · gambar", fn: async (b, n, m) => { gambarSaja(m); return jsonUrl(await post("https://im.ge/api/upload", form("file", b, n, m)), d => d?.success?.[0]?.cdnUrl || d?.success?.[0]?.viewerUrl); } },
  { id: "dosya", nama: "Dosya", exp: "Sementara", fn: async (b, n, m) => {
      const home = await (await fetch("https://www.dosya.co", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) })).text();
      const action = home.match(/action="(https?:\/\/[^"]*upload\.cgi[^"]*)"/)?.[1];
      if (!action) throw new Error("Endpoint tidak ketemu");
      const html = await (await post(action.replaceAll("&amp;", "&"), form("file_1", b, n, m, { upload_type: "file" }))).text();
      const u = html.match(/https?:\/\/dosya\.co\/[a-z0-9]+\/[^\s"'<>]+\.html/i)?.[0];
      if (!u) throw new Error("Respon tidak valid"); return u;
    } },
  { id: "fichier", nama: "1fichier", exp: "Sementara", fn: async (b, n, m) => {
      const home = await (await fetch("https://1fichier.com", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) })).text();
      const action = home.match(/action="(https?:\/\/[^"]*upload\.cgi[^"]*)"/)?.[1];
      if (!action) throw new Error("Endpoint tidak ketemu");
      const html = await (await post(action.replaceAll("&amp;", "&"), form("file[]", b, n, m))).text();
      const u = html.match(/https?:\/\/1fichier\.com\/\?[a-z0-9]+/i)?.[0];
      if (!u) throw new Error("Respon tidak valid"); return u;
    } },
  { id: "tmpfiles", nama: "Tmpfiles", exp: "Sementara", fn: async (b, n, m) => jsonUrl(await post("https://tmpfiles.org/api/v1/upload", form("file", b, n, m)), d => d?.data?.url) },
];

const MIME_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "video/mp4": "mp4", "audio/mpeg": "mp3", "audio/ogg": "ogg", "application/pdf": "pdf" };
const TIPE = { imageMessage: "image", videoMessage: "video", audioMessage: "audio", documentMessage: "document", stickerMessage: "sticker" };
const buka = (isi) => isi?.viewOnceMessageV2?.message || isi?.viewOnceMessage?.message || isi?.ephemeralMessage?.message || isi;
function cariMedia(isi) {
  const utama = buka(isi);
  for (const [k, t] of Object.entries(TIPE)) if (utama?.[k]) return { pesan: utama[k], tipe: t };
  const q = buka(utama?.extendedTextMessage?.contextInfo?.quotedMessage ||
    Object.values(utama || {}).find(v => v?.contextInfo?.quotedMessage)?.contextInfo?.quotedMessage);
  for (const [k, t] of Object.entries(TIPE)) if (q?.[k]) return { pesan: q[k], tipe: t };
  return null;
}
function listTeks(prefix) {
  const ids = PROVIDERS.map(p => p.id);
  const barisList = [];
  for (let i = 0; i < ids.length; i += 4) barisList.push("┃ " + ids.slice(i, i + 4).join(" · "));
  return [judul("TOURL"), "", baris("*Cara pakai*"),
    `┃ Reply media/file + ${prefix}tourl`,
    `┃ Reply media/file + ${prefix}tourl <provider>`,
    `┃ ${prefix}tourl list`, "",
    baris(`*Provider (${PROVIDERS.length})*`), ...barisList, "",
    baris(`Contoh: reply foto + ${prefix}tourl catbox`)].join("\n");
}

module.exports = {
  cmd: ["tourl", "upload", "uploader", "catbox"],
  desc: "upload media/file ke 15 provider hosting tanpa API key",
  owner: false,
  group: false,
  run: async ({ sock, m, jid, isi, text, balas, config }) => {
    const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
    const prefix = config?.prefix || ".";
    const arg = String(text || "").trim().toLowerCase();
    const media = cariMedia(isi || m.message || {});
    if (!media || arg === "list" || arg === "help") return balas(listTeks(prefix));
    const pilih = arg ? PROVIDERS.find(p => p.id === arg) : null;
    if (arg && !pilih) { await react("❌"); return balas(`Provider "${arg}" nggak ada.\n\n` + listTeks(prefix)); }
    const who = m.key.participant || m.key.remoteJid;
    const sisa = 10000 - (Date.now() - (cooldown.get(who) || 0));
    if (sisa > 0) return balas(`Tunggu ${Math.ceil(sisa / 1000)} detik lagi ya.`);
    cooldown.set(who, Date.now());
    await react("⏳");
    try {
      const potongan = []; let total = 0;
      for await (const bagian of await downloadContentFromMessage(media.pesan, media.tipe)) {
        total += bagian.length;
        if (total > MAKS_MB * 1024 * 1024) throw new Error(`File terlalu besar (maks ${MAKS_MB} MB).`);
        potongan.push(bagian);
      }
      const buffer = Buffer.concat(potongan);
      if (!buffer.length) throw new Error("Media tidak terbaca. Coba kirim ulang.");
      const mime = media.pesan?.mimetype || "application/octet-stream";
      const nama = media.pesan?.fileName || `file.${MIME_EXT[mime] || String(mime).split("/")[1]?.split(";")[0] || "bin"}`;
      const urutan = pilih ? [pilih] : PROVIDERS;
      const semua = await Promise.allSettled(urutan.map(async (p) => ({ p, url: await p.fn(buffer, nama, mime) })));
      const hasil = [], gagal = [];
      semua.forEach((r, i) => {
        if (r.status === "fulfilled") hasil.push(r.value);
        else { gagal.push(urutan[i].id); console.log(`[UPLOADER] ${urutan[i].id} gagal: ${String(r.reason?.message || r.reason).slice(0, 120)}`); }
      });
      if (!hasil.length) { await react("❌"); return balas(`Semua provider menolak upload.\nGagal: ${gagal.join(", ")}`); }
      let teks = [judul("TOURL"), "", `┃ File   : ${nama}`, `┃ Ukuran : ${(buffer.length / 1024).toFixed(1).replace(".", ",")} KB`, `┃ Tipe   : ${mime}`].join("\n");
      for (const h of hasil) teks += `\n\n${baris(`*${h.p.nama}* (${h.p.exp})`)}\n${h.url}`;
      if (gagal.length && !pilih) teks += `\n\nDilewati: ${gagal.join(", ")}`;
      await balas(teks);
      await react("✅");
    } catch (e) {
      console.error("[UPLOADER]", String(e.message || e).slice(0, 200));
      await react("❌");
      return balas("Gagal upload: " + String(e.message || e).slice(0, 300));
    }
  },
  _providers: PROVIDERS,
  _listTeks: listTeks,
};
