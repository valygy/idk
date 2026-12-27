/**
 * PLUGIN      : ttsearch
 * NAME        : Pencarian Video TikTok
 * VERSION     : 1.3.0
 * TYPE        : CommonJS (Node 18+)
 * AUTHOR      : VALYGY
 * SCRAPE      : true
 * KATEGORI    : Tools
 * DESK        : Mencari video TikTok berdasarkan kata kunci lalu
 *               mengirim maksimal 20 link video dalam satu pesan.
 *
 *               Sumber dicoba berurutan dan hasilnya digabung sampai
 *               terkumpul 20 video unik:
 *               1. TikWM hashtag (challenge/search + challenge/posts)
 *               2. TikWM feed search (POST, lalu GET)
 *               3. Brave Search (beberapa query/halaman digabung)
 *               4. Bing RSS
 *               5. DuckDuckGo HTML
 *
 *               Jalur hashtag ditaruh pertama karena menurut
 *               implementasi bot WA lain di GitHub
 *               (BrunoSobrino/TheMystic-Bot-MD PR #624, diuji live
 *               2026-12-13) feed/search kena Cloudflare 403 dari
 *               server, sedangkan endpoint challenge menjawab 200
 *               dengan data video lengkap.
 *
 *               Banyak sumber dipakai karena endpoint pencarian
 *               TikTok/TikWM sering memblokir IP server hosting,
 *               walaupun endpoint yang sama bisa dibuka dari browser
 *               biasa. Kalau semua sumber kosong, pesan error
 *               menyertakan ringkasan status tiap sumber supaya
 *               gampang didiagnosis.
 *
 *               Hasil pencarian yang sama disimpan di cache memori
 *               selama 5 menit supaya command yang diulang tidak
 *               terus-terusan memanggil API.
 *
 * COMMAND     :
 *   ttsearch <kata kunci> -> cari maksimal 20 video TikTok
 *
 * RIWAYAT     :
 *   1.3.0  utamakan hashtag & video Indonesia (region ID)
 *   1.2.0  jalur hashtag TikWM jadi sumber pertama
 *   1.1.0  multi-sumber + diagnostik status sumber
 *   1.0.0  rilis awal
 */

const axios = require("axios");

const BATAS_HASIL = 20;
const CACHE_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 15000;
const cache = new Map();
const permintaanBerjalan = new Map();

