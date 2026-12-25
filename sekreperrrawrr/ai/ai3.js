/**
 * Plugins : ai-chat
 * Author  : VALEN
 * Scrape  : true
 * Type    : ESM
 * Node    : 18+  (fetch native, AbortSignal.timeout)
 * Deps    : -
 *
 * Command tunggal : ai3
 *
 *   .ai3 <prompt>              -> chat (history nyambung per chat)
 *   .ai3 <prompt> --noctx      -> satu tembakan, tidak simpan ke history
 *   .ai3 <prompt> --reset      -> hapus history chat ini lalu kirim prompt
 *   .ai3 --reset               -> hapus history saja
 *   .ai3 <prompt> --model <id> -> paksa model FreeAIXYZ tertentu
 *   .ai3 --models              -> daftar model yang dicoba berurutan
 *   .ai3 --system <teks>       -> set system prompt untuk chat ini
 *
 * Rantai provider (semua keyless, dicoba berurutan):
 *   1) FreeAIXYZ   POST https://freeaixyz4all.vercel.app/api/v1/chat/completions
 *                  daftar model di-fetch sekali dari /api/v1/models, filter
 *                  capability "text", rotasi otomatis kalau model ditolak.
 *   2) Kilo Gateway POST https://api.kilo.ai/api/openrouter/chat/completions
 *                  model kilo-auto/free (fallback base /api/gateway).
 *   3) Pollinations POST https://text.pollinations.ai/openai
 *                  fallback GET https://text.pollinations.ai/<prompt>
 *                  patuh header Retry-After (402) supaya tidak spam.
 *   4) DeepInfra   opsional, hanya kalau process.env.DEEPINFRA_API_KEY diset.
 */

import fs from "fs";
import os from "os";
import path from "path";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const FREEAIXYZ_BASE = "https://freeaixyz4all.vercel.app/api/v1";
const FREEAIXYZ_MODELS_URL = `${FREEAIXYZ_BASE}/models`;
const FREEAIXYZ_CHAT_URL = `${FREEAIXYZ_BASE}/chat/completions`;
const FREEAIXYZ_PREFERRED = [
  "tb/gpt-4o-latest",
  "fx/chatgpt",
  "kc/kilo-auto/free",
];

const KILO_BASES = [
  "https://api.kilo.ai/api/openrouter",
  "https://api.kilo.ai/api/gateway",
];
const KILO_MODEL = "kilo-auto/free";

const POLLINATIONS_POST = "https://text.pollinations.ai/openai";
const POLLINATIONS_GET_BASE = "https://text.pollinations.ai/";

const DEEPINFRA_ENDPOINT = "https://api.deepinfra.com/v1/openai/chat/completions";
const DEEPINFRA_MODELS = [
  "meta-llama/Meta-Llama-3.1-8B-Instruct",
  "deepseek-ai/DeepSeek-V3-0324-Turbo",
  "Qwen/Qwen2.5-72B-Instruct",
];

const MAX_HISTORY_MESSAGES = 16;
const MAX_CONTEXT_CHATS = 200;
const HISTORY_TTL_MS = 6 * 60 * 60 * 1000;
const MSG_CHUNK = 3500;
const REQUEST_TIMEOUT_MS = 45000;
const MODELS_CACHE_TTL = 10 * 60 * 1000;

const DEFAULT_SYSTEM =
  "Kamu asisten yang ringkas, akurat, dan santai. Jawab langsung ke inti. " +
  "Kalau jawabannya kode, pakai blok kode dengan bahasa yang tepat. " +
  "Jangan mengarang; kalau tidak tahu, bilang tidak tahu.";

const HISTORY_FILE = path.join(os.tmpdir(), "valen-ai-chat-history.json");

/* ------------------------------------------------------------------ *
 *  util
 * ------------------------------------------------------------------ */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nowMs() {
  return Date.now();
}

function log(...args) {
  console.log("[ai-chat]", ...args);
}

function isRetryableStatus(status) {
  return status === 408 || status === 409 || status === 425 ||
    status === 429 || status >= 500;
}

function safeJsonParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function extractContent(json) {
  if (!json || typeof json !== "object") return "";

  const choice = Array.isArray(json.choices) ? json.choices[0] : null;
  const msg = choice?.message ?? choice?.delta ?? null;

  if (msg) {
    const c = msg.content;
    if (typeof c === "string" && c.trim()) return c;
    if (Array.isArray(c)) {
      const joined = c
        .map((part) => {
          if (typeof part === "string") return part;
          if (part && typeof part.text === "string") return part.text;
          if (part && typeof part.content === "string") return part.content;
          return "";
        })
        .join("");
      if (joined.trim()) return joined;
    }
    if (typeof msg.reasoning_content === "string" && msg.reasoning_content.trim()) {
      return msg.reasoning_content;
    }
  }

  if (typeof json.text === "string" && json.text.trim()) return json.text;
  if (typeof json.output_text === "string" && json.output_text.trim()) return json.output_text;
  if (typeof json.response === "string" && json.response.trim()) return json.response;

  return "";
}

