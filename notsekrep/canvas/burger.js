/**
 * Name: Hamburger Meme
 * Creator: VaLen
 * Credit: Daxx https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * Sumber: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * Note: Eror? fix sendiri ya
 */
// plugins/maker/burger.js - format plugin sora-bot, logika render hamburger.cjs tidak diubah
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { downloadContentFromMessage } = require("@whiskeysockets/baileys");

const RENDER_SCRIPT = "// MARIN \u2014 hasil convert snippet \"Meme-hamburger\" (Canvas) dari gist.ditzzzx.my.id\n// Command: .hamburger | Entry: function main\n/* ================= CONFIG GAMBAR YANG DIGANTI-GANTI =================*/\n/* Cara pakai: isi salah satu dari ini:*/\n/*   - URL full  : 'https://contoh.com/foto.jpg'*/\n/*   - path lokal: 'hamburger/foto-baru.jpg'  (relatif ke folder project / script ini)*/\n/*                atau 'C:\\\\folder\\\\foto.jpg' / 'pembeli.jpg' (dicari di folder hamburger/)*/\n/* Pembeli = karakter di scene restoran (scene 1 & 3).*/\nconst PEMBELI_URL = process.env.MARIN_INPUT_FILE || (/^https?:\\/\\//i.test(process.env.MARIN_INPUT || '') ? process.env.MARIN_INPUT : 'https://cdn.jsdelivr.net/gh/Napoleon-Fibonacci/assets@main/hamburger/pembeli.jpg'); /* foto kiriman user jadi pembeli, kalau tidak ada pakai default */\n/* Kasir = karakter di belakang konter (scene 2).*/\nconst KASIR_URL = 'https://cdn.jsdelivr.net/gh/Napoleon-Fibonacci/assets@main/hamburger/kasir.png'; /*  untuk di ubah */\n/* ======================================================================*/\n\nconst fs = require('fs');\nconst path = require('path');\nconst { spawn } = require('child_process');\nconst { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');\n\nconst FPS = 60;\nconst WIDTH = 1080;\nconst HEIGHT = 1080;\nconst TOTAL_FRAMES = 546; /*  9.10s */\n\n/* Asset & output paths*/\nconst ROOT = __dirname;\nconst CUSTOM_DIR = path.join(ROOT, 'hamburger');\nconst TEMPLATE_DIR = path.join(ROOT, 'hamburger-meme', 'public', 'assets');\nconst OUT_MP4 = path.join(ROOT, 'hamburger-meme', 'out', 'hamburger-meme.mp4');\n\n/* CDN (jsDelivr) \u2014 semua aset bisa diambil tanpa file lokal.*/\nconst CDN_BASE = 'https://cdn.jsdelivr.net/gh/Napoleon-Fibonacci/assets@main/hamburger';\nconst ASSET_URL = {\n  'bg-dining.png': `${CDN_BASE}/bg-dining.png`,\n  'fg-dining.png': `${CDN_BASE}/fg-dining.png`,\n  'bg-counter.png': `${CDN_BASE}/bg-counter.png`,\n  'fg-counter.png': `${CDN_BASE}/fg-counter.png`,\n  'burger.png': `${CDN_BASE}/burger.png`,\n  'soda.png': `${CDN_BASE}/soda.png`,\n  'audio.m4a': `${CDN_BASE}/audio.m4a`,\n};\n\n/* Ambil asset: pakai file lokal bila ada (offline), kalau tidak fetch dari CDN.*/\nasync function loadBuffer(name) {\n  for (const p of [path.join(ROOT, 'hamburger', name), path.join(TEMPLATE_DIR, name)]) {\n    if (fs.existsSync(p)) return fs.readFileSync(p);\n  }\n  console.log('Downloading from CDN:', name);\n  const res = await fetch(ASSET_URL[name] || `${CDN_BASE}/${name}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });\n  if (!res.ok) throw new Error(`CDN gagal ${name}: HTTP ${res.status}`);\n  return Buffer.from(await res.arrayBuffer());\n}\n\n/* Daftarkan font caption (Arial) ke canvas.*/\nasync function registerCaptionFont() {\n  for (const f of ['arial.ttf', 'arialbd.ttf']) {\n    const buf = await loadBuffer(`font/${f}`);\n    if (!GlobalFonts.register(buf, 'Arial')) console.warn('Font gagal didaftarkan:', f);\n  }\n}\n\n/* Muat gambar dari URL full ATAU path lokal (config PEMBELI_URL / KASIR_URL).*/\n/* Path lokal dicoba berurutan: apa adanya, relatif ROOT, lalu di folder hamburger/.*/\nasync function loadImageFromConfig(src, localFallback) {\n  const isUrl = /^https?:\\/\\//i.test(src);\n  if (isUrl) {\n    for (let attempt = 1; attempt <= 3; attempt++) {\n      try {\n        console.log('Downloading image:', src);\n        const res = await fetch(src, { headers: { 'User-Agent': 'Mozilla/5.0' } });\n        if (!res.ok) throw new Error(`HTTP ${res.status} ambil ${src}`);\n        return await loadImage(Buffer.from(await res.arrayBuffer()));\n      } catch (e) {\n        if (attempt < 3) {\n          console.warn(`Gagal ambil URL (coba lagi ${attempt}/3): ${src}`);\n          continue;\n        }\n        const local = path.join(ROOT, 'hamburger', localFallback);\n        if (fs.existsSync(local)) {\n          console.warn(`Gagal ambil URL, pakai file lokal: ${localFallback}`);\n          return loadImage(local);\n        }\n        throw e;\n      }\n    }\n  }\n  const candidates = [\n    path.resolve(src),\n    path.join(ROOT, src),\n    path.join(ROOT, 'hamburger', src),\n  ];\n  const found = candidates.find((p) => fs.existsSync(p));\n  if (!found) throw new Error(`File gambar tidak ditemukan: ${src}`);\n  console.log('Loading local image:', found);\n  return loadImage(found);\n}\n\nasync function loadAsset(name) {\n  const local = path.join(ROOT, 'hamburger', name);\n  const localTemplate = path.join(TEMPLATE_DIR, name);\n  if (fs.existsSync(local)) return loadImage(local);\n  if (fs.existsSync(localTemplate)) return loadImage(localTemplate);\n  console.log('Downloading from CDN:', name);\n  return loadImage(await loadBuffer(name));\n}\n\nasync function fetchAssetBuffer(name) {\n  return loadBuffer(name);\n}\n\nfunction clamp(v, min, max) {\n  return Math.max(min, Math.min(max, v));\n}\n\nfunction easeOutBack(t) {\n  const c1 = 1.70158;\n  const c3 = c1 + 1;\n  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);\n}\n\n/* Smooth bell-shaped vertical hop at a specific center time (seconds)*/\nfunction hopPulse(timeSec, centerSec, halfWidthSec = 0.28, heightPx = 22) {\n  const dist = Math.abs(timeSec - centerSec);\n  if (dist >= halfWidthSec) return { dy: 0, scale: 1 };\n  const t = Math.cos((dist / halfWidthSec) * (Math.PI / 2));\n  const smooth = t * t;\n  return {\n    dy: -smooth * heightPx,\n    scale: 1 + smooth * 0.02,\n  };\n}\n\n/* Draw image with CSS object-fit: cover inside target rectangle*/\nfunction drawCover(ctx, img, x, y, w, h) {\n  const imgRatio = img.width / img.height;\n  const boxRatio = w / h;\n  let sx = 0, sy = 0, sw = img.width, sh = img.height;\n  if (imgRatio > boxRatio) {\n    sw = img.height * boxRatio;\n    sx = (img.width - sw) / 2;\n  } else {\n    sh = img.width / boxRatio;\n    sy = (img.height - sh) / 2;\n  }\n  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);\n}\n\nfunction drawCaption(ctx, text, popProgress = 1) {\n  if (!text) return;\n  const scale = 0.88 + 0.12 * easeOutBack(clamp(popProgress, 0, 1));\n  ctx.save();\n  ctx.translate(WIDTH / 2, HEIGHT - 85);\n  ctx.scale(scale, scale);\n  ctx.font = 'bold 70px Arial, sans-serif';\n  ctx.textAlign = 'center';\n  ctx.textBaseline = 'middle';\n  ctx.lineJoin = 'round';\n  ctx.miterLimit = 2;\n  ctx.shadowColor = 'rgba(0,0,0,0.65)';\n  ctx.shadowBlur = 8;\n  ctx.shadowOffsetY = 3;\n  ctx.lineWidth = 10;\n  ctx.strokeStyle = '#000000';\n  ctx.strokeText(text, 0, 0);\n  ctx.shadowColor = 'transparent';\n  ctx.fillStyle = '#FFFFFF';\n  ctx.fillText(text, 0, 0);\n  ctx.restore();\n}\n\nfunction drawSlotCharacter(ctx, img, box, dx = 0, dy = 0, scale = 1) {\n  const pivotX = box.x + box.w / 2;\n  const pivotY = box.y + box.h;\n  ctx.save();\n  ctx.translate(pivotX + dx, pivotY + dy);\n  ctx.scale(scale, scale);\n  ctx.translate(-pivotX, -pivotY);\n  drawCover(ctx, img, box.x, box.y, box.w, box.h);\n  ctx.restore();\n}\n\nfunction drawBubble(ctx, img, scale, alpha = 1) {\n  if (scale <= 0.001 || alpha <= 0.001) return;\n  const size = 540;\n  const x = WIDTH - size + 5;\n  const y = 5;\n  const pivotX = x + size * 0.35;\n  const pivotY = y + size * 0.85;\n\n  ctx.save();\n  ctx.globalAlpha = alpha;\n  ctx.translate(pivotX, pivotY);\n  ctx.scale(scale, scale);\n  ctx.translate(-pivotX, -pivotY);\n  ctx.drawImage(img, x, y, size, size);\n  ctx.restore();\n}\n\nasync function main() {\n  fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });\n  await registerCaptionFont();\n\n  const [bgDining, fgDining, bgCounter, fgCounter, pembeli, kasir, burger, soda] =\n    await Promise.all([\n      loadAsset('bg-dining.png'),\n      loadAsset('fg-dining.png'),\n      loadAsset('bg-counter.png'),\n      loadAsset('fg-counter.png'),\n      loadImageFromConfig(PEMBELI_URL, 'pembeli.jpg'),\n      loadImageFromConfig(KASIR_URL, 'kasir.png'),\n      loadAsset('burger.png'),\n      loadAsset('soda.png'),\n    ]);\n\n  const audioBuffer = await fetchAssetBuffer('audio.m4a');\n  const audioPath = path.join(ROOT, '.audio-cache.m4a');\n  fs.writeFileSync(audioPath, audioBuffer);\n\n  /* Placement boxes matching the template foreground counters*/\n  const PEMBELI_BOX = { x: 242, y: 230, w: 592, h: 745 };\n  const KASIR_BOX = { x: 240, y: 175, w: 520, h: 660 };\n\n  const canvas = createCanvas(WIDTH, HEIGHT);\n  const ctx = canvas.getContext('2d');\n\n  const ffmpeg = spawn(\n    'ffmpeg',\n    [\n      '-y',\n      '-f', 'rawvideo',\n      '-pix_fmt', 'rgba',\n      '-s', `${WIDTH}x${HEIGHT}`,\n      '-r', String(FPS),\n      '-i', 'pipe:0',\n      '-i', audioPath,\n      '-c:v', 'libx264',\n      '-preset', 'fast',\n      '-crf', '18',\n      '-pix_fmt', 'yuv420p',\n      '-c:a', 'copy',\n      '-shortest',\n      OUT_MP4,\n    ],\n    { stdio: ['pipe', 'inherit', 'pipe'] }\n  );\n\n  let stderr = '';\n  ffmpeg.stderr.on('data', (d) => { stderr += d.toString(); });\n\n  for (let f = 0; f < TOTAL_FRAMES; f++) {\n    const t = f / FPS;\n    ctx.clearRect(0, 0, WIDTH, HEIGHT);\n\n    if (f < 267) {\n      /* Scene 1: Dining Room (0.00s - 4.45s)*/\n      ctx.drawImage(bgDining, 0, 0, WIDTH, HEIGHT);\n\n      const introT = clamp(f / 28, 0, 1);\n      const introEase = 1 - Math.pow(1 - introT, 4);\n      const introSlide = (1 - introEase) * 420;\n      const dx = Math.sin(t * 2.2) * 12;\n      const h1 = hopPulse(t, 1.0, 0.30, 22);\n      const h2 = hopPulse(t, 2.7, 0.28, 22);\n      const h3 = hopPulse(t, 3.5, 0.28, 22);\n      const dy = introSlide + h1.dy + h2.dy + h3.dy;\n      const scale = h1.scale * h2.scale * h3.scale;\n      drawSlotCharacter(ctx, pembeli, PEMBELI_BOX, dx, dy, scale);\n\n      ctx.drawImage(fgDining, 0, 0, WIDTH, HEIGHT);\n\n      if (f >= 69 && f < 141) {\n        const popIn = easeOutBack(clamp((f - 69) / 10, 0, 1));\n        const popOut = f >= 134 ? 1 - (1 - Math.pow(1 - clamp((f - 134) / 7, 0, 1), 3)) : 1;\n        drawBubble(ctx, burger, popIn * (f >= 134 ? 1 - Math.pow(clamp((f - 134) / 7, 0, 1), 2) : 1), 1);\n      } else if (f >= 189) {\n        const popIn = easeOutBack(clamp((f - 189) / 10, 0, 1));\n        const popOut = f >= 258 ? 1 - Math.pow(clamp((f - 258) / 9, 0, 1), 2) : 1;\n        drawBubble(ctx, burger, popIn * popOut, 1);\n      }\n\n      if (f < 9) {\n        /* blank*/\n      } else if (f < 27) {\n        drawCaption(ctx, 'I', (f - 9) / 8);\n      } else if (f < 69) {\n        drawCaption(ctx, 'I WANT', (f - 27) / 8);\n      } else if (f < 141) {\n        drawCaption(ctx, 'A HAMBURGER', (f - 69) / 8);\n      } else if (f < 189) {\n        drawCaption(ctx, 'PLEASE SIR!', (f - 141) / 8);\n      } else {\n        drawCaption(ctx, 'A HAMBURGER!', (f - 189) / 8);\n      }\n    } else if (f < 405) {\n      /* Scene 2: Cashier (4.45s - 6.75s) - completely still behind counter*/\n      const sf = f - 267;\n      ctx.drawImage(bgCounter, 0, 0, WIDTH, HEIGHT);\n      drawSlotCharacter(ctx, kasir, KASIR_BOX, 0, 0, 1);\n      ctx.drawImage(fgCounter, 0, 0, WIDTH, HEIGHT);\n\n      const dots = sf < 38 ? '.' : sf < 76 ? '.  .' : '.  .  .';\n      ctx.save();\n      ctx.font = 'bold 70px Arial, sans-serif';\n      ctx.textAlign = 'left';\n      ctx.textBaseline = 'middle';\n      ctx.lineJoin = 'round';\n      ctx.shadowColor = 'rgba(0,0,0,0.65)';\n      ctx.shadowBlur = 8;\n      ctx.shadowOffsetY = 3;\n      ctx.lineWidth = 10;\n      ctx.strokeStyle = '#000000';\n      ctx.strokeText(dots, 735, 510);\n      ctx.shadowColor = 'transparent';\n      ctx.fillStyle = '#FFFFFF';\n      ctx.fillText(dots, 735, 510);\n      ctx.restore();\n    } else {\n      /* Scene 3: Dining Room Again (6.75s - 9.10s)*/\n      const sf = f - 405;\n      ctx.drawImage(bgDining, 0, 0, WIDTH, HEIGHT);\n\n      const dx = Math.sin(t * 2.2) * 10;\n      const h4 = hopPulse(t, 7.0, 0.28, 22);\n      const h5 = hopPulse(t, 8.0, 0.24, 16);\n      drawSlotCharacter(ctx, pembeli, PEMBELI_BOX, dx, h4.dy + h5.dy, h4.scale * h5.scale);\n\n      ctx.drawImage(fgDining, 0, 0, WIDTH, HEIGHT);\n\n      const switchFrame = 72; /*  7.95s */\n      if (sf < switchFrame) {\n        const popIn = easeOutBack(clamp(sf / 10, 0, 1));\n        const preShrink =\n          sf >= switchFrame - 7\n            ? 1 - 0.82 * Math.pow(clamp((sf - (switchFrame - 7)) / 7, 0, 1), 2)\n            : 1;\n        drawBubble(ctx, burger, popIn * preShrink, 1);\n        drawCaption(ctx, 'HAMBURGER', sf / 8);\n      } else {\n        const ssf = sf - switchFrame;\n        const popOutSoda = 0.18 + 0.82 * easeOutBack(clamp(ssf / 12, 0, 1));\n        const cross = clamp(ssf / 4, 0, 1);\n        if (cross < 1) {\n          drawBubble(ctx, burger, popOutSoda, 1 - cross);\n        }\n        drawBubble(ctx, soda, popOutSoda, cross);\n        drawCaption(ctx, 'AND SODA :3', ssf / 8);\n      }\n    }\n\n    const buf = canvas.data();\n    if (!ffmpeg.stdin.write(buf)) {\n      await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));\n    }\n  }\n\n  ffmpeg.stdin.end();\n  await new Promise((resolve, reject) => {\n    ffmpeg.on('close', (code) => {\n      if (code === 0) resolve();\n      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-500)}`));\n    });\n  });\n\n  console.log('Rendered successfully:', OUT_MP4);\n}\n\n;\n// ===== MARIN runner footer (hasil convert, jangan edit manual) =====\nconst __marinInput = process.env.MARIN_INPUT || \"\";\nconst __marinFile = process.env.MARIN_INPUT_FILE || \"\";\nfunction __marinArgs() { return __marinInput.split(/\\s+/).filter(Boolean); }\nasync function __marinCallExported() {\n  const exp = (typeof module !== \"undefined\" && module.exports) ? module.exports : null;\n  const obj = exp && typeof exp === \"object\" ? exp : null;\n  if (!obj) throw new Error(\"Export snippet kosong\");\n  const __arg = (process.env.MARIN_INPUT_TYPE === \"media\" || process.env.MARIN_INPUT_TYPE === \"text-media\")\n    ? (__marinFile || __marinInput) : (__marinInput || __marinFile);\n  if (obj.actions && typeof obj.actions === \"object\") {\n    const acts = Object.entries(obj.actions).filter(([, v]) => v && typeof v.run === \"function\");\n    if (acts.length) {\n      const cmd = (process.env.MARIN_COMMAND || \"\").toLowerCase();\n      const pick = acts.find(([k]) => cmd.includes(k.toLowerCase()) || k.toLowerCase().includes(cmd)) || acts[0];\n      return await pick[1].run(__arg, { text: __marinInput, file: __marinFile });\n    }\n  }\n  const fns = Object.entries(obj).filter(([, v]) => typeof v === \"function\");\n  if (!fns.length) return obj;\n  const prefer = [];\n  const pick = fns.find(([k]) => prefer.includes(k)) || fns[0];\n  return await pick[1](__arg, { text: __marinInput, file: __marinFile, args: __marinArgs() });\n}\nasync function __marinCallClass(Kls) {\n  const inst = new Kls(__marinInput || undefined);\n  const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(inst)).filter(k => k !== \"constructor\" && typeof inst[k] === \"function\");\n  const pick = methods.find(k => /^(run|main|start|search|download|get|fetch|stalk|info|detail|play|convert|upload|generate|create|make)$/i.test(k)) || methods[0];\n  if (!pick) return inst;\n  return await inst[pick](__marinInput || __marinFile);\n}\nasync function __marinCallHandler(handler) {\n  const fsMod = await import(\"node:fs\");\n  const fakeM = { chat: \"marin@s.whatsapp.net\", sender: \"marin@s.whatsapp.net\", text: __marinInput, key: {}, message: {}, quoted: null, reply: async (t) => console.log(\"__MARIN_RESULT__\" + JSON.stringify(typeof t === \"string\" ? t : t)) };\n  const conn = {\n    user: { id: \"marin@s.whatsapp.net\" },\n    sendMessage: async (jid, content) => {\n      const media = content.image || content.video || content.audio || content.document || content.sticker;\n      if (media && Buffer.isBuffer(media)) {\n        const ext = content.image ? \"png\" : content.video ? \"mp4\" : content.audio ? \"mp3\" : \"bin\";\n        fsMod.writeFileSync(\"output.\" + ext, media);\n        console.log(\"__MARIN_RESULT__\" + JSON.stringify({ Status: true, Result_url: \"output.\" + ext, caption: content.caption || null }));\n      } else if (media && media.url) {\n        console.log(\"__MARIN_RESULT__\" + JSON.stringify({ Status: true, Result_url: media.url, caption: content.caption || null }));\n      } else {\n        console.log(\"__MARIN_RESULT__\" + JSON.stringify(content.text || content.caption || content));\n      }\n      return {};\n    },\n    reply: async (jid, text) => console.log(\"__MARIN_RESULT__\" + JSON.stringify(typeof text === \"string\" ? text : text)),\n    sendFile: async (jid, file) => { const f = Buffer.isBuffer(file) ? (() => { fsMod.writeFileSync(\"output.bin\", file); return \"output.bin\"; })() : (typeof file === \"string\" ? file : (file && file.url) || null); console.log(\"__MARIN_RESULT__\" + JSON.stringify({ Status: true, Result_url: f })); return {}; },\n  };\n  return await handler(fakeM, { conn, text: __marinInput, args: __marinArgs(), command: process.env.MARIN_COMMAND || \"\", usedPrefix: \".\", prefix: \".\", isOwner: true, isAdmin: true, isBotAdmin: true, isGroup: false, participants: [], groupMetadata: null });\n}\n\nasync function __marinEmit(__r) {\n  const fsMod = await import(\"node:fs\");\n  const extDari = (b) => {\n    if (!b || b.length < 4) return \"bin\";\n    if (b[0] === 0x89 && b[1] === 0x50) return \"png\";\n    if (b[0] === 0xff && b[1] === 0xd8) return \"jpg\";\n    if (b.toString(\"ascii\", 0, 4) === \"RIFF\" && b.toString(\"ascii\", 8, 12) === \"WEBP\") return \"webp\";\n    if (b.toString(\"ascii\", 0, 3) === \"GIF\") return \"gif\";\n    if (b.toString(\"ascii\", 4, 8) === \"ftyp\") return \"mp4\";\n    if (b.toString(\"ascii\", 0, 3) === \"ID3\" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return \"mp3\";\n    if (b.toString(\"ascii\", 0, 4) === \"OggS\") return \"ogg\";\n    if (b.toString(\"ascii\", 0, 4) === \"%PDF\") return \"pdf\";\n    return \"bin\";\n  };\n  const tulis = (buf, nama) => {\n    const ext = extDari(buf);\n    const file = (nama || \"output\") + \".\" + ext;\n    fsMod.writeFileSync(file, buf);\n    return file;\n  };\n  const keBuffer = (v) => Buffer.isBuffer(v) ? v\n    : (v instanceof Uint8Array ? Buffer.from(v)\n    : (v && v.type === \"Buffer\" && Array.isArray(v.data) ? Buffer.from(v.data) : null));\n  const bufLangsung = keBuffer(__r);\n  if (bufLangsung) {\n    console.log(\"__MARIN_RESULT__\" + JSON.stringify({ Status: true, Result_url: tulis(bufLangsung) }));\n    return;\n  }\n  let n = 0;\n  const json = JSON.stringify(__r === undefined ? null : __r, (k, v) => {\n    const b = keBuffer(v);\n    if (b) return tulis(b, n++ ? \"output-\" + n : \"output\");\n    return typeof v === \"bigint\" ? String(v) : v;\n  });\n  console.log(\"__MARIN_RESULT__\" + json);\n}\nif (process.env.MARIN_IMPORT_TEST !== \"1\") {\n  (async () => {\n    try {\n      const __r = await main();\n      await __marinEmit(__r);\n    } catch (e) {\n      console.log(\"__MARIN_ERROR__\" + (e && e.message ? e.message : String(e)));\n      process.exitCode = 1;\n    }\n  })();\n}\n";
const jedaUser = new Map();
let renderJalan = false;