const HEADER = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json, text/html;q=0.9, */*;q=0.8",
  "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7"
};

function bersihkanTeks(teks, batas = 90) {
  const bersih = String(teks || "")
    .replace(/[*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!bersih) return "Video TikTok";
  return bersih.length > batas ? `${bersih.slice(0, batas - 1).trim()}…` : bersih;
}

function formatAngka(angka) {
  const nilai = Number(angka);
  if (!Number.isFinite(nilai) || nilai <= 0) return null;
  return new Intl.NumberFormat("id-ID", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(nilai);
}

function normalisasiVideo(video) {
  const id = String(video?.video_id || video?.id || video?.aweme_id || "").trim();
  const author = video?.author || {};
  const username = String(author.unique_id || author.uniqueId || author.username || "")
    .replace(/^@/, "")
    .trim();

  if (!id || !username) return null;

  return {
    id,
    username,
    judul: bersihkanTeks(video?.title || video?.desc),
    url: `https://www.tiktok.com/@${encodeURIComponent(username)}/video/${encodeURIComponent(id)}`,
    views: formatAngka(video?.play_count),
    likes: formatAngka(video?.digg_count),
    region: String(video?.region || "").toUpperCase() || null
  };
}

function unikDanBatasi(videos) {
  const terlihat = new Set();
  const hasil = [];

  for (const video of videos) {
    if (!video || terlihat.has(video.url)) continue;
    terlihat.add(video.url);
    hasil.push(video);
    if (hasil.length >= BATAS_HASIL) break;
  }

  return hasil;
}

function parseLinkTikTok(html) {
  let teks = String(html || "")
    .replace(/\\u002[fF]/g, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&");
  try {
    teks = decodeURIComponent(teks);
  } catch {}

  const pola = /https?:\/\/(?:www\.)?tiktok\.com\/@([A-Za-z0-9._-]+)\/video\/(\d+)/g;
  const videos = [];
  let cocok;

  while ((cocok = pola.exec(teks)) !== null) {
    videos.push({
      id: cocok[2],
      username: cocok[1],
      judul: "Video TikTok",
      url: `https://www.tiktok.com/@${cocok[1]}/video/${cocok[2]}`,
      views: null,
      likes: null
    });
  }

  return unikDanBatasi(videos);
}

function statusError(e) {
  if (e?.response?.status) return `HTTP ${e.response.status}`;
  if (e?.code) return e.code;
  return "gagal";
}

const KATA_INDONESIA = [
  "indonesia", "indo", "wibu", "fypindonesia", "subindo", "bahasa indonesia",
  "yang", "dan", "ini", "itu", "banget", "keren", "lucu", "rekomendasi",
  "jangan", "kalau", "buat", "kalian", "aku", "kamu", "nggak", "gak",
  "jadi", "bisa", "mau", "lagi", "udah", "karena", "tapi", "sama",
  "juga", "aja", "sih", "dong", "kak", "bang"
];

function skorIndonesia(video) {
  let skor = 0;
  if (video?.region === "ID") skor += 100;
  const teks = ` ${String(video?.judul || video?.title || "").toLowerCase()} `;
  for (const kata of KATA_INDONESIA) {
    if (teks.includes(` ${kata} `) || teks.includes(`#${kata}`)) skor += 5;
  }
  if (/indo|wibu/.test(String(video?.username || "").toLowerCase())) skor += 10;
  return skor;
}

function urutIndonesia(videos) {
  return videos
    .map((video, index) => ({ video, index, skor: skorIndonesia(video) }))
    .sort((a, b) => b.skor - a.skor || a.index - b.index)
    .map(({ video }) => video);
}

async function cariTikwmHashtag(query) {
  const headers = { ...HEADER, Accept: "application/json", Referer: "https://www.tikwm.com/" };
  const bersih = query.replace(/^#/, "").trim();
  const gabung = bersih.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
  const sudahIndonesia = /indo|indonesia|wibu/.test(gabung);

  async function cariChallenge(keywords) {
    const { data } = await axios.get("https://www.tikwm.com/api/challenge/search", {
      params: { keywords, count: 10 },
      headers,
      timeout: TIMEOUT_MS
    });
    return data?.data?.challenge_list || data?.data?.challenges || [];
  }

  async function ambilVideo(challengeId, maksHalaman = 3) {
    let videos = [];
    let cursor = 0;
    for (let halaman = 0; halaman < maksHalaman && videos.length < BATAS_HASIL; halaman++) {
      const { data } = await axios.get("https://www.tikwm.com/api/challenge/posts", {
        params: { challenge_id: challengeId, count: 30, cursor },
        headers,
        timeout: TIMEOUT_MS
      });
      const daftarVideo = data?.data?.videos || data?.videos || [];
      videos = unikDanBatasi([...videos, ...daftarVideo.map(normalisasiVideo)]);
      const cursorBerikut = data?.data?.cursor;
      if (!data?.data?.hasMore || cursorBerikut == null || cursorBerikut === cursor) break;
      cursor = cursorBerikut;
    }
    return videos;
  }

  const namaChallenge = (c) =>
    String(c?.cha_name || c?.title || "").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

  // 1) Hashtag versi Indonesia dulu, misalnya anime -> #animeindonesia
  //    dan #animeindo. Hashtag global seperti #anime isinya kreator luar.
  let videosIndonesia = [];
  if (!sudahIndonesia) {
    const varian = [`${bersih} indonesia`, `${gabung}indo`];
    const idTerpakai = new Set();

    for (const keywords of varian) {
      if (videosIndonesia.length >= BATAS_HASIL) break;
      try {
        const daftar = await cariChallenge(keywords);
        const target = keywords.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
        const kandidat = daftar
          .filter((c) => namaChallenge(c).includes("indo"))
          .sort((a, b) => {
            const tepatA = namaChallenge(a) === target ? 1 : 0;
            const tepatB = namaChallenge(b) === target ? 1 : 0;
            return tepatB - tepatA || (b.view_count || 0) - (a.view_count || 0);
          });
        const challenge = kandidat[0];
        const id = challenge?.id || challenge?.challenge_id;
        if (!id || idTerpakai.has(id)) continue;
        idTerpakai.add(id);
        console.log(`TikTok search hashtag Indonesia: #${namaChallenge(challenge)} (${id})`);
        videosIndonesia = unikDanBatasi([
          ...videosIndonesia,
          ...urutIndonesia(await ambilVideo(id, 2))
        ]);
      } catch (e) {
        console.log(`TikTok search hashtag "${keywords}" gagal:`, e.message);
      }
    }

    if (videosIndonesia.length >= 10) return urutIndonesia(videosIndonesia);
  }

  // 2) Hashtag sesuai kata kunci, diurutkan video Indonesia di depan.
  const daftar = await cariChallenge(bersih);
  const cocok =
    daftar.find((c) => namaChallenge(c) === gabung) || daftar[0];
  const challengeId = cocok?.id || cocok?.challenge_id;
  if (!challengeId) return urutIndonesia(videosIndonesia);

  const videosGlobal = urutIndonesia(await ambilVideo(challengeId, 3));
  return unikDanBatasi([...urutIndonesia(videosIndonesia), ...videosGlobal]);
}

async function cariTikwmPost(query) {
  const body = new URLSearchParams({
    keywords: /indo|indonesia/i.test(query) ? query : `${query} indonesia`,
    count: String(BATAS_HASIL),
    cursor: "0",
    web: "1",
    hd: "1"
  });

  const { data } = await axios.post("https://www.tikwm.com/api/feed/search", body, {
    headers: {
      ...HEADER,
      "Content-Type": "application/x-www-form-urlencoded",
      Referer: "https://www.tikwm.com/"
    },
    timeout: TIMEOUT_MS
  });

  const videos = data?.data?.videos || data?.videos || [];
  return unikDanBatasi(videos.map(normalisasiVideo));
}

async function cariTikwmGet(query) {
  const { data } = await axios.get("https://www.tikwm.com/api/feed/search", {
    params: {
      keywords: /indo|indonesia/i.test(query) ? query : `${query} indonesia`,
      count: BATAS_HASIL,
      cursor: 0,
      web: 1,
      hd: 1
    },
    headers: {
      ...HEADER,
      Referer: "https://www.tikwm.com/"
    },
    timeout: TIMEOUT_MS
  });

  const videos = data?.data?.videos || data?.videos || [];
  return unikDanBatasi(videos.map(normalisasiVideo));
}

async function cariBrave(query) {
  const queries = [
    `site:tiktok.com/@ ${query} indonesia video`,
    `site:tiktok.com/@ ${query} video`,
    `${query} tiktok indonesia`
  ];
  let videos = [];

  for (const q of queries) {
    for (const offset of [0, 1]) {
      try {
        const { data } = await axios.get("https://search.brave.com/search", {
          params: offset ? { q, source: "web", offset } : { q, source: "web" },
          headers: HEADER,
          timeout: TIMEOUT_MS,
          responseType: "text"
        });
        videos = unikDanBatasi([...videos, ...parseLinkTikTok(data)]);
      } catch (e) {
        console.log(`TikTok search Brave gagal (${q}, offset ${offset}):`, e.message);
      }
      if (videos.length >= BATAS_HASIL) return videos;
    }
    if (videos.length >= BATAS_HASIL) break;
  }

  return videos;
}

async function cariBing(query) {
  const { data } = await axios.get("https://www.bing.com/search", {
    params: {
      format: "rss",
      q: `site:tiktok.com inurl:video ${query}`,
      count: BATAS_HASIL
    },
    headers: HEADER,
    timeout: TIMEOUT_MS,
    responseType: "text"
  });

  return parseLinkTikTok(data);
}

async function cariDuckDuckGo(query) {
  const { data } = await axios.get("https://html.duckduckgo.com/html/", {
    params: {
      q: `site:tiktok.com/@ ${query} video`
    },
    headers: HEADER,
    timeout: TIMEOUT_MS,
    responseType: "text"
  });

  return parseLinkTikTok(data);
}

const SUMBER = [
  ["tikwm-hashtag", cariTikwmHashtag],
  ["tikwm-post", cariTikwmPost],
  ["tikwm-get", cariTikwmGet],
  ["brave", cariBrave],
  ["bing", cariBing],
  ["duckduckgo", cariDuckDuckGo]
];

async function cariTikTok(query) {
  const kunci = query.toLowerCase();
  const tersimpan = cache.get(kunci);
  if (tersimpan && Date.now() - tersimpan.waktu < CACHE_MS) {
    return tersimpan.videos;
  }

  if (permintaanBerjalan.has(kunci)) {
    return permintaanBerjalan.get(kunci);
  }

  const permintaan = (async () => {
    let videos = [];
    const diagnostik = [];

    for (const [nama, cari] of SUMBER) {
      try {
        const hasil = await cari(query);
        diagnostik.push(`${nama}:${hasil.length}`);
        videos = unikDanBatasi([...videos, ...hasil]);
      } catch (e) {
        diagnostik.push(`${nama}:${statusError(e)}`);
        console.log(`TikTok search sumber ${nama} gagal:`, e.message);
      }

      // Hasil dari sumber pertama yang bagus sudah cukup; sumber lain
      // hanya dipakai untuk melengkapi kalau hasilnya masih sedikit.
      if (videos.length >= 10) break;
    }

    console.log(`TikTok search "${query}": ${diagnostik.join(", ")} -> ${videos.length} video`);

    if (videos.length) {
      cache.set(kunci, { waktu: Date.now(), videos });
      return videos;
    }

    const error = new Error(`Semua sumber kosong (${diagnostik.join(", ")})`);
    error.diagnostik = diagnostik;
    throw error;
  })();

  permintaanBerjalan.set(kunci, permintaan);
  try {
    return await permintaan;
  } finally {
    permintaanBerjalan.delete(kunci);
  }
}

function susunPesan(query, videos) {
  const baris = [
    `*Hasil TikTok: ${bersihkanTeks(query, 60)}*`,
    `Ditemukan ${videos.length} video:`,
    ""
  ];

  videos.forEach((video, index) => {
    const statistik = [
      video.views ? `${video.views} views` : null,
      video.likes ? `${video.likes} likes` : null
    ].filter(Boolean);

    baris.push(`${index + 1}. @${video.username} — ${video.judul}`);
    if (statistik.length) baris.push(`   ${statistik.join(" • ")}`);
    baris.push(`   ${video.url}`);
  });

  return baris.join("\n");
}

module.exports = {
  cmd: ["ttsearch", "tiktoksearch"],
  desc: "cari maksimal 20 video TikTok",
  owner: false,
  group: false,
  run: async ({ text, balas, config }) => {
    const query = String(text || "").trim();
    if (!query) {
      return balas(`Contoh: ${config.prefix}ttsearch anime`);
    }

    try {
      const videos = await cariTikTok(query);
      return balas(susunPesan(query, videos));
    } catch (e) {
      console.log("TikTok search gagal:", e.message);
      const detail = e?.diagnostik?.length ? `\nSumber: ${e.diagnostik.join(", ")}` : "";
      return balas(
        `Tidak ada video TikTok yang ditemukan untuk "${query}". ` +
          `Sumber pencariannya lagi memblokir server bot, coba lagi sebentar lagi.${detail}`
      );
    }
  },
  _internal: {
    normalisasiVideo,
    skorIndonesia,
    urutIndonesia,
    parseLinkTikTok,
    susunPesan,
    unikDanBatasi
  }
};
