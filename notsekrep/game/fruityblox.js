/**
 * Creator: VaLen&Dax
 * ChVal: https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * ChDax: https://whatsapp.com/channel/0029Vb8DlrE35fLwAiFSQ52r
 * ChBackupVal: https://whatsapp.com/channel/0029VbExEzGLY6dDHmGgRT1p
 * plis jangan hapus credits ch nya cuy, hargai pembuatnya🙂‍↕️
 *
 * PLUGIN      : fruityblox
 * NAME        : FruityBlox All-in-One (Game)
 * VERSION     : 1.0.0
 * TYPE        : CommonJS (Node 18+)
 * KATEGORI    : Game
 * DESK        : FruityBlox Blox Fruits: stock dealer, value list,
 *               detail item, kalkulator trade. Data publik live
 *               fruityblox.com, tanpa API key.
 *
 * TATA CARA   :
 * Isinya 5 command kategori game:
 * .bloxstock — stock Normal + Mirage sekaligus; .bloxstock normal / .bloxstock mirage buat satu dealer. Nama, tipe, rarity, harga Beli + Robux, jam reset WIB + sisa waktu
 * .bloxvalue — top 15 value; .bloxvalue fruit, .bloxvalue limited, atau .bloxvalue <nama> (43 buah + 24 limited)
 * .bloxitem <nama> — detail item: value, tipe/rarity, harga dealer, statistik market
 * .bloxtrade kitsune vs dough+gas — kalkulator trade, verdict W/F/L + selisih % + cek aturan 40%
 * .bloxfruits — menu bantuan
 */

const UA_dxygy =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SNAPSHOT_TANGGAL_805daxx = "29 Des 2026";

