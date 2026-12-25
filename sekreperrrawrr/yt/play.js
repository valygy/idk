/**
 * PLUGIN      : play
 * NAME        : YouTube MP3 Player
 * VERSION     : 1.0.2
 * TYPE        : ESM (Node 18+)
 * AUTHOR      : VALEN
 * SCRAPE      : true
 * KATEGORI    : Downloader
 * DESK        : Download YouTube MP3 lewat link atau kata kunci.
 *               Keyword dicari dengan prefix "lagu", disaring durasi
 *               10s-20m, lalu diurutkan berdasarkan jumlah views (terpopuler
 *               dulu). Yang ke-pick adalah hasil paling banyak ditonton,
 *               bukan yang paling baru diupload.
 *
 * CHANNEL     : https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * CREDITS     : VALEN · Valen-AI · Channel WA di atas
 *
 * DEPENDENCY  : fetch native (Node 18+), yt-search (wajib untuk keyword),
 *               ffprobe di PATH (opsional), sharp (opsional untuk thumbnail)
 *
 * COMMAND     :
 *   play <url|keyword>          -> unduh MP3 hasil terpopuler / link langsung
 *   play <keyword> --list N     -> tampilkan N hasil (urut views desc)
 *   play <keyword> --pick N     -> unduh hasil ke-N dari urutan populer
 *   play <url> --doc            -> kirim sebagai dokumen
 *   play <url> --vn             -> kirim sebagai voice note (ptt)
 *
 * PERBAIKAN 1.0.2 :
 *   - Hasil search diurutkan berdasarkan views menurun (terpopuler dulu)
 *     setelah filter durasi. Sebelumnya urutan asli yt-search yang
 *     cenderung "relevan/newest" -> sering dapat video random.
 *   - Pool kandidat diperbesar: SEARCH_LIMIT_FETCH = 30 supaya sort
 *     popularitas ada bahan yang cukup.
 *   - --list & --pick memakai urutan populer yang sama, caption list
 *     menampilkan "_diurutkan: terbanyak views_".
 *   - Tie-break: kalau views sama, durasi lebih dekat ke 3-5 menit
 *     diprioritaskan (indikasi lagu utuh, bukan potongan).
 *
 * MIRROR CHAIN (fallback otomatis):
 *   notube.lol  ->  apioval  ->  axtra-api  ->  nexray
 *
 * RIWAYAT     :
 *   1.0.2  sort popularitas (views desc) + pool 30 + tie-break durasi
 *   1.0.1  prefix "lagu" + filter durasi
 *   1.0.0  rilis awal
 */

import { execFile } from "child_process";
import { promisify } from "util";
import os from "os";
import path from "path";
import fs from "fs";

const execFileAsync = promisify(execFile);

const UA =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const AXTRA = "https://axtra-api.vercel.app";
const NEXRAY = "https://api.nexray.eu.cc";
const NOTUBE_HOST = "https://s62.notube.net";
const NOTUBE_PAGE = "https://notube.net";
const NOTUBE_ORIGIN = "https://notube.lol";

const MAX_BYTES = 60 * 1024 * 1024;
const REQ_TIMEOUT = 20000;
const MEDIA_TIMEOUT = 120000;
const MIN_AUDIO_BYTES = 20000;

const MIN_DURATION_SEC = 10;
const MAX_DURATION_SEC = 20 * 60;
const IDEAL_DURATION_SEC = 210;
const SEARCH_LIMIT_FETCH = 30;

/* util */

function fmtBytes(n) {
	const b = Number(n || 0);
	if (b < 1024) return `${b} B`;
	if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
	return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtDur(sec) {
	const s = Math.max(0, Math.round(Number(sec || 0)));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const r = s % 60;
	if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
	return `${m}:${String(r).padStart(2, "0")}`;
}

function fmtNum(n) {
	const num = Number(n || 0);
	if (!Number.isFinite(num)) return "-";
	if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}jt`;
	if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}rb`;
	return String(num);
}

