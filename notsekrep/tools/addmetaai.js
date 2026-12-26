/**
 * PLUGIN      : AddMetaAi
 * NAME        : AddMetaAiToGroup   * VERSION     : 1.0.0
 * TYPE        : ESM (Node 20+)
 * CHANNEL     : https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * AUTHOR      : VALEN
 * SCRAPE      : false
 * KATEGORI    : NotSkrep
 * DESK        : Menambahkan Meta Ai Ke Grup
 * NOTE:       : DON'T REMOVE THIS CREDITS. JANGAN HAPUS WATERMARK INI, KALO DI HAPUS, DOSA GUA BUAT LU🗿
 */

module.exports = {
  cmd: ["addmetaai", "metaai"],
  desc: "tambahkan Meta AI ke dalam grup",
  owner: true,
  group: true,
  run: async ({ sock, jid, balas }) => {
    try {
      await sock.groupParticipantsUpdate(jid, ["867051314767696@bot"], "add");
      return balas("✅ Meta AI berhasil ditambahkan ke grup!");
    } catch (e) {
      return balas("❌ Gagal menambahkan Meta AI: " + (e?.message || e));
    }
  }
};
