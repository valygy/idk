/**
 * Creator: VaLen&Dax
 * ChVal: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * ChDax: https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * ChBackupVal: https://whatsapp.com/channel/0029VbExEzGLY6dDHmGgRT1p
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 *
 * PLUGIN      : youtube
 * NAME        : YouTube MP3 & MP4 (Full Scrape)
 * VERSION     : 1.0.0 (standalone 1 file)
 * TYPE        : CommonJS (Node 18+)
 * KATEGORI    : Tools / Downloader
 * DESK        : Scraper YouTube publik TANPA API key: search
 *               scrape halaman hasil YouTube (ytInitialData),
 *               cadangan @xazepysk/scrapers lalu Invidious
 *               search; metadata link dari oEmbed YouTube +
 *               thumbnail i.ytimg.com. Stream diambil lewat
 *               Invidious publik (IP server kena bot-check
 *               YouTube) -> Cobalt publik -> yt-dlp otomatis.
 *               MP3: cover thumbnail ditanam ke metadata ID3
 *               (attached_pic) lalu audio dikirim POLOS satu
 *               pesan — externalAdReply terbukti bikin WhatsApp
 *               membuang audio diam-diam (react ✅ tapi audio
 *               tidak sampai, 2026-12-30). MP4 maks 720p,
 *               gabung video+audio pakai ffmpeg bila perlu.
 *
 * TATA CARA   :
 * .ytmp3 <judul/link>   — audio MP3 + cover 1 pesan
 * .ytmp4 <judul/link>   — video MP4 (maks 720p)
 * .ytmp4 <link> --360   — paksa kualitas 360/480/720
 * .yt <judul>           — search, keluar list bernomor
 * .yt search <judul>    — sama kayak .yt <judul>
 * Reply list pakai nomor— langsung download MP3 nomor itu
 * .yt mp3 <nomor/judul/link> — MP3 dari list/judul/link
 * .yt mp4 <nomor/judul/link> — MP4 dari list/judul/link
 * Alias: .youtube, .yts, .ytsearch
 * Contoh: .ytmp3 hindia evaluasi
 *         .ytmp4 https://youtu.be/xxxx
 *         .yt hindia evaluasi
 * Maks kirim 64 MB, MP3 maks 20 menit, MP4 maks 30 menit,
 * jeda 10 detik per user buat download, reaction ⏳/✅/❌.
 *
 * DEPENDENCY  : standalone 1 file. Paket npm opsional yang dipakai
 *               bila ada: @xazepysk/scrapers (search cadangan).
 *               Binary sistem python3/ffmpeg dicari otomatis
 *               (env PYTHON_PATH/FFMPEG_PATH, PATH, .sysroot).
 *               yt-dlp diunduh otomatis ke tmp/youtube.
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
  if (process.env.YOUTUBE_CACHE) return process.env.YOUTUBE_CACHE;
  try {
    const st = fs.statfsSync(os.tmpdir());
    if (st.bavail * st.bsize > 400 * 1024 * 1024) return path.join(os.tmpdir(), "youtube-cache");
  } catch {}
  return path.join(ROOT, "tmp", "youtube");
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
const fmtDurasi = (detik) => {
  const s = Math.max(0, Math.round(Number(detik) || 0));
  const j = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const d = s % 60;
  return j ? `${j}:${String(m).padStart(2, "0")}:${String(d).padStart(2, "0")}`
    : `${m}:${String(d).padStart(2, "0")}`;
};
const cooldown = new Map();
const lists = new Map(); // stanzaId -> { videos, t }
const listTerakhir = new Map(); // jid|who -> { videos, t }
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
  const { teks } = await ambilTeks(url, { Accept: "application/json", ...headers }, ms);
  return JSON.parse(teks);
}
async function ambilBuffer(url, maks = MAX_BYTES) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA },
    redirect: "follow",
    signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const ukuran = Number(r.headers.get("content-length")) || 0;
  if (ukuran > maks) { try { await r.body?.cancel(); } catch {} return { terlaluBesar: true, ukuran }; }
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > maks) return { terlaluBesar: true, ukuran: buf.length };
  if (buf.length < 10000) throw new Error("file hasil unduhan kekecilan/tidak valid");
  return { buf, ukuran: buf.length };
}

// ---------- identitas video ----------
const idYouTube = (s) => {
  const t = String(s || "").trim();
  return t.match(/[?&]v=([\w-]{11})/)?.[1] ||
    t.match(/(?:youtu\.be|shorts|live|embed|v)\/([\w-]{11})/)?.[1] ||
    (/^[\w-]{11}$/.test(t) ? t : null);
};
const linkYouTube = (id) => `https://www.youtube.com/watch?v=${id}`;
const coverYouTube = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
function durasiDetik(s) {
  // Locale Indonesia: durasi ditulis "3.31", bukan "3:31".
  const t = String(s || "").trim();
  const normal = /^\d+([.:]\d{2})+$/.test(t) ? t.replace(/\./g, ":") : t;
  const bagian = normal.split(":").map(Number);
  if (bagian.some(isNaN) || !bagian.length) return null;
  return bagian.reduce((a, b) => a * 60 + b, 0);
}
function xaze() { try { return require("@xazepysk/scrapers"); } catch { return null; } }

// ---------- search: scrape halaman hasil YouTube ----------
async function searchScrape(query) {
  const { teks } = await ambilTeks(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=id&gl=ID`,
    { Cookie: "CONSENT=YES+1; SOCS=CAI" }, 30000);
  const m = teks.match(/var ytInitialData = (\{.+?\});<\/script>/s) ||
    teks.match(/ytInitialData"\]\s*=\s*(\{.+?\});/s);
  if (!m) throw new Error("ytInitialData tidak ketemu (kemungkinan kena consent/bot-check)");
  const data = JSON.parse(m[1]);
  const videos = [];
  const jalan = (node) => {
    if (!node || typeof node !== "object" || videos.length >= 15) return;
    const v = node.videoRenderer;
    if (v?.videoId && v.title) {
      const t = (v.title.runs || []).map((r) => r.text).join("") || v.title.simpleText || "";
      const channel = (v.ownerText?.runs || []).map((r) => r.text).join("") ||
        (v.longBylineText?.runs || []).map((r) => r.text).join("");
      const durasi = durasiDetik(v.lengthText?.simpleText);
      if (t && !videos.some((x) => x.id === v.videoId)) {
        videos.push({
          id: v.videoId,
          title: bersih(t),
          channel: bersih(channel),
          duration: durasi,
          views: bersih(v.viewCountText?.simpleText || v.shortViewCountText?.simpleText || "", 40),
          cover: coverYouTube(v.videoId),
          url: linkYouTube(v.videoId),
        });
      }
      return;
    }
    for (const nilai of Object.values(node)) jalan(nilai);
  };
  jalan(data);
  if (!videos.length) throw new Error("hasil scrape kosong");
  return videos;
}
async function searchXaze(query) {
  const x = xaze();
  if (!x?.Search?.youtube) throw new Error("@xazepysk/scrapers tidak ada");
  const hasil = await x.Search.youtube(query);
  const videos = (Array.isArray(hasil) ? hasil : [])
    .map((v) => {
      const id = v.id || idYouTube(v.url);
      return id && {
        id,
        title: bersih(v.title),
        channel: bersih(v.author?.name || v.channel || v.uploader || ""),
        duration: durasiDetik(v.duration),
        views: bersih(v.views || "", 40),
        cover: coverYouTube(id),
        url: linkYouTube(id),
      };
    })
    .filter(Boolean);
  if (!videos.length) throw new Error("hasil xazepysk kosong");
  return videos;
}
const INVIDIOUS = [
  "https://yt.chocolatemoo53.com",
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://invidious.tiekoetter.com",
];
async function searchInvidious(query) {
  const errors = [];
  for (const base of INVIDIOUS) {
    try {
      const j = await ambilJson(
        `${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video&region=ID`, {}, 30000);
      const videos = (Array.isArray(j) ? j : [])
        .filter((v) => v.videoId)
        .map((v) => ({
          id: v.videoId,
          title: bersih(v.title),
          channel: bersih(v.author || ""),
          duration: Number(v.lengthSeconds) || null,
          views: v.viewCount ? `${Number(v.viewCount).toLocaleString("id-ID")}x ditonton` : "",
          cover: coverYouTube(v.videoId),
          url: linkYouTube(v.videoId),
        }));
      if (!videos.length) throw new Error("hasil kosong");
      return videos;
    } catch (e) { errors.push(`${base.replace("https://", "")}: ${String(e.message).slice(0, 50)}`); }
  }
  throw new Error(`Invidious search gagal (${errors.join("; ")})`);
}
async function searchYouTube(query) {
  const jalur = [["scrape YouTube", searchScrape], ["xazepysk", searchXaze], ["Invidious", searchInvidious]];
  const errors = [];
  for (const [nama, fn] of jalur) {
    try {
      const videos = await fn(query);
      console.log(`[YOUTUBE] search "${query.slice(0, 60)}" via ${nama}: ${videos.length} hasil, top="${videos[0]?.title || "-"}"`);
      return videos;
    } catch (e) {
      errors.push(`${nama}: ${String(e.message).slice(0, 80)}`);
      console.log(`[YOUTUBE] search via ${nama} gagal: ${String(e.message).slice(0, 120)}`);
    }
  }
  throw new Error(`Search gagal (${errors.join("; ")})`);
}

// Metadata dari link: oEmbed publik YouTube (tanpa API key).
async function metadataLink(id) {
  let title = "Video YouTube", channel = "";
  try {
    const j = await ambilJson(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(linkYouTube(id))}&format=json`, {}, 20000);
    title = bersih(j.title) || title;
    channel = bersih(j.author_name || "");
  } catch (e) {
    console.log(`[YOUTUBE] oEmbed gagal: ${String(e.message).slice(0, 80)}`);
  }
  return { id, title, channel, duration: null, views: "", cover: coverYouTube(id), url: linkYouTube(id) };
}

// ---------- ffmpeg ----------
async function jalankanFfmpeg(args) {
  for (const bin of [process.env.FFMPEG_PATH, "/usr/bin/ffmpeg", "ffmpeg",
    SYSROOT && path.join(SYSROOT, "usr", "bin", "ffmpeg")].filter(Boolean)) {
    try {
      await execFileAsync(bin, ["-hide_banner", "-loglevel", "error", "-y", ...args],
        { timeout: 240000, env: envSysroot() });
      return bin;
    } catch (e) {
      if (e.code === "ENOENT") continue;
      throw new Error(`ffmpeg gagal: ${String(e.stderr || e.message).slice(0, 200)}`);
    }
  }
  throw new Error("ffmpeg tidak ketemu");
}

// ---------- stream: Invidious -> Cobalt -> yt-dlp ----------
async function viaInvidious(video, mauAudio, kualitas) {
  const errors = [];
  for (const base of INVIDIOUS) {
    try {
      const j = await ambilJson(`${base}/api/v1/videos/${video.id}?local=true`, {}, 30000);
      if (j.title) video.title = bersih(j.title);
      if (j.author) video.channel = bersih(j.author);
      if (j.lengthSeconds) video.duration = Number(j.lengthSeconds);
      const adapt = j.adaptiveFormats || [];
      const audio = adapt.filter((f) => /^audio\/mp4/.test(f.type || "") && f.url)
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0] ||
        adapt.filter((f) => /^audio\//.test(f.type || "") && f.url)
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      if (mauAudio) {
        if (!audio) throw new Error("tidak ada stream audio");
        const d = await ambilBuffer(audio.url);
        if (d.terlaluBesar) throw new Error(`audio ${(d.ukuran / 1048576).toFixed(1)} MB > 64 MB`);
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        const kerja = fs.mkdtempSync(path.join(CACHE_DIR, "inv-"));
        try {
          const masuk = path.join(kerja, "audio.m4a");
          const keluar = path.join(kerja, "audio.mp3");
          fs.writeFileSync(masuk, d.buf);
          await jalankanFfmpeg(["-i", masuk, "-vn", "-codec:a", "libmp3lame", "-q:a", "2", keluar]);
          return { buf: fs.readFileSync(keluar), sumber: "Invidious" };
        } finally { try { fs.rmSync(kerja, { recursive: true, force: true }); } catch {} }
      }
      const progresif = (j.formatStreams || [])
        .filter((f) => /video\/mp4/.test(f.type || "") && f.url && (parseInt(f.qualityLabel) || 0) <= kualitas)
        .sort((a, b) => (parseInt(b.qualityLabel) || 0) - (parseInt(a.qualityLabel) || 0))[0];
      // formatStreams mentok 360p; di atas itu pakai adaptive + gabung.
      if (progresif && kualitas <= 360) {
        const d = await ambilBuffer(progresif.url);
        if (d.terlaluBesar) throw new Error(`video ${(d.ukuran / 1048576).toFixed(1)} MB > 64 MB`);
        return { buf: d.buf, sumber: "Invidious" };
      }
      const streamVideo = adapt
        .filter((f) => /^video\/mp4/.test(f.type || "") && f.url && (parseInt(f.qualityLabel) || 9999) <= kualitas)
        .sort((a, b) =>
          ((parseInt(b.qualityLabel) || 0) - (parseInt(a.qualityLabel) || 0)) ||
          ((/avc1/.test(b.type) ? 1 : 0) - (/avc1/.test(a.type) ? 1 : 0)))[0];
      if (!streamVideo) {
        if (!progresif) throw new Error(`tidak ada stream video mp4 <=${kualitas}p`);
        const d = await ambilBuffer(progresif.url);
        if (d.terlaluBesar) throw new Error(`video ${(d.ukuran / 1048576).toFixed(1)} MB > 64 MB`);
        return { buf: d.buf, sumber: "Invidious" };
      }
      if (!audio) throw new Error("tidak ada stream audio buat digabung");
      const [dv, da] = await Promise.all([ambilBuffer(streamVideo.url), ambilBuffer(audio.url)]);
      if (dv.terlaluBesar || da.terlaluBesar) {
        throw new Error(`video+audio ${(((dv.ukuran || 0) + (da.ukuran || 0)) / 1048576).toFixed(1)} MB > 64 MB`);
      }
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      const kerja = fs.mkdtempSync(path.join(CACHE_DIR, "inv-"));
      try {
        const fv = path.join(kerja, "video.mp4");
        const fa = path.join(kerja, "audio.m4a");
        const keluar = path.join(kerja, "hasil.mp4");
        fs.writeFileSync(fv, dv.buf);
        fs.writeFileSync(fa, da.buf);
        await jalankanFfmpeg(["-i", fv, "-i", fa, "-c", "copy", "-movflags", "+faststart", keluar]);
        const buf = fs.readFileSync(keluar);
        if (buf.length > MAX_BYTES) throw new Error(`video ${(buf.length / 1048576).toFixed(1)} MB > 64 MB`);
        return { buf, sumber: "Invidious" };
      } finally { try { fs.rmSync(kerja, { recursive: true, force: true }); } catch {} }
    } catch (e) { errors.push(`${base.replace("https://", "")}: ${String(e.message).slice(0, 70)}`); }
  }
  throw new Error(`Invidious gagal (${errors.join("; ")})`);
}

const COBALT = [
  "https://api.cobalt.liubquanti.click",
  "https://rue-cobalt.xenon.zone",
  "https://cobalt.cloudwaddie.com",
];
async function viaCobalt(video, mauAudio, kualitas) {
  const errors = [];
  for (const base of COBALT) {
    try {
      const r = await fetch(base + "/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA },
        body: JSON.stringify(mauAudio
          ? { url: video.url, downloadMode: "audio", audioFormat: "mp3" }
          : { url: video.url, videoQuality: String(kualitas) }),
        signal: AbortSignal.timeout(60000),
      });
      const j = await r.json().catch(() => null);
      if (!j || j.status === "error" || !j.url) throw new Error(j?.error?.code || `HTTP ${r.status}`);
      const d = await ambilBuffer(j.url);
      if (d.terlaluBesar) throw new Error(`file ${(d.ukuran / 1048576).toFixed(1)} MB > 64 MB`);
      return { buf: d.buf, sumber: "Cobalt" };
    } catch (e) { errors.push(`${base.replace("https://", "")}: ${String(e.message).slice(0, 70)}`); }
  }
  throw new Error(`Cobalt gagal (${errors.join("; ")})`);
}

const YTDLP_FILE = path.join(CACHE_DIR, "yt-dlp");
let ytdlpSiap = null;
async function siapkanYtDlp() {
  if (!ytdlpSiap) {
    ytdlpSiap = (async () => {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      for (const cache of [path.join(ROOT, "tmp", "alldown", "yt-dlp"),
        path.join(os.tmpdir(), "spotify-cache", "yt-dlp")]) {
        if (!fs.existsSync(YTDLP_FILE) && fs.existsSync(cache)) {
          try { fs.copyFileSync(cache, YTDLP_FILE); } catch {}
        }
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
  return ytdlpSiap;
}
async function viaYtDlp(video, mauAudio, kualitas) {
  const py = await siapkanYtDlp();
  const kerja = fs.mkdtempSync(path.join(CACHE_DIR, "job-"));
  try {
    const args = [YTDLP_FILE, "--no-playlist", "--no-warnings",
      "--max-filesize", "64M", "--socket-timeout", "30"];
    const ffmpegBin = [process.env.FFMPEG_PATH, "/usr/bin/ffmpeg",
      SYSROOT && path.join(SYSROOT, "usr", "bin", "ffmpeg")].filter(Boolean)
      .find((p) => { try { return fs.existsSync(p); } catch { return false; } });
    if (ffmpegBin) args.push("--ffmpeg-location", ffmpegBin);
    if (mauAudio) {
      args.push("-x", "--audio-format", "mp3", "--audio-quality", "0",
        "-f", "ba[ext=m4a]/ba/b");
    } else {
      args.push("-f",
        `bv*[height<=${kualitas}][ext=mp4]+ba[ext=m4a]/b[ext=mp4][height<=${kualitas}]/b[height<=${kualitas}]/b`,
        "--merge-output-format", "mp4");
    }
    args.push("-o", path.join(kerja, "%(title).60s.%(ext)s"), video.url);
    await execFileAsync(py, args,
      { timeout: 300000, maxBuffer: 16 * 1024 * 1024, env: envSysroot() });
    const file = fs.readdirSync(kerja).map((f) => path.join(kerja, f))
      .filter((f) => fs.statSync(f).isFile())
      .sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
    if (!file) throw new Error("yt-dlp tidak menghasilkan file");
    const buf = fs.readFileSync(file);
    if (buf.length > MAX_BYTES) throw new Error(`file ${(buf.length / 1048576).toFixed(1)} MB > 64 MB`);
    return { buf, sumber: "yt-dlp" };
  } finally { try { fs.rmSync(kerja, { recursive: true, force: true }); } catch {} }
}

async function unduhMedia(video, mauAudio, kualitas) {
  const jalur = [
    ["Invidious", () => viaInvidious(video, mauAudio, kualitas)],
    ["Cobalt", () => viaCobalt(video, mauAudio, kualitas)],
    ["yt-dlp", () => viaYtDlp(video, mauAudio, kualitas)],
  ];
  const errors = [];
  for (const [nama, fn] of jalur) {
    try {
      const hasil = await fn();
      console.log(`[YOUTUBE] ${mauAudio ? "mp3" : "mp4"} "${video.title.slice(0, 60)}" via ${nama}: ${hasil.buf.length} byte`);
      return hasil;
    } catch (e) {
      errors.push(`${nama}: ${String(e.message).slice(0, 120)}`);
      console.log(`[YOUTUBE] ${mauAudio ? "mp3" : "mp4"} via ${nama} gagal: ${String(e.message).slice(0, 160)}`);
    }
  }
  throw new Error(errors.join("; ").slice(0, 350));
}

// ---------- kirim MP3 + cover jadi 1 ----------
async function tanamCover(buf, video) {
  let coverBuf = null;
  for (const url of [`https://i.ytimg.com/vi/${video.id}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${video.id}/sddefault.jpg`, coverYouTube(video.id)]) {
    try {
      const c = await ambilBuffer(url, 2 * 1024 * 1024);
      // maxresdefault yang tidak ada dibalas placeholder kecil.
      if (!c.terlaluBesar && c.buf.length > 10000) { coverBuf = c.buf; break; }
    } catch {}
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "youtube-cover-"));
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
    const mp3Asli = buf.slice(0, 3).toString("latin1") === "ID3" ||
      (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
    if (mp3Asli) args.push("-c", "copy");
    else args.push("-c:a", "libmp3lame", "-b:a", "192k",
      ...(coverBuf ? ["-c:v", "copy"] : []));
    args.push("-id3v2_version", "3",
      "-metadata", `title=${video.title || ""}`,
      "-metadata", `artist=${video.channel || ""}`,
      keluar);
    await jalankanFfmpeg(args);
    const hasil = fs.readFileSync(keluar);
    if (hasil.length < 10000) throw new Error("MP3 hasil tanam cover kekecilan");
    return hasil;
  } catch (e) {
    console.error("[YOUTUBE] tanam cover gagal, pakai audio asli:",
      String(e.message || e).slice(0, 200));
    return buf;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const namaFile = (video, ext) =>
  `${video.title || "youtube"}.${ext}`.replace(/[\\/:*?"<>|]/g, "").slice(0, 120);

async function kirimMp3(sock, jid, m, video, hasil) {
  const buf = await tanamCover(hasil.buf, video);
  const fileName = namaFile(video, "mp3");
  const dokumen = { document: buf, mimetype: "audio/mpeg", fileName };
  if (buf.length > 20 * 1024 * 1024) {
    const r = await sock.sendMessage(jid, dokumen, { quoted: m });
    console.log(`[YOUTUBE] dokumen mp3 terkirim ${buf.length} byte id=${r?.key?.id || "-"}`);
    return r;
  }
  try {
    const r = await sock.sendMessage(jid,
      { audio: buf, mimetype: "audio/mpeg", ptt: false, fileName }, { quoted: m });
    console.log(`[YOUTUBE] audio polos terkirim ${buf.length} byte id=${r?.key?.id || "-"}`);
    return r;
  } catch (e) {
    console.error("[YOUTUBE] kirim audio polos gagal, fallback dokumen:",
      String(e.message || e).slice(0, 300));
    return sock.sendMessage(jid, dokumen, { quoted: m });
  }
}
async function kirimMp4(sock, jid, m, video, hasil) {
  const caption = [
    judul("YOUTUBE MP4"),
    "",
    `┃ *${video.title}*`,
    `┃ ${video.channel || "-"}${video.duration ? " · " + fmtDurasi(video.duration) : ""}`,
    `┃ ${video.url}`,
  ].join("\n");
  try {
    const r = await sock.sendMessage(jid,
      { video: hasil.buf, mimetype: "video/mp4", caption, fileName: namaFile(video, "mp4") },
      { quoted: m });
    console.log(`[YOUTUBE] video terkirim ${hasil.buf.length} byte id=${r?.key?.id || "-"}`);
    return r;
  } catch (e) {
    console.error("[YOUTUBE] kirim video gagal, fallback dokumen:",
      String(e.message || e).slice(0, 300));
    return sock.sendMessage(jid,
      { document: hasil.buf, mimetype: "video/mp4", fileName: namaFile(video, "mp4"), caption },
      { quoted: m });
  }
}

// ---------- tampilan ----------
function teksList(videos, prefix) {
  const isi = [judul("YOUTUBE SEARCH"), ""];
  videos.forEach((v, i) => {
    isi.push(`┃ *${i + 1}.* ${v.title}`);
    isi.push(`┃     ${v.channel || "-"}${v.duration ? " · " + fmtDurasi(v.duration) : ""}${v.views ? " · " + v.views : ""}`);
  });
  isi.push("", baris(`Reply list ini pakai nomor buat MP3, atau ${prefix}yt mp4 <nomor> buat MP4`));
  return isi.join("\n");
}
function teksBantuan(prefix) {
  return [
    judul("YOUTUBE"),
    "",
    baris("*Download*"),
    `┃ ${prefix}ytmp3 <judul/link>`,
    `┃ ${prefix}ytmp4 <judul/link>`,
    `┃ ${prefix}ytmp4 <link> --360`,
    "",
    baris("*Search*"),
    `┃ ${prefix}yt <judul>`,
    `┃ Reply list pakai nomor buat MP3`,
    `┃ ${prefix}yt mp4 <nomor> buat MP4`,
    "",
    baris(`Contoh: ${prefix}ytmp3 hindia evaluasi`),
  ].join("\n");
}
async function simpanList(sock, jid, m, who, teks, videos) {
  const terkirim = await sock.sendMessage(jid, { text: teks }, { quoted: m });
  const data = { videos, t: Date.now() };
  if (terkirim?.key?.id) lists.set(terkirim.key.id, data);
  listTerakhir.set(`${jid}|${who}`, data);
  return terkirim;
}

async function prosesDownload(sock, jid, m, video, mauAudio, kualitas) {
  const batas = mauAudio ? 20 * 60 : 30 * 60;
  if (video.duration && video.duration > batas) {
    throw new Error(`Videonya kepanjangan (${fmtDurasi(video.duration)}), maks ${batas / 60} menit buat ${mauAudio ? "MP3" : "MP4"}.`);
  }
  const hasil = await unduhMedia(video, mauAudio, kualitas);
  if (video.duration && video.duration > batas) {
    throw new Error(`Videonya kepanjangan (${fmtDurasi(video.duration)}), maks ${batas / 60} menit buat ${mauAudio ? "MP3" : "MP4"}.`);
  }
  if (mauAudio) await kirimMp3(sock, jid, m, video, hasil);
  else await kirimMp4(sock, jid, m, video, hasil);
  return hasil;
}

// Reply list pakai nomor tanpa prefix (dipanggil hook index.js) -> MP3.
global.__youtubeReply = async ({ sock, m, jid, teks, balas }) => {
  const ctx = m.message?.extendedTextMessage?.contextInfo;
  const stanzaId = ctx?.stanzaId;
  if (!stanzaId || !lists.has(stanzaId)) return false;
  const data = lists.get(stanzaId);
  if (Date.now() - data.t > EXPIRY_MS) {
    lists.delete(stanzaId);
    await balas("List-nya sudah kedaluwarsa, ketik .yt lagi ya.");
    return true;
  }
  const nomor = parseInt(String(teks).trim(), 10);
  const video = data.videos[nomor - 1];
  const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
  if (!video) { await react("❌"); await balas(`Nomornya 1-${data.videos.length} aja.`); return true; }
  await react("⏳");
  try {
    await prosesDownload(sock, jid, m, { ...video }, true, 720);
    await react("✅");
  } catch (e) {
    console.error("[YOUTUBE]", String(e.message || e).slice(0, 300));
    await react("❌");
    await balas(`❌ Gagal download MP3: ${String(e.message || e).slice(0, 300)}`);
  }
  return true;
};

module.exports = {
  cmd: ["ytmp3", "ytmp4", "yt", "youtube", "yts", "ytsearch"],
  desc: "YouTube search, download MP3 audio+cover & MP4 video (full scrape)",
  owner: false,
  group: false,
  run: async ({ sock, m, jid, text, balas, config, cmd }) => {
    const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
    const prefix = config?.prefix || ".";
    let arg = String(text || "").trim();
    const who = m.key.participant || m.key.remoteJid;

    // Kualitas MP4: --360 / --480 / --720 (default 720).
    let kualitas = 720;
    const mKualitas = arg.match(/--(360|480|720)\b/);
    if (mKualitas) {
      kualitas = Number(mKualitas[1]);
      arg = arg.replace(mKualitas[0], "").trim();
    }

    let mode; // "search" | "mp3" | "mp4"
    let q = arg;
    if (cmd === "ytmp3") mode = "mp3";
    else if (cmd === "ytmp4") mode = "mp4";
    else {
      const [subMentah, ...sisa] = arg.split(/\s+/);
      const sub = (subMentah || "").toLowerCase();
      if (["mp3", "audio"].includes(sub)) { mode = "mp3"; q = sisa.join(" ").trim(); }
      else if (["mp4", "video"].includes(sub)) { mode = "mp4"; q = sisa.join(" ").trim(); }
      else if (["search", "cari"].includes(sub)) { mode = "search"; q = sisa.join(" ").trim(); }
      else mode = "search";
    }

    if (!q || /^(help|menu)$/i.test(q)) return balas(teksBantuan(prefix));

    await react("⏳");
    try {
      if (mode === "search") {
        const videos = (await searchYouTube(q)).slice(0, 10);
        if (!videos.length) throw new Error(`"${q}" tidak ditemukan`);
        await simpanList(sock, jid, m, who, teksList(videos, prefix), videos);
      } else {
        const sisaCd = 10000 - (Date.now() - (cooldown.get(who) || 0));
        if (sisaCd > 0) { await react("❌"); return balas(`Tunggu ${Math.ceil(sisaCd / 1000)} detik lagi ya.`); }
        cooldown.set(who, Date.now());
        let video = null;
        if (/^\d{1,2}$/.test(q)) {
          const data = listTerakhir.get(`${jid}|${who}`);
          video = data && Date.now() - data.t <= EXPIRY_MS ? data.videos[Number(q) - 1] : null;
          if (!video) { await react("❌"); return balas(`List terakhir tidak ada/kedaluwarsa. Search dulu: ${prefix}yt <judul>`); }
          video = { ...video };
        } else {
          const id = idYouTube(q);
          if (id && /youtu\.?be|youtube\.com|^[\w-]{11}$/.test(q)) {
            video = await metadataLink(id);
          } else {
            video = { ...(await searchYouTube(q))[0] };
            if (!video?.id) throw new Error(`"${q}" tidak ditemukan`);
          }
        }
        await prosesDownload(sock, jid, m, video, mode === "mp3", kualitas);
      }
      await react("✅");
    } catch (e) {
      console.error("[YOUTUBE]", String(e.message || e).slice(0, 300));
      await react("❌");
      return balas(`❌ YouTube gagal: ${String(e.message || e).slice(0, 300)}`);
    }
  },
};