function safeName(name, fallback = "audio") {
	const base = String(name || "")
		.replace(/[\\/:*?"<>|\r\n\t]+/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 70);
	return base || fallback;
}

function extractVideoId(input) {
	const m = String(input || "").match(
		/(?:(?:music\.|m\.)?youtube\.com\/(?:[^/\s]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
	);
	return m ? m[1] : null;
}

/* input parser */

function parseInput(rawText) {
	const tokens = String(rawText || "").trim().split(/\s+/).filter(Boolean);
	const opts = {
		queryParts: [],
		asDoc: false,
		asVn: false,
		listCount: 0,
		pick: 1,
	};

	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i];
		const low = t.toLowerCase();

		if (low === "--doc" || low === "-doc" || low === "-d") {
			opts.asDoc = true;
			continue;
		}
		if (low === "--vn" || low === "--ptt" || low === "-vn") {
			opts.asVn = true;
			continue;
		}
		if (low === "--list" || low === "-l") {
			const n = Number(tokens[i + 1]);
			opts.listCount = Number.isFinite(n) ? Math.max(1, Math.min(10, Math.round(n))) : 5;
			i++;
			continue;
		}
		if (low === "--pick" || low === "-p") {
			const n = Number(tokens[i + 1]);
			opts.pick = Number.isFinite(n) ? Math.max(1, Math.round(n)) : 1;
			i++;
			continue;
		}
		opts.queryParts.push(t);
	}

	opts.query = opts.queryParts.join(" ").trim();
	return opts;
}

/* yt-search wrapper */

async function ytsSearch(query) {
	let yts;
	try {
		const mod = await import("yt-search");
		yts = mod.default || mod;
	} catch {
		throw new Error("package yt-search tidak terpasang");
	}
	return yts(query);
}

function stripMusicPrefix(q) {
	return String(q || "")
		.replace(/^(?:lagu|song|music|musik|audio)\s+/i, "")
		.trim();
}

function passesDuration(seconds) {
	const s = Number(seconds || 0);
	if (!Number.isFinite(s) || s <= 0) return false;
	return s >= MIN_DURATION_SEC && s <= MAX_DURATION_SEC;
}

function mapVideo(v) {
	return {
		videoId: v.videoId,
		title: v.title,
		channel: v.author?.name || "-",
		channelUrl: v.author?.url || "",
		duration: v.timestamp || fmtDur(v.seconds),
		seconds: Number(v.seconds || 0),
		views: Number(v.views || 0),
		ago: v.ago || v.uploadDate || "-",
		description: String(v.description || "").trim(),
		url: v.url || `https://www.youtube.com/watch?v=${v.videoId}`,
		thumbnail:
			v.thumbnail || v.image || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
	};
}

/* sort popularitas: views desc; tie-break durasi paling dekat 3.5 menit */
function sortByPopularity(list) {
	return [...list].sort((a, b) => {
		const dv = (b.views || 0) - (a.views || 0);
		if (dv !== 0) return dv;

		const da = Math.abs((a.seconds || 0) - IDEAL_DURATION_SEC);
		const db = Math.abs((b.seconds || 0) - IDEAL_DURATION_SEC);
		return da - db;
	});
}

/* search keyword:
 *   1) "lagu <q>" -> filter durasi -> sort popularitas -> kalau ada, pakai
 *   2) "<q>"      -> filter durasi -> sort popularitas -> kalau ada, pakai
 *   3) hasil asli (tanpa filter) -> sort popularitas -> fallback terakhir
 */
async function searchKeyword(query) {
	const base = stripMusicPrefix(query);
	const prefixed = `lagu ${base}`.trim();

	let pooled = [];
	let usedQuery = prefixed;

	try {
		const res = await ytsSearch(prefixed);
		const videos = Array.isArray(res?.videos) ? res.videos : [];
		pooled = videos.slice(0, SEARCH_LIMIT_FETCH).map(mapVideo);
	} catch (e) {
		/* fallback di bawah */
	}

	const filtered = pooled.filter((v) => passesDuration(v.seconds));
	if (filtered.length) {
		return {
			results: sortByPopularity(filtered),
			searchQuery: prefixed,
			fallbackUnfiltered: false,
		};
	}

	try {
		const res = await ytsSearch(base);
		const videos = Array.isArray(res?.videos) ? res.videos : [];
		const mapped = videos.slice(0, SEARCH_LIMIT_FETCH).map(mapVideo);
		const filtered2 = mapped.filter((v) => passesDuration(v.seconds));
		if (filtered2.length) {
			return {
				results: sortByPopularity(filtered2),
				searchQuery: base,
				fallbackUnfiltered: false,
			};
		}
		if (!pooled.length) pooled = mapped;
		usedQuery = base;
	} catch (e) {
		/* tetap pakai pooled */
	}

	if (pooled.length) {
		return {
			results: sortByPopularity(pooled),
			searchQuery: usedQuery,
			fallbackUnfiltered: true,
		};
	}

	return null;
}

/* resolve URL langsung */
async function resolveVideoMeta(queryOrUrl) {
	const videoId = extractVideoId(queryOrUrl);

	if (videoId) {
		try {
			const v = await ytsSearch(videoId);
			if (v?.videoId) return mapVideo(v);
		} catch {
			/* fallback oEmbed */
		}

		try {
			const oe = await fetch(
				`https://www.youtube.com/oembed?url=${encodeURIComponent(
					`https://www.youtube.com/watch?v=${videoId}`
				)}&format=json`,
				{ headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) }
			);
			if (oe.ok) {
				const j = await oe.json();
				return {
					videoId,
					title: j.title || "YouTube Audio",
					channel: j.author_name || "-",
					channelUrl: j.author_url || "",
					duration: "-",
					seconds: 0,
					views: 0,
					ago: "-",
					description: "",
					url: `https://www.youtube.com/watch?v=${videoId}`,
					thumbnail:
						j.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
				};
			}
		} catch {
			/* fallback minimal */
		}

		return {
			videoId,
			title: "YouTube Audio",
			channel: "-",
			channelUrl: "",
			duration: "-",
			seconds: 0,
			views: 0,
			ago: "-",
			description: "",
			url: `https://www.youtube.com/watch?v=${videoId}`,
			thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
		};
	}

	return await searchKeyword(queryOrUrl);
}

