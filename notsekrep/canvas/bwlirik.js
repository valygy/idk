import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import ffmpegStatic from "ffmpeg-static";
import { randomUUID } from "crypto";
import { spawn } from "child_process";
import fs from "fs/promises";
import { existsSync } from "fs";
import os from "os";
import path from "path";
import { downloadContentFromMessage } from "@404oval/baileys";
import {
  searchScrape,
  fetchSpotifyTrackMeta,
  ambilAudio,
  fetchSyncedLyricsFromLrclib,
  parseLrcLines,
  parseFlexibleTime,
  formatClock,
  probeDurationSec
} from "./canlyrics.valen";

const WIDTH = 720;
const HEIGHT = 720;
const FPS = 30;
const TEMP_DIR = path.join(os.tmpdir(), "whitelirik-bot");

const BOX_SIZE = 136;
const SCALE_X = 0.74;
const LINE_HEIGHT_RATIO = 1.04;
const MAX_FIT_FONT = 62;
const MIN_FIT_FONT = 18;

const THEME = {
  bg: "#F5F5F5",
  text: "#0B0B0B",
  darkBg: "#0A0A0A",
  darkText: "#F2F2F2",
  lightBg: "#F3F3F3",
  lightText: "#0B0B0B"
};

function getFfmpegBin() {
  if (existsSync("/usr/bin/ffmpeg")) return "/usr/bin/ffmpeg";
  return ffmpegStatic || "ffmpeg";
}

function setupSansFont() {
  const candidates = [
    path.resolve(process.cwd(), "assets/fonts/ArialNarrow.ttf"),
    path.resolve(process.cwd(), "assets/fonts/HelveticaNeue.ttf"),
    path.resolve(process.cwd(), "assets/fonts/RobotoCondensed-Regular.ttf"),
    path.resolve(process.cwd(), "assets/fonts/Inter-Regular.ttf"),
    path.resolve(process.cwd(), "data/fonts/Inter-Regular.ttf"),
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
  ];
  for (const p of candidates) {
    try {
      if (existsSync(p)) {
        const name = "BwRefSans";
        GlobalFonts.registerFromPath(p, name);
        return `"${name}", "Liberation Sans", "DejaVu Sans", sans-serif`;
      }
    } catch {}
  }
  return '"Liberation Sans", "DejaVu Sans", sans-serif';
}

const SANS_FONT = setupSansFont();

function parseLrcOffsetSec(rawText) {
  const m = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(String(rawText || ""));
  if (!m) return 0;
  const ms = Number(m[1]);
  return Number.isFinite(ms) ? ms / 1000 : 0;
}

function countSyllables(word) {
  const clean = String(word || "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  if (!clean) return 1;
  if (clean.length <= 3) return 1;
  const groups = clean.match(/[aeiouy]+/g);
  let count = groups ? groups.length : 1;
  if (clean.endsWith("e") && count > 1 && !/(le|ee)$/.test(clean)) count -= 1;
  return Math.max(1, count);
}

/**
 * Ekstrak envelope vokal (300-3000Hz) saja untuk sinkronisasi kata demi kata.
 */
async function extractVocalEnvelope(audioPath, startSec, durationSec) {
  if (!audioPath || !Number.isFinite(durationSec) || durationSec <= 0) return null;
  try {
    const ffmpegBin = getFfmpegBin();
    const args = [
      "-y",
      ...(startSec > 0 ? ["-ss", startSec.toFixed(3)] : []),
      "-i", audioPath,
      "-t", durationSec.toFixed(3),
      "-vn",
      "-af", "highpass=f=300,lowpass=f=3000",
      "-ac", "1",
      "-ar", "8000",
      "-f", "s16le",
      "pipe:1"
    ];

    const pcm = await new Promise((resolve, reject) => {
      const ff = spawn(ffmpegBin, args, { stdio: ["ignore", "pipe", "ignore"] });
      const chunks = [];
      const timer = setTimeout(() => {
        ff.kill("SIGKILL");
        reject(new Error("envelope timeout"));
      }, 15000);
      ff.stdout.on("data", (c) => chunks.push(c));
      ff.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      ff.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0 && chunks.length) resolve(Buffer.concat(chunks));
        else reject(new Error(`envelope exit ${code}`));
      });
    });

    const sampleCount = Math.floor(pcm.length / 2);
    const hop = 160; // 20ms @ 8000Hz -> 50 Hz
    const numFrames = Math.floor(sampleCount / hop);
    if (numFrames < 10) return null;

    const rawRms = new Float32Array(numFrames);
    for (let f = 0; f < numFrames; f++) {
      let sumSq = 0;
      const base = f * hop * 2;
      for (let i = 0; i < hop; i++) {
        const s = pcm.readInt16LE(base + i * 2) / 32768;
        sumSq += s * s;
      }
      rawRms[f] = Math.sqrt(sumSq / hop);
    }

    const rms = new Float32Array(numFrames);
    for (let f = 0; f < numFrames; f++) {
      const prev = rawRms[Math.max(0, f - 1)];
      const curr = rawRms[f];
      const next = rawRms[Math.min(numFrames - 1, f + 1)];
      rms[f] = prev * 0.25 + curr * 0.5 + next * 0.25;
    }

    const sorted = Array.from(rms).sort((a, b) => a - b);
    const peakRef = Math.max(
      0.01,
      sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.92))] || 0.05
    );
    return { fps: 50, rms, peakRef };
  } catch {
    return null;
  }
}

