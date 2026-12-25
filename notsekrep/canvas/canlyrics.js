import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import axios from "axios";
import ffmpegStatic from "ffmpeg-static";
import { randomUUID } from "crypto";
import { spawn, execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import { existsSync } from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { downloadContentFromMessage } from "@404oval/baileys";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const MAKS = 50 * 1024 * 1024;
const ENDPOINT = "https://spotidown.org/wp-json/test-spotify-downloader/v1/download";
const UA_124 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const UA_131 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function isValidSpotifyUrl(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.hostname.endsWith("spotify.com") || parsed.hostname === "open.spotify.com";
  } catch {
    return false;
  }
}

function extractUrlCandidate(raw, responseData) {
  if (typeof raw === "string" && raw.trim()) {
    const str = raw.trim();
    if (/^https?:\/\//i.test(str) || str.startsWith("/") || str.startsWith("data:")) return str;
  }
  if (raw && typeof raw === "object" && !Buffer.isBuffer(raw)) {
    const keys = ["url", "download_url", "downloadUrl", "stream_url", "streamUrl", "link", "file", "src"];
    for (const k of keys) {
      if (typeof raw[k] === "string" && raw[k].trim()) return raw[k].trim();
    }
    if (raw.data && typeof raw.data === "object") return extractUrlCandidate(raw.data, responseData);
  }
  if (responseData && typeof responseData === "object" && !Buffer.isBuffer(responseData)) {
    const keys = ["url", "download_url", "downloadUrl", "stream_url", "streamUrl", "link", "file"];
    for (const k of keys) {
      if (typeof responseData[k] === "string" && responseData[k].trim()) return responseData[k].trim();
    }
  }
  return null;
}

async function dlScrape(input) {
  const spotifyUrl = typeof input === "string" ? input.trim() : "";
  if (!isValidSpotifyUrl(spotifyUrl)) {
    return { ok: false, error: "Input harus berupa URL Spotify yang valid.", status: 400, responseData: null };
  }

  try {
    const response = await axios.post(
      ENDPOINT,
      { spotify_url: spotifyUrl },
      {
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, application/octet-stream, */*",
          Origin: "https://spotidown.org",
          Referer: "https://spotidown.org/",
          "User-Agent": UA_124
        },
        responseType: "arraybuffer",
        timeout: 30000,
        validateStatus: () => true
      }
    );

    const status = response.status;
    const contentType = String(response.headers["content-type"] || "");
    const contentDisposition = String(response.headers["content-disposition"] || "");
    const rawBuffer = Buffer.isBuffer(response.data) ? response.data : Buffer.from(response.data || "");
    const textBody = rawBuffer.toString("utf8");

    let parsedJson = null;
    try {
      parsedJson = JSON.parse(textBody);
    } catch {
      parsedJson = null;
    }

    if (status < 200 || status >= 300) {
      return {
        ok: false,
        error: `Request gagal dengan status HTTP ${status}.`,
        status,
        responseData: parsedJson !== null ? parsedJson : textBody.slice(0, 2000)
      };
    }

    const isBinaryAudioOrStream =
      contentType.includes("audio/") ||
      contentType.includes("application/octet-stream") ||
      contentDisposition.toLowerCase().includes("attachment");

    let downloadUrl = null;
    if (parsedJson !== null) {
      downloadUrl = extractUrlCandidate(parsedJson, parsedJson);
    } else if (isBinaryAudioOrStream) {
      const mime = contentType.split(";")[0].trim() || "application/octet-stream";
      downloadUrl = `data:${mime};base64,${rawBuffer.toString("base64")}`;
    } else {
      downloadUrl = extractUrlCandidate(textBody, null);
    }

    return {
      ok: true,
      status,
      result: { spotify_url: spotifyUrl, downloadUrl, contentType, contentDisposition: contentDisposition || null }
    };
  } catch (err) {
    const res = err && err.response ? err.response : null;
    return {
      ok: false,
      error: err && err.message ? err.message : "Terjadi kesalahan saat menghubungi endpoint downloader.",
      status: res ? res.status : 0,
      responseData: res ? res.data : null
    };
  }
}

function parseJsonSafe(raw) {
  if (!raw) return null;
  if (typeof raw === "object") return raw;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function decodeHtmlEntities(str) {
  if (typeof str !== "string") return "";
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function extractSetCookies(setCookieHeader) {
  if (!setCookieHeader) return "";
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  return list
    .map((entry) => String(entry || "").split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

function mergeCookies(existing, incoming) {
  const map = new Map();
  for (const src of [existing, incoming]) {
    if (!src || typeof src !== "string") continue;
    for (const part of src.split(";")) {
      const idx = part.indexOf("=");
      if (idx > 0) {
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) map.set(k, v);
      }
    }
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

function tokenFromParsed(parsed) {
  if (!parsed || typeof parsed !== "object") return null;
  if (typeof parsed.accessToken === "string" && parsed.accessToken) return parsed.accessToken;
  if (parsed.session && typeof parsed.session.accessToken === "string" && parsed.session.accessToken) {
    return parsed.session.accessToken;
  }
  return null;
}

function extractTokenFromHtml(html) {
  if (typeof html !== "string" || !html) return null;

  const nextDataMatch = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (nextDataMatch && nextDataMatch[1]) {
    const nextData = parseJsonSafe(decodeHtmlEntities(nextDataMatch[1]));
    const sessionToken = nextData?.props?.pageProps?.state?.settings?.session?.accessToken;
    if (typeof sessionToken === "string" && sessionToken) return sessionToken;
  }

  const singles = [
    /<script[^>]*id="session"[^>]*>([\s\S]*?)<\/script>/i,
    /<script[^>]*id="config"[^>]*>([\s\S]*?)<\/script>/i,
    /<script[^>]*id="initial-state"[^>]*>([\s\S]*?)<\/script>/i
  ];
  for (const re of singles) {
    const match = html.match(re);
    if (match && match[1]) {
      const tok = tokenFromParsed(parseJsonSafe(decodeHtmlEntities(match[1])));
      if (tok) return tok;
    }
  }

  const jsonScripts = /<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = jsonScripts.exec(html)) !== null) {
    const tok = tokenFromParsed(parseJsonSafe(decodeHtmlEntities(m[1])));
    if (tok) return tok;
  }

  const inlineMatch = html.match(/"accessToken"\s*:\s*"([A-Za-z0-9._-]{20,})"/);
  return inlineMatch && inlineMatch[1] ? inlineMatch[1] : null;
}

function extractClientIdFromHtml(html) {
  if (typeof html !== "string" || !html) return null;
  const nextDataMatch = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (nextDataMatch && nextDataMatch[1]) {
    const nextData = parseJsonSafe(decodeHtmlEntities(nextDataMatch[1]));
    const cid =
      nextData?.props?.pageProps?.state?.settings?.clientId ||
      nextData?.props?.pageProps?.state?.config?.clientId;
    if (typeof cid === "string" && cid) return cid;
  }
  const m = html.match(/"clientId"\s*:\s*"([a-f0-9]{32})"/i) || html.match(/client_id=([a-f0-9]{32})/i);
  return m && m[1] ? m[1] : null;
}

function pickCover(sources) {
  if (!Array.isArray(sources)) return null;
  const valid = sources.filter((s) => s && typeof s.url === "string" && s.url);
  if (!valid.length) return null;
  const sorted = [...valid].sort((a, b) => (Number(b.width || b.height) || 0) - (Number(a.width || a.height) || 0));
  return sorted[0].url;
}

function normalizeSearchItem(node) {
  if (!node || typeof node !== "object") return null;
  const data = node.data && typeof node.data === "object" ? node.data : node;
  const uri = typeof data.uri === "string" ? data.uri : typeof node.uri === "string" ? node.uri : "";
  const name = typeof data.name === "string" ? data.name : typeof node.name === "string" ? node.name : "";
  if (!uri || !name || !uri.startsWith("spotify:")) return null;

  const rawType = data.__typename || node.__typename || "";
  const type =
    rawType ||
    (uri.includes(":track:")
      ? "Track"
      : uri.includes(":album:")
        ? "Album"
        : uri.includes(":artist:")
          ? "Artist"
          : uri.includes(":playlist:")
            ? "Playlist"
            : uri.includes(":episode:")
              ? "Episode"
              : uri.includes(":show:")
                ? "Show"
                : "Item");

  let artists = [];
  if (Array.isArray(data.artists?.items)) {
    artists = data.artists.items.map((a) => a?.profile?.name || a?.name).filter(Boolean);
  } else if (Array.isArray(data.artists)) {
    artists = data.artists.map((a) => a?.name).filter(Boolean);
  } else if (data.ownerV2?.data?.name) {
    artists = [data.ownerV2.data.name];
  } else if (data.publisher?.name) {
    artists = [data.publisher.name];
  }

  let cover = null;
  if (Array.isArray(data.albumOfTrack?.coverArt?.sources)) {
    cover = pickCover(data.albumOfTrack.coverArt.sources);
  } else if (Array.isArray(data.coverArt?.sources)) {
    cover = pickCover(data.coverArt.sources);
  } else if (Array.isArray(data.visuals?.avatarImage?.sources)) {
    cover = pickCover(data.visuals.avatarImage.sources);
  } else if (Array.isArray(data.images?.items)) {
    cover = pickCover(data.images.items.flatMap((img) => img?.sources || []));
  }

  const parts = uri.split(":");
  const id = parts[parts.length - 1] || "";
  const entitySegment = parts[1] || "track";
  const url = id ? `https://open.spotify.com/${entitySegment}/${id}` : "";

  return { type: String(type).toLowerCase(), id, name, artists, url, uri, cover };
}

function collectSearchItemsFromGraphql(payload, limit = 5) {
  const results = [];
  const seen = new Set();

  function pushItem(candidate) {
    if (results.length >= limit) return;
    const normalized = normalizeSearchItem(candidate);
    if (!normalized || seen.has(normalized.uri)) return;
    seen.add(normalized.uri);
    results.push(normalized);
  }

  const searchV2 = payload?.data?.searchV2;
  if (searchV2 && typeof searchV2 === "object") {
    if (Array.isArray(searchV2.topResultsV2?.itemsV2)) {
      for (const entry of searchV2.topResultsV2.itemsV2) pushItem(entry?.item || entry);
    }
    for (const bucket of ["tracksV2", "artists", "albumsV2", "playlists", "episodes", "podcasts"]) {
      const list = searchV2[bucket]?.items;
      if (Array.isArray(list)) for (const entry of list) pushItem(entry?.item || entry);
    }
  }

  function walk(node, depth = 0) {
    if (!node || typeof node !== "object" || depth > 9 || results.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (results.length >= limit) break;
        walk(item, depth + 1);
      }
      return;
    }
    pushItem(node);
    for (const key of Object.keys(node)) {
      if (results.length >= limit) break;
      walk(node[key], depth + 1);
    }
  }

  if (results.length < limit) walk(payload, 0);
  return results.slice(0, limit);
}

async function getAnonymousSession(userAgent) {
  let cookieString = "";
  let accessToken = null;
  let clientId = null;

  try {
    await axios.get("https://open.spotifycdn.com/api/server-time", {
      headers: { "User-Agent": userAgent, Accept: "application/json,text/plain,*/*" },
      timeout: 6000,
      validateStatus: () => true
    });
  } catch {}

  const pageCandidates = [
    "https://open.spotify.com/embed/track/7qiZfU4dY1lWllzX7mPBI3",
    "https://open.spotify.com/"
  ];

  for (const pageUrl of pageCandidates) {
    try {
      const pageRes = await axios.get(pageUrl, {
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9"
        },
        timeout: 10000,
        validateStatus: () => true
      });
      cookieString = mergeCookies(cookieString, extractSetCookies(pageRes.headers?.["set-cookie"]));
      const html = typeof pageRes.data === "string" ? pageRes.data : "";
      if (!clientId) clientId = extractClientIdFromHtml(html);
      if (!accessToken) accessToken = extractTokenFromHtml(html);
      if (accessToken) break;
    } catch {}
  }

  if (!accessToken) {
    const tokenEndpoints = [
      "https://open.spotify.com/api/token?reason=init&productType=web-player",
      "https://open.spotify.com/get_access_token?reason=transport&productType=web-player",
      "https://open.spotifycdn.com/api/token"
    ];
    for (const endpoint of tokenEndpoints) {
      try {
        const res = await axios.get(endpoint, {
          headers: {
            "User-Agent": userAgent,
            Accept: "application/json, text/plain, */*",
            Referer: "https://open.spotify.com/",
            Origin: "https://open.spotify.com",
            ...(cookieString ? { Cookie: cookieString } : {})
          },
          timeout: 8000,
          validateStatus: () => true
        });
        cookieString = mergeCookies(cookieString, extractSetCookies(res.headers?.["set-cookie"]));
        const body = parseJsonSafe(res.data);
        if (body && typeof body === "object") {
          if (!accessToken && typeof body.accessToken === "string" && body.accessToken) accessToken = body.accessToken;
          if (!clientId && typeof body.clientId === "string" && body.clientId) clientId = body.clientId;
          if (accessToken) break;
        }
      } catch {}
    }
  }

  let clientToken = null;
  if (clientId) {
    try {
      const ctRes = await axios.post(
        "https://clienttoken.spotify.com/v1/clienttoken",
        {
          client_data: {
            client_version: "1.2.50.0",
            client_id: clientId,
            js_sdk_data: {
              device_brand: "unknown",
              device_model: "unknown",
              os: "windows",
              os_version: "NT 10.0",
              device_id: "00000000-0000-4000-8000-000000000000",
              device_type: "computer"
            }
          }
        },
        {
          headers: {
            "User-Agent": userAgent,
            Accept: "application/json",
            "Content-Type": "application/json",
            Origin: "https://open.spotify.com",
            Referer: "https://open.spotify.com/"
          },
          timeout: 8000,
          validateStatus: () => true
        }
      );
      const ctBody = parseJsonSafe(ctRes.data);
      if (ctBody?.granted_token?.token) clientToken = ctBody.granted_token.token;
    } catch {}
  }

  return { accessToken, clientToken, cookieString };
}

