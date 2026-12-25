/**
 * Plugins: spbr/sbpr lupa namanya jier
 * Author : OVAL/VALEN
 * Scrape: no.
 * req   : -
 * Type   : ESM
 * sumber code : https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
*/


const nomor = id => String(id || '').split('@')[0].split(':')[0]

export default {
  cmd: ['spbr'],
  desk: 'Tag yang tampil beda di tiap member: semua merasa di-tag',
  owner: true,
  group: true,
  run: async ({ sock, jid, args, balas }) => {
    const teks = (Array.isArray(args) ? args.join(' ') : String(args || '')).trim()
    if (!teks) return balas('*Cara pakai:* .spbr <pesan>\nContoh: .spbr halo {tag}, cek grup')

    const { generateMessageIDV2, encodeSignedDeviceIdentity, encodeWAMessage } = await import('@404oval/baileys')
    const { participants, addressingMode } = await sock.groupMetadata(jid)
    const me = sock.authState.creds.me
    const devices = await sock.getUSyncDevices(participants.map(p => p.id), false, false)
    await sock.assertSessions(devices.map(d => d.jid).filter(j => j !== me.id && j !== me.lid))

    const messageId = generateMessageIDV2(me.id)
    // isi untuk seluruh grup: kosong, cuma syarat supaya server mau menerima
    const grup = await sock.signalRepository.encryptGroupMessage({
      group: jid,
      data: encodeWAMessage({ messageContextInfo: {} }),
      meId: (addressingMode || 'lid') === 'lid' && me.lid ? me.lid : me.id
    })
    const kunci = { groupId: jid, axolotlSenderKeyDistributionMessage: grup.senderKeyDistributionMessage }
    const nodes = []
    let perluIdentitas = false
    let member = 0

    for (const { id } of participants) {
      const punyaBot = [nomor(me.id), nomor(me.lid)].includes(nomor(id))
      // semua device member ini (HP, WA Web, dll), kecuali device yang dipakai bot
      const tujuan = devices.map(d => d.jid).filter(j => nomor(j) === nomor(id) && j !== me.id && j !== me.lid)
      if (!tujuan.length) continue

      const tag = `@${nomor(id)}`
      const isi = teks.includes('{tag}') ? teks.replaceAll('{tag}', tag) : `${tag} ${teks}`
      let pesan = { extendedTextMessage: { text: isi, contextInfo: { mentionedJid: [id] } } }
      pesan.senderKeyDistributionMessage = kunci
      if (punyaBot) pesan = { deviceSentMessage: { destinationJid: jid, message: pesan } }

      try {
        const hasil = await sock.createParticipantNodes(tujuan, pesan, {})
        nodes.push(...hasil.nodes)
        perluIdentitas ||= hasil.shouldIncludeDeviceIdentity
        member++
      } catch (e) {
        console.error('[SPBR] gagal enkripsi', id, e.message)
      }
    }

    if (!nodes.length) return balas('❌ Ga ada device member yang bisa dikirimi.')

    const content = [{ tag: 'participants', attrs: {}, content: nodes }]
    content.push({ tag: 'enc', attrs: { v: '2', type: 'skmsg', 'decrypt-fail': 'hide' }, content: grup.ciphertext })
    if (perluIdentitas) {
      content.push({ tag: 'device-identity', attrs: {}, content: encodeSignedDeviceIdentity(sock.authState.creds.account, true) })
    }

    // catat balasan server, supaya ketahuan kalau pesannya ditolak
    const cek = node => {
      if (node.attrs.id !== messageId) return
      console.log('[SPBR] balasan server:', node.attrs.error ? `DITOLAK, error ${node.attrs.error}` : 'diterima')
      sock.ws.off('CB:ack,class:message', cek)
    }
    sock.ws.on('CB:ack,class:message', cek)
    setTimeout(() => sock.ws.off('CB:ack,class:message', cek), 30000)

    await sock.sendNode({
      tag: 'message',
      attrs: { id: messageId, to: jid, type: 'text', addressing_mode: addressingMode || 'lid' },
      content
    })

    console.log(`[SPBR] dikirim untuk ${member} member (${nodes.length} device)`)
  }
}