/**
 * Deteksi onset kick/bass (50-180Hz) untuk efek kedip background hitam/putih (--effect)
 * meniru pola flash di video referensi (~0.36s - 1.05s).
 */
async function extractBeatFlips(audioPath, startSec, durationSec) {
  if (!audioPath || !Number.isFinite(durationSec) || durationSec <= 0) return [];
  try {
    const ffmpegBin = getFfmpegBin();
    const args = [
      "-y",
      ...(startSec > 0 ? ["-ss", startSec.toFixed(3)] : []),
      "-i", audioPath,
      "-t", durationSec.toFixed(3),
      "-vn",
      "-af", "highpass=f=50,lowpass=f=180",
      "-ac", "1",
      "-ar", "8000",
      "-f", "s16le",
      "pipe:1"
    ];

    const pcm = await new Promise((resolve, reject) => {
      const ff = spawn(ffmpegBin, args, { stdio: ["ignore", "pipe", "ignore"] });
      const chunks = [];
      const timer = setTimeout(() => {
        ff.kill("SIGKILL");
        reject(new Error("beat timeout"));
      }, 15000);
      ff.stdout.on("data", (c) => chunks.push(c));
      ff.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      ff.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0 && chunks.length) resolve(Buffer.concat(chunks));
        else reject(new Error(`beat exit ${code}`));
      });
    });

    const sampleCount = Math.floor(pcm.length / 2);
    const hop = 160; // 20ms @ 8000Hz -> 50 Hz
    const numFrames = Math.floor(sampleCount / hop);
    if (numFrames < 20) return [];

    const rawRms = new Float32Array(numFrames);
    for (let f = 0; f < numFrames; f++) {
      let sumSq = 0;
      const base = f * hop * 2;
      for (let i = 0; i < hop; i++) {
        const s = pcm.readInt16LE(base + i * 2) / 32768;
        sumSq += s * s;
      }
      rawRms[f] = Math.sqrt(sumSq / hop);
    }

    const rms = new Float32Array(numFrames);
    for (let f = 0; f < numFrames; f++) {
      const prev = rawRms[Math.max(0, f - 1)];
      const curr = rawRms[f];
      const next = rawRms[Math.min(numFrames - 1, f + 1)];
      rms[f] = prev * 0.25 + curr * 0.5 + next * 0.25;
    }

    const sorted = Array.from(rms).sort((a, b) => a - b);
    const peakRef = Math.max(
      0.01,
      sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.92))] || 0.05
    );

    const flips = [];
    const minGapFrames = Math.round(0.36 * 50);
    const maxGapFrames = Math.round(1.05 * 50);
    let lastFlipFrame = 0;

    for (let f = 3; f < rms.length - 1; f++) {
      const flux = rms[f] - rms[f - 3];
      const sinceLast = f - lastFlipFrame;
      const isKick =
        sinceLast >= minGapFrames &&
        rms[f] > peakRef * 0.58 &&
        flux > peakRef * 0.14 &&
        rms[f] >= rms[f - 1] &&
        rms[f] >= rms[f + 1];

      if (isKick || sinceLast >= maxGapFrames) {
        flips.push(f / 50);
        lastFlipFrame = f;
      }
    }
    return flips;
  } catch {
    return [];
  }
}

function buildFlipTimes(beatFlips, totalDuration) {
  if (Array.isArray(beatFlips) && beatFlips.length > 0) return beatFlips;
  const fallback = [];
  for (let t = 0.92; t < totalDuration; t += 0.92) fallback.push(t);
  return fallback;
}