function chunkText(text, size = MSG_CHUNK) {
  const src = String(text || "").trim();
  if (!src) return [""];
  if (src.length <= size) return [src];

  const chunks = [];
  let rest = src;

  while (rest.length > size) {
    let cut = rest.lastIndexOf("\n", size);
    if (cut < size * 0.5) cut = rest.lastIndexOf(" ", size);
    if (cut < size * 0.5) cut = size;
    chunks.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).replace(/^\n+/, "");
  }
  if (rest.trim()) chunks.push(rest.trim());
  return chunks;
}

/* ------------------------------------------------------------------ *
 *  history per chat
 * ------------------------------------------------------------------ */

const histories = new Map();

function loadHistoryFromDisk() {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return;
    const raw = fs.readFileSync(HISTORY_FILE, "utf8");
    const data = safeJsonParse(raw);
    if (!data || typeof data !== "object") return;
    for (const [jid, entry] of Object.entries(data)) {
      if (!entry || !Array.isArray(entry.messages)) continue;
      histories.set(jid, {
        messages: entry.messages
          .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
          .slice(-MAX_HISTORY_MESSAGES),
        system: typeof entry.system === "string" ? entry.system : DEFAULT_SYSTEM,
        updatedAt: Number(entry.updatedAt) || nowMs(),
      });
    }
  } catch (e) {
    log("load history gagal:", e.message);
  }
}

let persistTimer = null;
function persistHistorySoon() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const out = {};
      for (const [jid, entry] of histories.entries()) out[jid] = entry;
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(out), "utf8");
    } catch (e) {
      log("persist history gagal:", e.message);
    }
  }, 1500);
  if (typeof persistTimer.unref === "function") persistTimer.unref();
}

function pruneHistories() {
  const cutoff = nowMs() - HISTORY_TTL_MS;
  for (const [jid, entry] of histories.entries()) {
    if (entry.updatedAt < cutoff) histories.delete(jid);
  }
  if (histories.size <= MAX_CONTEXT_CHATS) return;
  const sorted = [...histories.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt);
  const excess = histories.size - MAX_CONTEXT_CHATS;
  for (let i = 0; i < excess; i++) histories.delete(sorted[i][0]);
}

function getEntry(jid) {
  let entry = histories.get(jid);
  if (!entry) {
    entry = { messages: [], system: DEFAULT_SYSTEM, updatedAt: nowMs() };
    histories.set(jid, entry);
    pruneHistories();
  }
  return entry;
}

function resetEntry(jid) {
  const entry = getEntry(jid);
  entry.messages = [];
  entry.updatedAt = nowMs();
  persistHistorySoon();
  return entry;
}

function trimEntry(entry) {
  if (entry.messages.length > MAX_HISTORY_MESSAGES) {
    entry.messages = entry.messages.slice(-MAX_HISTORY_MESSAGES);
  }
  entry.updatedAt = nowMs();
  persistHistorySoon();
}

function buildMessages(jid, userText, { useContext = true, systemOverride = null } = {}) {
  const entry = getEntry(jid);
  const system = systemOverride || entry.system || DEFAULT_SYSTEM;
  const messages = [{ role: "system", content: system }];
  if (useContext) {
    for (const m of entry.messages) messages.push({ role: m.role, content: m.content });
  }
  messages.push({ role: "user", content: userText });
  return { messages, entry };
}

/* ------------------------------------------------------------------ *
 *  provider 1 : FreeAIXYZ
 * ------------------------------------------------------------------ */

let freeModelCache = { ts: 0, models: [] };

