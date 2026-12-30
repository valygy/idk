/**
 * Creator: VaLen&Dax
 * ChVal: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * ChDax: https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * ChBackupVal: https://whatsapp.com/channel/0029VbExEzGLY6dDHmGgRT1p
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 *
 * PLUGIN      : anime
 * NAME        : Anime Scraper (AniList + Jikan)
 * VERSION     : 1.0.0 (standalone 1 file)
 * TYPE        : CommonJS (Node 18+)
 * KATEGORI    : Tools / Scraper
 * DESK        : Scraper anime publik TANPA API key. Jalur utama
 *               AniList GraphQL publik (graphql.anilist.co),
 *               cadangan Jikan/MyAnimeList publik
 *               (api.jikan.moe) kalau AniList lagi error/429.
 *               Bisa cari anime, lihat detail + cover, trending,
 *               anime musim ini, top skor, dan jadwal tayang
 *               hari ini. Sinopsis dari AniList (Inggris),
 *               trailer resmi YouTube bila ada. Tidak ada
 *               streaming/download bajakan, cuma info resmi.
 *
 * TATA CARA   :
 * .anime <judul>        — detail anime + cover
 * .anime cari <judul>   — search, keluar list bernomor
 * Reply list pakai nomor— langsung detail nomor itu
 * .anime trending       — anime lagi trending
 * .anime musim          — anime musim ini
 * .anime musim winter 2026 — musim + tahun tertentu
 * .anime top            — top skor sepanjang masa
 * .anime jadwal         — jadwal tayang hari ini (WIB)
 * .anime info <id>      — detail dari ID AniList
 * Alias: .ani
 * Contoh: .anime frieren
 *         .anime cari one piece
 *         .anime trending
 * Reaction ⏳/✅/❌, cache 5 menit biar nggak kena rate limit.
 *
 * DEPENDENCY  : tidak ada, cuma fetch bawaan Node 18+.
 *               Standalone 1 file, tidak baca file lokal lain.
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ANILIST = "https://graphql.anilist.co";
const JIKAN = "https://api.jikan.moe/v4";
const CACHE_MS = 5 * 60 * 1000;
const cache = new Map();

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_MS) { cache.delete(key); return null; }
  return hit.val;
}
function cacheSet(key, val) {
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), val });
  return val;
}

async function fetchJson(url, opts = {}, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json", ...(opts.headers || {}) },
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!json) throw new Error("respons bukan JSON");
    return json;
  } finally { clearTimeout(t); }
}

const FIELDS = `
  id idMal
  title { romaji english native }
  synonyms
  description(asHtml: false)
  format status episodes duration
  season seasonYear
  averageScore meanScore popularity favourites
  genres
  coverImage { extraLarge large color }
  bannerImage
  siteUrl
  trailer { id site }
  studios(isMain: true) { nodes { name } }
  startDate { year month day }
  endDate { year month day }
  nextAiringEpisode { episode airingAt }
`;

async function anilist(query, variables) {
  const json = await fetchJson(ANILIST, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (json.errors?.length) throw new Error(json.errors[0].message || "AniList error");
  return json.data;
}

function normAni(m) {
  if (!m) return null;
  return {
    id: m.id,
    malId: m.idMal || null,
    romaji: m.title?.romaji || "-",
    english: m.title?.english || null,
    native: m.title?.native || null,
    synonyms: m.synonyms || [],
    synopsis: cleanText(m.description || ""),
    format: m.format || "-",
    status: m.status || "-",
    episodes: m.episodes || null,
    duration: m.duration || null,
    season: m.season || null,
    seasonYear: m.seasonYear || m.startDate?.year || null,
    score: m.averageScore || m.meanScore || null,
    popularity: m.popularity || null,
    genres: m.genres || [],
    cover: m.coverImage?.extraLarge || m.coverImage?.large || null,
    banner: m.bannerImage || null,
    url: m.siteUrl || `https://anilist.co/anime/${m.id}`,
    trailer: m.trailer?.site === "youtube" && m.trailer?.id
      ? `https://www.youtube.com/watch?v=${m.trailer.id}` : null,
    studios: (m.studios?.nodes || []).map((s) => s.name),
    start: fmtDate(m.startDate),
    nextEp: m.nextAiringEpisode
      ? { episode: m.nextAiringEpisode.episode, at: m.nextAiringEpisode.airingAt * 1000 }
      : null,
    source: "AniList",
  };
}

function normJikan(a) {
  if (!a) return null;
  return {
    id: null,
    malId: a.mal_id || null,
    romaji: a.title || "-",
    english: a.title_english || null,
    native: a.title_japanese || null,
    synonyms: a.title_synonyms || [],
    synopsis: cleanText(a.synopsis || ""),
    format: a.type || "-",
    status: a.status || "-",
    episodes: a.episodes || null,
    duration: parseInt(a.duration) || null,
    season: a.season ? a.season.toUpperCase() : null,
    seasonYear: a.year || null,
    score: a.score ? Math.round(a.score * 10) : null,
    popularity: a.members || null,
    genres: (a.genres || []).map((g) => g.name),
    cover: a.images?.jpg?.large_image_url || a.images?.jpg?.image_url || null,
    banner: null,
    url: a.url || null,
    trailer: a.trailer?.url || null,
    studios: (a.studios || []).map((s) => s.name),
    start: a.aired?.from ? a.aired.from.slice(0, 10) : null,
    nextEp: null,
    source: "MyAnimeList (Jikan)",
  };
}

function cleanText(s) {
  return String(s)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
function fmtDate(d) {
  if (!d?.year) return null;
  const p = (n) => String(n).padStart(2, "0");
  return [d.year, d.month && p(d.month), d.day && p(d.day)].filter(Boolean).join("-");
}

async function pageMedia(variables, sort) {
  const q = `query($page:Int,$perPage:Int,$search:String,$season:MediaSeason,$seasonYear:Int,$sort:[MediaSort]){
    Page(page:$page,perPage:$perPage){
      media(type:ANIME,search:$search,season:$season,seasonYear:$seasonYear,sort:$sort,isAdult:false){${FIELDS}}
    }}`;
  const data = await anilist(q, { page: 1, perPage: 10, sort, ...variables });
  return (data.Page?.media || []).map(normAni).filter(Boolean);
}

async function searchAnime(query, limit = 10) {
  const key = `search:${query.toLowerCase()}:${limit}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  try {
    const list = await pageMedia({ search: query, perPage: limit }, ["SEARCH_MATCH"]);
    if (list.length) return cacheSet(key, list);
    throw new Error("kosong");
  } catch (e) {
    const json = await fetchJson(
      `${JIKAN}/anime?q=${encodeURIComponent(query)}&limit=${limit}&order_by=members&sort=desc&sfw=true`);
    const list = (json.data || []).map(normJikan).filter(Boolean);
    return cacheSet(key, list);
  }
}

async function detailAnime(id) {
  const key = `detail:${id}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const q = `query($id:Int){Media(id:$id,type:ANIME){${FIELDS}}}`;
  const data = await anilist(q, { id: Number(id) });
  return cacheSet(key, normAni(data.Media));
}

async function trendingAnime() {
  const hit = cacheGet("trending");
  if (hit) return hit;
  try {
    return cacheSet("trending", await pageMedia({}, ["TRENDING_DESC"]));
  } catch (e) {
    const json = await fetchJson(`${JIKAN}/top/anime?filter=airing&limit=10`);
    return cacheSet("trending", (json.data || []).map(normJikan).filter(Boolean));
  }
}

function musimSekarang(now = new Date()) {
  const m = now.getMonth() + 1;
  const y = now.getFullYear();
  if (m <= 3) return { season: "WINTER", seasonYear: y };
  if (m <= 6) return { season: "SPRING", seasonYear: y };
  if (m <= 9) return { season: "SUMMER", seasonYear: y };
  return { season: "FALL", seasonYear: y };
}

async function seasonAnime(season, seasonYear) {
  const key = `season:${season}:${seasonYear}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  return cacheSet(key, await pageMedia({ season, seasonYear }, ["POPULARITY_DESC"]));
}

async function topAnime() {
  const hit = cacheGet("top");
  if (hit) return hit;
  try {
    return cacheSet("top", await pageMedia({}, ["SCORE_DESC"]));
  } catch (e) {
    const json = await fetchJson(`${JIKAN}/top/anime?limit=10`);
    return cacheSet("top", (json.data || []).map(normJikan).filter(Boolean));
  }
}

async function jadwalHariIni() {
  const key = "jadwal:" + new Date().toISOString().slice(0, 10);
  const hit = cacheGet(key);
  if (hit) return hit;
  const start = Math.floor(Date.now() / 1000);
  const q = `query($from:Int,$to:Int){
    Page(page:1,perPage:25){
      airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){
        episode airingAt
        media { id title { romaji english } format averageScore siteUrl isAdult }
      }
    }}`;
  const data = await anilist(q, { from: start, to: start + 86400 });
  const list = (data.Page?.airingSchedules || [])
    .filter((s) => s.media && !s.media.isAdult)
    .map((s) => ({
      episode: s.episode,
      at: s.airingAt * 1000,
      id: s.media.id,
      title: s.media.title?.romaji || s.media.title?.english || "-",
      format: s.media.format || "-",
      score: s.media.averageScore || null,
      url: s.media.siteUrl || null,
    }));
  return cacheSet(key, list);
}

/* ---------- format pesan ---------- */