const judul805daxx = (t) => `ପ ｡ : ˚ ⊹ ⁺  *${t}* ˚`;
const baris1305daxx = (t) => `୨ৎ ｡ ˚ ${t}`;
const angkaIdDaxx505 = (n) => Number(n || 0).toLocaleString("id-ID");
const ringkas305daxx = (n) => {
  const v = Number(n || 0);
  const fmt = (x) => x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2).replace(".", ",").replace(/,0+$/, "");
  if (v >= 1e9) return `${fmt(v / 1e9)}B`;
  if (v >= 1e6) return `${fmt(v / 1e6)}M`;
  if (v >= 1e3) return `${fmt(v / 1e3)}K`;
  return String(v);
};
const normalDxygy = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Katalog buah: [slug, nama, tipe, rarity, harga Beli dealer, harga Robux perm]
// Harga dealer bersifat tetap di game; daftar stock-nya sendiri selalu live.
const KATALOG_1305daxx = [
  ["rocket", "Rocket", "Natural", "Common", 5000, 50],
  ["spin", "Spin", "Natural", "Common", 7500, 75],
  ["blade", "Blade", "Natural", "Common", 30000, 100],
  ["spring", "Spring", "Natural", "Common", 60000, 180],
  ["bomb", "Bomb", "Natural", "Common", 80000, 220],
  ["smoke", "Smoke", "Elemental", "Common", 100000, 250],
  ["spike", "Spike", "Natural", "Common", 180000, 380],
  ["flame", "Flame", "Elemental", "Uncommon", 250000, 550],
  ["ice", "Ice", "Elemental", "Uncommon", 350000, 750],
  ["sand", "Sand", "Elemental", "Uncommon", 420000, 850],
  ["dark", "Dark", "Elemental", "Uncommon", 500000, 950],
  ["eagle", "Eagle", "Beast", "Uncommon", 550000, 975],
  ["diamond", "Diamond", "Natural", "Uncommon", 600000, 1000],
  ["light", "Light", "Elemental", "Rare", 650000, 1100],
  ["rubber", "Rubber", "Natural", "Rare", 750000, 1200],
  ["ghost", "Ghost", "Natural", "Rare", 940000, 1275],
  ["magma", "Magma", "Elemental", "Rare", 960000, 1300],
  ["quake", "Quake", "Natural", "Legendary", 1000000, 1500],
  ["buddha", "Buddha", "Beast", "Legendary", 1200000, 1650],
  ["love", "Love", "Natural", "Legendary", 1300000, 1700],
  ["creation", "Creation", "Natural", "Legendary", 1400000, 1750],
  ["spider", "Spider", "Natural", "Legendary", 1500000, 1800],
  ["sound", "Sound", "Natural", "Legendary", 1700000, 1900],
  ["phoenix", "Phoenix", "Beast", "Legendary", 1800000, 2000],
  ["portal", "Portal", "Natural", "Legendary", 1900000, 2000],
  ["lightning", "Lightning", "Elemental", "Legendary", 2100000, 2100],
  ["pain", "Pain", "Natural", "Legendary", 2300000, 2200],
  ["blizzard", "Blizzard", "Elemental", "Legendary", 2400000, 2250],
  ["gravity", "Gravity", "Natural", "Mythical", 2500000, 2300],
  ["mammoth", "Mammoth", "Beast", "Mythical", 2700000, 2350],
  ["t-rex", "T-Rex", "Beast", "Mythical", 2700000, 2350],
  ["dough", "Dough", "Elemental", "Mythical", 2800000, 2400],
  ["shadow", "Shadow", "Natural", "Mythical", 2900000, 2425],
  ["gas", "Gas", "Elemental", "Mythical", 3200000, 2500],
  ["spirit", "Spirit", "Natural", "Mythical", 3400000, 2550],
  ["tiger", "Tiger", "Beast", "Mythical", 5000000, 3000],
  ["yeti", "Yeti", "Beast", "Mythical", 5000000, 3000],
  ["venom", "Venom", "Natural", "Mythical", 6000000, 3500],
  ["magnet", "Magnet", "Natural", "Mythical", 6000000, 3500],
  ["kitsune", "Kitsune", "Beast", "Mythical", 8000000, 4000],
  ["control", "Control", "Natural", "Mythical", 9000000, 4000],
  ["dragon-east", "Dragon East", "Beast", "Mythical", 15000000, 5000],
  ["dragon-west", "Dragon West", "Beast", "Mythical", 15000000, 5000],
].map(([slug, nama, tipe, rarity, beli, robux]) => ({ slug, nama, tipe, rarity, beli, robux }));

const ALIAS_805daxx = {
  rumble: "lightning", chop: "blade", falcon: "eagle", leopard: "tiger",
  westdragon: "dragon-west", eastdragon: "dragon-east",
  dragon: "dragon-west", trex: "t-rex",
};