async function fetchFreeAIModels() {
  if (freeModelCache.models.length && nowMs() - freeModelCache.ts < MODELS_CACHE_TTL) {
    return freeModelCache.models;
  }

  try {
    const res = await fetch(FREEAIXYZ_MODELS_URL, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const json = await res.json();
    const list = Array.isArray(json?.data) ? json.data : [];

    const textModels = list
      .filter((m) => {
        if (!m || typeof m.id !== "string") return false;
        const caps = Array.isArray(m.capabilities) ? m.capabilities : [];
        return caps.includes("text") && !caps.includes("audio_output");
      })
      .map((m) => m.id);

    const ordered = [];
    for (const pref of FREEAIXYZ_PREFERRED) {
      if (textModels.includes(pref)) ordered.push(pref);
    }
    for (const id of textModels) {
      if (!ordered.includes(id)) ordered.push(id);
    }

    freeModelCache = { ts: nowMs(), models: ordered.slice(0, 6) };
    log("freeaixyz models:", freeModelCache.models.join(", "));
    return freeModelCache.models;
  } catch (e) {
    log("fetch freeaixyz models gagal:", e.message);
    // Daftar cadangan kalau endpoint models sedang down
    return ["tb/gpt-4o-latest", "fx/chatgpt", "kc/kilo-auto/free"];
  }
}

async function callFreeAIOnce(messages, model) {
  const res = await fetch(FREEAIXYZ_CHAT_URL, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
      max_tokens: 2048,
      temperature: 0.7,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const raw = await res.text();
  const json = safeJsonParse(raw);

  if (!res.ok) {
    const detail = json?.error?.message || json?.message || raw.slice(0, 180);
    const err = new Error(`FreeAIXYZ HTTP ${res.status}: ${detail}`);
    err.status = res.status;
    err.retryable = isRetryableStatus(res.status);
    throw err;
  }

  const content = extractContent(json);
  if (!content.trim()) {
    const err = new Error("FreeAIXYZ membalas kosong");
    err.status = res.status;
    err.retryable = true;
    throw err;
  }
  return { content: content.trim(), provider: "FreeAIXYZ", model };
}

async function callFreeAIChain(messages, preferredModel = null) {
  const discovered = await fetchFreeAIModels();
  const models = preferredModel
    ? [preferredModel, ...discovered.filter((m) => m !== preferredModel)]
    : discovered;

  let lastErr = null;
  for (const model of models) {
    try {
      return await callFreeAIOnce(messages, model);
    } catch (e) {
      lastErr = e;
      log(`freeaixyz ${model} gagal:`, e.message);
      if (e.status === 429 || e.status >= 500) {
        await sleep(500 + Math.random() * 400);
      }
    }
  }
  throw lastErr || new Error("Semua model FreeAIXYZ gagal");
}

/* ------------------------------------------------------------------ *
 *  provider 2 : Kilo Gateway
 * ------------------------------------------------------------------ */

async function callKiloOnce(messages, base) {
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model: KILO_MODEL,
      messages,
      stream: false,
      max_tokens: 2048,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const raw = await res.text();
  const json = safeJsonParse(raw);

  if (!res.ok) {
    const detail = json?.error?.message || json?.message || raw.slice(0, 180);
    const err = new Error(`Kilo HTTP ${res.status}: ${detail}`);
    err.status = res.status;
    err.retryable = isRetryableStatus(res.status);
    throw err;
  }

  const content = extractContent(json);
  if (!content.trim()) {
    const err = new Error("Kilo membalas kosong");
    err.status = res.status;
    err.retryable = true;
    throw err;
  }
  return { content: content.trim(), provider: "Kilo", model: KILO_MODEL };
}

async function callKiloChain(messages) {
  let lastErr = null;
  for (const base of KILO_BASES) {
    try {
      return await callKiloOnce(messages, base);
    } catch (e) {
      lastErr = e;
      log(`kilo ${base} gagal:`, e.message);
      if (e.status === 429 || e.status >= 500) {
        await sleep(600);
      }
    }
  }
  throw lastErr || new Error("Kilo Gateway gagal");
}

/* ------------------------------------------------------------------ *
 *  provider 3 : Pollinations
 * ------------------------------------------------------------------ */

function flattenForPrompt(messages) {
  return messages
    .map((m) => {
      if (m.role === "system") return `[system] ${m.content}`;
      if (m.role === "assistant") return `[assistant] ${m.content}`;
      return m.content;
    })
    .join("\n\n");
}

async function callPollinationsPost(messages) {
  const res = await fetch(POLLINATIONS_POST, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model: "openai",
      messages,
      stream: false,
      referrer: "valen-bot",
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const raw = await res.text();
  if (!res.ok) {
    const retryAfter = Number(res.headers.get("retry-after") || 0);
    const err = new Error(`Pollinations HTTP ${res.status}: ${raw.slice(0, 160)}`);
    err.status = res.status;
    err.retryAfter = retryAfter;
    err.retryable = isRetryableStatus(res.status);
    throw err;
  }

  const json = safeJsonParse(raw);
  const content = extractContent(json);
  if (!content.trim()) {
    const err = new Error("Pollinations POST membalas kosong");
    err.status = res.status;
    err.retryable = true;
    throw err;
  }
  return { content: content.trim(), provider: "Pollinations", model: "openai" };
}

async function callPollinationsGet(messages) {
  const prompt = flattenForPrompt(messages);
  const url = `${POLLINATIONS_GET_BASE}${encodeURIComponent(prompt)}?referrer=valen-bot`;

  const res = await fetch(url, {
    method: "GET",
    headers: { "User-Agent": UA, Accept: "text/plain,*/*" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const raw = await res.text();
  if (!res.ok) {
    const retryAfter = Number(res.headers.get("retry-after") || 0);
    const err = new Error(`Pollinations GET HTTP ${res.status}: ${raw.slice(0, 160)}`);
    err.status = res.status;
    err.retryAfter = retryAfter;
    err.retryable = isRetryableStatus(res.status);
    throw err;
  }

  const text = raw.trim();
  if (!text) {
    const err = new Error("Pollinations GET membalas kosong");
    err.status = res.status;
    err.retryable = true;
    throw err;
  }
  return { content: text, provider: "Pollinations", model: "openai" };
}

async function callPollinationsChain(messages) {
  let lastErr = null;

  try {
    return await callPollinationsPost(messages);
  } catch (e) {
    lastErr = e;
    log("pollinations POST gagal:", e.message);
    // Kalau 402 dan retry-after besar, jangan tidur lama; langsung coba GET
    if (e.status === 402 && e.retryAfter > 10) {
      log(`pollinations rate limit ${e.retryAfter}s, lanjut GET`);
    } else if (e.retryable) {
      await sleep(Math.min(e.retryAfter || 1200, 3000));
    }
  }

  try {
    return await callPollinationsGet(messages);
  } catch (e) {
    lastErr = e;
    log("pollinations GET gagal:", e.message);
  }

  throw lastErr || new Error("Pollinations gagal");
}

/* ------------------------------------------------------------------ *
 *  provider 4 : DeepInfra (opsional, butuh env)
 * ------------------------------------------------------------------ */

async function callDeepInfraOptional(messages) {
  const apiKey = process.env.DEEPINFRA_API_KEY;
  if (!apiKey) throw new Error("DEEPINFRA_API_KEY tidak diset");

  let lastErr = null;
  for (const model of DEEPINFRA_MODELS) {
    try {
      const res = await fetch(DEEPINFRA_ENDPOINT, {
        method: "POST",
        headers: {
          "User-Agent": UA,
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          max_tokens: 2048,
          temperature: 0.7,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const raw = await res.text();
      const json = safeJsonParse(raw);
      if (!res.ok) {
        const detail = json?.error?.message || raw.slice(0, 160);
        throw new Error(`DeepInfra HTTP ${res.status}: ${detail}`);
      }
      const content = extractContent(json);
      if (!content.trim()) throw new Error("DeepInfra kosong");
      return { content: content.trim(), provider: "DeepInfra", model };
    } catch (e) {
      lastErr = e;
      log(`deepinfra ${model} gagal:`, e.message);
    }
  }
  throw lastErr || new Error("DeepInfra gagal");
}

/* ------------------------------------------------------------------ *
 *  orkestrator
 * ------------------------------------------------------------------ */

async function askAI(messages, { preferredModel = null } = {}) {
  const errors = [];

  try {
    return await callFreeAIChain(messages, preferredModel);
  } catch (e) {
    errors.push(`FreeAIXYZ: ${e.message}`);
  }

  try {
    return await callKiloChain(messages);
  } catch (e) {
    errors.push(`Kilo: ${e.message}`);
  }

  try {
    return await callPollinationsChain(messages);
  } catch (e) {
    errors.push(`Pollinations: ${e.message}`);
  }

  if (process.env.DEEPINFRA_API_KEY) {
    try {
      return await callDeepInfraOptional(messages);
    } catch (e) {
      errors.push(`DeepInfra: ${e.message}`);
    }
  }

  throw new Error(errors.join(" | "));
}

/* ------------------------------------------------------------------ *
 *  argumen
 * ------------------------------------------------------------------ */

function parseArgs(raw) {
  const tokens = String(raw || "").trim().split(/\s+/).filter(Boolean);
  const opts = {
    noctx: false,
    reset: false,
    models: false,
    model: null,
    system: null,
    parts: [],
  };

  for (let i = 0; i < tokens.length; i++) {
    const low = tokens[i].toLowerCase();
    if (low === "--noctx" || low === "-n") { opts.noctx = true; continue; }
    if (low === "--reset" || low === "-r") { opts.reset = true; continue; }
    if (low === "--models" || low === "-m") { opts.models = true; continue; }
    if ((low === "--model" || low === "-model") && tokens[i + 1]) {
      opts.model = tokens[i + 1];
      i++;
      continue;
    }
    if ((low === "--system" || low === "-sys") && tokens[i + 1]) {
      opts.system = tokens.slice(i + 1).join(" ");
      break;
    }
    opts.parts.push(tokens[i]);
  }

  return { ...opts, prompt: opts.parts.join(" ").trim() };
}

function usage(prefix = ".") {
  return [
    "*AI CHAT*  —  unlimited, keyless",
    "",
    "Chat biasa (history nyambung):",
    `• ${prefix}ai3 jelasin cara kerja DNS`,
    `• ${prefix}ai3 bikin regex nomor HP Indonesia`,
    "",
    "Kontrol:",
    `• ${prefix}ai3 --reset              _(hapus history chat ini)_`,
    `• ${prefix}ai3 halo --noctx         _(satu tembakan, tidak disimpan)_`,
    `• ${prefix}ai3 --models             _(daftar model yang dicoba)_`,
    `• ${prefix}ai3 ... --model <id>     _(paksa model FreeAIXYZ)_`,
    `• ${prefix}ai3 --system <teks>      _(set system prompt chat ini)_`,
    "",
    "Provider: FreeAIXYZ → Kilo Gateway → Pollinations.",
  ].join("\n");
}

function modelsListText() {
  const lines = ["*MODEL FREEAIXYZ (otomatis di-fetch)*", ""];
  if (freeModelCache.models.length) {
    freeModelCache.models.forEach((m, i) => lines.push(`${i + 1}. ${m}`));
  } else {
    lines.push("(belum ada cache, kirim satu chat dulu)");
  }
  lines.push("", "*KILO GATEWAY*", "", `1. ${KILO_MODEL}`);
  lines.push("", "*POLLINATIONS*", "", "1. openai (rate limit 45 detik)");
  if (process.env.DEEPINFRA_API_KEY) {
    lines.push("", "*DEEPINFRA (opsional)*", "");
    DEEPINFRA_MODELS.forEach((m, i) => lines.push(`${i + 1}. ${m}`));
  }
  return lines.join("\n");
}

/* ------------------------------------------------------------------ *
 *  plugin
 * ------------------------------------------------------------------ */

loadHistoryFromDisk();

export default {
  cmd: ["ai3"],
  kategori: "Tools",
  desk: "Chat AI unlimited tanpa API key (FreeAIXYZ → Kilo → Pollinations), history per chat",
  run: async ({ sock, m, jid, text, config, balas, h }) => {
    const prefix = config?.prefix || ".";
    const opts = parseArgs(text);

    if (opts.models) return balas(modelsListText());

    if (opts.reset && !opts.prompt) {
      resetEntry(jid);
      return balas("History chat ini dihapus. Mulai dari nol.");
    }

    if (!opts.prompt) return balas(usage(prefix));

    await h?.reaksi?.(sock, jid, m, "⏳");
    try {
      await sock.sendPresenceUpdate?.("composing", jid);
    } catch { /* presence opsional */ }

    try {
      if (opts.reset) resetEntry(jid);

      if (opts.system) {
        const entry = getEntry(jid);
        entry.system = opts.system;
        entry.updatedAt = nowMs();
        persistHistorySoon();
      }

      const { messages, entry } = buildMessages(jid, opts.prompt, {
        useContext: !opts.noctx,
        systemOverride: opts.system || null,
      });

      const result = await askAI(messages, { preferredModel: opts.model });

      if (!opts.noctx) {
        entry.messages.push({ role: "user", content: opts.prompt });
        entry.messages.push({ role: "assistant", content: result.content });
        trimEntry(entry);
      }

      const footer = `\n\n_via ${result.provider} · ${result.model}_`;
      const chunks = chunkText(result.content);
      chunks[chunks.length - 1] += footer;

      for (let i = 0; i < chunks.length; i++) {
        await sock.sendMessage(jid, { text: chunks[i] }, { quoted: i === 0 ? m : undefined });
        if (i < chunks.length - 1) await sleep(250);
      }

      await h?.reaksi?.(sock, jid, m, "✅");
    } catch (e) {
      console.error("ai-chat error:", e);
      await h?.reaksi?.(sock, jid, m, "❌").catch(() => {});
      return balas(`AI gagal menjawab: ${e.message}`);
    } finally {
      try {
        await sock.sendPresenceUpdate?.("paused", jid);
      } catch { /* presence opsional */ }
    }
  },
};