const STATUS_ID = {
  FINISHED: "Tamat", RELEASING: "Sedang tayang", NOT_YET_RELEASED: "Belum tayang",
  CANCELLED: "Dibatalkan", HIATUS: "Hiatus",
  "Finished Airing": "Tamat", "Currently Airing": "Sedang tayang",
  "Not yet aired": "Belum tayang",
};
const SEASON_ID = { WINTER: "Winter", SPRING: "Spring", SUMMER: "Summer", FALL: "Fall" };

function barisList(a, i) {
  const skor = a.score ? `⭐ ${(a.score / 10).toFixed(1).replace(".", ",")}` : "⭐ -";
  const musim = a.seasonYear ? `${SEASON_ID[a.season] || ""} ${a.seasonYear}`.trim() : "-";
  const eps = a.episodes ? `${a.episodes} eps` : "? eps";
  return `${i + 1}. *${a.romaji}*\n│ ${skor} · ${a.format} · ${eps} · ${musim}`;
}

function teksList(judul, list, prefix) {
  if (!list.length) return `*${judul}*\n\nNggak ketemu, Kakak. Coba judul lain ya.`;
  return [
    `*${judul}*`,
    "",
    list.map(barisList).join("\n"),
    "",
    `_Reply list ini pakai nomor buat lihat detail, atau ketik ${prefix}anime <judul>._`,
  ].join("\n");
}