// Snapshot value FruityBlox (halaman /blox-fruits-value-list) 29 Des 2026.
// Dipakai hanya bila halaman live tidak terjangkau dari server bot (dxygy).
const VALUE_SNAPSHOT_305daxx = [
  ["Dragon West", "fruit", 1450000000], ["Dragon East", "fruit", 1160000000],
  ["Kitsune", "fruit", 290000000], ["Yeti", "fruit", 160000000],
  ["Gas", "fruit", 75000000], ["Tiger", "fruit", 55000000],
  ["Rumble", "fruit", 40000000], ["Dough", "fruit", 30000000],
  ["Pain", "fruit", 20000000], ["T-Rex", "fruit", 20000000],
  ["Gravity", "fruit", 15000000], ["Buddha", "fruit", 10000000],
  ["Control", "fruit", 10000000], ["Mammoth", "fruit", 10000000],
  ["Portal", "fruit", 10000000], ["Spirit", "fruit", 10000000],
  ["Venom", "fruit", 10000000], ["Shadow", "fruit", 6500000],
  ["Blizzard", "fruit", 5000000], ["Creation", "fruit", 3500000],
  ["Phoenix", "fruit", 2750000], ["Sound", "fruit", 2500000],
  ["Love", "fruit", 1500000], ["Spider", "fruit", 1500000],
  ["Magma", "fruit", 1150000], ["Diamond", "fruit", 1000000],
  ["Quake", "fruit", 1000000], ["Eagle", "fruit", 800000],
  ["Ghost", "fruit", 800000], ["Light", "fruit", 800000],
  ["Rubber", "fruit", 700000], ["Ice", "fruit", 550000],
  ["Sand", "fruit", 420000], ["Dark", "fruit", 400000],
  ["Flame", "fruit", 250000], ["Spike", "fruit", 180000],
  ["Smoke", "fruit", 100000], ["Bomb", "fruit", 80000],
  ["Spring", "fruit", 60000], ["Blade", "fruit", 50000],
  ["Spin", "fruit", 7500], ["Rocket", "fruit", 5000],
  ["Adds", "fruit", 0],
  ["Perm Dragon Token", "limited", 2810000000],
  ["Purple Lightning", "limited", 1050000000],
  ["Parrot", "limited", 295000000],
  ["Yellow Lightning", "limited", 290000000],
  ["Red Lightning", "limited", 220000000],
  ["Celestial Pain", "limited", 180000000],
  ["Super Spirit Pain", "limited", 180000000],
  ["Green Lightning", "limited", 160000000],
  ["Sadness Pain", "limited", 150000000],
  ["Torment Pain", "limited", 150000000],
  ["Frustration Pain", "limited", 110000000],
  ["Requiem Eagle", "limited", 75000000],
  ["Glacier Eagle", "limited", 55000000],
  ["Matrix Eagle", "limited", 55000000],
  ["Azura Bomb", "limited", 50000000],
  ["Nuclear Bomb", "limited", 50000000],
  ["Thermite Bomb", "limited", 50000000],
  ["Rose Quartz Diamond", "limited", 35000000],
  ["Emerald Diamond", "limited", 32500000],
  ["Topaz Diamond", "limited", 32500000],
  ["Ruby Diamond", "limited", 25000000],
  ["Celebration Bomb", "limited", 15000000],
  ["Dragon Token", "limited", 0],
  ["Eclipse", "limited", 0],
].map(([nama, kategori, value]) => ({
  nama, kategori, value,
  slug: nama.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
}));

function cariKatalogDaxx505(q) {
  const n = normalDxygy(q);
  const slug = ALIAS_805daxx[n];
  if (slug) return KATALOG_1305daxx.find((k) => k.slug === slug);
  return KATALOG_1305daxx.find((k) => normalDxygy(k.nama) === n || normalDxygy(k.slug) === n)
    || KATALOG_1305daxx.find((k) => normalDxygy(k.nama).includes(n) && n.length >= 3);
}
function cariValue1305daxx(list, q) {
  const n = normalDxygy(q);
  const alias = { rumble: "rumble", lightning: "rumble", leopard: "tiger", chop: "blade", falcon: "eagle" }[n];
  const target = alias || n;
  return list.find((v) => normalDxygy(v.nama) === target)
    || list.find((v) => normalDxygy(v.nama).includes(target) && target.length >= 3);
}

async function ambilTeksDaxx505(url, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA_dxygy, Accept: "text/html,application/xhtml+xml", "Accept-Language": "id-ID,id;q=0.9,en;q=0.8" },
    });
    const teks = await res.text();
    if (teks.length > 3 * 1024 * 1024) throw new Error("respons kegedean");
    if (!res.ok || /just a moment|challenges\.cloudflare\.com/i.test(teks.slice(0, 4000))) {
      throw new Error(`HTTP ${res.status} (Cloudflare)`);
    }
    return teks;
  } finally { clearTimeout(timer); }
}
function teksPolos805daxx(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ").trim();
}
const keAngkaDxygy = (s) => Number(String(s).replace(/[^\d]/g, "")) || 0;