/* audio fetch util */

async function fetchAudioBuffer(url, extraHeaders = {}) {
	const res = await fetch(url, {
		headers: { "User-Agent": UA, ...extraHeaders },
		redirect: "follow",
		signal: AbortSignal.timeout(MEDIA_TIMEOUT),
	});
	if (!res.ok) throw new Error(`unduh audio HTTP ${res.status}`);

	const ct = res.headers.get("content-type") || "";
	if (/text\/html|application\/json|text\/plain/i.test(ct)) {
		throw new Error(`respons bukan audio (${ct || "unknown"})`);
	}

	const cl = Number(res.headers.get("content-length") || 0);
	if (cl && cl > MAX_BYTES) {
		throw new Error(`ukuran kegedean (${fmtBytes(cl)})`);
	}

	const buffer = Buffer.from(await res.arrayBuffer());
	if (buffer.length < MIN_AUDIO_BYTES) throw new Error("file audio kecil / korup");
	if (buffer.length > MAX_BYTES) {
		throw new Error(`ukuran kegedean (${fmtBytes(buffer.length)})`);
	}

	return {
		buffer,
		mimetype: /^audio\//i.test(ct) ? ct.split(";")[0] : "audio/mpeg",
	};
}

/* mirror 1: notube */

async function downloadViaNotube(videoUrl) {
	const headers = {
		"Content-Type": "application/x-www-form-urlencoded",
		Origin: NOTUBE_ORIGIN,
		Referer: `${NOTUBE_ORIGIN}/`,
		"User-Agent": UA,
	};

	const r1 = await fetch(`${NOTUBE_HOST}/recover_weight.php`, {
		method: "POST",
		headers,
		body: new URLSearchParams({ url: videoUrl, format: "mp3", lang: "id" }).toString(),
		signal: AbortSignal.timeout(REQ_TIMEOUT),
	});
	if (!r1.ok) throw new Error(`notube weight HTTP ${r1.status}`);
	const d1 = await r1.json();
	if (!d1?.token) throw new Error("notube tidak mengembalikan token");

	const r2 = await fetch(`${NOTUBE_HOST}/recover_file.php?lang=id`, {
		method: "POST",
		headers,
		body: new URLSearchParams({
			url: videoUrl,
			format: "mp3",
			name_mp4: d1.name_mp4 || "audio.mp4",
			lang: "id",
			token: d1.token,
			subscribe: "0",
			kr: "",
		}).toString(),
		signal: AbortSignal.timeout(45000),
	});
	if (!r2.ok) throw new Error(`notube convert HTTP ${r2.status}`);
	const d2 = await r2.json();
	if (d2?.retour !== "OK") throw new Error("notube gagal konversi ke MP3");

	const pageRes = await fetch(
		`${NOTUBE_PAGE}/id/download?token=${encodeURIComponent(d1.token)}`,
		{
			headers: { "User-Agent": UA, Referer: `${NOTUBE_ORIGIN}/` },
			signal: AbortSignal.timeout(REQ_TIMEOUT),
		}
	);
	if (!pageRes.ok) throw new Error(`notube page HTTP ${pageRes.status}`);
	const html = await pageRes.text();

	const match =
		html.match(/href="(https?:\/\/[^"]*download\.php\?[^"]*token=[^"]*)"/i) ||
		html.match(/https?:\/\/[a-z0-9.-]*notube\.net\/download\.php\?[^"'\s<]+/i);
	const dlUrl = match ? (match[1] || match[0]).replace(/&amp;/g, "&") : null;
	if (!dlUrl) throw new Error("link download MP3 notube tidak ditemukan");

	const audio = await fetchAudioBuffer(dlUrl, { Referer: `${NOTUBE_PAGE}/` });
	return { ...audio, source: "notube" };
}

/* mirror 2: apioval */

async function downloadViaApiOval(queryOrUrl, apiKey) {
	if (!apiKey) throw new Error("API key apioval kosong (config.apiKey)");

	const api =
		`https://apioval.vercel.app/api/play?q=${encodeURIComponent(queryOrUrl)}` +
		`&apikey=${encodeURIComponent(apiKey)}`;

	const res = await fetch(api, {
		headers: { "User-Agent": UA },
		signal: AbortSignal.timeout(45000),
	});
	if (!res.ok) throw new Error(`apioval HTTP ${res.status}`);

	const json = await res.json();
	if (json?.ok === false || json?.status === false) {
		throw new Error(json?.message || json?.error || "apioval menolak");
	}
	if (!json?.audio) throw new Error("apioval tidak mengembalikan link audio");

	const audio = await fetchAudioBuffer(json.audio, {
		Referer: "https://apioval.vercel.app/",
	});
	return { ...audio, source: "apioval" };
}

/* mirror 3: axtra */

async function downloadViaAxtra(videoUrl) {
	const endpoint = `${AXTRA}/api/youtube/download?url=${encodeURIComponent(videoUrl)}`;
	const res = await fetch(endpoint, {
		headers: { "User-Agent": UA, Accept: "application/json" },
		signal: AbortSignal.timeout(REQ_TIMEOUT),
	});
	if (!res.ok) throw new Error(`axtra HTTP ${res.status}`);
	const json = await res.json();

	const audioUrl = findAudioUrl(json);
	if (!audioUrl) throw new Error("axtra tidak mengembalikan link audio");

	const audio = await fetchAudioBuffer(audioUrl);
	return { ...audio, source: "axtra" };
}

/* mirror 4: nexray */

async function downloadViaNexray(videoUrl) {
	const endpoint = `${NEXRAY}/download/youtube/audio?url=${encodeURIComponent(videoUrl)}`;
	const res = await fetch(endpoint, {
		headers: { "User-Agent": UA, Accept: "application/json" },
		signal: AbortSignal.timeout(REQ_TIMEOUT),
	});
	if (!res.ok) throw new Error(`nexray HTTP ${res.status}`);
	const json = await res.json();

	const audioUrl = findAudioUrl(json);
	if (!audioUrl) throw new Error("nexray tidak mengembalikan link audio");

	const audio = await fetchAudioBuffer(audioUrl);
	return { ...audio, source: "nexray" };
}

function findAudioUrl(obj, depth = 0) {
	if (!obj || depth > 6) return null;
	if (typeof obj === "string") {
		if (/^https?:\/\//i.test(obj) && /\.(mp3|m4a|opus|ogg|webm)(\?|$)/i.test(obj)) {
			return obj;
		}
		return null;
	}
	if (Array.isArray(obj)) {
		for (const item of obj) {
			const hit = findAudioUrl(item, depth + 1);
			if (hit) return hit;
		}
		return null;
	}
	if (typeof obj === "object") {
		for (const [k, v] of Object.entries(obj)) {
			if (/audio|mp3/i.test(k) && typeof v === "string" && /^https?:\/\//i.test(v)) {
				return v;
			}
		}
		for (const v of Object.values(obj)) {
			const hit = findAudioUrl(v, depth + 1);
			if (hit) return hit;
		}
	}
	return null;
}

/* chain runner */

async function downloadYouTubeMp3(meta, apiKey) {
	const errors = [];

	try {
		return await downloadViaNotube(meta.url);
	} catch (e) {
		errors.push(`notube: ${e.message}`);
	}

	if (apiKey) {
		try {
			return await downloadViaApiOval(
				meta.title !== "YouTube Audio"
					? `${meta.title} ${meta.channel}`.trim()
					: meta.url,
				apiKey
			);
		} catch (e) {
			errors.push(`apioval: ${e.message}`);
		}
	}

	try {
		return await downloadViaAxtra(meta.url);
	} catch (e) {
		errors.push(`axtra: ${e.message}`);
	}

	try {
		return await downloadViaNexray(meta.url);
	} catch (e) {
		errors.push(`nexray: ${e.message}`);
	}

	throw new Error(errors.join("\n"));
}

/* ffprobe */

async function probeAudio(buffer) {
	const tmpPath = path.join(
		os.tmpdir(),
		`play_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp3`
	);
	try {
		await fs.promises.writeFile(tmpPath, buffer);
		const { stdout } = await execFileAsync(
			"ffprobe",
			["-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", tmpPath],
			{ timeout: 10000 }
		);
		const info = JSON.parse(stdout || "{}");
		const stream = Array.isArray(info.streams)
			? info.streams.find((s) => s.codec_type === "audio") || info.streams[0]
			: null;
		const fmt = info.format || {};
		const bitrateNum = Number(stream?.bit_rate || fmt.bit_rate || 0);
		const sampleRateNum = Number(stream?.sample_rate || 0);
		const channelsNum = Number(stream?.channels || 0);
		const durationNum = Number(fmt.duration || stream?.duration || 0);

		return {
			codec: stream?.codec_name ? String(stream.codec_name).toUpperCase() : "MP3",
			bitrate: bitrateNum ? `${Math.round(bitrateNum / 1000)} kbps` : "-",
			sampleRate: sampleRateNum ? `${sampleRateNum} Hz` : "-",
			channels:
				channelsNum === 2
					? "Stereo"
					: channelsNum === 1
					? "Mono"
					: channelsNum
					? `${channelsNum} ch`
					: "-",
			durationActual: durationNum ? fmtDur(durationNum) : "-",
			sizeText: fmtBytes(buffer.length),
		};
	} catch {
		return {
			codec: "MP3",
			bitrate: "-",
			sampleRate: "-",
			channels: "-",
			durationActual: "-",
			sizeText: fmtBytes(buffer.length),
		};
	} finally {
		await fs.promises.unlink(tmpPath).catch(() => {});
	}
}

/* thumbnail */

async function fetchThumbnailBuffer(url) {
	if (!url) return null;
	try {
		const res = await fetch(url, {
			headers: { "User-Agent": UA },
			signal: AbortSignal.timeout(10000),
		});
		if (!res.ok) return null;
		const buf = Buffer.from(await res.arrayBuffer());
		return buf.length > 1000 ? buf : null;
	} catch {
		return null;
	}
}

async function prepareAdThumbnail(thumbBuf) {
	if (!Buffer.isBuffer(thumbBuf) || thumbBuf.length === 0) return undefined;
	try {
		const sharpMod = await import("sharp");
		const sharp = sharpMod.default || sharpMod;
		return await sharp(thumbBuf)
			.resize(480, 270, { fit: "cover" })
			.jpeg({ quality: 80 })
			.toBuffer();
	} catch {
		return thumbBuf;
	}
}

/* caption */

function buildDetailCaption(meta, tech, source) {
	const desc = meta.description
		? meta.description.replace(/\s+/g, " ").slice(0, 150) +
		  (meta.description.length > 150 ? "..." : "")
		: "";

	const lines = [
		`*PLAY — MP3*`,
		``,
		`🎵 *Judul* : ${meta.title}`,
		`📺 *Channel* : ${meta.channel}`,
		`🆔 *Video ID* : ${meta.videoId}`,
		`⏱️ *Durasi* : ${meta.duration !== "-" ? meta.duration : tech.durationActual}${
			meta.seconds ? ` (${meta.seconds} detik)` : ""
		}`,
		`👁️ *Views* : ${fmtNum(meta.views)}`,
		`📅 *Diunggah* : ${meta.ago}`,
		`🔗 *Link* : ${meta.url}`,
		``,
		`*Detail Audio*`,
		`• Format : ${tech.codec}`,
		`• Bitrate : ${tech.bitrate}`,
		`• Sample Rate : ${tech.sampleRate}`,
		`• Channel : ${tech.channels}`,
		`• Ukuran : ${tech.sizeText}`,
		`• Sumber : ${source}`,
	];

	if (desc) lines.push("", `*Deskripsi*`, desc);
	return lines.join("\n");
}

function buildListText(origQuery, searchQuery, results, fallbackUnfiltered) {
	const lines = [`*PLAY SEARCH — ${origQuery}*`];
	if (searchQuery && searchQuery.toLowerCase() !== origQuery.toLowerCase()) {
		lines.push(`_query: ${searchQuery}_`);
	}
	lines.push(`_diurutkan: terbanyak views (terpopuler)_`);
	if (fallbackUnfiltered) {
		lines.push(`_catatan: tidak ada hasil dalam rentang durasi 10s-20m, ini daftar asli_`);
	}
	lines.push("");

	results.forEach((v, i) => {
		lines.push(`*${i + 1}.* ${v.title.slice(0, 90)}`);
		lines.push(`   ⏱ ${v.duration} · 👤 ${v.channel} · 👁 ${fmtNum(v.views)}`);
		lines.push(`   🔗 ${v.url}`);
		lines.push("");
	});

	lines.push(`_Ketik:_`);
	lines.push(`• \`.play ${origQuery} --pick N\` _(unduh hasil ke-N)_`);
	lines.push(`• \`.play <url-youtube>\` _(unduh link langsung)_`);
	return lines.join("\n");
}

/* prefix resolver */

function resolveCmdArg(ctx) {
	const prefix = String(ctx.usedPrefix || ctx.config?.prefix || "x").toLowerCase();
	const known = ["play", "mp3", "song"];

	let cmd = "";
	if (typeof ctx.command === "string" && ctx.command.trim()) {
		cmd = ctx.command.trim().toLowerCase();
	} else {
		const raw = String(
			ctx.m?.body ||
				ctx.m?.text ||
				ctx.m?.message?.conversation ||
				ctx.m?.message?.extendedTextMessage?.text ||
				""
		).trim();
		const first = (raw.split(/\s+/)[0] || "").replace(/^[^\p{L}\p{N}_]+/u, "").toLowerCase();
		if (first) {
			let stripped = first;
			if (prefix && stripped.startsWith(prefix)) stripped = stripped.slice(prefix.length);
			if (known.includes(stripped)) cmd = stripped;
			else if (known.includes(first)) cmd = first;
		}
	}

	let arg = String(ctx.text || "").trim();
	if (arg) {
		const firstTok = arg.split(/\s+/)[0].replace(/^[^\p{L}\p{N}_]+/u, "").toLowerCase();
		let stripped = firstTok;
		if (prefix && stripped.startsWith(prefix)) stripped = stripped.slice(prefix.length);
		if (known.includes(firstTok) || known.includes(stripped)) {
			arg = arg.split(/\s+/).slice(1).join(" ").trim();
		}
	}

	if (!arg) {
		const raw = String(
			ctx.m?.body ||
				ctx.m?.text ||
				ctx.m?.message?.conversation ||
				ctx.m?.message?.extendedTextMessage?.text ||
				""
		).trim();
		if (/^https?:\/\//i.test(raw)) arg = raw;
		else {
			const toks = raw.split(/\s+/);
			if (toks.length > 1) arg = toks.slice(1).join(" ").trim();
		}
	}

	return { cmd, arg };
}

/* usage */

function usage(prefix = ".") {
	return [
		"*PLAY — YouTube MP3 Player*",
		"_credits: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b_",
		"",
		`• ${prefix}play <url>                 _(unduh link langsung)_`,
		`• ${prefix}play <keyword>             _(search "lagu <keyword>", ambil terpopuler)_`,
		`• ${prefix}play <keyword> --list 5    _(tampilkan 5 hasil urut views)_`,
		`• ${prefix}play <keyword> --pick 2    _(unduh hasil ke-2 terpopuler)_`,
		`• ${prefix}play <url> --doc           _(kirim sebagai dokumen)_`,
		`• ${prefix}play <url> --vn            _(kirim sebagai voice note)_`,
		"",
		"Filter durasi 10s-20m, sort views desc biar yang ke-pick versi populer.",
		"Mirror: notube → apioval → axtra → nexray",
	].join("\n");
}

/* plugin */

export default {
	cmd: ["play", "mp3", "song"],
	kategori: "Downloader",
	desk: "YouTube MP3 player — sort popularitas, filter durasi, multi-mirror",
	run: async (ctx) => {
		const { sock, m, jid, config, balas, h } = ctx;
		const prefix = config?.prefix || ".";
		const { cmd, arg } = resolveCmdArg(ctx);

		if (!cmd) return balas(usage(prefix));
		if (!arg) return balas(usage(prefix));

		const opts = parseInput(arg);

		if (!opts.query) {
			return balas(
				`Masukkan URL atau judul lagu!\n\n` +
					`Contoh:\n` +
					`• ${prefix}play bernaung\n` +
					`• ${prefix}play https://youtu.be/5DVbgd-c3m8\n` +
					`• ${prefix}play jakarta --list 5\n` +
					`• ${prefix}play jakarta --pick 2\n` +
					`• ${prefix}play https://youtu.be/5DVbgd-c3m8 --doc\n` +
					`• ${prefix}play https://youtu.be/5DVbgd-c3m8 --vn`
			);
		}

		await h?.reaksi?.(sock, jid, m, "⏳");

		try {
			const meta = await resolveVideoMeta(opts.query);
			if (!meta) {
				await h?.reaksi?.(sock, jid, m, "❌");
				return balas(`Lagu/video "${opts.query}" tidak ditemukan di YouTube.`);
			}

			// keyword + --list -> tampilkan daftar urut popularitas
			if (meta.results && opts.listCount > 0) {
				const list = meta.results.slice(0, opts.listCount);
				await sock.sendMessage(jid, {
					text: buildListText(
						opts.query,
						meta.searchQuery || opts.query,
						list,
						meta.fallbackUnfiltered
					),
				}, { quoted: m });
				await h?.reaksi?.(sock, jid, m, "✅");
				return;
			}

			// keyword tanpa --list -> pick default 1 (terpopuler)
			let chosen;
			if (meta.results) {
				const idx = Math.max(1, Math.min(meta.results.length, opts.pick)) - 1;
				chosen = meta.results[idx];
				if (!chosen) throw new Error(`hasil ke-${opts.pick} tidak ada`);
			} else {
				chosen = meta;
			}

			if (chosen.seconds && chosen.seconds > MAX_DURATION_SEC) {
				throw new Error(
					`Video ${fmtDur(chosen.seconds)} kemungkinan besar MP3-nya >60 MB. ` +
					`Pilih video lain atau pakai link yang lebih pendek.`
				);
			}

			const [audio, thumbBuf] = await Promise.all([
				downloadYouTubeMp3(chosen, config?.apiKey),
				fetchThumbnailBuffer(chosen.thumbnail),
			]);

			const tech = await probeAudio(audio.buffer);
			const caption = buildDetailCaption(chosen, tech, audio.source);

			if (thumbBuf) {
				await sock.sendMessage(jid, { image: thumbBuf, caption }, { quoted: m });
			} else {
				await sock.sendMessage(jid, { text: caption }, { quoted: m });
			}

			const adThumb = await prepareAdThumbnail(thumbBuf);
			const adReply = {
				title: chosen.title.slice(0, 80),
				body: `${chosen.channel} • ${tech.bitrate} • ${tech.sizeText}`,
				...(adThumb ? { thumbnail: adThumb } : {}),
				thumbnailUrl: chosen.thumbnail,
				mediaUrl: chosen.url,
				sourceUrl: chosen.url,
				mediaType: 1,
				renderLargerThumbnail: true,
			};

			const fileName = `${safeName(chosen.title, "audio")}.mp3`;

			const audioMsg = opts.asDoc
				? {
						document: audio.buffer,
						mimetype: "audio/mpeg",
						fileName,
						...(adThumb ? { jpegThumbnail: adThumb } : {}),
						contextInfo: { externalAdReply: adReply },
				  }
				: {
						audio: audio.buffer,
						mimetype: "audio/mpeg",
						ptt: opts.asVn,
						fileName,
						contextInfo: { externalAdReply: adReply },
				  };

			await sock.sendMessage(jid, audioMsg, { quoted: m });
			await h?.reaksi?.(sock, jid, m, "✅");
		} catch (e) {
			console.error("play error:", e);
			await h?.reaksi?.(sock, jid, m, "❌").catch(() => {});
			return balas(`Gagal memproses MP3:\n\n${e.message || "Terjadi kesalahan"}`);
		}
	},
};