function teksDetail(a) {
  const lines = [`*${a.romaji}*`];
  if (a.english && a.english !== a.romaji) lines.push(`_${a.english}_`);
  if (a.native) lines.push(a.native);
  lines.push("");
  const meta = [];
  if (a.score) meta.push(`⭐ Skor: ${(a.score / 10).toFixed(1).replace(".", ",")}/10`);
  meta.push(`📺 Format: ${a.format}`);
  meta.push(`🎞️ Episode: ${a.episodes || "?"}${a.duration ? ` · ${a.duration} mnt/eps` : ""}`);
  meta.push(`📌 Status: ${STATUS_ID[a.status] || a.status}`);
  if (a.seasonYear) meta.push(`🗓️ Musim: ${SEASON_ID[a.season] || "-"} ${a.seasonYear}`);
  if (a.start) meta.push(`📅 Mulai: ${a.start}`);
  if (a.studios.length) meta.push(`🏢 Studio: ${a.studios.join(", ")}`);
  if (a.genres.length) meta.push(`🏷️ Genre: ${a.genres.join(", ")}`);
  if (a.nextEp) {
    const tgl = new Date(a.nextEp.at).toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta", weekday: "short", day: "numeric", month: "short",
      hour: "2-digit", minute: "2-digit",
    });
    meta.push(`⏭️ Episode ${a.nextEp.episode} tayang: ${tgl} WIB`);
  }
  lines.push(meta.join("\n"));
  if (a.synopsis) {
    const sin = a.synopsis.length > 700 ? a.synopsis.slice(0, 700).trim() + "…" : a.synopsis;
    lines.push("", "*Sinopsis:*", sin);
  }
  if (a.trailer) lines.push("", `▶️ Trailer: ${a.trailer}`);
  if (a.url) lines.push(`🔗 ${a.url}`);
  lines.push(`_Sumber: ${a.source}, tanpa API key._`);
  return lines.join("\n");
}

function teksBantuan(prefix) {
  return [
    "*ANIME SCRAPER*",
    "",
    `│ ${prefix}anime <judul> — detail + cover`,
    `│ ${prefix}anime cari <judul> — list hasil cari`,
    `│ ${prefix}anime trending — lagi trending`,
    `│ ${prefix}anime musim — anime musim ini`,
    `│ ${prefix}anime top — top skor`,
    `│ ${prefix}anime jadwal — tayang 24 jam ke depan`,
    `│ ${prefix}anime info <id> — detail ID AniList`,
    "",
    `Contoh: ${prefix}anime frieren`,
    `Alias: ${prefix}ani`,
  ].join("\n");
}

/* ---------- reply list pakai nomor ---------- */

const listMap = new Map(); // stanzaId -> {ids, at}
function simpanList(stanzaId, list) {
  if (!stanzaId) return;
  if (listMap.size > 100) listMap.delete(listMap.keys().next().value);
  listMap.set(stanzaId, { items: list, at: Date.now() });
}

async function kirimDetail(sock, jid, m, balas, anime) {
  const caption = teksDetail(anime);
  if (anime.cover) {
    try {
      const r = await fetch(anime.cover, { headers: { "User-Agent": UA } });
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 1000 && buf.length < 8 * 1024 * 1024) {
          await sock.sendMessage(jid, { image: buf, caption }, { quoted: m });
          return;
        }
      }
    } catch (_) {}
  }
  await balas(caption);
}