// Parse halaman /stock FruityBlox: "Rocket Rocket Natural 5.000 R 50" dst.
function parseStockFruity1305daxx(html) {
  const teks = teksPolos805daxx(html);
  const iNormal = teks.search(/\bNormal\b/);
  const iMirage = teks.search(/\bMirage\b/);
  if (iNormal < 0 || iMirage < 0 || iMirage < iNormal) throw new Error("struktur stock tidak dikenal");
  const ambil = (bagian) => {
    const hasil = [];
    for (const k of KATALOG_1305daxx) {
      const nama = k.nama.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pola = new RegExp(
        `(?:${nama}\\s+)?${nama}\\s+(Natural|Elemental|Beast)\\s+([\\d.,]+)\\s+R\\s+([\\d.,]+)`, "i");
      const m = bagian.match(pola);
      if (m) hasil.push({ ...k, tipe: m[1], beli: keAngkaDxygy(m[2]), robux: keAngkaDxygy(m[3]), urut: m.index });
    }
    return hasil.sort((a, b) => a.urut - b.urut);
  };
  const normal = ambil(teks.slice(iNormal, iMirage));
  const mirage = ambil(teks.slice(iMirage));
  if (!normal.length || !mirage.length) throw new Error("stock kosong hasil parse");
  return { normal, mirage };
}
// Mirror publik (isi sama, terverifikasi 29 Des 2026): nama saja, harga dari katalog.
function parseStockMirrorDaxx505(html) {
  const teks = teksPolos805daxx(html);
  const m = teks.match(/Normal dealer:\s*([^.]+)\.\s*Mirage dealer:\s*([^.]+)\./i);
  if (!m) throw new Error("mirror stock tidak dikenal");
  const petakan = (s) => s.split(",").map((x) => cariKatalogDaxx505(x.trim())).filter(Boolean);
  const normal = petakan(m[1]);
  const mirage = petakan(m[2]);
  if (!normal.length || !mirage.length) throw new Error("mirror stock kosong");
  return { normal, mirage };
}
async function ambilStock805daxx() {
  try {
    const html = await ambilTeksDaxx505("https://fruityblox.com/stock");
    return { ...parseStockFruity1305daxx(html), sumber: "fruityblox.com/stock (live)" };
  } catch (e1) {
    const html = await ambilTeksDaxx505("https://bloxfruits.trade/stock");
    return {
      ...parseStockMirrorDaxx505(html),
      sumber: "mirror bloxfruits.trade (FruityBlox kena Cloudflare dari server bot)",
    };
  }
}
// Parse halaman value list FruityBlox: "KITSUNE 290.000.000" dst.
function parseValueFruity305daxx(html) {
  const teks = teksPolos805daxx(html);
  const hasil = [];
  for (const v of VALUE_SNAPSHOT_305daxx) {
    const nama = v.nama.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pola = new RegExp(`(?:^|\\s)${nama}\\s+([\\d][\\d.,]*)`, "gi");
    let m, terakhir = null;
    while ((m = pola.exec(teks))) terakhir = m;
    if (terakhir) hasil.push({ ...v, value: keAngkaDxygy(terakhir[1]) });
  }
  if (hasil.length < 40) throw new Error("value list tidak terparse penuh");
  return hasil;
}
async function ambilValueDxygy() {
  try {
    const html = await ambilTeksDaxx505("https://fruityblox.com/blox-fruits-value-list");
    return { list: parseValueFruity305daxx(html), sumber: "fruityblox.com/blox-fruits-value-list (live)" };
  } catch {
    return {
      list: VALUE_SNAPSHOT_305daxx,
      sumber: `snapshot FruityBlox ${SNAPSHOT_TANGGAL_805daxx} (halaman live kena Cloudflare dari server bot)`,
    };
  }
}
function parseItemFruity1305daxx(html) {
  const teks = teksPolos805daxx(html);
  const ambil = (pola) => { const m = teks.match(pola); return m ? keAngkaDxygy(m[1]) : null; };
  const data = {
    aktivitas: (teks.match(/(High|Moderate|Low) Activity/i) || [])[1] || null,
    totalTrades: ambil(/([\d.,]+)\s+Total Trades/i),
    totalListings: ambil(/Total Listings:\s*([\d.,]+)/i),
    aktif: ambil(/Active Now:\s*([\d.,]+)/i),
    open: ambil(/\bOpen:\s*([\d.,]+)/i),
    inProgress: ambil(/In Progress:\s*([\d.,]+)/i),
    completed: ambil(/Completed:\s*([\d.,]+)/i),
    last30: ambil(/Last 30 Days:\s*([\d.,]+)/i),
    thisWeek: ambil(/This Week:\s*([\d.,]+)/i),
  };
  if (!data.totalListings && !data.totalTrades) throw new Error("statistik item tidak ditemukan");
  return data;
}