async function ambilFoto(m) {
  const utama = m?.message || {};
  const quoted =
    utama?.extendedTextMessage?.contextInfo?.quotedMessage ||
    Object.values(utama).find((v) => v?.contextInfo?.quotedMessage)?.contextInfo?.quotedMessage;
  const node =
    quoted?.imageMessage || quoted?.viewOnceMessageV2?.message?.imageMessage ||
    quoted?.ephemeralMessage?.message?.imageMessage || utama?.imageMessage ||
    utama?.ephemeralMessage?.message?.imageMessage;
  if (!node) return null;
  const chunks = [];
  let total = 0;
  for await (const c of await downloadContentFromMessage(node, "image")) {
    total += c.length;
    if (total > 10 * 1024 * 1024) throw new Error("foto maksimal 10 MB");
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}


// ===== removebg (disalin dari removebg.valen valen2, Pixelcut) =====
const RVBG_API = "https://api2.pixelcut.app/image/matte/v1";
const RVBG_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const RVBG_CLIENT_VERSION = "web:pixelcut.ai:7f330d51";

function rvbgFindString(obj, test) {
  if (typeof obj === "string") return test(obj) ? obj : null;
  if (obj && typeof obj === "object") {
    for (const value of Object.values(obj)) {
      const result = rvbgFindString(value, test);
      if (result) return result;
    }
  }
  return null;
}

async function hapusBackground(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error("Buffer gambar tidak valid.");
  if (buffer.length > 50 * 1024 * 1024) throw new Error("Ukuran gambar maksimal 50 MB.");
  const form = new FormData();
  form.append("image", new Blob([buffer], { type: "image/jpeg" }), "image.jpg");
  form.append("format", "png");
  form.append("model", "v1");
  const response = await fetch(RVBG_API, {
    method: "POST",
    headers: {
      accept: "application/json, text/plain, */*",
      "accept-language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
      origin: "https://www.pixelcut.ai",
      referer: "https://www.pixelcut.ai/",
      "user-agent": RVBG_UA,
      "x-client-version": RVBG_CLIENT_VERSION,
      "x-locale": "en",
    },
    body: form,
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) {
    const error = (await response.text()).slice(0, 300);
    throw new Error(`Pixelcut HTTP ${response.status}: ${error}`);
  }
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  let hasil;
  if (contentType.startsWith("image/") || contentType.includes("octet-stream")) {
    hasil = Buffer.from(await response.arrayBuffer());
  } else {
    const text = await response.text();
    let json;
    try { json = JSON.parse(text); } catch { throw new Error("Response Pixelcut tidak dikenali."); }
    const url = rvbgFindString(json, (v) => /^https?:\/\//i.test(v));
    const base64 = rvbgFindString(json, (v) => v.length > 200 && /^[A-Za-z0-9+/=\s]+$/.test(v));
    if (url) {
      const result = await fetch(url, { headers: { "user-agent": RVBG_UA }, signal: AbortSignal.timeout(60000) });
      if (!result.ok) throw new Error(`Gagal mengambil hasil gambar: HTTP ${result.status}`);
      hasil = Buffer.from(await result.arrayBuffer());
    } else if (base64) {
      hasil = Buffer.from(base64.replace(/^data:[^,]+,/, "").replace(/\s/g, ""), "base64");
    } else {
      throw new Error("Pixelcut tidak mengembalikan gambar.");
    }
  }
  // validasi cutout tidak kosong: harus PNG ber-alpha dengan subjek terlihat
  const sharp = require("sharp");
  const meta = await sharp(hasil).metadata().catch(() => null);
  if (!meta || !meta.width || !meta.height) throw new Error("Hasil removebg bukan gambar valid.");
  const stats = await sharp(hasil).ensureAlpha().stats().catch(() => null);
  const alpha = stats?.channels?.[3];
  if (!alpha || alpha.max === 0 || alpha.mean < 1) throw new Error("Hasil removebg kosong, subjek tidak terdeteksi. Coba foto lain.");
  return hasil;
}

module.exports = {
  cmd: ["burger", "hamburger"],
  desc: "video meme hamburger 1080p, reply foto jadi pembeli (tambah --rvbg buat hapus background)",
  owner: false,
  group: false,
  run: async ({ sock, m, jid, balas, args, text }) => {
    const react = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
    const who = m.key.participant || m.key.remoteJid;
    const sisa = (jedaUser.get(who) || 0) - Date.now();
    if (sisa > 0) { await react("❌"); return balas(`Tunggu ${Math.ceil(sisa / 1000)} detik lagi ya.`); }
    if (renderJalan) { await react("❌"); return balas("Lagi ada yang render burger, tunggu sebentar ya."); }
    let dir;
    try {
      await react("⏳");
      jedaUser.set(who, Date.now() + 30000);
      renderJalan = true;
      const rvbg = (args || []).some((a) => /^--(rvbg|removebg)$/i.test(a)) || /--(rvbg|removebg)\b/i.test(text || "");
      let foto = await ambilFoto(m);
      if (rvbg && !foto) throw new Error("Reply foto dulu ya, baru pakai --rvbg.");
      if (rvbg && foto) foto = await hapusBackground(foto);
      dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "burger-"));
      const scriptPath = path.join(dir, "hamburger.cjs");
      await fs.promises.writeFile(scriptPath, RENDER_SCRIPT);
      const env = { ...process.env, NODE_PATH: path.join(process.cwd(), "node_modules") };
      if (foto) {
        const fotoPath = path.join(dir, rvbg ? "pembeli.png" : "pembeli.jpg");
        await fs.promises.writeFile(fotoPath, foto);
        env.MARIN_INPUT_FILE = fotoPath;
      }
      const out = path.join(dir, "hamburger-meme", "out", "hamburger-meme.mp4");
      await new Promise((resolve, reject) => {
        const p = spawn(process.execPath, [scriptPath], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
        let err = "";
        const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("render timeout")); }, 300000);
        p.stderr.on("data", (d) => { err += d; });
        p.stdout.on("data", () => {});
        p.on("error", (e) => { clearTimeout(timer); reject(e); });
        p.on("close", (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(err.slice(-400) || ("render exit " + code))); });
      });
      const video = await fs.promises.readFile(out);
      await sock.sendMessage(jid, { video, mimetype: "video/mp4", caption: "🍔 Hamburger Meme\n© Creator: VaLen" }, { quoted: m });
      await react("✅");
    } catch (err) {
      console.error("[BURGER]", err);
      await react("❌");
      return balas(`Gagal bikin video burger: ${err?.message || err}`);
    } finally {
      renderJalan = false;
      if (dir) await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  },
};