function buildWordTimes(words, tStart, gapLimit, lrcEnd, vocalEnvelope) {
  if (!words.length) return { wordTimes: [], endVocal: tStart };

  const syllables = words.map(countSyllables);
  const totalSyl = syllables.reduce((a, b) => a + b, 0) || 1;

  const naturalSingDur = Math.max(0.45, totalSyl * 0.27);
  const maxAllowedDur = Math.max(0.35, gapLimit - 0.12);

  let targetEnd =
    lrcEnd && lrcEnd > tStart + 0.35
      ? Math.min(lrcEnd, tStart + maxAllowedDur)
      : tStart + Math.min(maxAllowedDur, naturalSingDur * 1.18);

  if (vocalEnvelope?.rms?.length) {
    const { fps, rms, peakRef } = vocalEnvelope;
    const fStart = Math.max(0, Math.floor(tStart * fps));
    const fMax = Math.min(
      rms.length - 1,
      Math.ceil(Math.min(targetEnd + 0.25, tStart + maxAllowedDur) * fps)
    );
    if (fMax > fStart + 5) {
      let localPeak = peakRef * 0.3;
      for (let f = fStart; f <= fMax; f++) {
        if (rms[f] > localPeak) localPeak = rms[f];
      }
      const thresh = Math.max(peakRef * 0.2, localPeak * 0.3);
      let lastActive = fStart;
      for (let f = fMax; f >= fStart; f--) {
        if (rms[f] >= thresh) {
          lastActive = f;
          break;
        }
      }
      const detectedEnd = (lastActive + 1) / fps;
      const minEnd = Math.min(tStart + maxAllowedDur, tStart + naturalSingDur * 0.58);
      const maxEnd = Math.min(tStart + maxAllowedDur, tStart + naturalSingDur * 1.35);
      targetEnd = Math.max(minEnd, Math.min(maxEnd, detectedEnd));
    }
  }

  const span = Math.max(0.2, targetEnd - tStart);
  const targets = new Float32Array(words.length);
  let acc = 0;
  for (let i = 0; i < words.length; i++) {
    targets[i] = i === 0 ? 0 : acc / totalSyl;
    acc += syllables[i];
  }

  const wordTimes = new Array(words.length);

  if (vocalEnvelope?.rms?.length) {
    const { fps, rms, peakRef } = vocalEnvelope;
    const f0 = Math.max(0, Math.floor(tStart * fps));
    const f1 = Math.min(rms.length - 1, Math.ceil(targetEnd * fps));
    const bins = f1 - f0 + 1;

    if (bins >= 4) {
      let localPeak = peakRef * 0.35;
      for (let f = f0; f <= f1; f++) {
        if (rms[f] > localPeak) localPeak = rms[f];
      }

      const cumW = new Float32Array(bins + 1);
      cumW[0] = 0;
      for (let i = 0; i < bins; i++) {
        const norm = Math.min(1.4, rms[f0 + i] / (localPeak || 0.05));
        const w = 0.25 + Math.pow(norm, 1.05) * 1.25;
        cumW[i + 1] = cumW[i] + w;
      }

      const totalW = cumW[bins] || 1;
      let bIdx = 0;
      for (let k = 0; k < words.length; k++) {
        if (k === 0) {
          wordTimes[k] = tStart;
          continue;
        }
        const want = targets[k] * totalW;
        while (bIdx < bins - 1 && cumW[bIdx + 1] < want) bIdx++;
        const w0 = cumW[bIdx];
        const w1 = cumW[bIdx + 1];
        const frac = w1 > w0 ? (want - w0) / (w1 - w0) : 0;
        const tBin = tStart + ((bIdx + Math.max(0, Math.min(1, frac))) / bins) * span;
        wordTimes[k] = Math.min(targetEnd - 0.05, Math.max(wordTimes[k - 1] + 0.08, tBin));
      }
      return { wordTimes, endVocal: targetEnd };
    }
  }

  for (let k = 0; k < words.length; k++) {
    wordTimes[k] = k === 0 ? tStart : Math.max(wordTimes[k - 1] + 0.08, tStart + targets[k] * span);
  }
  return { wordTimes, endVocal: targetEnd };
}

function measureCondensed(ctx, text, scaleX) {
  return ctx.measureText(text).width * scaleX;
}

function wrapWordsCondensed(ctx, words, maxWidth, scaleX) {
  const lines = [];
  let current = [];

  for (const w of words) {
    const test = current.length ? [...current, w] : [w];
    const width = measureCondensed(ctx, test.join(" "), scaleX);
    if (width > maxWidth && current.length > 0) {
      lines.push(current);
      current = [w];
    } else {
      current = test;
    }
  }
  if (current.length) lines.push(current);
  return lines;
}

