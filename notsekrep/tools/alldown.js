/**
 * Creator: VaLen&Dax
 * ChVal: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * ChDax: https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * ChBackupVal: https://whatsapp.com/channel/0029VbExEzGLY6dDHmGgRT1p
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 *
 * PLUGIN      : alldown
 * NAME        : All-in-One Downloader (Full Scrape)
 * VERSION     : 1.3.1 (standalone 1 file)
 * TYPE        : CommonJS (Node 18+)
 * KATEGORI    : Tools / Downloader
 * DESK        : Satu command buat download dari banyak platform,
 *               full scrape langsung ke tiap platform, BUKAN cuma
 *               ApiVal. Urutan jalur tiap platform:
 *               TikTok   : TikWM publik -> @xazepysk/scrapers -> yt-dlp
 *               Spotify  : scrape metadata Spotify -> cari lagunya di
 *                          YouTube (@xazepysk/scrapers Search) -> audio
 *                          full via Invidious/Cobalt/yt-dlp (preview 30
 *                          detik cuma cadangan terakhir)
 *               YouTube  : Invidious publik (adaptive video+audio
 *                          digabung ffmpeg; IP container kena bot-check
 *                          YouTube langsung) -> Cobalt publik -> yt-dlp
 *                          -> @bochilteam/scraper
 *               Instagram: @xazepysk/scrapers -> API IG langsung
 *                          (media/info, cookie lib/ig-cookie.txt
 *                          disanitasi) -> yt-dlp -> Cobalt publik
 *                          -> @bochilteam/scraper
 *               Facebook : @bochilteam/scraper -> @xazepysk/scrapers
 *                          -> yt-dlp
 *               X/Twitter: FxTwitter API v2 (varian mp4 <=720p yang
 *                          muat 64 MB, bukan varian tertinggi) ->
 *                          FxTwitter lama -> Cobalt -> bochil ->
 *                          @xazepysk/scrapers -> yt-dlp. Link
 *                          mobile/i/status/t.co/fixupx juga bisa,
 *                          media di tweet quote ikut diambil.
 *               Pinterest: @xazepysk/scrapers -> scrape og:video/
 *                          og:image halaman pin -> yt-dlp
 *               SoundCloud: @xazepysk/scrapers -> yt-dlp audio
 *               MediaFire: scrape tombol download halaman -> bochil
 *                          -> @xazepysk/scrapers
 *               Google Drive: scrape halaman confirm -> download
 *                          langsung jadi dokumen
 *               Threads  : scrape og:video/og:image -> Playwright
 *                          Chromium (launcher inline) -> yt-dlp
 *               Reddit   : Cobalt -> yt-dlp -> JSON postingan/og
 *               Twitch   : yt-dlp (clip/VOD) -> og -> Cobalt
 *               Dailymotion: metadata player publik -> yt-dlp -> og
 *               Vimeo    : config player publik -> yt-dlp -> og
 *               Bilibili : yt-dlp -> Cobalt -> og
 *               CapCut   : scrape halaman share/template (og + mp4
 *                          di HTML) -> Playwright -> yt-dlp
 *               SnackVideo: og/mp4 halaman -> yt-dlp -> Playwright
 *               Likee    : og/mp4 halaman -> yt-dlp -> Playwright
 *               Telegram : scrape embed publik t.me (video/foto)
 *                          -> og -> yt-dlp
 *               Tumblr   : Cobalt -> yt-dlp -> og
 *               Imgur    : file langsung i.imgur -> og:video -> yt-dlp
 *               Giphy    : media.giphy.com mp4 langsung -> og
 *               Apple Music/Deezer/Joox: metadata publik (iTunes
 *                          lookup / api.deezer.com / og Joox) -> cari
 *                          lagunya di YouTube -> audio full, preview
 *                          resmi cuma cadangan terakhir
 *               ApiVal punya VaLen cuma fallback TERAKHIR kalau
 *               semua jalur scrape di atas gagal.
 *               yt-dlp (zipapp resmi GitHub) diunduh otomatis sekali
 *               ke folder tmp/alldown dan dijalankan pakai Python
 *               .sysroot container; ffmpeg buat gabung video+audio
 *               dan convert audio ke MP3.
 *
 * TATA CARA   :
 * .alldown <link>          — download video/foto/file dari link apa pun
 * .alldown <link> --audio  — audionya saja (MP3)
 * .alldown                 — tata cara + daftar platform
 * Alias: .dl, .download
 * Platform (26):
 *   Video        : Bilibili, CapCut, Dailymotion, Facebook,
 *                  Instagram, Likee, Reddit, SnackVideo, Telegram,
 *                  Threads, TikTok, Tumblr, Twitch, Vimeo,
 *                  X/Twitter, YouTube
 *   Musik        : Apple Music, Deezer, Joox, SoundCloud, Spotify
 *   File & Gambar: Giphy, Google Drive, Imgur, MediaFire, Pinterest
 * Contoh: .alldown https://vt.tiktok.com/xxxxxx/
 *         .dl https://open.spotify.com/track/xxxx
 *         .download https://youtu.be/xxxx --audio
 * Batas kirim WhatsApp 64 MB; di atas itu dikirim link aslinya.
 * Jeda 10 detik per user, reaction ⏳ proses, ✅ sukses, ❌ error.
 *
 * DEPENDENCY  : STANDALONE 1 FILE. Tidak butuh file lokal lain
 *               (lib/chromium.js sudah digabung inline di sini).
 *               Cuma paket npm: @bochilteam/scraper,
 *               @xazepysk/scrapers, playwright (opsional, buat
 *               render Threads/CapCut/dll) + binary sistem
 *               python3/ffmpeg/chromium yang dicari otomatis
 *               (env PYTHON_PATH/FFMPEG_PATH/CHROMIUM_PATH, PATH,
 *               atau .sysroot container bila ada).
 *               yt-dlp diunduh otomatis ke cache, tidak perlu
 *               install manual. Satu-satunya file lokal OPSIONAL:
 *               cookie Instagram (env IG_COOKIE_FILE, atau
 *               ig-cookie.txt di samping file ini, atau
 *               lib/ig-cookie.txt) — tanpa itu Instagram tetap
 *               dicoba jalur publik/embed.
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
// Cache yt-dlp/job: tmp sistem bila lega, kalau sempit (container
// /tmp cuma 100MB) pakai tmp/alldown di volume bot. Folder dibuat
// otomatis, bukan dependensi yang harus disiapkan manual.
const CACHE_DIR = (() => {
  if (process.env.ALLDOWN_CACHE) return process.env.ALLDOWN_CACHE;
  try {
    const st = fs.statfsSync(os.tmpdir());
    if (st.bavail * st.bsize > 400 * 1024 * 1024) {
      return path.join(os.tmpdir(), "alldown-cache");
    }
  } catch {}
  return path.join(ROOT, "tmp", "alldown");
})();
// .sysroot (Chromium/Python/ffmpeg Alpine di volume) OPSIONAL:
// dipakai bila ada, bukan syarat. Di server lain binary dicari
// dari env/PATH/playwright bawaan.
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
// Launcher Chromium inline (dulu lib/chromium.js): Playwright npm +
// binary Chromium dicari otomatis, jadi plugin ini 1 file saja.
async function launchChromium(opts = {}) {
  const { chromium } = require("playwright");
  const kandidat = [
    process.env.CHROMIUM_PATH,
    SYSROOT && path.join(SYSROOT, "usr", "lib", "chromium", "chromium"),
    SYSROOT && path.join(SYSROOT, "usr", "bin", "chromium"),
    SYSROOT && path.join(SYSROOT, "usr", "bin", "chromium-browser"),
    "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
  ].filter(Boolean);
  const executablePath = kandidat.find((p) => { try { return fs.existsSync(p); } catch { return false; } });
  return chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    env: envSysroot(),
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    ...opts,
  });
}
const YTDLP_FILE = path.join(CACHE_DIR, "yt-dlp");
const YTDLP_URL = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp";
const cooldown = new Map();

const judul = (t) => `ପ ｡ : ˚ ⊹ ⁺  *${t}* ˚`;
const baris = (t) => `୨ৎ ｡ ˚ ${t}`;
const bersih = (s, max = 300) =>
  String(s || "").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const fmtMB = (n) => `${(Number(n || 0) / 1048576).toFixed(1)} MB`;

function deteksiPlatform(url) {
  const u = String(url || "").toLowerCase();
  if (/tiktok\.com/.test(u)) return "tiktok";
  if (/open\.spotify\.com|spotify\.link/.test(u)) return "spotify";
  if (/youtube\.com|youtu\.be|music\.youtube\.com/.test(u)) return "youtube";
  if (/instagram\.com|instagr\.am/.test(u)) return "instagram";
  if (/facebook\.com|fb\.watch|fb\.com/.test(u)) return "facebook";
  if (/(^|\/\/)(www\.|mobile\.)?(x\.com|twitter\.com|fxtwitter\.com|fixupx\.com|vxtwitter\.com|fixvx\.com|twittpr\.com|t\.co)\//.test(u)) return "twitter";
  if (/pinterest\.|pin\.it/.test(u)) return "pinterest";
  if (/soundcloud\.com/.test(u)) return "soundcloud";
  if (/mediafire\.com/.test(u)) return "mediafire";
  if (/drive\.google\.com|docs\.google\.com/.test(u)) return "gdrive";
  if (/threads\.(net|com)/.test(u)) return "threads";
  if (/reddit\.com|redd\.it/.test(u)) return "reddit";
  if (/twitch\.tv/.test(u)) return "twitch";
  if (/dailymotion\.com|dai\.ly/.test(u)) return "dailymotion";
  if (/vimeo\.com/.test(u)) return "vimeo";
  if (/bilibili\.(com|tv)|b23\.tv/.test(u)) return "bilibili";
  if (/capcut\.(com|net)/.test(u)) return "capcut";
  if (/snackvideo\.com|sck\.io/.test(u)) return "snackvideo";
  if (/likee\.(video|com)/.test(u)) return "likee";
  if (/(^|\/\/)(t\.me|telegram\.(me|dog))\//.test(u)) return "telegram";
  if (/tumblr\.com/.test(u)) return "tumblr";
  if (/imgur\.com/.test(u)) return "imgur";
  if (/giphy\.com|gph\.is/.test(u)) return "giphy";
  if (/music\.apple\.com/.test(u)) return "applemusic";
  if (/deezer\.(com|page\.link)/.test(u)) return "deezer";
  if (/joox\.com/.test(u)) return "joox";
  return "lainnya";
}

const NAMA_PLATFORM = {
  tiktok: "TikTok", spotify: "Spotify", youtube: "YouTube",
  instagram: "Instagram", facebook: "Facebook", twitter: "X/Twitter",
  pinterest: "Pinterest", soundcloud: "SoundCloud", mediafire: "MediaFire",
  gdrive: "Google Drive", threads: "Threads", reddit: "Reddit",
  twitch: "Twitch", dailymotion: "Dailymotion", vimeo: "Vimeo",
  bilibili: "Bilibili", capcut: "CapCut", snackvideo: "SnackVideo",
  likee: "Likee", telegram: "Telegram", tumblr: "Tumblr",
  imgur: "Imgur", giphy: "Giphy", applemusic: "Apple Music",
  deezer: "Deezer", joox: "Joox", lainnya: "Link",
};

async function ambilBuffer(url, maks = MAX_BYTES, headers = {}) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "*/*", ...headers },
    redirect: "follow",
    signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error(`Unduh file HTTP ${r.status}`);
  const len = Number(r.headers.get("content-length") || 0);
  if (len > maks) return { terlaluBesar: true, ukuran: len, url: r.url };
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > maks) return { terlaluBesar: true, ukuran: buf.length, url: r.url };
  if (buf.length < 500) throw new Error("File hasil unduhan tidak valid/kekecilan");
  return { buf, url: r.url, contentType: r.headers.get("content-type") || "" };
}