async function searchScrape(input) {
  const query = typeof input === "string" ? input.trim() : String(input || "").trim();
  const pathfinderEndpoint = "https://api-partner.spotify.com/pathfinder/v1/query";
  const limit = 5;

  if (!query) return { ok: false, status: 400, input, error: "Query pencarian tidak boleh kosong." };

  try {
    const session = await getAnonymousSession(UA_131);
    let lastStatus = 401;
    let items = [];

    if (session.accessToken) {
      const graphqlHeaders = {
        "User-Agent": UA_131,
        Accept: "application/json",
        "Content-Type": "application/json;charset=UTF-8",
        Authorization: `Bearer ${session.accessToken}`,
        "app-platform": "WebPlayer",
        "spotify-app-version": "1.2.50.0",
        Origin: "https://open.spotify.com",
        Referer: "https://open.spotify.com/",
        ...(session.clientToken ? { "client-token": session.clientToken } : {}),
        ...(session.cookieString ? { Cookie: session.cookieString } : {})
      };

      const variables = {
        searchTerm: query,
        offset: 0,
        limit,
        numberOfTopResults: limit,
        includeAudiobooks: false,
        includeArtistHasConcertsField: false,
        includePreReleases: false,
        includeLocalConcertsField: false
      };
      const extensions = {
        persistedQuery: {
          version: 1,
          sha256Hash: "fcad5a3e0d5af727fb76966f06971c19cfa2275e6ff7671196753e008611873c"
        }
      };

      let apiRes = await axios.post(
        pathfinderEndpoint,
        { operationName: "searchDesktop", variables, extensions },
        { headers: graphqlHeaders, timeout: 12000, validateStatus: () => true }
      );

      if (apiRes.status < 200 || apiRes.status >= 300 || !parseJsonSafe(apiRes.data)?.data) {
        const getUrl = `${pathfinderEndpoint}?operationName=searchDesktop&variables=${encodeURIComponent(
          JSON.stringify(variables)
        )}&extensions=${encodeURIComponent(JSON.stringify(extensions))}`;
        apiRes = await axios.get(getUrl, { headers: graphqlHeaders, timeout: 12000, validateStatus: () => true });
      }

      lastStatus = apiRes.status || lastStatus;
      const lastPayload = parseJsonSafe(apiRes.data) || null;
      if (lastPayload && typeof lastPayload === "object") {
        items = collectSearchItemsFromGraphql(lastPayload, limit);
      }

      if (items.length === 0) {
        const webApiUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(
          query
        )}&type=track,artist,album,playlist&limit=${limit}`;
        const fallbackRes = await axios.get(webApiUrl, {
          headers: {
            "User-Agent": UA_131,
            Accept: "application/json",
            Authorization: `Bearer ${session.accessToken}`,
            Origin: "https://open.spotify.com",
            Referer: "https://open.spotify.com/"
          },
          timeout: 12000,
          validateStatus: () => true
        });

        lastStatus = fallbackRes.status || lastStatus;
        const fbData = parseJsonSafe(fallbackRes.data);

        if (fbData && typeof fbData === "object") {
          const collected = [];
          const seen = new Set();
          for (const group of ["tracks", "artists", "albums", "playlists"]) {
            const list = fbData[group]?.items;
            if (!Array.isArray(list)) continue;
            for (const entry of list) {
              if (!entry || !entry.uri || !entry.name || seen.has(entry.uri)) continue;
              seen.add(entry.uri);

              const parts = String(entry.uri).split(":");
              const id = entry.id || parts[parts.length - 1] || "";
              const entitySegment = parts[1] || "track";
              const url = id ? `https://open.spotify.com/${entitySegment}/${id}` : "";
              const artists = Array.isArray(entry.artists)
                ? entry.artists.map((a) => a?.name).filter(Boolean)
                : entry.owner?.display_name
                  ? [entry.owner.display_name]
                  : [];
              const cover = Array.isArray(entry.album?.images)
                ? pickCover(entry.album.images)
                : Array.isArray(entry.images)
                  ? pickCover(entry.images)
                  : null;

              collected.push({
                type: String(entry.type || "item").toLowerCase(),
                id,
                name: entry.name,
                artists,
                url,
                uri: entry.uri,
                cover
              });
              if (collected.length >= limit) break;
            }
            if (collected.length >= limit) break;
          }
          items = collected.slice(0, limit);
        }
      }
    }

    if (items.length === 0) {
      return {
        ok: false,
        status: session.accessToken ? lastStatus || 404 : 401,
        query,
        error: session.accessToken
          ? "Hasil pencarian kosong atau endpoint Pathfinder membutuhkan pembaruan token/hash."
          : "Gagal mendapatkan accessToken sesi Web Player Spotify untuk melakukan pencarian."
      };
    }

    return { ok: true, status: lastStatus || 200, query, count: items.length, items: items.slice(0, limit) };
  } catch (err) {
    return {
      ok: false,
      status: err?.response?.status || 500,
      query,
      error: err?.message || "Terjadi kesalahan saat melakukan pencarian Spotify."
    };
  }
}

function extractSpotifyTrackId(input) {
  const str = String(input || "").trim();
  if (!str) return null;
  const urlMatch = str.match(/open\.spotify\.com(?:\/[a-z-]+)?\/track\/([A-Za-z0-9]{10,40})/i);
  if (urlMatch) return urlMatch[1];
  const uriMatch = str.match(/spotify:track:([A-Za-z0-9]{10,40})/i);
  if (uriMatch) return uriMatch[1];
  return null;
}

function normalizeSpotifyTrackUrl(input) {
  const id = extractSpotifyTrackId(input);
  return id ? `https://open.spotify.com/track/${id}` : null;
}