function fitVisibleLayout(ctx, visibleWords, boxSize, scaleX, maxFont = MAX_FIT_FONT) {
  for (let fs = maxFont; fs >= MIN_FIT_FONT; fs -= 1) {
    ctx.font = `400 ${fs}px ${SANS_FONT}`;

    let singleTooWide = false;
    for (const w of visibleWords) {
      if (measureCondensed(ctx, w, scaleX) > boxSize + 1) {
        singleTooWide = true;
        break;
      }
    }
    if (singleTooWide) continue;

    const lines = wrapWordsCondensed(ctx, visibleWords, boxSize, scaleX);
    const lineStep = fs * LINE_HEIGHT_RATIO;
    const totalH = lines.length * lineStep;

    if (totalH <= boxSize + 4) {
      return { fontSize: fs, lineStep, lines, scaleX };
    }
  }

  const fs = MIN_FIT_FONT;
  ctx.font = `400 ${fs}px ${SANS_FONT}`;
  const lines = wrapWordsCondensed(ctx, visibleWords, boxSize, scaleX);
  return { fontSize: fs, lineStep: fs * LINE_HEIGHT_RATIO, lines, scaleX };
}

function buildSegments(lines, vocalEnvelope, opts = {}) {
  const { lowercase = true } = opts;
  const segments = [];
  let prevEnd = 0;

  for (let idx = 0; idx < lines.length; idx++) {
    const ln = lines[idx];
    const nextLn = lines[idx + 1];
    const rawClean = String(ln.text || "").replace(/\s+/g, " ").trim();
    if (!rawClean) continue;

    const clean = lowercase ? rawClean.toLowerCase() : rawClean;
    const words = clean.split(" ").filter(Boolean);
    if (!words.length) continue;

    const tStart = Math.max(prevEnd, ln.time);
    const gapLimit = nextLn ? Math.max(0.45, nextLn.time - tStart) : Math.max(1.2, words.length * 0.45);
    const { wordTimes, endVocal } = buildWordTimes(words, tStart, gapLimit, ln.endTime, vocalEnvelope);
    const tHoldEnd = nextLn ? Math.max(endVocal, nextLn.time) : endVocal + 1.2;

    segments.push({
      startTime: tStart,
      vocalEndTime: endVocal,
      endTime: tHoldEnd,
      words,
      wordTimes
    });

    prevEnd = tHoldEnd;
  }

  return segments;
}

function createWhiteRenderer(opts = {}) {
  const boxSize = opts.boxSize || BOX_SIZE;
  const scaleX = opts.scaleX || SCALE_X;
  const maxFont = opts.maxFontSize || MAX_FIT_FONT;

  const frameCanvas = createCanvas(WIDTH, HEIGHT);
  const fc = frameCanvas.getContext("2d");

  const boxX = (WIDTH - boxSize) / 2;
  const boxY = (HEIGHT - boxSize) / 2;

  const layoutCache = new Map();
  function getLayout(segIdx, seg, visibleCount) {
    const key = `${segIdx}:${visibleCount}`;
    if (layoutCache.has(key)) return layoutCache.get(key);
    const slice = seg.words.slice(0, visibleCount);
    const layout = fitVisibleLayout(fc, slice, boxSize, scaleX, maxFont);
    layoutCache.set(key, layout);
    return layout;
  }

  function drawState(
    segIdx,
    seg,
    visibleWords,
    isDark = false,
    useEffect = false,
    grainSeed = 0,
    useEffect2 = false,
    pulse = 0
  ) {
    if (useEffect) {
      const flicker = ((grainSeed * 37) % 7) - 3; // -3..+3 flicker analog halus
      const boost = useEffect2 ? Math.round(pulse * 12) : 0;
      if (isDark) {
        const v = Math.max(4, Math.min(28, 10 + flicker + boost));
        fc.fillStyle = `rgb(${v},${v},${v})`;
      } else {
        const v = Math.max(226, Math.min(255, 240 + flicker + boost));
        fc.fillStyle = `rgb(${v},${v},${v})`;
      }
    } else if (useEffect2) {
      // Bukan hitam/putih: tetap background putih, flash terang (252) -> decay halus ke off-white (230)
      const v = Math.round(230 + pulse * 22);
      fc.fillStyle = `rgb(${v},${v},${v})`;
    } else {
      fc.fillStyle = THEME.bg;
    }
    fc.fillRect(0, 0, WIDTH, HEIGHT);

    if (visibleWords <= 0) return;

    const layout = getLayout(segIdx, seg, visibleWords);
    const { fontSize, lineStep, lines, scaleX: sx } = layout;

    fc.fillStyle = useEffect
      ? (isDark ? THEME.darkText : THEME.lightText)
      : THEME.text;
    fc.font = `400 ${fontSize}px ${SANS_FONT}`;
    fc.textBaseline = "top";
    fc.textAlign = "left";

    const minSpace = fc.measureText(" ").width * 0.65;

    // --effect2 menambahkan sedikit exposure pulse / subtle shadow halo & zoom micro saat kena beat/kata
    fc.save();
    if (useEffect2 && pulse > 0.01) {
      const zoom = 1 + pulse * 0.025;
      fc.translate(WIDTH / 2, HEIGHT / 2);
      fc.scale(zoom, zoom);
      fc.translate(-WIDTH / 2, -HEIGHT / 2);
      fc.shadowColor = isDark && useEffect
        ? `rgba(255,255,255,${(pulse * 0.32).toFixed(3)})`
        : `rgba(0,0,0,${(pulse * 0.14).toFixed(3)})`;
      fc.shadowBlur = pulse * 6;
    }

    for (let i = 0; i < lines.length; i++) {
      const lineWords = lines[i];
      const y = boxY + i * lineStep;

      if (lineWords.length < 2) {
        fc.save();
        fc.translate(boxX, y);
        fc.scale(sx, 1);
        fc.fillText(lineWords[0], 0, 0);
        fc.restore();
        continue;
      }

      const rawTotalW = lineWords.reduce((sum, w) => sum + fc.measureText(w).width, 0);
      const condensedTotalW = rawTotalW * sx;
      const gap = Math.max(minSpace * sx, (boxSize - condensedTotalW) / (lineWords.length - 1));

      let x = boxX;
      for (let j = 0; j < lineWords.length; j++) {
        const w = lineWords[j];
        fc.save();
        fc.translate(x, y);
        fc.scale(sx, 1);
        fc.fillText(w, 0, 0);
        fc.restore();
        x += fc.measureText(w).width * sx + gap;
      }
    }
    fc.restore();
  }

  return { drawState, canvas: frameCanvas };
}