async function ambilJson(url, opts = {}) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json", ...(opts.headers || {}) },
    method: opts.method || "GET",
    body: opts.body,
    redirect: "follow",
    signal: AbortSignal.timeout(opts.timeout || 45000),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(`HTTP ${r.status}`);
  return j;
}

async function ambilTeks(url, headers = {}) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,*/*", "Accept-Language": "id-ID,id;q=0.9,en;q=0.8", ...headers },
    redirect: "follow",
    signal: AbortSignal.timeout(45000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { teks: await r.text(), url: r.url };
}

function ogMeta(html, prop) {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']|` +
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i");
  const m = String(html || "").match(re);
  return m ? (m[1] || m[2] || "").replace(/&amp;/g, "&") : null;
}

// ---------- yt-dlp ----------
let ytdlpSiap = null;
async function pastikanYtDlp() {
  if (ytdlpSiap) return ytdlpSiap;
  ytdlpSiap = (async () => {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    if (!fs.existsSync(YTDLP_FILE) || fs.statSync(YTDLP_FILE).size < 1000000) {
      const r = await fetch(YTDLP_URL, { redirect: "follow", signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error(`Unduh yt-dlp HTTP ${r.status}`);
      fs.writeFileSync(YTDLP_FILE, Buffer.from(await r.arrayBuffer()));
    }
    const pythonKandidat = [
      process.env.PYTHON_PATH,
      SYSROOT && path.join(SYSROOT, "usr", "bin", "python3"),
      "python3",
      "python",
    ].filter(Boolean);
    for (const py of pythonKandidat) {
      try {
        await execFileAsync(py, [YTDLP_FILE, "--version"], {
          timeout: 30000,
          env: envSysroot(),
        });
        return py;
      } catch {}
    }
    throw new Error("Python buat yt-dlp tidak ketemu");
  })().catch((e) => { ytdlpSiap = null; throw e; });
  return ytdlpSiap;
}

// Redaksi nilai cookie/token dari teks apa pun sebelum dilog/ditampilkan.
function redaksi(s) {
  return String(s || "")
    .replace(/(sessionid|csrftoken|ds_user_id|mid|ig_did|ig_nrcb|rur)\s*=\s*[^\s;"]+/gi, "$1=<redacted>")
    .replace(/(cookie\s*:\s*)[^\n]+/gi, "$1<redacted>");
}
// Kegagalan jalur cadangan yang akhirnya digantikan fallback lain bukan
// error buat user, jadi jangan memenuhi console panel. Log rinci hanya
// bila ALLDOWN_DEBUG=1; kegagalan final tetap dicatat sekali di run().
const logGagal = (label, e) => {
  if (process.env.ALLDOWN_DEBUG === "1") {
    console.error(`[ALLDOWN] ${label} gagal:`, redaksi(e?.message || e).slice(0, 300));
  }
};

function cookiePairs() {
  // Ambil HANYA sessionid/csrftoken/ds_user_id dari file cookie IG
  // OPSIONAL (env IG_COOKIE_FILE / ig-cookie.txt di samping plugin /
  // lib/ig-cookie.txt), buang tab/spasi/metadata/komentar yang
  // nyelip (tab bikin entry Netscape invalid dan cookie di-skip
  // yt-dlp). Nilai tidak pernah dilog. Tanpa file ini Instagram
  // tetap jalan lewat jalur publik/embed.
  try {
    const fileCookie = [
      process.env.IG_COOKIE_FILE,
      path.join(__dirname, "ig-cookie.txt"),
      path.join(ROOT, "lib", "ig-cookie.txt"),
      path.join(process.cwd(), "lib", "ig-cookie.txt"),
    ].filter(Boolean).find((p) => { try { return fs.existsSync(p); } catch { return false; } });
    if (!fileCookie) return null;
    const mentah = fs.readFileSync(fileCookie, "utf8");
    const pairs = {};
    for (const m of mentah.matchAll(/(sessionid|csrftoken|ds_user_id)\s*=\s*([^\s;]+)/g)) {
      pairs[m[1]] = m[2].replace(/[\t\r\n"']/g, "");
    }
    return pairs.sessionid ? pairs : null;
  } catch { return null; }
}

function cookieNetscape() {
  // -> file Netscape sementara buat yt-dlp; pemanggil WAJIB menghapusnya.
  const pairs = cookiePairs();
  if (!pairs) return null;
  const file = path.join(CACHE_DIR, `ig-cookies-${process.pid}-${Date.now()}.txt`);
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const isi = ["# Netscape HTTP Cookie File",
    ...Object.entries(pairs).map(([k, v]) => `.instagram.com\tTRUE\t/\tTRUE\t1893456000\t${k}\t${v}`)].join("\n");
  fs.writeFileSync(file, isi, { mode: 0o600 });
  return file;
}

async function viaYtDlp(url, mauAudio, platform) {
  const py = await pastikanYtDlp();
  const kerja = fs.mkdtempSync(path.join(CACHE_DIR, "job-"));
  let fileCookie = null;
  try {
    const args = [
      YTDLP_FILE, "--no-playlist", "--no-warnings", "--restrict-filenames",
      "--max-filesize", "64M", "--socket-timeout", "30",
      "-o", path.join(kerja, "%(title).60s.%(ext)s"),
    ];
    if (platform === "instagram") {
      fileCookie = cookieNetscape();
      if (fileCookie) args.push("--cookies", fileCookie);
    }
    // Format utama <=720p; kalau extractor platform tidak punya format
    // seperti itu (X/Twitch/Bilibili dll), ulangi dengan format longgar
    // sebelum menyerah. Audio juga begitu (video X tidak punya ba terpisah).
    const formatKandidat = mauAudio
      ? ["ba[ext=m4a]/ba/b", "b"]
      : ["bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]/b",
         "bv*[height<=720]+ba/b[height<=720]/b", "b"];
    let errorTerakhir = null;
    let berhasil = false;
    for (const format of formatKandidat) {
      const argsFormat = [...args];
      if (mauAudio) argsFormat.push("-x", "--audio-format", "mp3", "--audio-quality", "0");
      else argsFormat.push("--merge-output-format", "mp4");
      argsFormat.push("-f", format, url);
      try {
        await execFileAsync(py, argsFormat, {
          timeout: 300000, maxBuffer: 16 * 1024 * 1024,
          env: envSysroot(),
        });
        berhasil = true;
        break;
      } catch (e) {
        // stderr yt-dlp bisa memuat nilai cookie: redaksi sebelum dilempar/dilog.
        const ekor = redaksi(e.stderr || e.message || e).trim().split("\n").filter(Boolean).pop() || "yt-dlp gagal";
        errorTerakhir = new Error(ekor.slice(0, 250));
        // Error bukan soal format (privat/dihapus/404) tidak akan sembuh
        // dengan format lain; langsung berhenti biar tidak lama.
        if (!/format|requested format|no video formats|unable to extract/i.test(ekor)) break;
      }
    }
    if (!berhasil) throw errorTerakhir || new Error("yt-dlp gagal");
    const file = fs.readdirSync(kerja)
      .map((f) => path.join(kerja, f))
      .filter((f) => fs.statSync(f).isFile())
      .sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
    if (!file) throw new Error("yt-dlp tidak menghasilkan file (mungkin >64 MB / privat)");
    const buf = fs.readFileSync(file);
    if (buf.length > MAX_BYTES) return { terlaluBesar: true, ukuran: buf.length };
    return {
      buf,
      jenis: mauAudio ? "audio" : "video",
      namaFile: path.basename(file),
      judul: path.basename(file).replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " "),
      sumber: "yt-dlp",
    };
  } finally {
    try { fs.rmSync(kerja, { recursive: true, force: true }); } catch {}
    if (fileCookie) try { fs.rmSync(fileCookie, { force: true }); } catch {}
  }
}

// ---------- ffmpeg ----------
async function jalankanFfmpeg(args) {
  for (const bin of [process.env.FFMPEG_PATH, "/usr/bin/ffmpeg", "ffmpeg", SYSROOT && path.join(SYSROOT, "usr", "bin", "ffmpeg")].filter(Boolean)) {
    try {
      await execFileAsync(bin, ["-hide_banner", "-loglevel", "error", "-y", ...args], { timeout: 240000, env: envSysroot() });
      return;
    } catch (e) {
      if (e.code === "ENOENT") continue;
      throw new Error(`ffmpeg gagal: ${redaksi(e.stderr || e.message).slice(0, 200)}`);
    }
  }
  throw new Error("ffmpeg tidak ketemu");
}

// ---------- Invidious publik (relay YouTube) ----------
// IP container kena bot-check YouTube ("Sign in to confirm you're not a
// bot") di semua client yt-dlp/innertube, jadi stream diambil lewat
// instance Invidious publik yang fetch dari IP mereka (local=true =
// stream diproxy instance). Format adaptive video+audio digabung ffmpeg.
const INVIDIOUS_INSTANCES = [
  "https://yt.chocolatemoo53.com",
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://invidious.tiekoetter.com",
];

function idYouTube(url) {
  const s = String(url || "");
  return s.match(/[?&]v=([\w-]{11})/)?.[1] ||
    s.match(/(?:youtu\.be|shorts|live|embed)\/([\w-]{11})/)?.[1] ||
    (/^[\w-]{11}$/.test(s) ? s : null);
}

async function viaInvidious(videoId, mauAudio) {
  const errors = [];
  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const j = await ambilJson(`${base}/api/v1/videos/${videoId}?local=true`, { timeout: 30000 });
      const judul = bersih(j.title || "Video YouTube", 200);
      const adapt = j.adaptiveFormats || [];
      const audio = adapt.filter((f) => /^audio\/mp4/.test(f.type || "") && f.url)
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0] ||
        adapt.filter((f) => /^audio\//.test(f.type || "") && f.url)
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      if (mauAudio) {
        if (!audio) throw new Error("tidak ada stream audio");
        const d = await ambilBuffer(audio.url);
        if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, judul, sumber: "Invidious" };
        // m4a -> mp3 biar mimetype audio/mpeg di WhatsApp valid
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        const kerja = fs.mkdtempSync(path.join(CACHE_DIR, "inv-"));
        try {
          const masuk = path.join(kerja, "audio.m4a");
          const keluar = path.join(kerja, "audio.mp3");
          fs.writeFileSync(masuk, d.buf);
          await jalankanFfmpeg(["-i", masuk, "-vn", "-codec:a", "libmp3lame", "-q:a", "2", keluar]);
          return { buf: fs.readFileSync(keluar), jenis: "audio", judul, sumber: "Invidious" };
        } catch {
          return { buf: d.buf, jenis: "audio", judul, sumber: "Invidious" };
        } finally { try { fs.rmSync(kerja, { recursive: true, force: true }); } catch {} }
      }
      const progresif = (j.formatStreams || [])
        .filter((f) => /video\/mp4/.test(f.type || "") && f.url && (parseInt(f.qualityLabel) || 0) <= 720)
        .sort((a, b) => (parseInt(b.qualityLabel) || 0) - (parseInt(a.qualityLabel) || 0))[0];
      if (progresif) {
        const d = await ambilBuffer(progresif.url);
        if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, judul, sumber: "Invidious" };
        return { buf: d.buf, jenis: "video", judul, sumber: "Invidious" };
      }
      const video = adapt
        .filter((f) => /^video\/mp4/.test(f.type || "") && f.url && (parseInt(f.qualityLabel) || 9999) <= 720)
        .sort((a, b) =>
          ((parseInt(b.qualityLabel) || 0) - (parseInt(a.qualityLabel) || 0)) ||
          ((/avc1/.test(b.type) ? 1 : 0) - (/avc1/.test(a.type) ? 1 : 0)))[0];
      if (!video) throw new Error("tidak ada stream video mp4 <=720p");
      if (!audio) {
        const d = await ambilBuffer(video.url);
        if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, judul, sumber: "Invidious" };
        return { buf: d.buf, jenis: "video", judul, sumber: "Invidious (tanpa audio)" };
      }
      const [dv, da] = await Promise.all([ambilBuffer(video.url), ambilBuffer(audio.url)]);
      if (dv.terlaluBesar || da.terlaluBesar) {
        return { terlaluBesar: true, ukuran: (dv.ukuran || dv.buf.length) + (da.ukuran || da.buf.length), judul, sumber: "Invidious" };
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
        if (buf.length > MAX_BYTES) return { terlaluBesar: true, ukuran: buf.length, judul, sumber: "Invidious" };
        return { buf, jenis: "video", judul, sumber: "Invidious" };
      } finally { try { fs.rmSync(kerja, { recursive: true, force: true }); } catch {} }
    } catch (e) {
      errors.push(`${base.replace("https://", "")}: ${redaksi(e.message).slice(0, 80)}`);
    }
  }
  throw new Error(`Invidious gagal (${errors.join("; ")})`);
}

// ---------- Cobalt publik ----------
// Hanya instance yang menerima request publik tanpa JWT/API key.
// Instance kittycat/squair selalu menjawab error.api.auth.jwt.missing
// dari bot, jadi tidak dicoba lagi (bikin lambat + log berisik).
const COBALT_INSTANCES = [
  "https://api.cobalt.liubquanti.click",
  "https://rue-cobalt.xenon.zone",
  "https://cobalt.cloudwaddie.com",
];

async function viaCobalt(url, mauAudio) {
  const errors = [];
  for (const base of COBALT_INSTANCES) {
    try {
      const r = await fetch(base + "/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA },
        body: JSON.stringify(mauAudio
          ? { url, downloadMode: "audio", audioFormat: "mp3" }
          : { url, videoQuality: "720" }),
        signal: AbortSignal.timeout(60000),
      });
      const j = await r.json().catch(() => null);
      if (!j || j.status === "error") throw new Error(j?.error?.code || `HTTP ${r.status}`);
      const judul = bersih(String(j.filename || "").replace(/\.[a-z0-9]+$/i, ""), 200);
      if (j.status === "picker" && Array.isArray(j.picker) && j.picker.length) {
        const item = j.picker.find((p) => p.type === "video") || j.picker[0];
        const d = await ambilBuffer(item.url);
        if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link: item.url, judul, sumber: "Cobalt" };
        return { buf: d.buf, jenis: item.type === "photo" ? "gambar" : "video", judul, sumber: "Cobalt" };
      }
      if (!j.url) throw new Error(`status ${j.status} tanpa url`);
      const d = await ambilBuffer(j.url);
      if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link: j.url, judul, sumber: "Cobalt" };
      return { buf: d.buf, jenis: mauAudio ? "audio" : "video", judul, sumber: "Cobalt" };
    } catch (e) {
      errors.push(`${base.replace("https://", "")}: ${redaksi(e.message).slice(0, 80)}`);
    }
  }
  throw new Error(`Cobalt gagal (${errors.join("; ")})`);
}

// ---------- library scraper terinstall ----------
function bochil() { try { return require("@bochilteam/scraper"); } catch { return null; } }
function xaze() { try { return require("@xazepysk/scrapers"); } catch { return null; } }

function cariUrlMedia(obj, kedalaman = 0) {
  // Kumpulkan URL media dari hasil scraper apa pun bentuknya.
  const hasil = { video: [], audio: [], gambar: [], file: [] };
  const lihat = (v, kunci) => {
    if (!v || kedalaman > 6) return;
    if (typeof v === "string") {
      if (!/^https?:\/\//i.test(v)) return;
      const k = String(kunci || "").toLowerCase();
      if (/\.(mp4|webm|mov|mkv|m4v)(\?|$)/i.test(v) || /video|play|hd|sd/.test(k)) hasil.video.push(v);
      else if (/\.(mp3|m4a|ogg|wav|aac|opus)(\?|$)/i.test(v) || /audio|music|sound|stream|preview/.test(k)) hasil.audio.push(v);
      else if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(v) || /image|photo|cover|thumbnail|thumb|poster/.test(k)) hasil.gambar.push(v);
      else if (/download|url|link|file/.test(k)) hasil.file.push(v);
      return;
    }
    if (Array.isArray(v)) return v.forEach((x) => lihat(x, kunci));
    if (typeof v === "object") Object.entries(v).forEach(([k, x]) => lihat(x, k));
  };
  lihat(obj, "");
  for (const k of Object.keys(hasil)) hasil[k] = [...new Set(hasil[k])];
  return hasil;
}

async function dariHasilScraper(hasil, mauAudio, sumber, judulCadangan) {
  if (!hasil) throw new Error("Hasil scraper kosong");
  const media = cariUrlMedia(hasil);
  const judul = bersih(hasil.title || hasil.judul || hasil.caption || judulCadangan || "", 200);
  const urutan = mauAudio
    ? [["audio", media.audio], ["video", media.video]]
    : [["video", media.video], ["gambar", media.gambar], ["file", media.file], ["audio", media.audio]];
  for (const [jenis, daftar] of urutan) {
    for (const u of daftar.slice(0, 3)) {
      try {
        const d = await ambilBuffer(u);
        if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link: u, judul, sumber };
        const ct = d.contentType || "";
        let jenisFinal = jenis;
        if (/^video\//.test(ct)) jenisFinal = "video";
        else if (/^audio\//.test(ct)) jenisFinal = "audio";
        else if (/^image\//.test(ct)) jenisFinal = "gambar";
        else if (jenis === "file") jenisFinal = "dokumen";
        return { buf: d.buf, jenis: jenisFinal, judul, sumber, link: u };
      } catch {}
    }
  }
  throw new Error("Scraper tidak memberi link media yang bisa diunduh");
}

// ---------- scrape per platform ----------
async function scrapeTikTok(url, mauAudio) {
  // 1) TikWM publik langsung
  try {
    const r = await fetch("https://www.tikwm.com/api/", {
      method: "POST",
      headers: { "User-Agent": UA, Referer: "https://www.tikwm.com/", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ url, hd: "1" }),
      signal: AbortSignal.timeout(45000),
    });
    const j = await r.json().catch(() => null);
    if (j && j.code === 0 && j.data) {
      const d = j.data;
      const absolut = (u) => (u && u.startsWith("/") ? "https://www.tikwm.com" + u : u);
      const judul = bersih(d.title || "Video TikTok", 200);
      if (mauAudio && d.music) {
        const a = await ambilBuffer(absolut(d.music));
        if (!a.terlaluBesar) return { buf: a.buf, jenis: "audio", judul: bersih(d.music_info?.title || judul), sumber: "TikWM" };
      }
      if (Array.isArray(d.images) && d.images.length && !mauAudio) {
        return { gambarList: d.images.slice(0, 10).map(absolut), judul, sumber: "TikWM" };
      }
      const v = absolut(d.hdplay || d.play || d.wmplay);
      if (v) {
        const dwn = await ambilBuffer(v);
        if (dwn.terlaluBesar) return { terlaluBesar: true, ukuran: dwn.ukuran, link: v, judul, sumber: "TikWM" };
        return { buf: dwn.buf, jenis: mauAudio ? "audio" : "video", judul, sumber: "TikWM" };
      }
    }
    throw new Error(j?.msg || "TikWM kosong");
  } catch (e) { logGagal("TikWM", e); }
  // 2) @xazepysk/scrapers
  const x = xaze();
  if (x?.Download?.tiktok) {
    try { return await dariHasilScraper(await x.Download.tiktok(url), mauAudio, "@xazepysk/scrapers"); }
    catch (e) { logGagal("xaze tiktok", e); }
  }
  // 3) yt-dlp
  return viaYtDlp(url, mauAudio, "tiktok");
}

function durasiDetik(s) {
  const bagian = String(s || "").split(":").map(Number);
  if (bagian.some(isNaN) || !bagian.length) return null;
  return bagian.reduce((a, b) => a * 60 + b, 0);
}

async function cariYouTube(query, durasiTargetMs) {
  // @xazepysk/scrapers Search.youtube (scrape halaman search, jalan dari
  // IP container); bochil youtubeSearch cadangan (sering zod error).
  const x = xaze();
  if (x?.Search?.youtube) {
    try {
      const hasil = await x.Search.youtube(query);
      const daftar = (Array.isArray(hasil) ? hasil : [])
        .map((v) => ({ url: v.url, id: v.id || idYouTube(v.url), judul: v.title, durasi: durasiDetik(v.duration) }))
        .filter((v) => v.id);
      if (daftar.length) {
        if (durasiTargetMs) {
          const target = durasiTargetMs / 1000;
          daftar.sort((a, b) =>
            Math.abs((a.durasi ?? 1e9) - target) - Math.abs((b.durasi ?? 1e9) - target));
        }
        return daftar;
      }
    } catch (e) { logGagal("xaze youtubeSearch", e); }
  }
  const b = bochil();
  if (b?.youtubeSearch) {
    const s = await b.youtubeSearch(query);
    return (s?.video || []).map((v) => ({ url: v.url, id: idYouTube(v.url), judul: v.title }))
      .filter((v) => v.id);
  }
  return [];
}

async function audioYouTubeFull(videoId, url) {
  // Audio full satu video YouTube: Invidious -> Cobalt -> yt-dlp.
  const errors = [];
  for (const [nama, fn] of [
    ["Invidious", () => viaInvidious(videoId, true)],
    ["Cobalt", () => viaCobalt(url || `https://www.youtube.com/watch?v=${videoId}`, true)],
    ["yt-dlp", () => viaYtDlp(url || `https://www.youtube.com/watch?v=${videoId}`, true, "youtube")],
  ]) {
    try {
      const hasil = await fn();
      if (hasil.buf && hasil.buf.length > 500000) return hasil;
      errors.push(`${nama}: audio kekecilan (${hasil.buf?.length || 0} byte)`);
    } catch (e) { errors.push(`${nama}: ${redaksi(e.message).slice(0, 120)}`); }
  }
  throw new Error(errors.join("; "));
}

async function scrapeSpotify(url) {
  // 1) metadata scrape Spotify
  let meta = null;
  const x = xaze();
  if (x?.Download?.spotify) {
    try { meta = await x.Download.spotify(url); } catch (e) { logGagal("xaze spotify", e); }
  }
  if (!meta?.title) {
    const o = await ambilJson(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
    meta = { title: o.title, artists: [], cover: o.thumbnail_url };
  }
  const artis = (meta.artists || []).map((a) => a.name || a).join(", ");
  const judul = bersih(`${meta.title}${artis ? " - " + artis : ""}`, 200);
  // 2) cari lagu full di YouTube, urut yang durasinya paling dekat
  const kandidat = await cariYouTube(`${meta.title} ${artis} audio`, meta.duration)
    .catch((e) => { logGagal("cariYouTube spotify", e); return []; });
  let errorTerakhir = null;
  for (const k of kandidat.slice(0, 3)) {
    try {
      const hasil = await audioYouTubeFull(k.id, k.url);
      return { ...hasil, judul, cover: meta.cover || null, sumber: `scrape Spotify + YouTube (${hasil.sumber})` };
    } catch (e) {
      errorTerakhir = e;
      logGagal("spotify kandidat", e);
    }
  }
  // 3) preview 30 detik HANYA cadangan terakhir
  if (meta.preview) {
    const a = await ambilBuffer(meta.preview);
    if (!a.terlaluBesar) return { buf: a.buf, jenis: "audio", judul: judul + " (preview 30 detik)", cover: meta.cover, sumber: "preview Spotify" };
  }
  throw errorTerakhir || new Error("Lagu tidak ketemu di YouTube buat diambil audionya full");
}

async function scrapeYouTube(url, mauAudio) {
  const id = idYouTube(url);
  const errors = [];
  if (id) {
    try { return await viaInvidious(id, mauAudio); }
    catch (e) { errors.push(e.message); logGagal("invidious youtube", e); }
  }
  try { return await viaCobalt(url, mauAudio); }
  catch (e) { errors.push(e.message); logGagal("cobalt youtube", e); }
  try { return await viaYtDlp(url, mauAudio, "youtube"); }
  catch (e) { errors.push(`yt-dlp: ${e.message}`); logGagal("yt-dlp youtube", e); }
  const b = bochil();
  for (const fn of [b?.youtubedlv2, b?.youtubedl]) {
    if (!fn) continue;
    try { return await dariHasilScraper(await fn(url), mauAudio, "@bochilteam/scraper"); }
    catch (e) { errors.push(`bochil: ${redaksi(e.message).slice(0, 100)}`); }
  }
  throw new Error(`Semua jalur YouTube gagal: ${errors.join("; ").slice(0, 400)}`);
}

function shortcodeKeId(shortcode) {
  const alfabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let n = 0n;
  for (const c of String(shortcode)) {
    const i = alfabet.indexOf(c);
    if (i < 0) return null;
    n = n * 64n + BigInt(i);
  }
  return n.toString();
}

async function scrapeInstagramApi(url, mauAudio) {
  // API IG langsung: /api/v1/media/<id>/info/ pakai cookie tersanitasi.
  const shortcode = String(url).match(/instagram\.com\/(?:reel|reels|p|tv)\/([\w-]+)/)?.[1];
  if (!shortcode) throw new Error("Shortcode Instagram tidak ketemu di link");
  const mediaId = shortcodeKeId(shortcode);
  const pairs = cookiePairs();
  const headers = {
    "User-Agent": UA,
    "X-IG-App-ID": "936619743392459",
    "Sec-Fetch-Site": "same-origin",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Dest": "empty",
    Referer: "https://www.instagram.com/",
  };
  if (pairs) {
    headers.Cookie = Object.entries(pairs).map(([k, v]) => `${k}=${v}`).join("; ");
    if (pairs.csrftoken) headers["X-CSRFToken"] = pairs.csrftoken;
  }
  const r = await fetch(`https://www.instagram.com/api/v1/media/${mediaId}/info/`, {
    headers, signal: AbortSignal.timeout(45000),
  });
  const j = await r.json().catch(() => null);
  const item = j?.items?.[0];
  if (!item) {
    throw new Error(j?.message
      ? `API IG: ${j.message} (postingan privat/dihapus, atau cookie IG kedaluwarsa — perbarui lib/ig-cookie.txt)`
      : `API IG HTTP ${r.status} tanpa data media`);
  }
  const judul = bersih(item.caption?.text || `Postingan @${item.user?.username || "instagram"}`, 200);
  const mediaList = item.carousel_media?.length ? item.carousel_media : [item];
  const videoUrls = [];
  const gambarUrls = [];
  for (const m of mediaList) {
    const vv = (m.video_versions || []).sort((a, b) => (b.width || 0) - (a.width || 0))[0];
    if (vv?.url) videoUrls.push(vv.url);
    const iv = m.image_versions2?.candidates?.[0];
    if (iv?.url) gambarUrls.push(iv.url);
  }
  if (videoUrls.length && !mauAudio) {
    const d = await ambilBuffer(videoUrls[0], MAX_BYTES, { Referer: "https://www.instagram.com/" });
    if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link: videoUrls[0], judul, sumber: "API Instagram" };
    return { buf: d.buf, jenis: "video", judul, sumber: "API Instagram" };
  }
  if (gambarUrls.length && !mauAudio) {
    if (gambarUrls.length > 1) return { gambarList: gambarUrls.slice(0, 10), judul, sumber: "API Instagram" };
    const d = await ambilBuffer(gambarUrls[0], MAX_BYTES, { Referer: "https://www.instagram.com/" });
    if (!d.terlaluBesar) return { buf: d.buf, jenis: "gambar", judul, sumber: "API Instagram" };
  }
  if (mauAudio && videoUrls.length) return viaYtDlp(url, true, "instagram");
  throw new Error("API IG tidak memberi link media");
}

async function scrapeInstagram(url, mauAudio) {
  const errors = [];
  // Embed publik dulu: reel/post publik sering bisa tanpa cookie IG
  // yang gampang kedaluwarsa.
  try {
    const embed = String(url).replace(/^https?:\/\/(?:www\.)?instagram\.com/i, "https://embeds.now/instagram.com");
    return await scrapeOg(embed, mauAudio, "embed Instagram");
  } catch (e) { errors.push(`embed: ${redaksi(e.message).slice(0, 100)}`); logGagal("embed ig", e); }
  const x = xaze();
  if (x?.Download?.instagram) {
    try { return await dariHasilScraper(await x.Download.instagram(url), mauAudio, "@xazepysk/scrapers"); }
    catch (e) { errors.push(`xaze: ${redaksi(e.message).slice(0, 100)}`); logGagal("xaze ig", e); }
  }
  try { return await scrapeInstagramApi(url, mauAudio); }
  catch (e) { errors.push(e.message); logGagal("api ig", e); }
  try { return await viaYtDlp(url, mauAudio, "instagram"); }
  catch (e) { errors.push(`yt-dlp: ${e.message}`); logGagal("yt-dlp ig", e); }
  try { return await viaCobalt(url, mauAudio); }
  catch (e) { errors.push(e.message); logGagal("cobalt ig", e); }
  const b = bochil();
  if (b?.instagramdl) {
    try { return await dariHasilScraper(await b.instagramdl(url), mauAudio, "@bochilteam/scraper"); }
    catch (e) { errors.push(`bochil: ${redaksi(e.message).slice(0, 100)}`); logGagal("bochil ig", e); }
  }
  throw new Error(`Semua jalur Instagram gagal: ${errors.join("; ").slice(0, 400)}`);
}

async function scrapeFacebook(url, mauAudio) {
  const b = bochil();
  if (b?.facebookdl) {
    try { return await dariHasilScraper(await b.facebookdl(url), mauAudio, "@bochilteam/scraper"); }
    catch (e) { logGagal("bochil fb", e); }
  }
  const x = xaze();
  if (x?.Download?.facebook) {
    try { return await dariHasilScraper(await x.Download.facebook(url), mauAudio, "@xazepysk/scrapers"); }
    catch (e) { logGagal("xaze fb", e); }
  }
  return viaYtDlp(url, mauAudio, "facebook");
}

async function normalisasiLinkX(url) {
  // t.co dan link share lain: ikuti redirect sampai ketemu status id.
  let u = String(url || "");
  if (/\/\/t\.co\//i.test(u) || !/status\/\d+/.test(u)) {
    try {
      const r = await fetch(u, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(30000) });
      if (r.url) u = r.url;
      await r.body?.cancel().catch(() => {});
    } catch {}
  }
  const id = u.match(/status(?:es)?\/(\d+)/)?.[1] || u.match(/\/i\/status\/(\d+)/)?.[1] || null;
  const user = u.match(/(?:x|twitter|fxtwitter|fixupx|vxtwitter|fixvx|twittpr)\.com\/([A-Za-z0-9_]{1,15})\/status\//i)?.[1] || null;
  return { id, user, urlKanonik: id ? `https://x.com/${user || "i"}/status/${id}` : u };
}

function pilihVarianX(media, mauAudio) {
  // Bug lama: media.url = varian TERTINGGI (1080p, bitrate besar), video
  // agak panjang langsung >64 MB dan error, padahal varian 720p muat.
  // Pilih mp4 <=720p terbesar yang perkiraan ukurannya muat; urutkan
  // kandidat dari yang paling pas ke yang lebih kecil buat dicoba ulang.
  const formats = (media.formats || media.variants || [])
    .filter((f) => f.url && /\.mp4(\?|$)/i.test(f.url))
    .map((f) => {
      const dim = f.url.match(/\/(\d+)x(\d+)\//);
      return { url: f.url, bitrate: f.bitrate || 0, tinggi: dim ? Math.min(+dim[1], +dim[2]) : 0 };
    });
  if (!formats.length && media.url && /\.mp4(\?|$)/i.test(media.url)) {
    formats.push({ url: media.url, bitrate: 0, tinggi: 0 });
  }
  const durasi = media.duration || 0;
  const perkiraan = (f) => (f.bitrate && durasi ? (f.bitrate * durasi) / 8 : 0);
  const muat = formats.filter((f) => !perkiraan(f) || perkiraan(f) < 60 * 1024 * 1024);
  const pool = (muat.length ? muat : formats).slice();
  pool.sort((a, b) => {
    const skor = (f) => (f.tinggi && f.tinggi <= 720 ? 100000 : 0) + (f.bitrate || f.tinggi * 1000);
    return skor(b) - skor(a);
  });
  // Kandidat pertama <=720p bila ada; sisanya menurun sebagai cadangan
  // kalau ternyata tetap kegedean saat diunduh.
  const pertama = pool.find((f) => f.tinggi && f.tinggi <= 720) || pool[0];
  return [pertama, ...pool.filter((f) => f !== pertama)].filter(Boolean).map((f) => f.url);
}

async function dariTweetFx(tweet, mauAudio, urlKanonik) {
  const sumberMedia = [tweet, tweet?.quote].filter(Boolean);
  const semuaMedia = sumberMedia.flatMap((t) => t.media?.all || [
    ...(t.media?.videos || []), ...(t.media?.photos || []),
  ]);
  const judul = bersih(tweet?.text || "Postingan X", 200);
  const video = semuaMedia.find((m) => m.type === "video" || m.type === "gif");
  const foto = semuaMedia.filter((m) => m.type === "photo").map((m) => m.url).filter(Boolean);
  if (video && mauAudio) return viaYtDlp(urlKanonik, true, "twitter");
  if (video) {
    let terlaluBesar = null;
    for (const kandidat of pilihVarianX(video, mauAudio)) {
      const d = await ambilBuffer(kandidat);
      if (d.terlaluBesar) { terlaluBesar = { terlaluBesar: true, ukuran: d.ukuran, link: kandidat, judul, sumber: "FxTwitter" }; continue; }
      return { buf: d.buf, jenis: "video", judul, sumber: "FxTwitter" };
    }
    if (terlaluBesar) return terlaluBesar;
  }
  if (foto.length && !mauAudio) return { gambarList: foto.slice(0, 10), judul, sumber: "FxTwitter" };
  throw new Error("Tweet tidak ada media video/foto (mungkin teks saja, privat, atau dihapus)");
}

async function scrapeTwitter(url, mauAudio) {
  const { id, urlKanonik } = await normalisasiLinkX(url);
  const jalur = [];
  if (id) {
    // 1) FxTwitter API v2, 2) FxTwitter lama (root key beda)
    jalur.push(["FxTwitter v2", async () => {
      const j = await ambilJson(`https://api.fxtwitter.com/2/status/${id}`);
      const tweet = j?.status || j?.thread?.[0];
      if (!tweet) throw new Error(`FxTwitter v2 code ${j?.code || "?"}`);
      return dariTweetFx(tweet, mauAudio, urlKanonik);
    }]);
    jalur.push(["FxTwitter", async () => {
      const j = await ambilJson(`https://api.fxtwitter.com/status/${id}`);
      if (!j?.tweet) throw new Error(`FxTwitter code ${j?.code || "?"}`);
      return dariTweetFx(j.tweet, mauAudio, urlKanonik);
    }]);
  }
  // 3) Cobalt publik (paham X), 4) library scraper, 5) yt-dlp link kanonik
  jalur.push(["Cobalt X", () => viaCobalt(urlKanonik, mauAudio)]);
  const b = bochil();
  if (b?.twitter) jalur.push(["bochil twitter", async () =>
    dariHasilScraper(await b.twitter(urlKanonik), mauAudio, "@bochilteam/scraper")]);
  const x = xaze();
  if (x?.Download?.twitter) jalur.push(["xaze twitter", async () =>
    dariHasilScraper(await x.Download.twitter(urlKanonik), mauAudio, "@xazepysk/scrapers")]);
  jalur.push(["yt-dlp X", () => viaYtDlp(urlKanonik, mauAudio, "twitter")]);
  try {
    return await cobaBerurutan(jalur);
  } catch (e) {
    throw new Error(`X/Twitter gagal di semua jalur. Pastikan postingannya publik, ada video/fotonya, dan belum dihapus. (${redaksi(e.message).slice(0, 300)})`);
  }
}

function unescapeHtml(s) {
  return String(s || "")
    .replace(/\\u002F/gi, "/").replace(/\\\//g, "/")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function cariMp4DiHtml(html) {
  // URL mp4/m3u8 yang tertanam di JSON/HTML halaman (CapCut, SnackVideo,
  // Likee, Telegram embed, dll). Abaikan thumbnail/preview kecil.
  const teks = unescapeHtml(html);
  const semua = [...teks.matchAll(/https?:\/\/[^\s"'<>\\]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>\\]*)?/gi)]
    .map((m) => m[0]).filter((u) => !/thumb|preview|sprite|storyboard/i.test(u));
  const unik = [...new Set(semua)];
  // mp4 langsung lebih gampang daripada m3u8; yang ada kata video/play diutamakan
  return unik.sort((a, b) =>
    ((/\.mp4/i.test(b) ? 1 : 0) - (/\.mp4/i.test(a) ? 1 : 0)) ||
    ((/video|play|media/i.test(b) ? 1 : 0) - (/video|play|media/i.test(a) ? 1 : 0)));
}

async function scrapeOg(url, mauAudio, sumber) {
  const { teks } = await ambilTeks(url);
  const video = ogMeta(teks, "og:video:secure_url") || ogMeta(teks, "og:video:url") ||
    ogMeta(teks, "og:video") || ogMeta(teks, "twitter:player:stream");
  const gambar = ogMeta(teks, "og:image:secure_url") || ogMeta(teks, "og:image") ||
    ogMeta(teks, "twitter:image");
  const judul = bersih(ogMeta(teks, "og:title") || ogMeta(teks, "twitter:title") || "", 200);
  const kandidatVideo = [video, ...cariMp4DiHtml(teks)].filter(Boolean);
  if (!mauAudio) {
    for (const v of [...new Set(kandidatVideo)].slice(0, 4)) {
      if (/\.m3u8(\?|$)/i.test(v)) continue; // m3u8 ditangani yt-dlp, bukan buffer
      try {
        const d = await ambilBuffer(v, MAX_BYTES, { Referer: url });
        if (d.terlaluBesar) continue;
        if (/^text\/html/.test(d.contentType || "")) continue;
        return { buf: d.buf, jenis: "video", judul, sumber };
      } catch {}
    }
    if (gambar) {
      const d = await ambilBuffer(gambar, MAX_BYTES, { Referer: url });
      // Logo/ikon situs biasanya kecil; jangan dikirim seolah hasil download.
      if (!d.terlaluBesar && d.buf.length >= 8000 && !/svg/.test(d.contentType || "")) {
        return { buf: d.buf, jenis: "gambar", judul, sumber };
      }
      throw new Error("og:image cuma logo/thumbnail kecil");
    }
  }
  throw new Error("og:video/og:image tidak ketemu");
}

async function scrapePlaywright(url, mauAudio, sumber) {
  // Render halaman pakai Chromium lokal, ambil <video> yang benar-benar
  // dimuat halaman. Cadangan buat CapCut/SnackVideo/Likee/Threads.
  const browser = await launchChromium();
  try {
    const page = await browser.newPage({ userAgent: UA });
    const mediaJaringan = [];
    page.on("response", (r) => {
      const u = r.url();
      if (/\.(mp4|m3u8)(\?|$)/i.test(u) && !/thumb|preview/i.test(u)) mediaJaringan.push(u);
    });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(3500);
    const media = await page.evaluate(() => {
      const v = document.querySelector("video");
      const img = document.querySelector('meta[property="og:image"]');
      return { video: v?.src || v?.currentSrc || null, gambar: img?.content || null, judul: document.title };
    });
    const judul = bersih(media.judul || "", 200);
    const kandidat = [media.video, ...mediaJaringan].filter((u) => u && !/\.m3u8(\?|$)/i.test(u));
    if (!mauAudio) {
      for (const v of [...new Set(kandidat)].slice(0, 4)) {
        try {
          const d = await ambilBuffer(v, MAX_BYTES, { Referer: url });
          if (!d.terlaluBesar && !/^text\/html/.test(d.contentType || "")) {
            return { buf: d.buf, jenis: "video", judul, sumber };
          }
        } catch {}
      }
      if (media.gambar) {
        const d = await ambilBuffer(media.gambar, MAX_BYTES, { Referer: url });
        if (!d.terlaluBesar && d.buf.length >= 8000 && !/svg/.test(d.contentType || "")) {
          return { buf: d.buf, jenis: "gambar", judul, sumber };
        }
      }
    }
    throw new Error("Media tidak ketemu di halaman render");
  } finally { await browser.close().catch(() => {}); }
}

// Jalankan jalur-jalur berurutan, kumpulkan error buat pesan akhir.
async function cobaBerurutan(jalur) {
  const errors = [];
  for (const [nama, fn] of jalur) {
    try { return await fn(); }
    catch (e) { errors.push(`${nama}: ${redaksi(e.message || e).slice(0, 120)}`); logGagal(nama, e); }
  }
  throw new Error(errors.join("; ").slice(0, 450));
}

async function scrapePinterest(url, mauAudio) {
  const x = xaze();
  if (x?.Download?.pinterest) {
    try { return await dariHasilScraper(await x.Download.pinterest(url), mauAudio, "@xazepysk/scrapers"); }
    catch (e) { logGagal("xaze pinterest", e); }
  }
  try { return await scrapeOg(url, mauAudio, "scrape halaman pin"); }
  catch (e) { logGagal("og pinterest", e); }
  return viaYtDlp(url, mauAudio, "pinterest");
}

async function scrapeSoundCloud(url) {
  const x = xaze();
  if (x?.Download?.soundcloud) {
    try {
      const meta = await x.Download.soundcloud(url);
      if (meta?.stream) {
        const d = await ambilBuffer(meta.stream);
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "audio", judul: bersih(meta.title || "SoundCloud"), cover: meta.artwork, sumber: "@xazepysk/scrapers" };
      }
    } catch (e) { logGagal("xaze soundcloud", e); }
  }
  return viaYtDlp(url, true, "soundcloud");
}

async function scrapeMediaFire(url) {
  // 1) scrape tombol download halaman MediaFire langsung
  try {
    const { teks } = await ambilTeks(url);
    const cocok = teks.match(/href="(https:\/\/download[^"]+)"/i) ||
      teks.match(/id="downloadButton"[^>]*href="([^"]+)"/i) ||
      teks.match(/"(https:\/\/download\d*\.mediafire\.com[^"]+)"/i);
    const nama = bersih((teks.match(/<div class="filename">([^<]+)</i) || [])[1] || "file-mediafire", 100);
    if (cocok) {
      const link = cocok[1].replace(/&amp;/g, "&");
      const d = await ambilBuffer(link);
      if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link, judul: nama, sumber: "scrape MediaFire" };
      return { buf: d.buf, jenis: "dokumen", judul: nama, namaFile: nama, sumber: "scrape MediaFire" };
    }
    throw new Error("Tombol download tidak ketemu");
  } catch (e) { logGagal("scrape mediafire", e); }
  const b = bochil();
  if (b?.mediafiredl) {
    try { return await dariHasilScraper(await b.mediafiredl(url), false, "@bochilteam/scraper"); }
    catch (e) { logGagal("bochil mediafire", e); }
  }
  const x = xaze();
  if (x?.Download?.mediafire) return dariHasilScraper(await x.Download.mediafire(url), false, "@xazepysk/scrapers");
  throw new Error("Semua jalur MediaFire gagal");
}

async function scrapeGDrive(url) {
  const id = String(url).match(/\/(?:file\/d|document\/d|spreadsheets\/d|presentation\/d)\/([\w-]+)/)?.[1] ||
    String(url).match(/[?&]id=([\w-]+)/)?.[1];
  if (!id) {
    throw new Error(/\/folders\//.test(url)
      ? "Link Google Drive itu folder, kirim link file-nya satu-satu ya"
      : "ID file Google Drive tidak ketemu di link");
  }
  let link = `https://drive.google.com/uc?export=download&id=${id}`;
  let d = await fetch(link, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(180000) });
  let ct = d.headers.get("content-type") || "";
  if (/text\/html/.test(ct)) {
    // Halaman confirm virus-scan: scrape token confirm-nya
    const html = await d.text();
    const confirm = html.match(/confirm=([\w-]+)/)?.[1] || "t";
    const nama = bersih((html.match(/<title>([^<]+)</i) || [])[1]?.replace(/\s*-\s*Google Drive.*$/i, "") || "file-gdrive", 100);
    link = `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=${confirm}`;
    const hasil = await ambilBuffer(link);
    if (hasil.terlaluBesar) return { terlaluBesar: true, ukuran: hasil.ukuran, link, judul: nama, sumber: "scrape Google Drive" };
    return { buf: hasil.buf, jenis: "dokumen", judul: nama, namaFile: nama, sumber: "scrape Google Drive" };
  }
  if (!d.ok) throw new Error(`Google Drive HTTP ${d.status}`);
  const len = Number(d.headers.get("content-length") || 0);
  if (len > MAX_BYTES) return { terlaluBesar: true, ukuran: len, link, judul: "file-gdrive", sumber: "Google Drive" };
  const buf = Buffer.from(await d.arrayBuffer());
  const disp = d.headers.get("content-disposition") || "";
  const nama = bersih((disp.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i) || [])[1] || "file-gdrive", 100);
  if (buf.length > MAX_BYTES) return { terlaluBesar: true, ukuran: buf.length, link, judul: nama, sumber: "Google Drive" };
  return { buf, jenis: "dokumen", judul: nama, namaFile: decodeURIComponent(nama), sumber: "Google Drive" };
}

async function scrapeThreads(url, mauAudio) {
  try { return await scrapeOg(url, mauAudio, "scrape halaman Threads"); }
  catch (e) { logGagal("og threads", e); }
  try {
    const embed = String(url).replace(/^https?:\/\/(?:www\.)?threads\.(?:net|com)/i, "https://embeds.now/threads.net");
    return await scrapeOg(embed, mauAudio, "embed Threads");
  } catch (e) { logGagal("embed threads", e); }
  // Playwright Chromium lokal
  try {
      const browser = await launchChromium();
    try {
      const page = await browser.newPage({ userAgent: UA });
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(3000);
      const media = await page.evaluate(() => {
        const v = document.querySelector("video");
        const img = document.querySelector('meta[property="og:image"]');
        return { video: v?.src || v?.currentSrc || null, gambar: img?.content || null, judul: document.title };
      });
      const judul = bersih(media.judul || "Postingan Threads", 200);
      if (media.video && !mauAudio) {
        const d = await ambilBuffer(media.video);
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "video", judul, sumber: "Playwright Chromium" };
      }
      if (media.gambar && !mauAudio) {
        const d = await ambilBuffer(media.gambar);
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "gambar", judul, sumber: "Playwright Chromium" };
      }
      throw new Error("Media Threads tidak ketemu di halaman");
    } finally { await browser.close().catch(() => {}); }
  } catch (e) { logGagal("playwright threads", e); }
  return viaYtDlp(url, mauAudio, "threads");
}

// ---------- platform tambahan ----------
async function audioDariMetadata({ judulLagu, artis, durasiMs, cover, preview, sumber }) {
  // Pola Spotify: metadata resmi -> cari di YouTube -> audio full;
  // preview resmi cuma cadangan terakhir.
  const judul = bersih(`${judulLagu}${artis ? " - " + artis : ""}`, 200);
  const kandidat = await cariYouTube(`${judulLagu} ${artis || ""} audio`, durasiMs)
    .catch((e) => { logGagal("cariYouTube metadata", e); return []; });
  let errorTerakhir = null;
  for (const k of kandidat.slice(0, 3)) {
    try {
      const hasil = await audioYouTubeFull(k.id, k.url);
      return { ...hasil, judul, cover: cover || null, sumber: `${sumber} + YouTube (${hasil.sumber})` };
    } catch (e) { errorTerakhir = e; logGagal("kandidat audio metadata", e); }
  }
  if (preview) {
    const a = await ambilBuffer(preview);
    if (!a.terlaluBesar) return { buf: a.buf, jenis: "audio", judul: judul + " (preview)", cover, sumber: `preview ${sumber}` };
  }
  throw errorTerakhir || new Error("Lagu tidak ketemu buat diambil audionya full");
}

async function scrapeReddit(url, mauAudio) {
  const vId = String(url).match(/v\.redd\.it\/([a-z0-9]+)/i)?.[1];
  if (vId) {
    const hasil = await viaYtDlp(`https://v.redd.it/${vId}/HLSPlaylist.m3u8`, mauAudio, "reddit");
    return { ...hasil, sumber: "CDN Reddit HLS + yt-dlp" };
  }
  return cobaBerurutan([
    // Reddit menolak JSON/yt-dlp anonim dari IP server. Embed publik
    // vxreddit/fxreddit memberi og:video/og:image postingan publik;
    // file-nya tetap dari CDN Reddit. Dicoba sebelum Cobalt.
    ["embed Reddit", async () => {
      const path = new URL(url).pathname;
      const errors = [];
      for (const base of ["https://vxreddit.com", "https://fxreddit.seria.moe", "https://www.vxreddit.com"]) {
        try { return await scrapeOg(base + path, mauAudio, "embed Reddit"); }
        catch (e) { errors.push(`${base}: ${redaksi(e.message).slice(0, 80)}`); }
      }
      throw new Error(errors.join("; "));
    }],
    ["Cobalt Reddit", () => viaCobalt(url, mauAudio)],
    ["yt-dlp Reddit", () => viaYtDlp(url, mauAudio, "reddit")],
    ["JSON Reddit", async () => {
      const bersihUrl = url.replace(/\?.*$/, "").replace(/\/$/, "");
      const j = await ambilJson(`${bersihUrl}.json?raw_json=1`);
      const post = j?.[0]?.data?.children?.[0]?.data;
      if (!post) throw new Error("Postingan Reddit tidak ketemu");
      const judul = bersih(post.title || "Reddit", 200);
      const rv = post.secure_media?.reddit_video || post.media?.reddit_video ||
        post.crosspost_parent_list?.[0]?.secure_media?.reddit_video;
      if (rv?.fallback_url && !mauAudio) {
        // fallback_url v.redd.it tanpa audio terpisah; tetap lebih baik
        // daripada gagal total, jalur Cobalt/yt-dlp di atas yang ada audionya.
        const d = await ambilBuffer(rv.fallback_url);
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "video", judul, sumber: "JSON Reddit" };
      }
      const gambar = post.preview?.images?.[0]?.source?.url?.replace(/&amp;/g, "&") ||
        (/\.(jpe?g|png|gif|webp)(\?|$)/i.test(post.url || "") ? post.url : null);
      if (gambar && !mauAudio) {
        const d = await ambilBuffer(gambar);
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "gambar", judul, sumber: "JSON Reddit" };
      }
      throw new Error("Postingan Reddit tidak ada media");
    }],
    ["og Reddit", () => scrapeOg(url, mauAudio, "scrape halaman Reddit")],
  ]);
}

async function scrapeTwitch(url, mauAudio) {
  return cobaBerurutan([
    ["yt-dlp Twitch", () => viaYtDlp(url, mauAudio, "twitch")],
    ["og Twitch", () => scrapeOg(url, mauAudio, "scrape halaman Twitch")],
    ["Cobalt Twitch", () => viaCobalt(url, mauAudio)],
  ]);
}

async function scrapeDailymotion(url, mauAudio) {
  const id = String(url).match(/dailymotion\.com\/video\/([a-z0-9]+)/i)?.[1] ||
    String(url).match(/dai\.ly\/([a-z0-9]+)/i)?.[1];
  const jalur = [];
  if (id && !mauAudio) {
    jalur.push(["metadata Dailymotion", async () => {
      const j = await ambilJson(`https://www.dailymotion.com/player/metadata/video/${id}`);
      const judul = bersih(j.title || "Dailymotion", 200);
      const qualities = j.qualities || {};
      const urutan = ["720", "480", "380", "240", "144", "1080", "auto"];
      for (const q of urutan) {
        for (const f of qualities[q] || []) {
          if (f.type !== "video/mp4" || !f.url) continue;
          const d = await ambilBuffer(f.url);
          if (!d.terlaluBesar) return { buf: d.buf, jenis: "video", judul, sumber: "metadata Dailymotion" };
        }
      }
      const auto = (qualities.auto || []).find((f) => f.url);
      if (auto) {
        const hasil = await viaYtDlp(auto.url, false, "dailymotion");
        return { ...hasil, judul, sumber: "HLS Dailymotion + yt-dlp" };
      }
      throw new Error("Tidak ada kualitas mp4/HLS di metadata");
    }]);
  }
  jalur.push(["yt-dlp Dailymotion", () => viaYtDlp(url, mauAudio, "dailymotion")]);
  jalur.push(["og Dailymotion", () => scrapeOg(url, mauAudio, "scrape halaman Dailymotion")]);
  return cobaBerurutan(jalur);
}

async function scrapeVimeo(url, mauAudio) {
  const id = String(url).match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];
  const jalur = [];
  if (id && !mauAudio) {
    jalur.push(["config Vimeo", async () => {
      const j = await ambilJson(`https://player.vimeo.com/video/${id}/config`, {
        headers: { Referer: "https://vimeo.com/" },
      });
      const judul = bersih(j.video?.title || "Vimeo", 200);
      const progresif = (j.request?.files?.progressive || [])
        .filter((f) => f.url && (f.height || 0) <= 720)
        .sort((a, b) => (b.height || 0) - (a.height || 0));
      for (const f of progresif) {
        const d = await ambilBuffer(f.url);
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "video", judul, sumber: "config player Vimeo" };
      }
      // Banyak video Vimeo sekarang cuma DASH/HLS, tidak ada progresif.
      // Ambil playlist HLS-nya pakai yt-dlp (ffmpeg gabung segmennya).
      const hls = j.request?.files?.hls;
      const cdn = hls?.cdns?.[hls.default_cdn] || Object.values(hls?.cdns || {})[0] || {};
      const hlsUrl = cdn.avc_url || cdn.url;
      if (hlsUrl) {
        const hasil = await viaYtDlp(hlsUrl, false, "vimeo");
        return { ...hasil, judul, sumber: "HLS player Vimeo + yt-dlp" };
      }
      throw new Error("Tidak ada file progresif/HLS (mungkin privat/embed dibatasi)");
    }]);
  }
  if (id && !mauAudio) {
    jalur.push(["playerConfig Vimeo", async () => {
      const { teks } = await ambilTeks(`https://player.vimeo.com/video/${id}`, { Referer: `https://vimeo.com/${id}` });
      const m3u8 = unescapeHtml(teks).match(/https:\/\/[^"\\ ]+\.m3u8[^"\\ ]*/)?.[0];
      if (!m3u8) throw new Error("HLS tidak ketemu di playerConfig");
      const hasil = await viaYtDlp(m3u8, false, "vimeo");
      return { ...hasil, sumber: "playerConfig Vimeo + yt-dlp" };
    }]);
  }
  jalur.push(["Cobalt Vimeo", () => viaCobalt(url, mauAudio)]);
  jalur.push(["yt-dlp Vimeo", () => viaYtDlp(url, mauAudio, "vimeo")]);
  // Tanpa og: thumbnail bukan hasil download. Video Vimeo yang cuma
  // HLS DRM / embed dibatasi memang tidak bisa diambil tanpa login.
  try { return await cobaBerurutan(jalur); }
  catch (e) { throw new Error(`Vimeo gagal: video mungkin DRM/embed dibatasi atau privat. (${redaksi(e.message).slice(0, 250)})`); }
}