function resetBerikut805daxx(jamInterval) {
  const now = new Date();
  const batas = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours()));
  batas.setUTCHours(batas.getUTCHours() + (jamInterval - (now.getUTCHours() % jamInterval)));
  return batas;
}
const jamWibDaxx505 = (d) =>
  new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false }).format(d) + " WIB";
function sisaWaktu1305daxx(d) {
  let detik = Math.max(0, Math.floor((d - Date.now()) / 1000));
  const j = Math.floor(detik / 3600); detik %= 3600;
  const m = Math.floor(detik / 60); const s = detik % 60;
  return `${j}j ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}d`;
}
async function gambarBuahDxygy(slug) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(`https://assets.fruityblox.com/blox-fruits/${slug}.webp`, {
      signal: ctrl.signal, headers: { "User-Agent": UA_dxygy },
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100 || buf.length > 2 * 1024 * 1024) return null;
    if (buf.toString("ascii", 0, 4) !== "RIFF") return null;
    return buf;
  } catch { return null; }
}

module.exports = {
  cmd: ["bloxstock", "bloxvalue", "bloxitem", "bloxtrade", "bloxfruits"],
  desc: "FruityBlox: stock dealer, value list, detail item, kalkulator trade Blox Fruits",
  owner: false,
  group: false,
  run: async (ctx) => {
    const { sock, m, jid, text, balas, config } = ctx;
    const p = config?.prefix || ".";
    const cmd = String(ctx.cmd || "bloxfruits").toLowerCase();
    const arg = String(text || "").trim();
    const reaksi = (e) => sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {});
    const kirimFooter = async (footer, gambar) => {
      try {
        const { kirimFooter805daxx } = await import("../../../lib/footer805daxx.js");
        if (await kirimFooter805daxx(ctx, { footerText: footer, headerImage: gambar || undefined })) return;
      } catch {}
      if (gambar) {
        try { await sock.sendMessage(jid, { image: gambar, caption: footer }, { quoted: m }); await reaksi("✅"); return; } catch {}
      }
      await balas(footer);
      await reaksi("✅");
    };
    const gagal = async (judul, pesan, ikon = "❌") => {
      ctx.__statusSelesai = true;
      await reaksi(ikon);
      return balas([judul805daxx(judul), baris1305daxx(pesan)].join("\n"));
    };
    const caraPakai = [
      judul805daxx("FruityBlox — Blox Fruits"),
      baris1305daxx(`*${p}bloxstock* — stock Normal + Mirage sekarang`),
      baris1305daxx(`*${p}bloxstock normal* / *${p}bloxstock mirage* — satu dealer saja`),
      baris1305daxx(`*${p}bloxvalue* — value tertinggi · *${p}bloxvalue kitsune* — cari item`),
      baris1305daxx(`*${p}bloxvalue limited* — value limited teratas`),
      baris1305daxx(`*${p}bloxitem creation* — detail item + statistik market`),
      baris1305daxx(`*${p}bloxtrade kitsune vs dough+gas* — kalkulator W/F/L`),
      "",
      "Sumber data: fruityblox.com (stock, value list, item market).",
    ].join("\n");

    if (cmd === "bloxfruits" && !arg) {
      ctx.__statusSelesai = true;
      await reaksi("❓");
      return balas(caraPakai);
    }
    await reaksi("⏳");
    await balas(`⏳ *Sedang diproses, mohon tunggu sebentar ya...*\nFitur *.${cmd}* lagi dikerjakan.`).catch(() => {});

    try {
      if (cmd === "bloxstock" || cmd === "bloxfruits") {
        const mau = arg.toLowerCase();
        if (mau && !["normal", "mirage", "semua", "all"].includes(mau)) {
          return gagal("Blox Fruits Stock",
            `Pilihan dealer tidak dikenal: *${arg}*. Pakai *${p}bloxstock*, *${p}bloxstock normal*, atau *${p}bloxstock mirage*.`, "❓");
        }
        const stock = await ambilStock805daxx();
        const barisDealer = (judulDealer, daftar, interval) => {
          const reset = resetBerikut805daxx(interval);
          const out = ["", `*${judulDealer}* · reset ${jamWibDaxx505(reset)} (sisa ${sisaWaktu1305daxx(reset)})`];
          for (const f of daftar) {
            out.push(baris1305daxx(
              `🍎 *${f.nama}* (${f.tipe} · ${f.rarity}) — ${angkaIdDaxx505(f.beli)} Beli · R$ ${angkaIdDaxx505(f.robux)}`));
          }
          return out;
        };
        const isi = [judul805daxx("Blox Fruits Stock")];
        if (mau !== "mirage") isi.push(...barisDealer("🏪 Normal Dealer (rotasi 4 jam)", stock.normal, 4));
        if (mau !== "normal") isi.push(...barisDealer("🌫️ Mirage Dealer (rotasi 2 jam, Sea 2/3)", stock.mirage, 2));
        isi.push("", baris1305daxx(`🕐 Diambil ${jamWibDaxx505(new Date())} · Sumber: ${stock.sumber}`),
          "", "✅ *Bloxstock* berhasil dieksekusi.");
        const termahal = [...stock.normal, ...stock.mirage].sort((a, b) => b.beli - a.beli)[0];
        const gambar = termahal ? await gambarBuahDxygy(termahal.slug) : null;
        return kirimFooter(isi.join("\n"), gambar);
      }

      if (cmd === "bloxvalue") {
        const { list, sumber } = await ambilValueDxygy();
        const q = arg.toLowerCase();
        let tampil, judulTampil;
        if (!q) {
          tampil = [...list].sort((a, b) => b.value - a.value).slice(0, 15);
          judulTampil = "Value Tertinggi Blox Fruits";
        } else if (q === "limited" || q === "fruit" || q === "buah") {
          const kat = q === "limited" ? "limited" : "fruit";
          tampil = list.filter((v) => v.kategori === kat).sort((a, b) => b.value - a.value).slice(0, 15);
          judulTampil = kat === "limited" ? "Value Limited Teratas" : "Value Buah Teratas";
        } else {
          const ketemu = cariValue1305daxx(list, arg);
          if (!ketemu) {
            return gagal("Blox Fruits Value",
              `Item *${arg}* tidak ditemukan. Contoh: *${p}bloxvalue kitsune*, *${p}bloxvalue dragon west*, *${p}bloxvalue limited*.`, "❓");
          }
          tampil = [ketemu];
          judulTampil = `Value ${ketemu.nama}`;
        }
        const isi = [judul805daxx(judulTampil), ""];
        tampil.forEach((v, i) => isi.push(baris1305daxx(
          `${tampil.length > 1 ? `${i + 1}. ` : ""}*${v.nama}* (${v.kategori}) — ${ringkas305daxx(v.value)} (${angkaIdDaxx505(v.value)})`)));
        isi.push("", baris1305daxx(`Sumber: ${sumber}`), "", "✅ *Bloxvalue* berhasil dieksekusi.");
        return kirimFooter(isi.join("\n"), null);
      }

      if (cmd === "bloxitem") {
        if (!arg) {
          return gagal("Detail Item Blox Fruits",
            `Butuh nama item dulu ya. Contoh: *${p}bloxitem creation*, *${p}bloxitem kitsune*, *${p}bloxitem purple lightning*.`, "❓");
        }
        const { list, sumber } = await ambilValueDxygy();
        const item = cariValue1305daxx(list, arg);
        const katalog = cariKatalogDaxx505(arg);
        if (!item && !katalog) {
          return gagal("Detail Item Blox Fruits", `Item *${arg}* tidak ditemukan di FruityBlox.`, "❓");
        }
        const nama = item?.nama || katalog.nama;
        const slug = item?.slug || katalog.slug;
        let market = null;
        try {
          const html = await ambilTeksDaxx505(`https://fruityblox.com/items/${slug}`);
          market = parseItemFruity1305daxx(html);
        } catch {}
        const isi = [judul805daxx(`${nama} — Blox Fruits`), ""];
        if (item) isi.push(baris1305daxx(`💎 Value : *${ringkas305daxx(item.value)}* (${angkaIdDaxx505(item.value)}) · kategori ${item.kategori}`));
        if (katalog) {
          isi.push(baris1305daxx(`🍎 Tipe : *${katalog.tipe}* · Rarity *${katalog.rarity}*`));
          isi.push(baris1305daxx(`🏪 Harga dealer : ${angkaIdDaxx505(katalog.beli)} Beli · R$ ${angkaIdDaxx505(katalog.robux)} (perm)`));
        }
        if (market) {
          isi.push("", "*Statistik market FruityBlox*");
          if (market.aktivitas) isi.push(baris1305daxx(`📈 Aktivitas : *${market.aktivitas}*`));
          if (market.totalTrades != null) isi.push(baris1305daxx(`🤝 Total trades : *${angkaIdDaxx505(market.totalTrades)}*`));
          if (market.totalListings != null) {
            isi.push(baris1305daxx(
              `📋 Listings : ${angkaIdDaxx505(market.totalListings)} total · ${angkaIdDaxx505(market.aktif)} aktif · ${angkaIdDaxx505(market.open)} open · ${angkaIdDaxx505(market.inProgress)} in progress · ${angkaIdDaxx505(market.completed)} selesai`));
          }
          if (market.last30 != null) isi.push(baris1305daxx(`🗓️ 30 hari terakhir : ${angkaIdDaxx505(market.last30)} · minggu ini ${angkaIdDaxx505(market.thisWeek)}`));
        } else {
          isi.push(baris1305daxx("📋 Statistik market lagi tidak terjangkau dari server bot (Cloudflare FruityBlox)."));
        }
        isi.push("", baris1305daxx(`🔗 fruityblox.com/items/${slug}`),
          baris1305daxx(`Sumber value: ${sumber}`), "", "✅ *Bloxitem* berhasil dieksekusi.");
        const gambar = katalog ? await gambarBuahDxygy(katalog.slug) : null;
        return kirimFooter(isi.join("\n"), gambar);
      }

      if (cmd === "bloxtrade") {
        const sisi = arg.split(/\s+(?:vs|versus)\s+|\s*\|\s*/i);
        if (sisi.length !== 2 || !sisi[0] || !sisi[1]) {
          return gagal("Kalkulator Trade Blox Fruits",
            `Formatnya: *${p}bloxtrade <item kamu> vs <item dia>*. Contoh: *${p}bloxtrade kitsune vs dough+gas* atau *${p}bloxtrade 2x buddha vs portal*.`, "❓");
        }
        const { list, sumber } = await ambilValueDxygy();
        const parseSisi = (s) => {
          const items = [];
          for (const potong of s.split(/[+,]/).map((x) => x.trim()).filter(Boolean)) {
            const mQty = potong.match(/^(\d+)\s*x\s+(.+)$/i) || potong.match(/^(.+?)\s+x\s*(\d+)$/i);
            const qty = mQty ? Number(mQty[1].match(/^\d+$/) ? mQty[1] : mQty[2]) : 1;
            const namaItem = mQty ? (mQty[1].match(/^\d+$/) ? mQty[2] : mQty[1]) : potong;
            const v = cariValue1305daxx(list, namaItem);
            if (!v) throw new Error(`item "${namaItem}" tidak ditemukan`);
            items.push({ ...v, qty: Math.min(99, Math.max(1, qty || 1)) });
          }
          return items;
        };
        let kiri, kanan;
        try { kiri = parseSisi(sisi[0]); kanan = parseSisi(sisi[1]); }
        catch (e) {
          return gagal("Kalkulator Trade Blox Fruits",
            `${e.message}. Contoh nama: kitsune, dough, gas, dragon west, purple lightning.`, "❓");
        }
        const total = (items) => items.reduce((a, v) => a + v.value * v.qty, 0);
        const totalKiri = total(kiri), totalKanan = total(kanan);
        const selisih = totalKanan - totalKiri;
        const persen = totalKiri ? (selisih / totalKiri) * 100 : 0;
        const verdict = persen > 10 ? "🏆 W (Win)" : persen < -10 ? "💀 L (Lose)" : "🤝 F (Fair)";
        const fmtSisi = (items) => items.map((v) => `${v.qty > 1 ? v.qty + "x " : ""}${v.nama} (${ringkas305daxx(v.value * v.qty)})`).join(" + ");
        const beliTotal = (items) => items.reduce((a, v) => {
          const k = cariKatalogDaxx505(v.nama);
          return a + (k ? k.beli * v.qty : 0);
        }, 0);
        const beliKiri = beliTotal(kiri), beliKanan = beliTotal(kanan);
        const isi = [
          judul805daxx("Kalkulator Trade Blox Fruits"), "",
          baris1305daxx(`📤 Kamu kasih : ${fmtSisi(kiri)}`),
          baris1305daxx(`   Total value : *${ringkas305daxx(totalKiri)}*`),
          baris1305daxx(`📥 Kamu dapat : ${fmtSisi(kanan)}`),
          baris1305daxx(`   Total value : *${ringkas305daxx(totalKanan)}*`),
          "",
          baris1305daxx(`⚖️ Hasil : *${verdict}* · selisih ${selisih >= 0 ? "+" : "−"}${ringkas305daxx(Math.abs(selisih))} (${persen >= 0 ? "+" : ""}${persen.toFixed(1).replace(".", ",")}%)`),
        ];
        if (beliKiri && beliKanan) {
          const rasio = Math.abs(beliKiri - beliKanan) / Math.max(beliKiri, beliKanan);
          isi.push(baris1305daxx(
            `🏪 Harga dealer : ${ringkas305daxx(beliKiri)} vs ${ringkas305daxx(beliKanan)} Beli · beda ${(rasio * 100).toFixed(0)}% (${rasio <= 0.4 ? "lolos aturan 40%" : "di atas aturan 40%, trade bisa ditolak game"})`));
        }
        isi.push("", baris1305daxx(`Value dari ${sumber}`), "", "✅ *Bloxtrade* berhasil dieksekusi.");
        return kirimFooter(isi.join("\n"), null);
      }

      return gagal("FruityBlox", caraPakai, "❓");
    } catch (e) {
      return gagal(`FruityBlox — ${cmd}`,
        `❌ *${cmd}* gagal dieksekusi.\n\nError: ${String(e.message || e).slice(0, 300)}\n\nCoba lagi nanti ya.`);
    }
  },
};