async function renderWhiteLyricVideo(
  segments,
  totalDuration,
  audioPath,
  audioStartSec,
  outputPath,
  opts = {}
) {
  const renderer = createWhiteRenderer(opts);
  const totalFrames = Math.max(1, Math.ceil(totalDuration * FPS));
  const ffmpegBin = getFfmpegBin();

  const audioInputArgs = audioPath
    ? [...(audioStartSec > 0 ? ["-ss", audioStartSec.toFixed(3)] : []), "-i", audioPath]
    : [];

  const ffArgs = [
    "-y",
    "-f", "rawvideo",
    "-pix_fmt", "rgba",
    "-s", `${WIDTH}x${HEIGHT}`,
    "-r", String(FPS),
    "-i", "pipe:0",
    ...audioInputArgs,
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "21",
    "-pix_fmt", "yuv420p",
    ...(audioPath
      ? [
          "-af",
          `afade=t=in:d=0.1,afade=t=out:st=${Math.max(0, totalDuration - 0.55).toFixed(2)}:d=0.5,apad`,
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

    (async () => {
      try {
        const useEffect = Boolean(opts.effect);
        const useEffect2 = Boolean(opts.effect2);
        const flipTimes = Array.isArray(opts.flipTimes) ? opts.flipTimes : [];
        let segIdx = 0;
        let flipIdx = 0;
        let lastKey = "";
        let lastFrameBuf = null;
        let lastHitTime = -99;
        let prevVisibleKey = "";

        for (let f = 0; f < totalFrames; f++) {
          const t = f / FPS;

          while (segIdx < segments.length - 1 && t >= segments[segIdx].endTime) {
            segIdx++;
          }
          const prevFlipIdx = flipIdx;
          if (useEffect || useEffect2) {
            while (flipIdx < flipTimes.length && t >= flipTimes[flipIdx]) {
              flipIdx++;
            }
            if (flipIdx !== prevFlipIdx) {
              lastHitTime = t;
            }
          }

          const isDark = useEffect ? flipIdx % 2 === 0 : false;
          const seg = segments[segIdx];
          let visibleWords = 0;
          if (t >= seg.startTime) {
            for (let w = 0; w < seg.wordTimes.length; w++) {
              if (t >= seg.wordTimes[w]) visibleWords++;
            }
            if (visibleWords === 0) visibleWords = 1;
          }

          const visKey = `${segIdx}:${visibleWords}`;
          if (useEffect2 && visKey !== prevVisibleKey && visibleWords > 0) {
            lastHitTime = t;
          }
          prevVisibleKey = visKey;

          // Decay exposure pulse ~0.26s setelah tiap beat/kata masuk (mirip kurva lum 249->232 referensi)
          let pulse = 0;
          if (useEffect2 && lastHitTime >= 0) {
            const dtHit = t - lastHitTime;
            if (dtHit >= 0 && dtHit < 0.28) {
              pulse = Math.pow(1 - dtHit / 0.28, 1.8);
            }
          }
          const pulseBucket = useEffect2 ? Math.round(pulse * 12) : 0;
          const grainBucket = useEffect ? Math.floor(f / 3) : 0;
          const stateKey =
            useEffect || useEffect2
              ? `${segIdx}:${visibleWords}:${isDark ? 1 : 0}:${grainBucket}:${pulseBucket}`
              : `${segIdx}:${visibleWords}`;

          if (stateKey !== lastKey) {
            renderer.drawState(
              segIdx,
              seg,
              visibleWords,
              isDark,
              useEffect,
              grainBucket,
              useEffect2,
              pulseBucket / 12
            );
            lastFrameBuf = Buffer.from(renderer.canvas.data());
            lastKey = stateKey;
          }

          if (!ff.stdin.write(lastFrameBuf)) {
            await new Promise((res) => ff.stdin.once("drain", res));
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

function extractQuotedInfo(m) {
  const ctx = m?.message?.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage;
  if (!quoted) return { text: "", mediaType: null, mediaMsg: null };
  const text = String(
    quoted.conversation ||
      quoted.extendedTextMessage?.text ||
      quoted.imageMessage?.caption ||
      quoted.videoMessage?.caption ||
      ""
  ).trim();
  if (quoted.audioMessage) return { text, mediaType: "audio", mediaMsg: quoted.audioMessage };
  if (quoted.videoMessage) return { text, mediaType: "video", mediaMsg: quoted.videoMessage };
  return { text, mediaType: null, mediaMsg: null };
}

async function downloadBaileysMedia(msgObj, mediaType) {
  const key = mediaType === "audio" ? "audioMessage" : "videoMessage";
  const stream = await downloadContentFromMessage({ [key]: msgObj }, mediaType);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function extractFlagsAndInput(rawText) {
  let str = String(rawText || "");
  let startOffset = null;
  let endCut = null;
  let syncOffset = 0;
  let titleOverride = "";
  let artistOverride = "";
  let boxSize = BOX_SIZE;
  let scaleX = SCALE_X;
  let maxFontSize = MAX_FIT_FONT;
  let lowercase = true;
  let effect = false;
  let effect2 = false;

  const pullFlag = (re, cb) => {
    str = str.replace(re, (_, val) => {
      cb(String(val || "").trim());
      return " ";
    });
  };
  const pullBool = (re, cb) => {
    str = str.replace(re, () => {
      cb();
      return " ";
    });
  };

  pullFlag(/--(?:mulai|start)\s+([^\s\n]+)/gi, (v) => {
    const t = parseFlexibleTime(v);
    if (t !== null && t >= 0) startOffset = t;
  });
  pullFlag(/--(?:sampai|end)\s+([^\s\n]+)/gi, (v) => {
    const t = parseFlexibleTime(v);
    if (t !== null && t > 0) endCut = t;
  });
  pullFlag(/--(?:offset|geser|sync)\s+([+-]?\d+(?:\.\d+)?)/gi, (v) => {
    const n = Number(v);
    if (Number.isFinite(n) && Math.abs(n) <= 30) syncOffset = n;
  });
  pullFlag(/--(?:box|kotak)\s+(\d+)/gi, (v) => {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 100 && n <= 480) boxSize = n;
  });
  pullFlag(/--(?:font|size)\s+(\d+)/gi, (v) => {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 24 && n <= 96) maxFontSize = n;
  });
  pullFlag(/--(?:narrow|scale)\s+(\d+(?:\.\d+)?)/gi, (v) => {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0.5 && n <= 1.2) scaleX = n;
  });
  pullFlag(/--(?:judul|title)\s+"([^"]+)"/gi, (v) => {
    titleOverride = v;
  });
  pullFlag(/--(?:artis|artist)\s+"([^"]+)"/gi, (v) => {
    artistOverride = v;
  });
  pullBool(/--(?:case|kapital)\b/gi, () => {
    lowercase = false;
  });
  pullBool(/--(?:effect2|efek2)\b/gi, () => {
    effect2 = true;
  });
  pullBool(/--(?:effect|efek)\b/gi, () => {
    effect = true;
  });

  let spotifyUrl = "";
  const spMatch = str.match(/https?:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+[^\s\n]*/i);
  if (spMatch) {
    spotifyUrl = spMatch[0];
    str = str.replace(spMatch[0], " ");
  }

  return {
    cleanText: str.trim(),
    spotifyUrl,
    startOffset,
    endCut,
    syncOffset,
    titleOverride,
    artistOverride,
    boxSize,
    scaleX,
    maxFontSize,
    lowercase,
    effect,
    effect2
  };
}

export default {
  cmd: ["bwlirik", "whitelirik", "bwvid", "minilirik", "papalirik"],
  desk: "Generate video lirik kotak 136x136 per-word reflow (putih polos atau --effect B/W beat flash)",
    run: async ({ sock, m, jid, text, args, cmd, config }) => {
    const balas = (isi) => sock.sendMessage(jid, { text: isi }, { quoted: m });
    const reaksi = (emoji) =>
      sock.sendMessage(jid, { react: { text: emoji, key: m.key } }).catch(() => {});
    const prefix = config?.prefix || ".";
    const usedCmd = cmd || "whitelirik";
    const quoted = extractQuotedInfo(m);
    const mentah = String(text ?? (Array.isArray(args) ? args.join(" ") : "")).trim();
    const rawInput =
      mentah.replace(/^[^\w\s\[]?(?:whitelirik|bwlirik|bwvid|minilirik|papalirik)\b[ \t]*/i, "").trim() ||
      quoted.text;

    if (!rawInput) {
      return balas(
        `⬜ *WHITE LYRICS VIDEO*\n\n` +
          `*Cara Paling Simpel (Auto Lirik + Lagu):*\n` +
          `${prefix}${usedCmd} Paparazzi - Lady Gaga\n` +
          `${prefix}${usedCmd} https://open.spotify.com/track/xxx\n\n` +
          `*Atau Pakai Lirik LRC Manual:*\n` +
          `${prefix}${usedCmd} https://open.spotify.com/track/xxx\n` +
          `[00:00.00] baby, there's no other superstar\n` +
          `[00:02.63] you know that i'll be\n\n` +
          `*Opsional:*\n` +
          `--mulai 00:40 --sampai 01:00 --offset 0.2\n` +
          `--effect (kedip B/W + flicker ala video referensi)\n` +
          `--effect2 (efek flash exposure + pulse decay di bg putih)\n` +
          `--box 136 --font 62 --narrow 0.74 --kapital`
      );
    }

    const opts = extractFlagsAndInput(rawInput);
    await reaksi("⏳");

    const id = randomUUID().slice(0, 8);
    await fs.mkdir(TEMP_DIR, { recursive: true });
    const outputPath = path.join(TEMP_DIR, `whitelirik_${id}.mp4`);
    const sampah = [outputPath];

    try {
      const hasTimestamp =
        /\[\s*(?:\d{1,2}:)?\d{1,2}:\d{2}/.test(opts.cleanText) ||
        /^\s*\d{1,2}:\d{2}/m.test(opts.cleanText);

      let lrcRaw = "";
      let queryText = "";
      if (hasTimestamp) {
        const rawLines = opts.cleanText.split(/\r?\n/);
        const firstTsIdx = rawLines.findIndex(
          (ln) => /\[\s*(?:\d{1,2}:)?\d{1,2}:\d{2}/.test(ln) || /^\s*\d{1,2}:\d{2}/.test(ln)
        );
        if (firstTsIdx > 0) {
          queryText = rawLines.slice(0, firstTsIdx).join(" ").trim();
          lrcRaw = rawLines.slice(firstTsIdx).join("\n");
        } else {
          lrcRaw = opts.cleanText;
        }
      } else {
        queryText = opts.cleanText;
      }

      let spotifyUrl = opts.spotifyUrl || "";
      let trackMeta = null;
      let topSearch = null;
      if (spotifyUrl) {
        trackMeta = await fetchSpotifyTrackMeta(spotifyUrl).catch(() => null);
      } else if (queryText) {
        const res = await searchScrape(queryText).catch(() => null);
        const list = Array.isArray(res?.items)
          ? res.items
          : res?.tracks || res?.results || (Array.isArray(res) ? res : []);
        topSearch =
          list.find((x) => x?.type === "track" || /open\.spotify\.com\/track\//i.test(x?.url || "")) ||
          list[0] ||
          null;
        if (topSearch?.url) {
          spotifyUrl = topSearch.url;
          trackMeta = await fetchSpotifyTrackMeta(spotifyUrl).catch(() => null);
        }
      }

      const title = opts.titleOverride || trackMeta?.title || topSearch?.name || queryText || "lyrics";
      const metaArtist =
        trackMeta?.artistsText && trackMeta.artistsText !== "-"
          ? trackMeta.artistsText
          : Array.isArray(trackMeta?.artists)
            ? trackMeta.artists.join(", ")
            : "";
      const searchArtist = Array.isArray(topSearch?.artists) ? topSearch.artists.join(", ") : "";
      const artist = opts.artistOverride || metaArtist || searchArtist || "-";

      if (!lrcRaw.trim()) {
        const autoLrc = await fetchSyncedLyricsFromLrclib(title, artist !== "-" ? artist : "");
        if (!autoLrc) {
          throw new Error(
            `Lirik tersinkron tidak ditemukan otomatis untuk "${title}". Sertakan lirik [mm:ss.xx] ya.`
          );
        }
        lrcRaw = autoLrc;
      }

      const parsedLrc = parseLrcLines(lrcRaw);
      if (!parsedLrc.lines.length) {
        throw new Error("Tidak ada baris lirik ber-timestamp [mm:ss.xx] yang valid.");
      }

      let fullAudioPath = null;
      if (quoted.mediaMsg && quoted.mediaType) {
        const mediaBuf = await downloadBaileysMedia(quoted.mediaMsg, quoted.mediaType);
        fullAudioPath = path.join(TEMP_DIR, `white_in_${id}.${quoted.mediaType === "video" ? "mp4" : "ogg"}`);
        await fs.writeFile(fullAudioPath, mediaBuf);
        sampah.push(fullAudioPath);
      } else if (spotifyUrl) {
        const audioBuf = await ambilAudio(spotifyUrl, trackMeta || undefined, {
          apiKey: config?.apiKey
        });
        fullAudioPath = path.join(TEMP_DIR, `white_full_${id}.mp3`);
        await fs.writeFile(fullAudioPath, audioBuf);
        sampah.push(fullAudioPath);
      }

      const lrcTagOffset = parseLrcOffsetSec(lrcRaw);
      const totalShift = (opts.syncOffset || 0) - lrcTagOffset;
      const adjustedLines = parsedLrc.lines.map((ln) => ({
        ...ln,
        time: Math.max(0, ln.time + totalShift),
        endTime: ln.endTime ? Math.max(0, ln.endTime + totalShift) : null
      }));

      const probedAudioDur = fullAudioPath ? await probeDurationSec(fullAudioPath) : null;
      const lastLyricTime = adjustedLines[adjustedLines.length - 1].time;
      const startOffset = Number.isFinite(opts.startOffset)
        ? opts.startOffset
        : Math.max(0, adjustedLines[0].time - 0.15);
      let endCut = Number.isFinite(opts.endCut) ? opts.endCut : null;

      if (endCut === null) {
        endCut = lastLyricTime + 3.2;
      }

      if (probedAudioDur && endCut > probedAudioDur + 1.5 && !Number.isFinite(opts.endCut)) {
        endCut = Math.min(endCut, probedAudioDur + 1.5);
      }

      const clipDur = endCut - startOffset;
      if (clipDur <= 1) throw new Error("Rentang waktu terlalu pendek.");

      const shiftedLines = adjustedLines
        .filter((ln) => ln.time >= startOffset - 0.1 && ln.time <= startOffset + clipDur - 0.6)
        .map((ln) => ({
          ...ln,
          time: Math.max(0, ln.time - startOffset),
          endTime: ln.endTime ? Math.max(0.25, ln.endTime - startOffset) : null
        }));
      if (!shiftedLines.length) {
        throw new Error(
          `Tidak ada lirik di rentang ${formatClock(startOffset)} - ${formatClock(endCut)}.`
        );
      }

      const [vocal, beatFlips] = await Promise.all([
        fullAudioPath ? extractVocalEnvelope(fullAudioPath, startOffset, clipDur) : Promise.resolve(null),
        (opts.effect || opts.effect2) && fullAudioPath
          ? extractBeatFlips(fullAudioPath, startOffset, clipDur)
          : Promise.resolve([])
      ]);

      const segments = buildSegments(shiftedLines, vocal, {
        lowercase: opts.lowercase
      });
      if (!segments.length) throw new Error("Gagal membangun segment lirik.");

      const outroHoldSec = 0.6;
      const renderDur = clipDur + outroHoldSec;
      const flipTimes = (opts.effect || opts.effect2) ? buildFlipTimes(beatFlips, renderDur) : [];

      await renderWhiteLyricVideo(
        segments,
        renderDur,
        fullAudioPath,
        startOffset,
        outputPath,
        {
          boxSize: opts.boxSize,
          scaleX: opts.scaleX,
          maxFontSize: opts.maxFontSize,
          effect: opts.effect,
          effect2: opts.effect2,
          flipTimes
        }
      );

      const videoBuf = await fs.readFile(outputPath);
      const effectTag = opts.effect && opts.effect2
        ? " • ✨ Effect + Effect2"
        : opts.effect
          ? " • ✨ Effect"
          : opts.effect2
            ? " • ⚡ Effect2"
            : "";
      const caption =
        `${opts.effect ? "⬛⬜ *B/W Lyrics*" : "⬜ *White Lyrics*"}\n` +
        `🎵 *${title}* — ${artist}\n` +
        `⏱️ *Durasi:* ${renderDur.toFixed(1)}s (${formatClock(startOffset)} – ${formatClock(startOffset + clipDur)})` +
        `${fullAudioPath ? " • 🔊 Audio" : ""}` +
        effectTag;

      await sock.sendMessage(jid, { video: videoBuf, caption, mimetype: "video/mp4" }, { quoted: m });
      await reaksi("✅");
    } catch (err) {
      await reaksi("❌");
      return balas(`❌ Gagal membuat video:\n${err?.message || err}`);
    } finally {
      for (const p of sampah) await fs.unlink(p).catch(() => {});
    }
  }
};