function formatDurationMs(ms) {
  const totalSec = Math.floor(Number(ms || 0) / 1000);
  if (!Number.isFinite(totalSec) || totalSec <= 0) return "-";
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

async function fetchSpotifyTrackMeta(input) {
  const trackId = extractSpotifyTrackId(input);
  if (!trackId) throw new Error("Link track Spotify tidak valid.");

  const trackUrl = `https://open.spotify.com/track/${trackId}`;
  const embedUrl = `https://open.spotify.com/embed/track/${trackId}`;

  try {
    const res = await axios.get(embedUrl, {
      headers: { "User-Agent": UA_124, Accept: "text/html,application/xhtml+xml", Referer: "https://open.spotify.com/" },
      timeout: 15000
    });
    const html = String(res.data || "");
    const nextMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (nextMatch) {
      const parsed = JSON.parse(nextMatch[1]);
      const entity = parsed?.props?.pageProps?.state?.data?.entity;
      if (entity) {
        const artists = Array.isArray(entity.artists) ? entity.artists.map((a) => a?.name).filter(Boolean) : [];
        const title = String(entity.name || entity.title || "").trim();
        const cover = entity.visualIdentity?.image?.[0]?.url || null;
        if (title) {
          return {
            id: trackId,
            url: trackUrl,
            title,
            artists,
            artistsText: artists.join(", ") || "-",
            durationText: formatDurationMs(entity.duration),
            cover
          };
        }
      }
    }
  } catch {}

  try {
    const oe = await axios.get(`https://open.spotify.com/oembed?url=${encodeURIComponent(trackUrl)}`, {
      headers: { "User-Agent": UA_124, Referer: "https://open.spotify.com/" },
      timeout: 12000
    });
    const data = oe.data || {};
    if (data.title) {
      return {
        id: trackId,
        url: trackUrl,
        title: String(data.title).trim(),
        artists: [],
        artistsText: "-",
        durationText: "-",
        cover: data.thumbnail_url || null
      };
    }
  } catch {}

  return {
    id: trackId,
    url: trackUrl,
    title: `Spotify Track (${trackId})`,
    artists: [],
    artistsText: "-",
    durationText: "-",
    cover: null
  };
}

async function unduhAudio(dlUrl, label) {
  const r = await axios.get(dlUrl, {
    responseType: "arraybuffer",
    timeout: 60000,
    maxContentLength: MAKS,
    headers: { "User-Agent": UA_124 }
  });
  const buf = Buffer.from(r.data);
  const tipe = String(r.headers["content-type"] || "").split(";")[0];
  if (/json|html|text\//.test(tipe) || buf.length < 10000) throw new Error(`Respons ${label} bukan file audio valid.`);
  if (buf.length > MAKS) throw new Error("File audio terlalu besar.");
  return buf;
}

async function fetchAudioFromDavidCyril(spotifyUrl) {
  const apiUrl = `https://apis.davidcyriltech.my.id/spotifydl?url=${encodeURIComponent(spotifyUrl)}`;
  const res = await axios.get(apiUrl, {
    timeout: 20000,
    headers: { "User-Agent": UA_124, Accept: "application/json" }
  });
  const data = res.data;
  const dlUrl = data?.DownloadLink || data?.downloadLink || data?.download_url || data?.url;
  if (!data?.success || !dlUrl || !/^https?:\/\//i.test(String(dlUrl))) {
    throw new Error(data?.message || "Endpoint utama tidak mengembalikan link download.");
  }
  return unduhAudio(dlUrl, "utama");
}

async function fetchAudioFromApioval(query, apiKey) {
  const key = String(apiKey || process.env.APIOVAL_KEY || "").trim();
  const apiUrl =
    `https://apioval.vercel.app/api/play?q=${encodeURIComponent(query)}` +
    (key ? `&apikey=${encodeURIComponent(key)}` : "");

  const res = await axios.get(apiUrl, { timeout: 25000 });
  const data = res.data;
  if (!data || data.ok === false) {
    throw new Error(data?.message || data?.error || "Fallback audio gagal mengambil lagu.");
  }
  const audioUrl = data.audio || data.url || data.download || data.downloadUrl;
  if (!audioUrl || !/^https?:\/\//i.test(String(audioUrl))) throw new Error("Link audio fallback tidak ditemukan.");
  return unduhAudio(audioUrl, "fallback");
}

async function ambilAudio(url, metaHint = null, options = {}) {
  const canonicalUrl = normalizeSpotifyTrackUrl(url) || String(url || "").trim();
  const errors = [];

  try {
    return await fetchAudioFromDavidCyril(canonicalUrl);
  } catch (e) {
    errors.push(`primary: ${e?.message || "gagal"}`);
  }

  try {
    const hasil = await dlScrape(canonicalUrl);
    if (hasil.ok && hasil.result?.downloadUrl) {
      let tipe = String(hasil.result.contentType || "").split(";")[0];
      let link = hasil.result.downloadUrl;
      let buf;
      if (link.startsWith("data:")) {
        buf = Buffer.from(link.slice(link.indexOf(",") + 1), "base64");
      } else {
        link = new URL(link, ENDPOINT).href;
        const r = await axios.get(link, { responseType: "arraybuffer", timeout: 60000, maxContentLength: MAKS });
        buf = Buffer.from(r.data);
        tipe = String(r.headers["content-type"] || "").split(";")[0];
      }
      if (!/json|html|text\//.test(tipe) && buf.length >= 10000 && buf.length <= MAKS) return buf;
    }
    errors.push(`spotidown: ${hasil?.error || "bukan audio valid"}`);
  } catch (e) {
    errors.push(`spotidown: ${e?.message || "gagal"}`);
  }

  try {
    const meta = metaHint || (await fetchSpotifyTrackMeta(canonicalUrl));
    const queryParts = [meta?.artistsText && meta.artistsText !== "-" ? meta.artistsText : "", meta?.title || ""].filter(Boolean);
    const query = queryParts.join(" - ").trim();
    if (!query || query.startsWith("Spotify Track (")) throw new Error("Gagal mengambil metadata track Spotify.");
    return await fetchAudioFromApioval(query, options.apiKey);
  } catch (e) {
    errors.push(`fallback: ${e?.message || "gagal"}`);
  }

  throw new Error(`Semua sumber download Spotify gagal (${errors.join(" | ")})`);
}

const WIDTH = 540;
const HEIGHT = 960;
const FPS = 20;
const MAX_DURATION_SEC = 60;
const DEFAULT_AUTO_CLIP_SEC = 30;

const UI_W = 1120;
const UI_H = 700;

function setupFonts(fontsDir) {
  let uiFont = '"Arimo", "DejaVu Sans", sans-serif';
  try {
    const dir = fontsDir || process.env.CANLYRICS_FONTS || path.join(__dirname, "fonts");
    const arimo = path.join(dir, "Arimo-Regular.woff2");
    const notoJp = path.join(dir, "NotoSansJP-Bold.woff2");
    const loaded = [];
    if (existsSync(arimo) && GlobalFonts.registerFromPath(arimo, "CanArimo")) loaded.push('"CanArimo"');
    if (existsSync(notoJp) && GlobalFonts.registerFromPath(notoJp, "CanNotoJP")) loaded.push('"CanNotoJP"');
    if (loaded.length) uiFont = `${loaded.join(", ")}, "DejaVu Sans", sans-serif`;
  } catch {}
  return uiFont;
}

function getFfmpegBin() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  if (existsSync("/usr/bin/ffmpeg")) return "/usr/bin/ffmpeg";
  return ffmpegStatic || "ffmpeg";
}

const CLOCK_CORE = "(?:\\d{1,2}:)?\\d{1,2}:\\d{2}(?:[.,:]\\d{1,3})?";

function parseClockString(raw) {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,:](\d{1,3}))?$/.exec(String(raw || "").trim());
  if (!m) return null;
  const hrs = m[1] !== undefined ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (sec >= 60 || (m[1] !== undefined && min >= 60)) return null;
  const frac = m[4] ? Number(m[4]) / Math.pow(10, m[4].length) : 0;
  return hrs * 3600 + min * 60 + sec + frac;
}

function parseFlexibleTime(raw) {
  const s = String(raw || "").trim();
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  return parseClockString(s);
}

function cleanLyricText(raw) {
  return String(raw || "")
    .replace(/<\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,:]\d{1,3})?\s*>/g, " ")
    .replace(/\[\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,:]\d{1,3})?\s*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseLrcTimestamp(line) {
  const normalized = String(line || "").trim().replace(/^\d+[.)]\s+(?=[\[(]?\d{1,2}:\d{2})/, "");
  const rangeRe = new RegExp(`^[\\[(]\\s*(${CLOCK_CORE})\\s*(?:[\\])]\\s*(?:[-–~]+|-+>)\\s*[\\[(]\\s*|\\s*(?:[-–~]+|-+>)\\s*)(${CLOCK_CORE})\\s*[\\])]\\s*(?:[:|\\-–>]+\\s*)?(.*)$`);
  const bracketRange = rangeRe.exec(normalized);
  if (bracketRange) {
    const start = parseClockString(bracketRange[1]);
    const end = parseClockString(bracketRange[2]);
    if (start === null || end === null) return null;
    return { time: start, endTime: end > start ? end : null, text: cleanLyricText(bracketRange[3]) };
  }
  const multiBracketRe = new RegExp(`^((?:[\\[(]\\s*${CLOCK_CORE}\\s*[\\])]\\s*)+)(?:[:|\\-–>]+\\s*)?(.*)$`);
  const multiBracket = multiBracketRe.exec(normalized);
  if (multiBracket) {
    const tagRe = new RegExp(`[\\[(]\\s*(${CLOCK_CORE})\\s*[\\])]`, "g");
    const tags = [...multiBracket[1].matchAll(tagRe)];
    const start = parseClockString(tags[0]?.[1]);
    if (start === null) return null;
    let body = multiBracket[2].trim();
    let endTime = null;
    const trailingRe = new RegExp(`^(.*?)[\\[(]\\s*(${CLOCK_CORE})\\s*[\\])]\\s*$`);
    const trailing = trailingRe.exec(body);
    if (trailing) {
      const maybeEnd = parseClockString(trailing[2]);
      if (maybeEnd !== null && maybeEnd > start) endTime = maybeEnd;
      body = trailing[1].trim();
    }
    return { time: start, endTime, text: cleanLyricText(body) };
  }
  const plainMatchRe = new RegExp(`^(${CLOCK_CORE})(?:\\s*[:|\\-–>]+\\s*|\\s+|$)(.*)$`);
  const plainMatch = plainMatchRe.exec(normalized);
  if (plainMatch) {
    const start = parseClockString(plainMatch[1]);
    if (start === null) return null;
    return { time: start, endTime: null, text: cleanLyricText(plainMatch[2]) };
  }
  return null;
}

function parseLrcLines(rawText) {
  const lines = [];
  const invalidLines = [];
  for (const rawLine of String(rawText || "").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/^\[(ti|ar|al|by|offset|length|re|ve):/i.test(trimmed)) continue;
    if (/^\d+$/.test(trimmed)) continue;
    const parsed = parseLrcTimestamp(trimmed);
    if (parsed) {
      if (parsed.text) lines.push(parsed);
    } else {
      invalidLines.push(trimmed);
    }
  }
  lines.sort((a, b) => a.time - b.time);
  return { lines, invalidLines };
}

async function fetchSyncedLyricsFromLrclib(title, artist) {
  const cleanTitle = String(title || "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
  const cleanArtist = String(artist || "").split(",")[0].trim();

  if (cleanTitle && cleanArtist && cleanArtist !== "-") {
    try {
      const res = await axios.get("https://lrclib.net/api/get", {
        params: { artist_name: cleanArtist, track_name: cleanTitle },
        headers: { "User-Agent": "CanLyrics/1.0" },
        timeout: 12000
      });
      if (res.data?.syncedLyrics) return res.data.syncedLyrics;
    } catch {}
  }

  try {
    const q = [cleanArtist !== "-" ? cleanArtist : "", cleanTitle].filter(Boolean).join(" ").trim();
    if (!q) return null;
    const res = await axios.get("https://lrclib.net/api/search", {
      params: { q },
      headers: { "User-Agent": "CanLyrics/1.0" },
      timeout: 12000
    });
    const list = Array.isArray(res.data) ? res.data : [];
    const hit = list.find((item) => item?.syncedLyrics);
    return hit?.syncedLyrics || null;
  } catch {
    return null;
  }
}

async function cutAudioWithFfmpeg(inputPath, outputPath, startSec, durSec) {
  const args = ["-y"];
  if (startSec > 0) args.push("-ss", startSec.toFixed(3));
  args.push("-i", inputPath, "-vn");
  if (durSec && durSec > 0) args.push("-t", durSec.toFixed(3));
  args.push("-codec:a", "libmp3lame", "-b:a", "192k", outputPath);
  await execFileAsync(getFfmpegBin(), args, { timeout: 120000 });
  const st = await fs.stat(outputPath).catch(() => null);
  if (!st || st.size < 2000) throw new Error("Hasil potongan audio kosong. Cek parameter --mulai.");
}

async function probeDurationSec(filePath) {
  let stderr = "";
  try {
    const r = await execFileAsync(getFfmpegBin(), ["-hide_banner", "-i", filePath], {
      timeout: 20000,
      maxBuffer: 10 * 1024 * 1024
    });
    stderr = String(r?.stderr || "");
  } catch (e) {
    stderr = String(e?.stderr || "");
  }
  const m = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr);
  if (!m) return null;
  const dur = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return dur > 0 ? dur : null;
}

function extractDominantColor(img) {
  if (!img) return { r: 72, g: 112, b: 196 };
  try {
    const c = createCanvas(16, 16);
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0, 16, 16);
    const data = x.getImageData(0, 0, 16, 16).data;
    let r = 0, g = 0, b = 0, count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum > 28 && lum < 230) {
        r += data[i]; g += data[i + 1]; b += data[i + 2]; count++;
      }
    }
    if (!count) return { r: 80, g: 120, b: 200 };
    return { r: Math.round(r / count), g: Math.round(g / count), b: Math.round(b / count) };
  } catch {
    return { r: 80, g: 120, b: 200 };
  }
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function truncateText(ctx, text, maxWidth) {
  let s = String(text || "");
  if (ctx.measureText(s).width <= maxWidth) return s;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

function hueDari({ r, g, b }) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  if (!d) return 220
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}
const warnaRgb = (h, a, l = 58) => `hsla(${Math.round((h + 360) % 360)}, 88%, ${l}%, ${a})`

