# MyCode

REST API publik buat bot WhatsApp. Creator: VaLen.

- Web + docs + API (domain utama): https://mycode.style.dev
- Alias: https://valygy.sitey.my (DNS sitey kadang tidak reachable dari ISP Indonesia)
- Tanpa API key, tanpa dependency (Node.js >= 18 bawaan saja)
- Jalan di VPS (panel panelfreeval), kode di GitHub

## Endpoint

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/api/status` | Status + uptime |
| GET | `/api/quote` | Quote acak |
| GET | `/api/cuaca?kota=Jakarta` | Cuaca kota |
| GET | `/api/kurs?dari=USD&ke=IDR&jumlah=10` | Konversi mata uang |
| GET | `/api/wa-link?nomor=62812...&teks=halo` | Link wa.me |
| GET | `/api/qr?teks=halo` | QR PNG |
| GET | `/api/tiktok/search?q=hindia` | Cari TikTok |
| GET | `/api/tiktok/download?url=...` | Download TikTok no WM |
| POST | `/api/echo` | Echo JSON |

## Jalanin sendiri

```bash
node index.js        # port 3017, atau PORT=xxxx node index.js
```