async function scrapeBilibili(url, mauAudio) {
  const jalur = [
    ["API Bilibili", async () => {
      // Tanpa cookie kena 412; buvid anonim dari finger/spi (bukan login)
      // membuka API publik view + playurl.
      let u = url;
      if (/b23\.tv/.test(u)) {
        const r = await fetch(u, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(30000) });
        u = r.url || u;
        await r.body?.cancel().catch(() => {});
      }
      const bvid = u.match(/BV[0-9A-Za-z]{10}/)?.[0];
      if (!bvid) throw new Error("BV id Bilibili tidak ketemu di link");
      const spi = await ambilJson("https://api.bilibili.com/x/frontend/finger/spi", {
        headers: { Referer: "https://www.bilibili.com/" },
      });
      const cookie = `buvid3=${spi.data.b_3}; buvid4=${spi.data.b_4}`;
      const headers = { Referer: "https://www.bilibili.com/", Cookie: cookie };
      const view = await ambilJson(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`, { headers });
      const cid = view.data?.cid || view.data?.pages?.[0]?.cid;
      if (!cid) throw new Error("cid Bilibili tidak ketemu");
      const judul = bersih(view.data?.title || "Bilibili", 200);
      // qn=64 (720p) dulu, qn=16 (360p) kalau kegedean buat WhatsApp
      for (const qn of [64, 32, 16]) {
        const play = await ambilJson(
          `https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=${qn}&fnval=1&fourk=0`,
          { headers });
        const durl = play.data?.durl?.[0];
        if (!durl?.url) continue;
        if (durl.size && durl.size > MAX_BYTES) continue;
        const d = await ambilBuffer(durl.url, MAX_BYTES, { Referer: "https://www.bilibili.com/" });
        if (d.terlaluBesar) continue;
        if (mauAudio) return viaYtDlp(url, true, "bilibili");
        return { buf: d.buf, jenis: "video", judul, sumber: "API publik Bilibili" };
      }
      throw new Error("playurl Bilibili tidak memberi file yang muat");
    }],
    ["yt-dlp Bilibili", () => viaYtDlp(url, mauAudio, "bilibili")],
    ["Cobalt Bilibili", () => viaCobalt(url, mauAudio)],
    ["og Bilibili", () => scrapeOg(url, mauAudio, "scrape halaman Bilibili")],
  ];
  return cobaBerurutan(jalur);
}

async function scrapeCapCut(url, mauAudio) {
  return cobaBerurutan([
    ["scrape CapCut", () => scrapeOg(url, mauAudio, "scrape halaman CapCut")],
    ["Playwright CapCut", () => scrapePlaywright(url, mauAudio, "Playwright Chromium")],
    ["yt-dlp CapCut", () => viaYtDlp(url, mauAudio, "capcut")],
  ]);
}

async function scrapeSnackVideo(url, mauAudio) {
  return cobaBerurutan([
    ["scrape SnackVideo", async () => {
      // Halaman memuat banyak mp4 rekomendasi; yang benar id="video-0".
      const { teks } = await ambilTeks(url);
      const src = unescapeHtml(teks).match(/<a-video-player[^>]+id="video-0"[^>]+src="([^"]+)"/i)?.[1] ||
        unescapeHtml(teks).match(/id="video-0"[^>]*>[\s\S]{0,300}?src="([^"]+\.mp4[^"]*)"/i)?.[1];
      if (!src || mauAudio) return scrapeOg(url, mauAudio, "scrape halaman SnackVideo");
      const d = await ambilBuffer(src, MAX_BYTES, { Referer: "https://www.snackvideo.com/" });
      if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link: src, judul: bersih(ogMeta(teks, "og:title") || "SnackVideo", 200), sumber: "scrape halaman SnackVideo" };
      return { buf: d.buf, jenis: "video", judul: bersih(ogMeta(teks, "og:title") || "SnackVideo", 200), sumber: "scrape halaman SnackVideo" };
    }],
    ["yt-dlp SnackVideo", () => viaYtDlp(url, mauAudio, "snackvideo")],
    ["Playwright SnackVideo", () => scrapePlaywright(url, mauAudio, "Playwright Chromium")],
  ]);
}

async function scrapeLikee(url, mauAudio) {
  // og:image Likee sering cuma logo, jadi video dicari dulu lewat
  // yt-dlp/Playwright; scrape halaman terakhir.
  try {
    return await cobaBerurutan([
    ["og Likee mobile", async () => {
      // Share-link /v/ + UA mobile: og:video muncul. UA desktop dan
      // bentuk @user/video/id sering redirect ke homepage generik.
      const r = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", Accept: "text/html,*/*" },
        redirect: "follow", signal: AbortSignal.timeout(45000),
      });
      if (!r.ok) throw new Error(`Likee HTTP ${r.status}`);
      const teks = await r.text();
      const video = ogMeta(teks, "og:video:secure_url") || ogMeta(teks, "og:video:url") || ogMeta(teks, "og:video");
      if (!video || mauAudio) throw new Error("og:video Likee tidak ketemu");
      const d = await ambilBuffer(video, MAX_BYTES, { Referer: "https://likee.video/" });
      if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link: video, judul: bersih(ogMeta(teks, "og:title") || "Likee", 200), sumber: "og Likee" };
      return { buf: d.buf, jenis: "video", judul: bersih(ogMeta(teks, "og:title") || "Likee", 200), sumber: "og Likee" };
    }],
    ["yt-dlp Likee", () => viaYtDlp(url, mauAudio, "likee")],
    ["Playwright Likee", () => scrapePlaywright(url, mauAudio, "Playwright Chromium")],
    ["scrape Likee", async () => {
      const h = await scrapeOg(url, mauAudio, "scrape halaman Likee");
      if (h.jenis === "gambar") throw new Error("Halaman Likee cuma memberi thumbnail (IP server mungkin diblokir Likee)");
      return h;
    }],
    ]);
  } catch (e) {
    throw new Error(
      "Likee gagal: link mungkin mati/privat. Pakai link Share segar dari aplikasi Likee (bentuk l.likee.video/v/xxxx), bukan link profil/@user/video. " +
      `(${redaksi(e.message).slice(0, 220)})`
    );
  }
}

async function scrapeTelegram(url, mauAudio) {
  const jalur = [
    ["embed Telegram", async () => {
      const embed = url.replace(/\?.*$/, "") + "?embed=1";
      const { teks } = await ambilTeks(embed);
      const judul = bersih(ogMeta(teks, "og:title") || ogMeta(teks, "twitter:title") || "Telegram", 200);
      const videoSrc = unescapeHtml(teks).match(/<video[^>]+src="([^"]+)"/i)?.[1] ||
        cariMp4DiHtml(teks).find((u) => /\.mp4(\?|$)/i.test(u));
      if (videoSrc && !mauAudio) {
        const d = await ambilBuffer(videoSrc, MAX_BYTES, { Referer: "https://t.me/" });
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "video", judul, sumber: "embed Telegram" };
      }
      const foto = unescapeHtml(teks).match(/tgme_widget_message_photo_wrap[^>]+background-image:url\('([^']+)'\)/i)?.[1] ||
        ogMeta(teks, "og:image");
      if (foto && !mauAudio) {
        const d = await ambilBuffer(foto, MAX_BYTES, { Referer: "https://t.me/" });
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "gambar", judul, sumber: "embed Telegram" };
      }
      throw new Error("Media tidak ketemu di embed (channel privat / postingan teks)");
    }],
    ["og Telegram", () => scrapeOg(url, mauAudio, "scrape halaman Telegram")],
    ["yt-dlp Telegram", () => viaYtDlp(url, mauAudio, "telegram")],
  ];
  return cobaBerurutan(jalur);
}

async function scrapeTumblr(url, mauAudio) {
  // Bentuk subdomain blog.tumblr.com/post/id sering 403; www.tumblr.com/blog/id jalan.
  const m = String(url).match(/([a-z0-9-]+)\.tumblr\.com\/post\/(\d+)/i);
  const urlNormal = m ? `https://www.tumblr.com/${m[1]}/${m[2]}` : url;
  return cobaBerurutan([
    ["API v1 Tumblr", async () => {
      const blog = m?.[1] || String(url).match(/tumblr\.com\/([a-z0-9-]+)\/\d+/i)?.[1];
      const postId = m?.[2] || String(url).match(/tumblr\.com\/[a-z0-9-]+\/(\d+)/i)?.[1];
      if (!blog || !postId) throw new Error("Blog/id Tumblr tidak ketemu di link");
      const { teks } = await ambilTeks(`https://${blog}.tumblr.com/api/read/json?id=${postId}`);
      const json = teks.replace(/^var tumblr_api_read\s*=\s*/, "").replace(/;\s*$/, "");
      const data = JSON.parse(json);
      const post = data.posts?.[0];
      if (!post) throw new Error("Postingan Tumblr tidak ketemu");
      const judul = bersih(post["regular-title"] || post.slug || "Tumblr", 200);
      const html = [post["video-player"], post["regular-body"], post["photo-caption"]]
        .filter(Boolean).join("\n");
      const video = cariMp4DiHtml(html).find((u) => /\.mp4(\?|$)/i.test(u)) ||
        unescapeHtml(html).match(/https?:\/\/[^\s"'<>]+\.mp4(?:\?[^\s"'<>]*)?/i)?.[0];
      if (video && !mauAudio) {
        const d = await ambilBuffer(video, MAX_BYTES, { Referer: urlNormal });
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "video", judul, sumber: "API v1 Tumblr" };
      }
      const fotoHtml = [...unescapeHtml(html).matchAll(/<img[^>]+src="([^"]+)"/gi)]
        .map((x) => x[1].replace(/\/s640x960\//, "/s1280x1920/"))
        .filter((u) => /media\.tumblr\.com/.test(u));
      const foto = post["photo-url-1280"] || post["photo-url-500"] ||
        post.photos?.map((p) => p["photo-url-1280"] || p["photo-url-500"]).filter(Boolean) ||
        (fotoHtml.length ? [...new Set(fotoHtml)] : null);
      if (Array.isArray(foto) && foto.length > 1 && !mauAudio) {
        return { gambarList: foto.slice(0, 10), judul, sumber: "API v1 Tumblr" };
      }
      if (foto && !mauAudio) {
        const d = await ambilBuffer(Array.isArray(foto) ? foto[0] : foto, MAX_BYTES, { Referer: urlNormal });
        if (!d.terlaluBesar) return { buf: d.buf, jenis: "gambar", judul, sumber: "API v1 Tumblr" };
      }
      throw new Error("Media tidak ketemu di API v1 Tumblr");
    }],
    ["scrape Tumblr", () => scrapeOg(urlNormal, mauAudio, "scrape halaman Tumblr")],
    ["yt-dlp Tumblr", () => viaYtDlp(urlNormal, mauAudio, "tumblr")],
    ["Cobalt Tumblr", () => viaCobalt(urlNormal, mauAudio)],
  ]);
}

async function scrapeImgur(url, mauAudio) {
  const jalur = [];
  if (/i\.imgur\.com\//i.test(url)) {
    jalur.push(["file Imgur langsung", async () => {
      const d = await ambilBuffer(url);
      if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link: url, judul: "Imgur", sumber: "i.imgur.com" };
      const ct = d.contentType || "";
      const jenis = /^video\//.test(ct) ? "video" : /^image\//.test(ct) ? "gambar" : "dokumen";
      return { buf: d.buf, jenis, judul: "Imgur", sumber: "i.imgur.com" };
    }]);
  }
  jalur.push(["postData Imgur", async () => {
    const { teks } = await ambilTeks(url);
    const mentah = teks.match(/window\.postDataJSON\s*=\s*"((?:[^"\\]|\\.)*)"/)?.[1];
    if (!mentah) throw new Error("postDataJSON Imgur tidak ketemu");
    let data;
    try {
      data = JSON.parse(JSON.parse(`"${mentah}"`));
    } catch {
      // Imgur kadang menyisipkan escape tidak valid di string JSON-nya.
      const dibersihkan = mentah.replace(/\\(?!["\\/bfnrtu])/g, "\\\\");
      data = JSON.parse(JSON.parse(`"${dibersihkan}"`));
    }
    const media = (data.media || []).filter((m) => m.url || m.id);
    if (!media.length) throw new Error("Album Imgur kosong");
    const judul = bersih(data.title || "Imgur", 200);
    const urlMedia = media.map((m) => m.url || `https://i.imgur.com/${m.id}${m.ext || ".jpg"}`);
    const video = media.findIndex((m) => /video|mp4/i.test(m.mime_type || m.type || m.ext || ""));
    if (video >= 0 && !mauAudio) {
      const d = await ambilBuffer(urlMedia[video]);
      if (!d.terlaluBesar) return { buf: d.buf, jenis: "video", judul, sumber: "postData Imgur" };
    }
    if (urlMedia.length > 1 && !mauAudio) return { gambarList: urlMedia.slice(0, 10), judul, sumber: "postData Imgur" };
    const d = await ambilBuffer(urlMedia[0]);
    if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link: urlMedia[0], judul, sumber: "postData Imgur" };
    const ct = d.contentType || "";
    return { buf: d.buf, jenis: /^video\//.test(ct) ? "video" : "gambar", judul, sumber: "postData Imgur" };
  }]);
  jalur.push(["og Imgur", () => scrapeOg(url, mauAudio, "scrape halaman Imgur")]);
  jalur.push(["yt-dlp Imgur", () => viaYtDlp(url, mauAudio, "imgur")]);
  return cobaBerurutan(jalur);
}

async function scrapeGiphy(url, mauAudio) {
  const id = String(url).match(/giphy\.com\/(?:gifs|stickers|clips)\/(?:[^/?#]*-)?([A-Za-z0-9]+)(?:[/?#]|$)/)?.[1] ||
    String(url).match(/media\.giphy\.com\/media\/([A-Za-z0-9]+)\//)?.[1] ||
    String(url).match(/i\.giphy\.com\/([A-Za-z0-9]+)\./)?.[1];
  const jalur = [];
  if (id && !mauAudio) {
    jalur.push(["mp4 Giphy langsung", async () => {
      for (const nama of ["giphy.mp4", "200w.mp4", "giphy.gif"]) {
        try {
          const d = await ambilBuffer(`https://media.giphy.com/media/${id}/${nama}`);
          if (!d.terlaluBesar) {
            return { buf: d.buf, jenis: nama.endsWith(".gif") ? "gambar" : "video", judul: "Giphy", sumber: "media.giphy.com" };
          }
        } catch {}
      }
      throw new Error("File Giphy tidak ketemu");
    }]);
  }
  jalur.push(["og Giphy", () => scrapeOg(url, mauAudio, "scrape halaman Giphy")]);
  jalur.push(["yt-dlp Giphy", () => viaYtDlp(url, mauAudio, "giphy")]);
  return cobaBerurutan(jalur);
}

async function scrapeAppleMusic(url) {
  // iTunes Lookup API publik buat track id (?i=), og/JSON-LD cadangan.
  let meta = null;
  const trackId = String(url).match(/[?&]i=(\d+)/)?.[1] ||
    String(url).match(/\/song\/[^/]+\/(\d+)/)?.[1];
  if (trackId) {
    try {
      const negara = String(url).match(/music\.apple\.com\/([a-z]{2})\//i)?.[1]?.toUpperCase() || "ID";
      const j = await ambilJson(`https://itunes.apple.com/lookup?id=${trackId}&country=${negara}`);
      const r = j.results?.[0];
      if (r?.trackName) {
        meta = {
          judulLagu: r.trackName, artis: r.artistName,
          durasiMs: r.trackTimeMillis, cover: r.artworkUrl100?.replace("100x100", "600x600"),
          preview: r.previewUrl, sumber: "Apple Music",
        };
      }
    } catch (e) { logGagal("iTunes lookup", e); }
  }
  if (!meta) {
    const { teks } = await ambilTeks(url);
    const ogJudul = ogMeta(teks, "og:title") || "";
    // Bentuk umum: "Judul - Song by Artis - Apple Music"
    const m = ogJudul.match(/^(.+?)\s*-\s*(?:Song|Single|EP|Album) by\s+(.+?)(?:\s*-\s*Apple Music)?$/i);
    const judulLagu = bersih(m?.[1] || ogJudul.replace(/\s*-\s*Apple Music.*$/i, ""), 150);
    if (!judulLagu) throw new Error("Metadata Apple Music tidak ketemu");
    meta = {
      judulLagu, artis: bersih(m?.[2] || "", 100),
      cover: ogMeta(teks, "og:image"), sumber: "Apple Music",
    };
  }
  return audioDariMetadata(meta);
}

async function scrapeDeezer(url) {
  let u = url;
  if (/deezer\.page\.link/.test(u) || !/track\/\d+/.test(u)) {
    try {
      const r = await fetch(u, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(30000) });
      if (r.url) u = r.url;
      await r.body?.cancel().catch(() => {});
    } catch {}
  }
  const id = u.match(/track\/(\d+)/)?.[1];
  if (!id) throw new Error("Link Deezer harus link track/lagu (album/playlist belum bisa)");
  const j = await ambilJson(`https://api.deezer.com/track/${id}`);
  if (!j?.title) throw new Error("Track Deezer tidak ketemu");
  return audioDariMetadata({
    judulLagu: j.title, artis: j.artist?.name,
    durasiMs: j.duration ? j.duration * 1000 : null,
    cover: j.album?.cover_xl || j.album?.cover_big,
    preview: j.preview, sumber: "Deezer",
  });
}

async function scrapeJoox(url) {
  // Joox tidak punya API publik. UA browser biasa kena redirect geo dan
  // metadata hilang; UA crawler dapat og + __NEXT_DATA__ lengkap.
  const r = await fetch(url, {
    headers: { "User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", Accept: "text/html,*/*" },
    redirect: "follow", signal: AbortSignal.timeout(45000),
  });
  if (!r.ok) throw new Error(`Joox HTTP ${r.status}`);
  const teks = await r.text();
  let judulLagu = "", artis = "", cover = ogMeta(teks, "og:image"), preview = null;
  try {
    const nextData = JSON.parse(teks.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1] || "null");
    const d = nextData?.props?.pageProps?.passingArgumentsData || {};
    judulLagu = bersih(d.name || d.song_name || "", 150);
    const daftarArtis = (d.artist_list || []).map((a) => a.name || a).filter(Boolean);
    artis = bersih(daftarArtis[0] || "", 80); // artis pertama saja biar query YouTube tidak kepanjangan
    cover = d.images?.[0] || cover;
    preview = d.refrain_url || d.play_url_list?.[0]?.url || d.play_url_list?.[0] || null;
    if (typeof preview !== "string") preview = null;
  } catch {}
  if (!judulLagu) {
    const ogJudul = ogMeta(teks, "og:title") || "";
    const ogDesk = ogMeta(teks, "og:description") || "";
    judulLagu = bersih(ogJudul.replace(/\s*[-|]\s*JOOX.*$/i, ""), 150);
    const pisah = judulLagu.match(/^(.+?)\s+-\s+(.+)$/);
    if (pisah) { judulLagu = pisah[1]; artis = artis || pisah[2]; }
    if (!artis && ogDesk) artis = bersih(ogDesk.split(/[,·|]/)[0], 80);
  }
  if (!judulLagu || /^joox$/i.test(judulLagu)) {
    throw new Error("Metadata Joox tidak ketemu (coba link share lagu dari aplikasi Joox)");
  }
  // Durasi di Joox cuma durasi preview 30 detik, jangan dipakai matching.
  return audioDariMetadata({ judulLagu, artis, cover, preview, sumber: "Joox" });
}

// ApiVal HANYA fallback terakhir
async function fallbackApiVal(url, platform, mauAudio) {
  if (platform === "tiktok") {
    const j = await ambilJson(
      `https://apival.style.dev/api/tiktok/download?url=${encodeURIComponent(url)}`,
      { headers: { "x-api-key": "apival-demo" } });
    const r = j.result || j.data || {};
    const v = mauAudio ? r.music?.url : r.video?.no_watermark || r.video?.no_watermark_hd;
    if (!v) throw new Error("ApiVal tidak memberi link");
    const d = await ambilBuffer(v);
    if (d.terlaluBesar) return { terlaluBesar: true, ukuran: d.ukuran, link: v, judul: bersih(r.title || "TikTok"), sumber: "ApiVal (fallback)" };
    return { buf: d.buf, jenis: mauAudio ? "audio" : "video", judul: bersih(r.title || "TikTok"), sumber: "ApiVal (fallback)" };
  }
  throw new Error("ApiVal tidak punya endpoint platform ini");
}

async function proses(url, mauAudio) {
  const platform = deteksiPlatform(url);
  try {
    switch (platform) {
      case "tiktok": return { platform, ...(await scrapeTikTok(url, mauAudio)) };
      case "spotify": return { platform, ...(await scrapeSpotify(url)) };
      case "youtube": return { platform, ...(await scrapeYouTube(url, mauAudio)) };
      case "instagram": return { platform, ...(await scrapeInstagram(url, mauAudio)) };
      case "facebook": return { platform, ...(await scrapeFacebook(url, mauAudio)) };
      case "twitter": return { platform, ...(await scrapeTwitter(url, mauAudio)) };
      case "pinterest": return { platform, ...(await scrapePinterest(url, mauAudio)) };
      case "soundcloud": return { platform, ...(await scrapeSoundCloud(url)) };
      case "mediafire": return { platform, ...(await scrapeMediaFire(url)) };
      case "gdrive": return { platform, ...(await scrapeGDrive(url)) };
      case "threads": return { platform, ...(await scrapeThreads(url, mauAudio)) };
      case "reddit": return { platform, ...(await scrapeReddit(url, mauAudio)) };
      case "twitch": return { platform, ...(await scrapeTwitch(url, mauAudio)) };
      case "dailymotion": return { platform, ...(await scrapeDailymotion(url, mauAudio)) };
      case "vimeo": return { platform, ...(await scrapeVimeo(url, mauAudio)) };
      case "bilibili": return { platform, ...(await scrapeBilibili(url, mauAudio)) };
      case "capcut": return { platform, ...(await scrapeCapCut(url, mauAudio)) };
      case "snackvideo": return { platform, ...(await scrapeSnackVideo(url, mauAudio)) };
      case "likee": return { platform, ...(await scrapeLikee(url, mauAudio)) };
      case "telegram": return { platform, ...(await scrapeTelegram(url, mauAudio)) };
      case "tumblr": return { platform, ...(await scrapeTumblr(url, mauAudio)) };
      case "imgur": return { platform, ...(await scrapeImgur(url, mauAudio)) };
      case "giphy": return { platform, ...(await scrapeGiphy(url, mauAudio)) };
      case "applemusic": return { platform, ...(await scrapeAppleMusic(url)) };
      case "deezer": return { platform, ...(await scrapeDeezer(url)) };
      case "joox": return { platform, ...(await scrapeJoox(url)) };
      default: return { platform, ...(await viaYtDlp(url, mauAudio, platform)) };
    }
  } catch (e) {
    logGagal(`scrape ${platform}`, e);
    // ApiVal cuma fallback TikTok; platform lain tampilkan error aslinya,
    // jangan ditutup pesan "ApiVal tidak punya endpoint".
    if (platform !== "tiktok") throw e;
    try {
      return { platform, ...(await fallbackApiVal(url, platform, mauAudio)) };
    } catch (e2) {
      throw new Error(`${redaksi(e.message).slice(0, 250)} | ApiVal: ${redaksi(e2.message).slice(0, 100)}`);
    }
  }
}

function tataCara(p) {
  return [
    judul("ALL-IN-ONE DOWNLOADER"),
    "",
    baris("*Video*"),
    "┃ Bilibili · CapCut · Dailymotion",
    "┃ Facebook · Instagram · Likee",
    "┃ Reddit · SnackVideo · Telegram",
    "┃ Threads · TikTok · Tumblr",
    "┃ Twitch · Vimeo · X/Twitter",
    "┃ YouTube",
    "",
    baris("*Musik*"),
    "┃ Apple Music · Deezer · Joox",
    "┃ SoundCloud · Spotify",
    "",
    baris("*File & Gambar*"),
    "┃ Giphy · Google Drive · Imgur",
    "┃ MediaFire · Pinterest",
    "",
    baris("*Cara pakai*"),
    `┃ ${p}alldown <link>`,
    `┃ ${p}alldown <link> --audio`,
    `┃ Alias: ${p}dl · ${p}download`,
    "",
    baris(`Contoh: ${p}dl https://vt.tiktok.com/xxxxxx/`),
  ].join("\n");
}

module.exports = {
  cmd: ["alldown", "dl", "download"],
  desc: "all-in-one downloader full scrape 26 platform: video, musik, file & gambar. Ketik .alldown buat daftarnya",
  owner: false,
  group: false,
  // diekspor buat self-test
  _proses: proses,
  _deteksiPlatform: deteksiPlatform,
  run: async ({ sock, m, jid, text, balas, config }) => {
    const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
    const p = config?.prefix || ".";
    const mentah = String(text || "");
    const mauAudio = /--audio\b/i.test(mentah);
    const cocok = mentah.match(/https?:\/\/[^\s]+/i);
    if (!cocok) return balas(tataCara(p));
    const url = cocok[0].replace(/[)>.,]+$/, "");
    const who = m.key.participant || m.key.remoteJid;
    const sisa = 10000 - (Date.now() - (cooldown.get(who) || 0));
    if (sisa > 0) return balas(`Tunggu ${Math.ceil(sisa / 1000)} detik lagi ya, Kakak.`);
    cooldown.set(who, Date.now());
    await react("⏳");
    try {
      const hasil = await proses(url, mauAudio);
      const nama = NAMA_PLATFORM[hasil.platform] || "Link";
      const caption = [
        judul(`${nama.toUpperCase()} DOWNLOADER`),
        hasil.judul ? baris(bersih(hasil.judul, 200)) : null,
        baris(`Sumber: ${hasil.sumber || "scrape langsung"}`),
      ].filter(Boolean).join("\n");

      if (hasil.terlaluBesar) {
        await react("❌");
        return balas(`${caption}\n\n❌ Filenya ${fmtMB(hasil.ukuran)}, kegedean buat WhatsApp (maks 64 MB).` +
          (hasil.link ? `\nLink langsung: ${hasil.link}` : ""));
      }
      if (hasil.gambarList?.length) {
        for (let i = 0; i < hasil.gambarList.length; i++) {
          await sock.sendMessage(jid,
            { image: { url: hasil.gambarList[i] }, caption: i === 0 ? caption : undefined },
            { quoted: m });
        }
      } else if (hasil.jenis === "video") {
        await sock.sendMessage(jid, { video: hasil.buf, mimetype: "video/mp4", caption }, { quoted: m });
      } else if (hasil.jenis === "audio") {
        if (hasil.cover) {
          await sock.sendMessage(jid, { image: { url: hasil.cover }, caption }, { quoted: m }).catch(() => balas(caption));
        }
        await sock.sendMessage(jid,
          { audio: hasil.buf, mimetype: "audio/mpeg", ptt: false, fileName: `${bersih(hasil.judul || "audio", 60) || "audio"}.mp3` },
          { quoted: m });
        if (!hasil.cover) await balas(caption);
      } else if (hasil.jenis === "gambar") {
        await sock.sendMessage(jid, { image: hasil.buf, caption }, { quoted: m });
      } else {
        await sock.sendMessage(jid,
          { document: hasil.buf, mimetype: "application/octet-stream", fileName: hasil.namaFile || bersih(hasil.judul || "file", 80) || "file", caption },
          { quoted: m });
      }
      await react("✅");
    } catch (e) {
      console.error("[ALLDOWN] run gagal:", redaksi(e?.message || e).slice(0, 300));
      await react("❌");
      return balas(`❌ Gagal download: ${redaksi(e.message || e).slice(0, 400)}\nPastikan linknya publik dan benar ya, Kakak.`);
    }
  },
};