function acakTetap(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

function buatGrain() {
  const c = createCanvas(256, 256)
  const x = c.getContext("2d")
  const img = x.createImageData(256, 256)
  const acak = acakTetap(7)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(acak() * 255)
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  x.putImageData(img, 0, 0)
  return c
}

function createCanLyricsRenderer({ lines, title, artist, coverImg, trackStartOffset, trackTotalDuration, angle, glow, uiFont }) {
  const frameCanvas = createCanvas(WIDTH, HEIGHT);
  const ctx = frameCanvas.getContext("2d");

  const uiCanvas = createCanvas(UI_W, UI_H);
  const uctx = uiCanvas.getContext("2d");

  const uiBgCanvas = createCanvas(UI_W, UI_H);
  const ubg = uiBgCanvas.getContext("2d");
  const dominant = extractDominantColor(coverImg);

  if (angle === "dekat") {
  } else if (coverImg) {
    ubg.filter = "blur(48px)";
    ubg.drawImage(coverImg, -80, -80, UI_W + 160, UI_H + 160);
    ubg.filter = "none";
    ubg.fillStyle = "rgba(8, 10, 16, 0.56)";
    ubg.fillRect(0, 0, UI_W, UI_H);
  } else {
    const bgGrad = ubg.createLinearGradient(0, 0, UI_W, UI_H);
    bgGrad.addColorStop(0, "#151926");
    bgGrad.addColorStop(1, "#080a10");
    ubg.fillStyle = bgGrad;
    ubg.fillRect(0, 0, UI_W, UI_H);
  }
  const uiVig = ubg.createRadialGradient(UI_W * 0.35, UI_H * 0.5, 100, UI_W * 0.5, UI_H * 0.5, UI_W * 0.78);
  uiVig.addColorStop(0, "rgba(0,0,0,0)");
  uiVig.addColorStop(1, "rgba(0,0,0,0.45)");
  ubg.fillStyle = uiVig;
  if (angle !== "dekat") ubg.fillRect(0, 0, UI_W, UI_H);

  const LYRICS_X = 468;
  const LYRICS_Y = 38;
  const LYRICS_W = 595;
  const LYRICS_H = 624;
  const lyricsCanvas = createCanvas(LYRICS_W, LYRICS_H);
  const lctx = lyricsCanvas.getContext("2d");

  const ACTIVE_FONT_PX = 34;
  const INACTIVE_FONT_PX = 30;
  const LINE_GAP = 42;
  const ITEM_GAP = 30;

  lctx.font = `700 ${ACTIVE_FONT_PX}px ${uiFont}`;
  const layoutItems = [];
  let cursorY = 0;
  for (const item of lines) {
    const wrapped = wrapTextLines(lctx, item.text, LYRICS_W - 24);
    const blockH = wrapped.length * LINE_GAP;
    layoutItems.push({ ...item, wrapped, topY: cursorY, centerY: cursorY + blockH / 2, blockH });
    cursorY += blockH + ITEM_GAP;
  }

  const roomBg = createCanvas(WIDTH, HEIGHT);
  const rctx = roomBg.getContext("2d");
  const hue = hueDari(dominant);
  const rGrad = rctx.createLinearGradient(0, 0, 0, HEIGHT);
  rGrad.addColorStop(0, "#08090c");
  rGrad.addColorStop(0.55, "#14151b");
  rGrad.addColorStop(1, "#0a0a0d");
  rctx.fillStyle = rGrad;
  rctx.fillRect(0, 0, WIDTH, HEIGHT);

  const acak = acakTetap(99);
  for (let i = 0; i < 9000; i++) {
    rctx.fillStyle = acak() > 0.5 ? "rgba(255,255,255,0.018)" : "rgba(0,0,0,0.09)";
    rctx.fillRect(acak() * WIDTH, acak() * HEIGHT, 1.6, 1.6);
  }

  const camVig = createCanvas(WIDTH, HEIGHT);
  const vctx = camVig.getContext("2d");
  const vigGrad = vctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.48, WIDTH * 0.22, WIDTH / 2, HEIGHT * 0.5, HEIGHT * 0.68);
  vigGrad.addColorStop(0, "rgba(0,0,0,0)");
  vigGrad.addColorStop(1, "rgba(0,0,0,0.5)");
  vctx.fillStyle = vigGrad;
  vctx.fillRect(0, 0, WIDTH, HEIGHT);

  const coverX = 74;
  const coverY = 104;
  const coverSize = 324;
  const barY = coverY + coverSize + 104;
  const barH = 6;
  const timeY = barY + 26;
  const ctrlY = timeY + 34;
  const ctrlCx = coverX + coverSize / 2;

  ubg.save();
  ubg.shadowColor = "rgba(0, 0, 0, 0.55)";
  ubg.shadowBlur = 32;
  ubg.shadowOffsetY = 12;
  roundRectPath(ubg, coverX, coverY, coverSize, coverSize, 18);
  ubg.fillStyle = "#161922";
  ubg.fill();
  ubg.restore();

  ubg.save();
  roundRectPath(ubg, coverX, coverY, coverSize, coverSize, 18);
  ubg.clip();
  if (coverImg) {
    ubg.drawImage(coverImg, coverX, coverY, coverSize, coverSize);
  } else {
    const g = ubg.createLinearGradient(coverX, coverY, coverX + coverSize, coverY + coverSize);
    g.addColorStop(0, `rgb(${dominant.r}, ${dominant.g}, ${dominant.b})`);
    g.addColorStop(1, "#12151f");
    ubg.fillStyle = g;
    ubg.fillRect(coverX, coverY, coverSize, coverSize);
    ubg.fillStyle = "rgba(255,255,255,0.85)";
    ubg.font = `700 84px ${uiFont}`;
    ubg.textAlign = "center";
    ubg.textBaseline = "middle";
    ubg.fillText("♪", coverX + coverSize / 2, coverY + coverSize / 2);
    ubg.textAlign = "left";
    ubg.textBaseline = "alphabetic";
  }
  ubg.restore();

  ubg.fillStyle = "#FFFFFF";
  ubg.font = `700 26px ${uiFont}`;
  ubg.fillText(truncateText(ubg, title || "Unknown Track", coverSize), coverX, coverY + coverSize + 44);

  ubg.fillStyle = "rgba(255, 255, 255, 0.62)";
  ubg.font = `500 19px ${uiFont}`;
  ubg.fillText(truncateText(ubg, artist || "Music Player", coverSize), coverX, coverY + coverSize + 74);

  roundRectPath(ubg, coverX, barY, coverSize, barH, 3);
  ubg.fillStyle = "rgba(255, 255, 255, 0.22)";
  ubg.fill();

  ubg.fillStyle = "rgba(255, 255, 255, 0.72)";
  roundRectPath(ubg, ctrlCx - 8, ctrlY - 10, 5, 20, 2); ubg.fill();
  roundRectPath(ubg, ctrlCx + 3, ctrlY - 10, 5, 20, 2); ubg.fill();
  ubg.fillStyle = "rgba(255, 255, 255, 0.42)";
  ubg.beginPath();
  ubg.moveTo(ctrlCx - 48, ctrlY); ubg.lineTo(ctrlCx - 34, ctrlY - 8); ubg.lineTo(ctrlCx - 34, ctrlY + 8);
  ubg.closePath(); ubg.fill();
  ubg.beginPath();
  ubg.moveTo(ctrlCx + 48, ctrlY); ubg.lineTo(ctrlCx + 34, ctrlY - 8); ubg.lineTo(ctrlCx + 34, ctrlY + 8);
  ubg.closePath(); ubg.fill();

  const lyricsMaskCanvas = createCanvas(LYRICS_W, LYRICS_H);
  const lmctx = lyricsMaskCanvas.getContext("2d");
  const topMask = lmctx.createLinearGradient(0, 0, 0, 72);
  topMask.addColorStop(0, "rgba(0,0,0,1)");
  topMask.addColorStop(1, "rgba(0,0,0,0)");
  lmctx.fillStyle = topMask;
  lmctx.fillRect(0, 0, LYRICS_W, 72);
  const botMask = lmctx.createLinearGradient(0, LYRICS_H - 90, 0, LYRICS_H);
  botMask.addColorStop(0, "rgba(0,0,0,0)");
  botMask.addColorStop(1, "rgba(0,0,0,1)");
  lmctx.fillStyle = botMask;
  lmctx.fillRect(0, LYRICS_H - 90, LYRICS_W, 90);

  let scrollY = layoutItems.length ? layoutItems[0].centerY - LYRICS_H * 0.38 : 0;
  let lastActiveIdx = -1;
  let activeChangeTime = 0;

  function findActiveIndex(t) {
    let idx = 0;
    for (let i = 0; i < layoutItems.length; i++) {
      if (t >= layoutItems[i].time) idx = i;
      else break;
    }
    return idx;
  }

  function renderUI(t, dt) {
    uctx.clearRect(0, 0, UI_W, UI_H);
    uctx.drawImage(uiBgCanvas, 0, 0);

    const trackNow = trackStartOffset + t;
    const progress = Math.max(0, Math.min(1, trackNow / Math.max(1, trackTotalDuration)));
    const fillW = Math.max(6, coverSize * progress);
    roundRectPath(uctx, coverX, barY, fillW, barH, 3);
    uctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    uctx.fill();

    uctx.fillStyle = "rgba(255, 255, 255, 0.56)";
    uctx.font = `600 14px ${uiFont}`;
    uctx.fillText(formatClock(trackNow), coverX, timeY);

    const remText = `-${formatClock(Math.max(0, trackTotalDuration - trackNow))}`;
    const remW = uctx.measureText(remText).width;
    uctx.fillText(remText, coverX + coverSize - remW, timeY);

    const activeIdx = findActiveIndex(t);
    if (activeIdx !== lastActiveIdx) {
      lastActiveIdx = activeIdx;
      activeChangeTime = t;
    }

    const activeItem = layoutItems[activeIdx];
    const targetScrollY = activeItem ? activeItem.centerY - LYRICS_H * 0.39 : 0;
    scrollY += (targetScrollY - scrollY) * (1 - Math.exp(-dt * 7.2));

    lctx.clearRect(0, 0, LYRICS_W, LYRICS_H);
    lctx.textBaseline = "top";

    for (let i = 0; i < layoutItems.length; i++) {
      const item = layoutItems[i];
      const yBase = item.topY - scrollY;
      if (yBase + item.blockH < -60 || yBase > LYRICS_H + 60) continue;

      const isAct = i === activeIdx;
      const dist = Math.abs(i - activeIdx);

      lctx.save();
      if (isAct) {
        const pop = 1 + 0.025 * Math.exp(-Math.max(0, t - activeChangeTime) * 6);
        lctx.translate(10, yBase);
        lctx.scale(pop, pop);
        lctx.font = `700 ${ACTIVE_FONT_PX}px ${uiFont}`;
        lctx.fillStyle = "#FFFFFF";
        for (let ln = 0; ln < item.wrapped.length; ln++) {
          lctx.fillText(item.wrapped[ln], 0, ln * LINE_GAP);
        }
      } else {
        const alpha = i < activeIdx
          ? Math.max(0.06, 0.22 - (dist - 1) * 0.06)
          : Math.max(0.08, 0.44 - (dist - 1) * 0.09);
        lctx.font = `700 ${INACTIVE_FONT_PX}px ${uiFont}`;
        lctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
        for (let ln = 0; ln < item.wrapped.length; ln++) {
          lctx.fillText(item.wrapped[ln], 10, yBase + ln * LINE_GAP);
        }
      }
      lctx.restore();
    }

    lctx.save();
    lctx.globalCompositeOperation = "destination-out";
    lctx.drawImage(lyricsMaskCanvas, 0, 0);
    lctx.restore();

    uctx.drawImage(lyricsCanvas, LYRICS_X, LYRICS_Y);
  }

  if (angle === "dekat") {
    const W = 960, H = 640;
    const K = W / 588;
    const P = (x, y) => ({ x: x * K, y: y * K });
    const TL = P(95, -80), TR = P(760, -112), BR = P(760, 427), BL = P(158, 485);
    const hasil = createCanvas(W, H);
    const c = hasil.getContext("2d");
    const hue = hueDari(dominant);

    const poli = (g, titik) => {
      g.beginPath();
      titik.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
    };

    const latar = createCanvas(W, H);
    const l = latar.getContext("2d");
    l.fillStyle = "#3a2119";
    l.fillRect(0, 0, W, H);
    l.filter = "blur(34px)";
    const bola = [
      [15, 15, 75, "#d9b79c"], [75, 30, 30, "#4d3a30"], [30, 140, 85, "#8a4f30"], [0, 215, 55, "#2e1b14"],
      [70, 230, 50, "#97552f"], [35, 350, 85, "#c08a6e"], [10, 390, 60, "#7a4a38"], [95, 300, 40, "#a5603c"]
    ];
    for (const [x, y, r, warna] of bola) {
      l.fillStyle = warna;
      l.beginPath(); l.arc(x * K, y * K, r * K, 0, Math.PI * 2); l.fill();
    }
    l.globalAlpha = 0.16;
    l.fillStyle = warnaRgb(hue, 1, 45);
    l.fillRect(0, 0, W, H);
    l.filter = "none";
    l.globalAlpha = 1;

    const SW = 1600, SH = 1300;
    const layar = createCanvas(SW, SH);
    const y = layar.getContext("2d");
    const dasar = createCanvas(SW, SH);
    const ds = dasar.getContext("2d");
    ds.fillStyle = "#121319";
    ds.fillRect(0, 0, SW, SH);
    if (coverImg) {
      ds.globalAlpha = 0.34;
      ds.filter = "blur(90px)";
      ds.drawImage(coverImg, -150, -150, SW + 300, SH + 300);
      ds.filter = "none";
      ds.globalAlpha = 1;
    }

    const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const N = 48, lebarStrip = SW / N;
    const strip = Array.from({ length: N }, (_, i) => {
      const a = lerp(TL, TR, i / N), b = lerp(TL, TR, (i + 1) / N), d = lerp(BL, BR, i / N);
      return [(b.x - a.x) / lebarStrip, (b.y - a.y) / lebarStrip, (d.x - a.x) / SH, (d.y - a.y) / SH, a.x, a.y];
    });

    const kisi = createCanvas(W, H);
    const ks = kisi.getContext("2d");
    ks.fillStyle = "rgba(0,0,0,0.07)";
    for (let i = 0; i < H; i += 3) ks.fillRect(0, i, W, 1);

    const kecil = createCanvas(W / 4, H / 4);
    const kc = kecil.getContext("2d");
    const buram = createCanvas(W, H);
    const bc = buram.getContext("2d");
    const masker = createCanvas(W, H);
    const mk = masker.getContext("2d");
    for (const [x0, y0, x1, y1] of [[W * 0.6, 0, W, 0], [0, H * 0.74, 0, H]]) {
      const g = mk.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.95)");
      mk.fillStyle = g;
      mk.fillRect(0, 0, W, H);
    }

    const bezelLuar = [P(40, -80), TL, BL, P(108, 485)];
    const grain = buatGrain();

    function render(t, dt) {
      renderUI(t, dt);
      y.drawImage(dasar, 0, 0);
      y.drawImage(uiCanvas, 30, 310);

      c.drawImage(latar, 0, 0);
      poli(c, [P(40, -80), TR, BR, P(108, 485)]);
      c.fillStyle = "#130b0d";
      c.fill();

      c.save();
      poli(c, [TL, TR, BR, BL]);
      c.clip();
      for (let i = 0; i < N; i++) {
        c.save();
        c.transform(...strip[i]);
        c.drawImage(layar, i * lebarStrip, 0, lebarStrip + 1.5, SH, 0, 0, lebarStrip + 1.5, SH);
        c.restore();
      }
      c.drawImage(kisi, 0, 0);
      c.restore();

      poli(c, bezelLuar);
      c.fillStyle = "#150c0f";
      c.fill();
      c.lineCap = "round";
      for (const [lebar, warna] of [[5 * K, "rgba(122,78,82,0.9)"], [1.6 * K, "rgba(226,180,170,0.85)"]]) {
        c.strokeStyle = warna;
        c.lineWidth = lebar;
        c.beginPath();
        c.moveTo(40 * K, -80 * K);
        c.lineTo(108 * K, 485 * K);
        c.stroke();
      }

      kc.drawImage(hasil, 0, 0, W / 4, H / 4);
      bc.clearRect(0, 0, W, H);
      bc.drawImage(kecil, 0, 0, W, H);
      bc.save();
      bc.globalCompositeOperation = "destination-in";
      bc.drawImage(masker, 0, 0);
      bc.restore();
      c.drawImage(buram, 0, 0);

      c.save();
      c.globalCompositeOperation = "overlay";
      c.globalAlpha = 0.08;
      const gx = -Math.floor((t * 9973) % 256);
      const gy = -Math.floor((t * 7919) % 256);
      for (let x = gx; x < W; x += 256) for (let yy = gy; yy < H; yy += 256) c.drawImage(grain, x, yy);
      c.restore();
      return hasil;
    }

    return { render, ctx: c };
  }

  const isRightAngle = angle === "kanan";
  const yawRad = (isRightAngle ? -1 : 1) * (17 * Math.PI / 180);
  const pitchRad = 20 * Math.PI / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const CAM_DIST = 1.66;
  const CAM_FOCAL = Math.round(840 * (WIDTH / 720));
  const CAM_CX = WIDTH * (angle === "kanan" ? 0.45 : 0.53);
  const CAM_CY = HEIGHT * 0.535;

  function project3D(X, Y, Z) {
    const dz = Z - 0.14;
    const x1 = X * cosY - dz * sinY;
    const z1 = X * sinY + dz * cosY;
    const y1 = Y - 0.19;
    const y2 = y1 * cosP - z1 * sinP;
    const z2 = y1 * sinP + z1 * cosP;
    const depth = Math.max(0.25, CAM_DIST - z2);
    return { x: CAM_CX + (x1 / depth) * CAM_FOCAL, y: CAM_CY - (y2 / depth) * CAM_FOCAL, depth };
  }

  const LID_TILT = 16 * Math.PI / 180;
  const LID_H = 0.65;
  const lidPt = (u, v) => project3D(u, v * Math.cos(LID_TILT), -v * Math.sin(LID_TILT));
  const deckPt = (u, z, y = 0) => project3D(u, y, z);

  function tracePoly(targetCtx, pts) {
    targetCtx.beginPath();
    targetCtx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) targetCtx.lineTo(pts[i].x, pts[i].y);
    targetCtx.closePath();
  }

  const SCR_U0 = -0.476;
  const SCR_U1 = 0.476;
  const SCR_V0 = 0.036;
  const SCR_V1 = LID_H - 0.024;
  const scrTL = lidPt(SCR_U0, SCR_V1);
  const scrTR = lidPt(SCR_U1, SCR_V1);
  const scrBR = lidPt(SCR_U1, SCR_V0);
  const scrBL = lidPt(SCR_U0, SCR_V0);

  const badanCanvas = createCanvas(WIDTH, HEIGHT);
  const lch = badanCanvas.getContext("2d");

  const laptopGlassCanvas = createCanvas(WIDTH, HEIGHT);
  const lgl = laptopGlassCanvas.getContext("2d");

  const mejaCanvas = createCanvas(WIDTH, HEIGHT);
  const keyQuads = [];

  {
    const d = mejaCanvas.getContext("2d");
    const kiri = deckPt(-1.5, -0.2, -0.025);
    const kanan = deckPt(1.5, -0.2, -0.025);
    d.save();
    d.beginPath();
    d.moveTo(kiri.x, kiri.y); d.lineTo(kanan.x, kanan.y);
    d.lineTo(WIDTH + 300, HEIGHT + 50); d.lineTo(-300, HEIGHT + 50);
    d.closePath();
    d.clip();
    const kayu = d.createLinearGradient(0, Math.min(kiri.y, kanan.y), 0, HEIGHT);
    kayu.addColorStop(0, "#1b1512");
    kayu.addColorStop(0.5, "#2a1f19");
    kayu.addColorStop(1, "#120e0c");
    d.fillStyle = kayu;
    d.fillRect(0, 0, WIDTH, HEIGHT);
    const serat = acakTetap(2024);
    for (let i = 0; i < 520; i++) {
      const z = -0.2 + serat() * 1.5;
      const u = -1.4 + serat() * 2.4;
      const p = deckPt(u, z, -0.025);
      const q = deckPt(u + 0.15 + serat() * 0.7, z + (serat() - 0.5) * 0.012, -0.025);
      d.strokeStyle = serat() > 0.55 ? `rgba(190,140,100,${0.03 + serat() * 0.07})` : `rgba(0,0,0,${0.12 + serat() * 0.2})`;
      d.lineWidth = 0.5 + serat() * 1.8;
      d.beginPath(); d.moveTo(p.x, p.y); d.lineTo(q.x, q.y); d.stroke();
    }
    d.restore();
  }

  if (angle !== "flat") {
    const BASE_W = 0.50;
    const BASE_Z0 = 0.0;
    const BASE_Z1 = 0.69;
    const BASE_THICK = -0.025;

    const shBL = deckPt(-BASE_W - 0.04, BASE_Z1 + 0.04, BASE_THICK);
    const shBR = deckPt(BASE_W + 0.04, BASE_Z1 + 0.04, BASE_THICK);
    const shTR = deckPt(BASE_W + 0.03, BASE_Z0 - 0.03, BASE_THICK);
    const shTL = deckPt(-BASE_W - 0.03, BASE_Z0 - 0.03, BASE_THICK);
    lch.save();
    lch.filter = "blur(11px)";
    tracePoly(lch, [shTL, shTR, shBR, shBL]);
    lch.fillStyle = "rgba(0, 0, 0, 0.88)";
    lch.fill();
    lch.restore();

    if (glow) {
      const deskCenter = deckPt(0, 0.42, BASE_THICK);
      const deskGlow = lch.createRadialGradient(deskCenter.x, deskCenter.y, 40, deskCenter.x, deskCenter.y, 420);
      deskGlow.addColorStop(0, `rgba(${dominant.r}, ${dominant.g}, ${dominant.b}, 0.16)`);
      deskGlow.addColorStop(0.55, `rgba(${dominant.r}, ${dominant.g}, ${dominant.b}, 0.05)`);
      deskGlow.addColorStop(1, "rgba(0,0,0,0)");
      lch.fillStyle = deskGlow;
      lch.fillRect(0, 0, WIDTH, HEIGHT);
    }

    const dTL = deckPt(-BASE_W, BASE_Z0, 0);
    const dTR = deckPt(BASE_W, BASE_Z0, 0);
    const dBR = deckPt(BASE_W, BASE_Z1, 0);
    const dBL = deckPt(-BASE_W, BASE_Z1, 0);

    const bTL = deckPt(-BASE_W, BASE_Z0, BASE_THICK);
    const bTR = deckPt(BASE_W, BASE_Z0, BASE_THICK);
    const bBR = deckPt(BASE_W, BASE_Z1, BASE_THICK);
    const bBL = deckPt(-BASE_W, BASE_Z1, BASE_THICK);

    if (isRightAngle) {
      tracePoly(lch, [dTR, dBR, bBR, bTR]);
    } else {
      tracePoly(lch, [dTL, dBL, bBL, bTL]);
    }
    const sideWallGrad = lch.createLinearGradient(0, dTL.y, 0, bBL.y);
    sideWallGrad.addColorStop(0, "#5a5d66");
    sideWallGrad.addColorStop(0.4, "#373a42");
    sideWallGrad.addColorStop(1, "#17181c");
    lch.fillStyle = sideWallGrad;
    lch.fill();

    tracePoly(lch, [dBL, dBR, bBR, bBL]);
    const frontWallGrad = lch.createLinearGradient(dBL.x, dBL.y, dBR.x, dBR.y);
    frontWallGrad.addColorStop(0, "#2c2e35");
    frontWallGrad.addColorStop(0.35, "#565a64");
    frontWallGrad.addColorStop(0.7, "#3d4048");
    frontWallGrad.addColorStop(1, "#24262c");
    lch.fillStyle = frontWallGrad;
    lch.fill();

    const nL0 = deckPt(-0.085, BASE_Z1, 0);
    const nR0 = deckPt(0.085, BASE_Z1, 0);
    const nR1 = deckPt(0.075, BASE_Z1, -0.011);
    const nL1 = deckPt(-0.075, BASE_Z1, -0.011);
    tracePoly(lch, [nL0, nR0, nR1, nL1]);
    lch.fillStyle = "#06070a";
    lch.fill();

    tracePoly(lch, [dTL, dTR, dBR, dBL]);
    const topDeckGrad = lch.createLinearGradient(0, dTL.y, 0, dBL.y);
    topDeckGrad.addColorStop(0, "#3b3e46");
    topDeckGrad.addColorStop(0.45, "#484b54");
    topDeckGrad.addColorStop(1, "#53565f");
    lch.fillStyle = topDeckGrad;
    lch.fill();

    const deckRefl = lch.createLinearGradient(0, dTL.y, 0, dBL.y);
    deckRefl.addColorStop(0, `rgba(${dominant.r}, ${dominant.g}, ${dominant.b}, 0.22)`);
    deckRefl.addColorStop(0.48, `rgba(${dominant.r}, ${dominant.g}, ${dominant.b}, 0.08)`);
    deckRefl.addColorStop(1, "rgba(0,0,0,0)");
    lch.fillStyle = deckRefl;
    lch.fill();

    lch.strokeStyle = "rgba(255, 255, 255, 0.14)";
    lch.lineWidth = 1.2;
    lch.beginPath();
    lch.moveTo(dBL.x, dBL.y);
    lch.lineTo(dBR.x, dBR.y);
    lch.stroke();

    const hgTL = deckPt(-0.38, 0.002, 0.002);
    const hgTR = deckPt(0.38, 0.002, 0.002);
    const hgBR = deckPt(0.38, 0.042, 0.002);
    const hgBL = deckPt(-0.38, 0.042, 0.002);
    tracePoly(lch, [hgTL, hgTR, hgBR, hgBL]);
    const hgGrad = lch.createLinearGradient(0, hgTL.y, 0, hgBL.y);
    hgGrad.addColorStop(0, "#040507");
    hgGrad.addColorStop(0.5, "#15171e");
    hgGrad.addColorStop(1, "#050608");
    lch.fillStyle = hgGrad;
    lch.fill();

    for (const side of [-1, 1]) {
      const su0 = side < 0 ? -0.466 : 0.404;
      const su1 = side < 0 ? -0.404 : 0.466;
      const spTL = deckPt(su0, 0.075, 0);
      const spTR = deckPt(su1, 0.075, 0);
      const spBR = deckPt(su1, 0.405, 0);
      const spBL = deckPt(su0, 0.405, 0);
      tracePoly(lch, [spTL, spTR, spBR, spBL]);
      lch.fillStyle = "#26282e";
      lch.fill();
      lch.strokeStyle = "rgba(255,255,255,0.03)";
      lch.lineWidth = 1;
      lch.stroke();
    }

    const kwU0 = -0.386;
    const kwU1 = 0.386;
    const kwZ0 = 0.068;
    const kwZ1 = 0.416;
    const kwTL = deckPt(kwU0, kwZ0, 0);
    const kwTR = deckPt(kwU1, kwZ0, 0);
    const kwBR = deckPt(kwU1, kwZ1, 0);
    const kwBL = deckPt(kwU0, kwZ1, 0);
    tracePoly(lch, [kwTL, kwTR, kwBR, kwBL]);
    lch.fillStyle = "#06070a";
    lch.fill();
    lch.strokeStyle = "rgba(255,255,255,0.06)";
    lch.lineWidth = 1;
    lch.stroke();

    const kbRows = [
      { h: 0.65, keys: [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.0] },
      { h: 1.0, keys: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5] },
      { h: 1.0, keys: [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.0] },
      { h: 1.0, keys: [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.75] },
      { h: 1.0, keys: [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25] },
      { h: 1.05, keys: [1, 1, 1, 1.25, 5.0, 1.25, 1, 1, 1, 1] }
    ];
    const rowSum = kbRows.reduce((s, r) => s + r.h, 0);
    const padU = 0.008;
    const padZ = 0.008;
    const innerU0 = kwU0 + padU;
    const innerU1 = kwU1 - padU;
    const innerZ0 = kwZ0 + padZ;
    const innerZ1 = kwZ1 - padZ;
    const gapU = 0.0045;
    const gapZ = 0.0045;
    const availZ = (innerZ1 - innerZ0) - gapZ * (kbRows.length - 1);

    let curZ = innerZ0;
    for (let r = 0; r < kbRows.length; r++) {
      const row = kbRows[r];
      const rDepth = (row.h / rowSum) * availZ;
      const uSum = row.keys.reduce((s, w) => s + w, 0);
      const availU = (innerU1 - innerU0) - gapU * (row.keys.length - 1);

      let curU = innerU0;
      for (let c = 0; c < row.keys.length; c++) {
        const kw = (row.keys[c] / uSum) * availU;
        const uA = curU;
        const uB = curU + kw;
        const zA = curZ;
        const zB = curZ + rDepth;

        const distCenter = Math.abs((uA + uB) * 0.5) / 0.38;
        const ledAlpha = Math.max(0.08, 0.28 - distCenter * 0.14);

        const kTL = deckPt(uA, zA, 0.001);
        const kTR = deckPt(uB, zA, 0.001);
        const kBR = deckPt(uB, zB, 0.001);
        const kBL = deckPt(uA, zB, 0.001);

        tracePoly(lch, [kTL, kTR, kBR, kBL]);
        lch.strokeStyle = `rgba(0, 0, 0, ${(0.35 + ledAlpha).toFixed(3)})`;
        lch.lineWidth = 1.6;
        lch.stroke();

        const inset = 0.0012;
        const cTL = deckPt(uA + inset, zA + inset, 0.0025);
        const cTR = deckPt(uB - inset, zA + inset, 0.0025);
        const cBR = deckPt(uB - inset, zB - inset, 0.0025);
        const cBL = deckPt(uA + inset, zB - inset, 0.0025);
        tracePoly(lch, [cTL, cTR, cBR, cBL]);

        const capGrad = lch.createLinearGradient(cTL.x, cTL.y, cBL.x, cBL.y);
        capGrad.addColorStop(0, "#24252a");
        capGrad.addColorStop(1, "#111216");
        lch.fillStyle = capGrad;
        lch.fill();
        keyQuads.push({ pts: [cTL, cTR, cBR, cBL], u: (uA + uB) / 2, mid: deckPt((uA + uB) / 2, (zA + zB) / 2, 0.003) });

        if (!(r === 5 && c === 4) && !(r === 0 && c === row.keys.length - 1)) {
          const mid = deckPt((uA + uB) * 0.5, (zA + zB) * 0.5, 0.0028);
          lch.fillStyle = `rgba(225, 236, 255, ${(ledAlpha * 0.85).toFixed(3)})`;
          lch.beginPath();
          lch.arc(mid.x, mid.y, 1.05, 0, Math.PI * 2);
          lch.fill();
        }

        curU += kw + gapU;
      }
      curZ += rDepth + gapZ;
    }

    const tpTL = deckPt(-0.175, 0.442, 0.0005);
    const tpTR = deckPt(0.175, 0.442, 0.0005);
    const tpBR = deckPt(0.175, 0.658, 0.0005);
    const tpBL = deckPt(-0.175, 0.658, 0.0005);
    tracePoly(lch, [tpTL, tpTR, tpBR, tpBL]);
    const tpGrad = lch.createLinearGradient(tpTL.x, tpTL.y, tpBR.x, tpBR.y);
    tpGrad.addColorStop(0, "#3f424a");
    tpGrad.addColorStop(0.5, "#4d5059");
    tpGrad.addColorStop(1, "#41444c");
    lch.fillStyle = tpGrad;
    lch.fill();
    lch.strokeStyle = "rgba(255, 255, 255, 0.085)";
    lch.lineWidth = 1;
    lch.stroke();

    const lidOuterTL = lidPt(-0.502, LID_H + 0.006);
    const lidOuterTR = lidPt(0.502, LID_H + 0.006);
    const lidOuterBR = lidPt(0.502, 0.0);
    const lidOuterBL = lidPt(-0.502, 0.0);

    const lidThick = 0.012;
    const lidBackTL = project3D(-0.502, (LID_H + 0.006) * Math.cos(LID_TILT), -(LID_H + 0.006) * Math.sin(LID_TILT) - lidThick);
    const lidBackTR = project3D(0.502, (LID_H + 0.006) * Math.cos(LID_TILT), -(LID_H + 0.006) * Math.sin(LID_TILT) - lidThick);
    const lidBackBR = project3D(0.502, 0, -lidThick);
    const lidBackBL = project3D(-0.502, 0, -lidThick);
    if (isRightAngle) {
      tracePoly(lch, [lidOuterTR, lidBackTR, lidBackBR, lidOuterBR]);
    } else {
      tracePoly(lch, [lidOuterTL, lidBackTL, lidBackBL, lidOuterBL]);
    }
    lch.fillStyle = "#474a53";
    lch.fill();

    tracePoly(lch, [lidOuterTL, lidOuterTR, lidOuterBR, lidOuterBL]);
    lch.save();
    lch.shadowColor = "rgba(0,0,0,0.85)";
    lch.shadowBlur = 32;
    lch.fillStyle = "#08090d";
    lch.fill();
    lch.restore();
    lch.strokeStyle = "rgba(255, 255, 255, 0.14)";
    lch.lineWidth = 1.4;
    lch.stroke();

    lgl.save();
    tracePoly(lgl, [scrTL, scrTR, scrBR, scrBL]);
    lgl.clip();
    const glassGrad = lgl.createLinearGradient(scrTL.x, scrTL.y, scrBR.x, scrBR.y);
    glassGrad.addColorStop(0, "rgba(255,255,255,0.05)");
    glassGrad.addColorStop(0.38, "rgba(255,255,255,0.01)");
    glassGrad.addColorStop(1, "rgba(0,0,0,0.09)");
    lgl.fillStyle = glassGrad;
    lgl.fillRect(0, 0, WIDTH, HEIGHT);

    const ntTL = lidPt(-0.042, SCR_V1 + 0.001);
    const ntTR = lidPt(0.042, SCR_V1 + 0.001);
    const ntBR = lidPt(0.036, SCR_V1 - 0.016);
    const ntBL = lidPt(-0.036, SCR_V1 - 0.016);
    tracePoly(lgl, [ntTL, ntTR, ntBR, ntBL]);
    lgl.fillStyle = "#06070a";
    lgl.fill();
    const camPos = lidPt(0, SCR_V1 - 0.008);
    lgl.beginPath();
    lgl.arc(camPos.x, camPos.y, 2.2, 0, Math.PI * 2);
    lgl.fillStyle = "#162033";
    lgl.fill();
    lgl.restore();
  }

  const laptopChassisCanvas = mejaCanvas;

  function buatLampu(geser) {
    const belakang = createCanvas(WIDTH, HEIGHT);
    const b = belakang.getContext("2d");
    const depan = createCanvas(WIDTH, HEIGHT);
    const f = depan.getContext("2d");
    const h = [hue + geser - 55, hue + geser, hue + geser + 75];
    const kiri = deckPt(-0.78, -0.2, -0.02);
    const kanan = deckPt(0.78, -0.2, -0.02);

    if (glow) {
      [[0.06, h[0]], [0.5, h[1]], [0.94, h[2]]].forEach(([t, warna]) => {
        const x = kiri.x + (kanan.x - kiri.x) * t;
        const y = kiri.y + (kanan.y - kiri.y) * t;
        b.save();
        b.translate(x, y);
        b.scale(1, 0.85);
        const g = b.createRadialGradient(0, 0, 4, 0, 0, 340);
        g.addColorStop(0, warnaRgb(warna, 0.5));
        g.addColorStop(0.3, warnaRgb(warna, 0.2));
        g.addColorStop(1, warnaRgb(warna, 0));
        b.fillStyle = g;
        b.fillRect(-340, -340, 680, 680);
        b.restore();
      });
    }
    const strip = b.createLinearGradient(kiri.x, kiri.y, kanan.x, kanan.y);
    strip.addColorStop(0, warnaRgb(h[0], 0.95, 66));
    strip.addColorStop(0.5, warnaRgb(h[1], 0.95, 66));
    strip.addColorStop(1, warnaRgb(h[2], 0.95, 66));
    b.strokeStyle = strip;
    b.lineCap = "round";
    for (const [lebar, blur] of [[14, 12], [3, 1]]) {
      b.filter = `blur(${blur}px)`;
      b.lineWidth = lebar;
      b.beginPath(); b.moveTo(kiri.x, kiri.y); b.lineTo(kanan.x, kanan.y); b.stroke();
    }
    b.filter = "none";

    if (angle === "flat") return { belakang, depan };

    for (const k of keyQuads) {
      const warna = hue + geser + k.u * 170 + 10;
      tracePoly(f, k.pts);
      f.strokeStyle = warnaRgb(warna, 0.6, 62);
      f.lineWidth = 1.1;
      f.stroke();
      f.fillStyle = warnaRgb(warna, 0.85, 82);
      f.fillRect(k.mid.x - 1.4, k.mid.y - 0.7, 2.8, 1.4);
    }

    const garis = (p, q, warna, alpha) => {
      f.strokeStyle = warnaRgb(warna, alpha, 70);
      f.lineWidth = 1.5;
      f.shadowColor = warnaRgb(warna, 0.9);
      f.shadowBlur = 7;
      f.beginPath(); f.moveTo(p.x, p.y); f.lineTo(q.x, q.y); f.stroke();
      f.shadowBlur = 0;
    };
    const atasKiri = lidPt(-0.502, LID_H + 0.006);
    const atasKanan = lidPt(0.502, LID_H + 0.006);
    garis(lidPt(-0.502, 0), atasKiri, h[0], 0.75);
    garis(atasKiri, atasKanan, h[1], 0.45);
    garis(atasKanan, lidPt(0.502, 0), h[2], 0.75);
    garis(deckPt(-0.5, 0, 0), deckPt(-0.5, 0.69, 0), h[0], 0.55);
    garis(deckPt(0.5, 0, 0), deckPt(0.5, 0.69, 0), h[2], 0.55);
    garis(deckPt(-0.5, 0.69, 0), deckPt(0.5, 0.69, 0), h[1], 0.3);
    return { belakang, depan };
  }

  const lampuA = buatLampu(0);
  const lampuB = buatLampu(50);

  const mini = createCanvas(28, 18);
  const mctx = mini.getContext("2d");
  const grain = buatGrain();

  function pantulanLayar() {
    mctx.drawImage(uiCanvas, 0, 0, 28, 18);
    const o = deckPt(-0.48, 0.005, 0);
    const kanan = deckPt(0.48, 0.005, 0);
    const depan = deckPt(-0.48, 0.66, 0);
    ctx.save();
    tracePoly(ctx, [deckPt(-0.5, 0, 0), deckPt(0.5, 0, 0), deckPt(0.5, 0.69, 0), deckPt(-0.5, 0.69, 0)]);
    ctx.clip();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.3;
    ctx.transform((kanan.x - o.x) / 28, (kanan.y - o.y) / 28, -(depan.x - o.x) / 18, -(depan.y - o.y) / 18, depan.x, depan.y);
    ctx.drawImage(mini, 0, 0);
    ctx.restore();
  }

  function lapisan(a, b, mix, mode) {
    ctx.save();
    ctx.globalCompositeOperation = mode;
    ctx.globalAlpha = 1 - mix;
    ctx.drawImage(a, 0, 0);
    ctx.globalAlpha = mix;
    ctx.drawImage(b, 0, 0);
    ctx.restore();
  }

  const STRIPS = 28;
  const stripTexW = UI_W / STRIPS;
  const stripCache = Array.from({ length: STRIPS }, (_, i) => {
    const s0 = i / STRIPS;
    const s1 = (i + 1) / STRIPS;
    const uWorld0 = SCR_U0 + (SCR_U1 - SCR_U0) * s0;
    const uWorld1 = SCR_U0 + (SCR_U1 - SCR_U0) * s1;
    const topP0 = lidPt(uWorld0, SCR_V1);
    const topP1 = lidPt(uWorld1, SCR_V1);
    const botP0 = lidPt(uWorld0, SCR_V0);
    return {
      sx: s0 * UI_W,
      ux: (topP1.x - topP0.x) / stripTexW,
      uy: (topP1.y - topP0.y) / stripTexW,
      vx: (botP0.x - topP0.x) / UI_H,
      vy: (botP0.y - topP0.y) / UI_H,
      tx: topP0.x,
      ty: topP0.y
    };
  });

  function render(t, dt) {
    renderUI(t, dt);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(roomBg, 0, 0);

    const camDx = Math.sin(t * 0.45) * 2.6;
    const camDy = Math.cos(t * 0.35) * 3.4;

    ctx.save();
    ctx.translate(camDx, camDy);

    const mix = 0.5 - 0.5 * Math.cos(t * 0.8);
    if (angle === "flat") {
      lapisan(lampuA.belakang, lampuB.belakang, mix, "screen");
      const targetW = Math.round(668 * (WIDTH / 720));
      const targetH = Math.round((targetW * UI_H) / UI_W);
      const sx = (WIDTH - targetW) / 2;
      const sy = (HEIGHT - targetH) / 2 - 30;

      roundRectPath(ctx, sx - 8, sy - 8, targetW + 16, targetH + 16, 12);
      ctx.fillStyle = "#0c0e13";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.drawImage(uiCanvas, sx, sy, targetW, targetH);
    } else {
      ctx.drawImage(laptopChassisCanvas, 0, 0);
      lapisan(lampuA.belakang, lampuB.belakang, mix, "screen");
      ctx.drawImage(badanCanvas, 0, 0);
      pantulanLayar();
      lapisan(lampuA.depan, lampuB.depan, mix, "screen");

      ctx.save();
      tracePoly(ctx, [scrTL, scrTR, scrBR, scrBL]);
      ctx.clip();
      for (let i = 0; i < STRIPS; i++) {
        const st = stripCache[i];
        ctx.save();
        ctx.transform(st.ux, st.uy, st.vx, st.vy, st.tx, st.ty);
        ctx.drawImage(uiCanvas, st.sx, 0, stripTexW + 1.0, UI_H, 0, 0, stripTexW + 1.0, UI_H);
        ctx.restore();
      }
      ctx.restore();

      ctx.drawImage(laptopGlassCanvas, 0, 0);
    }
    ctx.restore();

    ctx.drawImage(camVig, 0, 0);

    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = 0.09;
    const gx = -Math.floor((t * 9973) % 256);
    const gy = -Math.floor((t * 7919) % 256);
    for (let x = gx; x < WIDTH; x += 256) for (let y = gy; y < HEIGHT; y += 256) ctx.drawImage(grain, x, y);
    ctx.restore();
    return frameCanvas;
  }

  return { render, ctx };
}

