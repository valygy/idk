/**
 * PLUGIN      : AddMetaAi
 * NAME        : AddMetaAiToGroup   * VERSION     : 1.0.0
 * TYPE        : ESM (Node 20+)
 * AUTHOR      : VALEN
 * SCRAPE      : false
 * KATEGORI    : NotSkrep
 * DESK        : Menambahkan Meta Ai Ke Grup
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