global.__animeReply = async ({ sock, m, jid, teks, balas }) => {
  const stanzaId = m?.message?.extendedTextMessage?.contextInfo?.stanzaId;
  const entry = stanzaId && listMap.get(stanzaId);
  if (!entry) return false;
  if (Date.now() - entry.at > 30 * 60 * 1000) { listMap.delete(stanzaId); return false; }
  const n = parseInt(String(teks).trim(), 10);
  const item = entry.items[n - 1];
  if (!item) return false;
  const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
  await react("⏳");
  try {
    const detail = item.id ? await detailAnime(item.id) : item;
    await kirimDetail(sock, jid, m, balas, detail);
    await react("✅");
  } catch (e) {
    await react("❌");
    await balas(`Gagal ambil detailnya, Kakak: ${e.message}`);
  }
  return true;
};

/* ---------- plugin ---------- */

module.exports = {
  cmd: ["anime", "ani"],
  desc: "Scraper anime: cari, detail+cover, trending, musim, top, jadwal (AniList+Jikan, tanpa API key)",
  owner: false,
  group: false,
  api: { searchAnime, detailAnime, trendingAnime, seasonAnime, topAnime, jadwalHariIni },
  run: async ({ sock, m, jid, text, balas, config }) => {
    const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
    const prefix = config?.prefix || ".";
    const arg = String(text || "").trim();
    if (!arg || /^(help|menu)$/i.test(arg)) return balas(teksBantuan(prefix));

    const [subMentah, ...sisa] = arg.split(/\s+/);
    const sub = subMentah.toLowerCase();
    const query = sisa.join(" ").trim();

    await react("⏳");
    try {
      if (sub === "cari" || sub === "search") {
        if (!query) { await react("❌"); return balas(`Kasih judulnya ya, Kakak. Contoh: ${prefix}anime cari frieren`); }
        const list = await searchAnime(query, 10);
        const sent = await sock.sendMessage(jid, { text: teksList(`Hasil cari: ${query}`, list, prefix) }, { quoted: m });
        simpanList(sent?.key?.id, list);
      } else if (sub === "trending") {
        const list = await trendingAnime();
        const sent = await sock.sendMessage(jid, { text: teksList("Anime Trending", list, prefix) }, { quoted: m });
        simpanList(sent?.key?.id, list);
      } else if (sub === "top") {
        const list = await topAnime();
        const sent = await sock.sendMessage(jid, { text: teksList("Top Anime (Skor Tertinggi)", list, prefix) }, { quoted: m });
        simpanList(sent?.key?.id, list);
      } else if (sub === "musim" || sub === "season") {
        let { season, seasonYear } = musimSekarang();
        const kata = query.toLowerCase().split(/\s+/).filter(Boolean);
        for (const k of kata) {
          if (["winter", "spring", "summer", "fall"].includes(k)) season = k.toUpperCase();
          else if (/^\d{4}$/.test(k)) seasonYear = Number(k);
        }
        const list = await seasonAnime(season, seasonYear);
        const sent = await sock.sendMessage(jid, {
          text: teksList(`Anime ${SEASON_ID[season]} ${seasonYear}`, list, prefix),
        }, { quoted: m });
        simpanList(sent?.key?.id, list);
      } else if (sub === "jadwal" || sub === "schedule") {
        const list = await jadwalHariIni();
        if (!list.length) {
          await balas("Nggak ada jadwal tayang 24 jam ke depan, Kakak.");
        } else {
          const lines = list.slice(0, 20).map((s) => {
            const jam = new Date(s.at).toLocaleString("id-ID", {
              timeZone: "Asia/Jakarta", weekday: "short", hour: "2-digit", minute: "2-digit",
            });
            return `│ ${jam} WIB — *${s.title}* ep ${s.episode}`;
          });
          await balas([`*Jadwal Tayang 24 Jam ke Depan*`, "", ...lines].join("\n"));
        }
      } else if (sub === "info" || sub === "detail") {
        if (!/^\d+$/.test(query)) { await react("❌"); return balas(`ID-nya angka ya, Kakak. Contoh: ${prefix}anime info 154587`); }
        await kirimDetail(sock, jid, m, balas, await detailAnime(Number(query)));
      } else {
        const list = await searchAnime(arg, 5);
        if (!list.length) {
          await react("❌");
          return balas(`Anime "${arg}" nggak ketemu, Kakak. Coba judul lain atau ${prefix}anime cari ${arg}`);
        }
        const detail = list[0].id ? await detailAnime(list[0].id) : list[0];
        await kirimDetail(sock, jid, m, balas, detail);
      }
      await react("✅");
    } catch (e) {
      console.error("[ANIME]", e.message);
      await react("❌");
      await balas(`Gagal, Kakak: ${e.message}. Coba lagi sebentar ya, mungkin AniList lagi rate limit.`);
    }
  },
};