async function renderCanLyricsVideo(opts, audioPath, outputPath, totalDuration) {
  const renderer = createCanLyricsRenderer(opts);
  const [lebar, tinggi] = opts.angle === "dekat" ? [960, 640] : [WIDTH, HEIGHT];
  const totalFrames = Math.max(1, Math.ceil(totalDuration * FPS));
  const dt = 1 / FPS;
  const ffmpegBin = getFfmpegBin();

  const ffArgs = [
    "-y",
    "-f", "rawvideo",
    "-pix_fmt", "rgba",
    "-s", `${lebar}x${tinggi}`,
    "-r", String(FPS),
    "-i", "pipe:0",
    ...(audioPath ? ["-i", audioPath] : []),
    "-c:v", "libx264",
    "-preset", "superfast",
    "-crf", "23",
    "-threads", "2",
    "-pix_fmt", "yuv420p",
    ...(audioPath
      ? [
          "-af",
          `afade=t=in:d=0.25,afade=t=out:st=${Math.max(0, totalDuration - 0.7).toFixed(2)}:d=0.65,apad`,
          "-c:a", "aac",
          "-b:a", "128k",
          "-map", "0:v:0",
          "-map", "1:a:0"
        ]
      : ["-an"]),
    "-t", totalDuration.toFixed(2),
    "-movflags", "+faststart",
    outputPath
  ];

  await new Promise((resolve, reject) => {
    const ff = spawn(ffmpegBin, ffArgs, { stdio: ["pipe", "ignore", "pipe"] });
    let errLog = "";
    ff.stderr.on("data", (chunk) => {
      errLog += chunk.toString();
      if (errLog.length > 2500) errLog = errLog.slice(-2500);
    });
    ff.on("error", reject);
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg gagal (code ${code}): ${errLog.slice(-400)}`));
    });
    ff.stdin.on("error", () => {});

    (async () => {
      try {
        for (let f = 0; f < totalFrames; f++) {
          const t = f / FPS;
          const canvas = renderer.render(t, dt);
          const ctx = renderer.ctx;
          const fade = Math.min(1, t / 0.4, (totalDuration - t) / 0.65);
          if (fade < 1) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`;
            ctx.fillRect(0, 0, lebar, tinggi);
          }
          if (!ff.stdin.write(canvas.data())) {
            await new Promise((res) => ff.stdin.once("drain", res));
          } else if (f % 4 === 3) {
            await new Promise((res) => setImmediate(res));
          }
        }
        ff.stdin.end();
      } catch (err) {
        ff.kill("SIGKILL");
        reject(err);
      }
    })();
  });
}

async function loadCover(source) {
  if (!source) return null;
  try {
    if (/^https?:\/\//i.test(source)) {
      const imgRes = await axios.get(source, {
        responseType: "arraybuffer",
        timeout: 15000,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Referer: "https://open.spotify.com/"
        }
      });
      return await loadImage(Buffer.from(imgRes.data));
    }
    return await loadImage(await fs.readFile(source));
  } catch {
    return null;
  }
}

async function generateCanLyrics(o = {}) {
  const log = typeof o.log === "function" ? o.log : () => {};
  const angle = ["dekat", "kiri", "kanan", "flat"].includes(o.angle) ? o.angle : "dekat";
  const glow = o.glow !== false;
  const uiFont = setupFonts(o.fontsDir);
  const outputPath = path.resolve(o.out || `canlyrics_${randomUUID().slice(0, 8)}.mp4`);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const tmp = await fs.mkdtemp(path.join(o.tmpDir || os.tmpdir(), "canlyrics-"));

  try {
    let lrcRaw = String(o.lrcText || "");
    const queryText = String(o.query || "").trim();
    let spotifyUrl = o.spotifyUrl || "";

    let trackMeta = null;
    let topSearch = null;
    if (spotifyUrl) {
      log("Mengambil metadata Spotify...");
      trackMeta = await fetchSpotifyTrackMeta(spotifyUrl).catch(() => null);
    } else if (queryText) {
      log(`Mencari "${queryText}" di Spotify...`);
      const res = await searchScrape(queryText).catch(() => null);
      const list = Array.isArray(res?.items)
        ? res.items
        : (res?.tracks || res?.results || (Array.isArray(res) ? res : []));
      topSearch =
        list.find((x) => x?.type === "track" || /open\.spotify\.com\/track\//i.test(x?.url || "")) ||
        list[0] ||
        null;
      if (topSearch?.url) {
        spotifyUrl = topSearch.url;
        trackMeta = await fetchSpotifyTrackMeta(spotifyUrl).catch(() => null);
      }
    }

    const title = o.title || trackMeta?.title || topSearch?.name || queryText || "Music Track";
    const metaArtist = trackMeta?.artistsText && trackMeta.artistsText !== "-"
      ? trackMeta.artistsText
      : (Array.isArray(trackMeta?.artists) ? trackMeta.artists.join(", ") : "");
    const searchArtist = Array.isArray(topSearch?.artists) ? topSearch.artists.join(", ") : "";
    const artist = o.artist || metaArtist || searchArtist || "Unknown Artist";

    if (!lrcRaw.trim()) {
      log("Mengambil lirik tersinkron dari LRCLIB...");
      const autoLrc = await fetchSyncedLyricsFromLrclib(title, artist !== "Unknown Artist" ? artist : "");
      if (!autoLrc) {
        throw new Error(`Lirik tersinkron tidak ditemukan otomatis untuk "${title}". Coba sertakan lirik format [mm:ss.xx] ...`);
      }
      lrcRaw = autoLrc;
    }

    const parsedLrc = parseLrcLines(lrcRaw);
    if (!parsedLrc.lines.length) throw new Error("Tidak ada baris lirik ber-timestamp [mm:ss.xx] yang valid.");

    let fullAudioPath = null;
    if (o.audioPath) {
      if (!existsSync(o.audioPath)) throw new Error(`File audio tidak ditemukan: ${o.audioPath}`);
      fullAudioPath = path.resolve(o.audioPath);
    } else if (spotifyUrl) {
      log("Mengunduh audio...");
      const audioBuf = await ambilAudio(spotifyUrl, trackMeta || undefined, { apiKey: o.apiKey });
      fullAudioPath = path.join(tmp, "full.mp3");
      await fs.writeFile(fullAudioPath, audioBuf);
    }

    const probedAudioDur = fullAudioPath ? await probeDurationSec(fullAudioPath) : null;
    const lastLyricTime = parsedLrc.lines[parsedLrc.lines.length - 1].time;
    const trackTotalDuration = probedAudioDur || Math.max(lastLyricTime + 6, 30);

    let startOffset = Number.isFinite(o.start) ? o.start : null;
    let endCut = Number.isFinite(o.end) ? o.end : null;

    if (startOffset === null) startOffset = Math.max(0, parsedLrc.lines[0].time - 0.8);
    if (endCut === null) {
      const maxEnd = startOffset + MAX_DURATION_SEC;
      const naturalEnd = lastLyricTime + 3.5;
      endCut = naturalEnd - startOffset > MAX_DURATION_SEC
        ? startOffset + DEFAULT_AUTO_CLIP_SEC
        : Math.min(maxEnd, naturalEnd);
    }

    const clipDur = endCut - startOffset;
    if (clipDur <= 1) throw new Error("Rentang waktu terlalu pendek atau tidak valid.");
    if (clipDur > MAX_DURATION_SEC) {
      throw new Error(`Durasi clip (${clipDur.toFixed(1)}s) melebihi batas maksimal ${MAX_DURATION_SEC} detik.`);
    }

    const shiftedLines = parsedLrc.lines
      .filter((ln) => ln.time >= startOffset - 2.0 && ln.time <= startOffset + clipDur + 0.5)
      .map((ln) => ({ ...ln, time: Math.max(0, ln.time - startOffset) }));
    if (!shiftedLines.length) {
      throw new Error(`Tidak ada lirik di rentang ${formatClock(startOffset)} - ${formatClock(endCut)}.`);
    }

    let audioPath = null;
    if (fullAudioPath) {
      log("Memotong audio...");
      audioPath = path.join(tmp, "cut.mp3");
      await cutAudioWithFfmpeg(fullAudioPath, audioPath, startOffset, clipDur);
    }

    let coverImg = null;
    for (const c of [].concat(o.cover || [], topSearch?.cover || [], trackMeta?.cover || []).filter(Boolean)) {
      coverImg = await loadCover(c);
      if (coverImg) break;
    }

    log(`Merender video ${clipDur.toFixed(1)} detik...`);
    await renderCanLyricsVideo(
      {
        lines: shiftedLines,
        title,
        artist,
        coverImg,
        trackStartOffset: startOffset,
        trackTotalDuration,
        angle,
        glow,
        uiFont
      },
      audioPath,
      outputPath,
      clipDur
    );

    return { outputPath, title, artist, start: startOffset, duration: clipDur, hasAudio: !!audioPath };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

const TEMP_DIR = path.join(os.tmpdir(), "canlirik-bot");
const FONTS_DIR = path.join(process.cwd(), "data", "fonts");

function extractQuotedInfo(m) {
  const ctx = m?.message?.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage;
  if (!quoted) return { text: "", mediaType: null, mediaMsg: null, imageMsg: null };
  const text = String(
    quoted.conversation ||
    quoted.extendedTextMessage?.text ||
    quoted.imageMessage?.caption ||
    quoted.videoMessage?.caption ||
    ""
  ).trim();
  const imageMsg = quoted.imageMessage || null;
  if (quoted.audioMessage) return { text, mediaType: "audio", mediaMsg: quoted.audioMessage, imageMsg };
  if (quoted.videoMessage) return { text, mediaType: "video", mediaMsg: quoted.videoMessage, imageMsg };
  return { text, mediaType: null, mediaMsg: null, imageMsg };
}

async function downloadBaileysMedia(msgObj, mediaType) {
  const key = mediaType === "audio" ? "audioMessage" : mediaType === "video" ? "videoMessage" : "imageMessage";
  const stream = await downloadContentFromMessage({ [key]: msgObj }, mediaType);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function extractFlagsAndInput(rawText) {
  let str = String(rawText || "");
  let startOffset = null;
  let endCut = null;
  let titleOverride = "";
  let artistOverride = "";
  let coverUrl = "";
  let angle = "dekat";
  let glow = true;

  const pullFlag = (re, cb) => {
    str = str.replace(re, (_, val) => { cb(String(val || "").trim()); return " "; });
  };

  pullFlag(/--(?:mulai|start)\s+([^\s\n]+)/gi, (v) => {
    const t = parseFlexibleTime(v);
    if (t !== null && t >= 0) startOffset = t;
  });
  pullFlag(/--(?:sampai|end)\s+([^\s\n]+)/gi, (v) => {
    const t = parseFlexibleTime(v);
    if (t !== null && t > 0) endCut = t;
  });
  pullFlag(/--(?:judul|title)\s+"([^"]+)"/gi, (v) => { titleOverride = v; });
  pullFlag(/--(?:artis|artist)\s+"([^"]+)"/gi, (v) => { artistOverride = v; });
  pullFlag(/--(?:cover|img)\s+(https?:\/\/[^\s\n]+)/gi, (v) => { coverUrl = v; });
  pullFlag(/--angle\s+(dekat|kiri|kanan|flat)/gi, (v) => { angle = v.toLowerCase(); });
  pullFlag(/--glow\s+(on|off)/gi, (v) => { glow = v.toLowerCase() !== "off"; });

  let spotifyUrl = "";
  const spMatch = str.match(/https?:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+[^\s\n]*/i);
  if (spMatch) {
    spotifyUrl = spMatch[0];
    str = str.replace(spMatch[0], " ");
  }

  return { cleanText: str.trim(), spotifyUrl, startOffset, endCut, titleOverride, artistOverride, coverUrl, angle, glow };
}

export default {
  cmd: ["canlyrics", "canlirik", "applelirik", "lirikplayer"],
  desk: "Generate video lirik Apple Music/Spotify di layar laptop miring gelap",
  run: async ({ sock, m, jid, text, args, cmd, config }) => {
    const balas = (isi) => sock.sendMessage(jid, { text: isi }, { quoted: m });
    const reaksi = (emoji) => sock.sendMessage(jid, { react: { text: emoji, key: m.key } }).catch(() => {});
    const prefix = config?.prefix || ".";
    const usedCmd = cmd || "canlyrics";
    const quoted = extractQuotedInfo(m);
    const mentah = String(text ?? (Array.isArray(args) ? args.join(" ") : "")).trim();
    const rawInput = mentah.replace(/^[^\w\s\[]?(?:canlyrics|canlirik|applelirik|lirikplayer)\b[ \t]*/i, "").trim() || quoted.text;

    if (!rawInput) {
      return balas(
        `🎧 *CANVAS LYRICS PLAYER*\n\n` +
        `*Cara Paling Simpel (Auto Lirik + Cover + Lagu):*\n` +
        `${prefix}${usedCmd} Judul Lagu - Artis\n` +
        `${prefix}${usedCmd} https://open.spotify.com/track/xxx\n\n` +
        `*Atau Pakai Lirik LRC Manual:*\n` +
        `${prefix}${usedCmd} https://open.spotify.com/track/xxx\n` +
        `[00:42.50] Baris lirik pertama\n` +
        `[00:46.10] Baris lirik kedua\n\n` +
        `*Opsional:*\n` +
        `--mulai 00:40 --sampai 01:20\n` +
        `--angle dekat | kiri | kanan | flat\n` +
        `--judul "Judul" --artis "Artis"\n` +
        `--cover https://... (atau reply gambar/audio)`
      );
    }

    const opts = extractFlagsAndInput(rawInput);
    await reaksi("⏳");

    const id = randomUUID().slice(0, 8);
    await fs.mkdir(TEMP_DIR, { recursive: true });
    const outputPath = path.join(TEMP_DIR, `canlyrics_${id}.mp4`);
    const sampah = [outputPath];

    try {
      const hasTimestamp = /\[\s*(?:\d{1,2}:)?\d{1,2}:\d{2}/.test(opts.cleanText) || /^\s*\d{1,2}:\d{2}/m.test(opts.cleanText);
      let lrcRaw = "";
      let queryText = "";
      if (hasTimestamp) {
        const rawLines = opts.cleanText.split(/\r?\n/);
        const firstTsIdx = rawLines.findIndex((ln) => /\[\s*(?:\d{1,2}:)?\d{1,2}:\d{2}/.test(ln) || /^\s*\d{1,2}:\d{2}/.test(ln));
        if (firstTsIdx > 0) {
          queryText = rawLines.slice(0, firstTsIdx).join(" ").trim();
          lrcRaw = rawLines.slice(firstTsIdx).join("\n");
        } else {
          lrcRaw = opts.cleanText;
        }
      } else {
        queryText = opts.cleanText;
      }

      let audioPath = null;
      if (quoted.mediaMsg && quoted.mediaType) {
        const mediaBuf = await downloadBaileysMedia(quoted.mediaMsg, quoted.mediaType);
        audioPath = path.join(TEMP_DIR, `can_in_${id}.${quoted.mediaType === "video" ? "mp4" : "ogg"}`);
        await fs.writeFile(audioPath, mediaBuf);
        sampah.push(audioPath);
      }
      let coverPath = null;
      if (quoted.imageMsg) {
        try {
          const imgBuf = await downloadBaileysMedia(quoted.imageMsg, "image");
          coverPath = path.join(TEMP_DIR, `can_cover_${id}.img`);
          await fs.writeFile(coverPath, imgBuf);
          sampah.push(coverPath);
        } catch {}
      }

      const res = await generateCanLyrics({
        query: queryText,
        spotifyUrl: opts.spotifyUrl,
        lrcText: lrcRaw,
        audioPath,
        cover: [coverPath, opts.coverUrl].filter(Boolean),
        title: opts.titleOverride,
        artist: opts.artistOverride,
        start: opts.startOffset,
        end: opts.endCut,
        angle: opts.angle,
        glow: opts.glow,
        out: outputPath,
        fontsDir: FONTS_DIR,
        tmpDir: TEMP_DIR,
        apiKey: config?.apiKey
      });

      const videoBuf = await fs.readFile(outputPath);
      const caption =
        `🎧 *Canvas Lyrics Player*\n` +
        `🎵 *${res.title}* — ${res.artist}\n` +
        `⏱️ *Durasi:* ${res.duration.toFixed(1)}s (${formatClock(res.start)} – ${formatClock(res.start + res.duration)})\n` +
        `📐 *Angle:* ${opts.angle}${res.hasAudio ? " • 🔊 Audio" : ""}`;

      await sock.sendMessage(jid, {
        video: videoBuf,
        caption,
        mimetype: "video/mp4"
      }, { quoted: m });
      await reaksi("✅");
    } catch (err) {
      await reaksi("❌");
      return balas(`❌ Gagal membuat video:\n${err?.message || err}`);
    } finally {
      for (const p of sampah) await fs.unlink(p).catch(() => {});
    }
  }
};

export {
  searchScrape,
  fetchSpotifyTrackMeta,
  ambilAudio,
  fetchSyncedLyricsFromLrclib,
  parseLrcLines,
  parseFlexibleTime,
  formatClock,
  cutAudioWithFfmpeg,
  probeDurationSec
};
