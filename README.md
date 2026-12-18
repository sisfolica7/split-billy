# Split Billy (versi Gemini gratis)

Scan struk, tap siapa makan apa, langsung kelihatan siapa bayar berapa.
Struk dibaca oleh AI **Google Gemini** pakai kuota gratis, dan di-hosting gratis di **Vercel**.

```
split-billy-gemini/
├─ public/          aplikasinya (index.html, ikon, manifest)
├─ api/scan.js      membaca foto struk dengan Gemini (API key disimpan di server, aman)
└─ package.json
```

---

## 1. Ambil API key Gemini (gratis)

1. Buka **aistudio.google.com** dan login pakai akun Google.
2. Klik **Get API key**, lalu **Create API key**.
3. Salin key-nya (diawali `AIza…`). **Jangan dibagikan** ke siapa pun dan jangan ditempel di dalam aplikasi.

Tidak perlu kartu kredit. Selama billing tidak diaktifkan, kamu tidak akan ditagih. Kalau kuota gratis harian habis, scan berhenti sampai kuota reset (tengah malam waktu Pasifik, sekitar jam 14–15 WIB).

## 2. Upload kode ke GitHub

1. Buat akun gratis di **github.com**.
2. Klik **New repository**, beri nama `split-billy`, lalu **Create**.
3. Klik **uploading an existing file**, drag semua isi folder ini (`public`, `api`, `package.json`, `README.md`), lalu **Commit changes**.

## 3. Deploy di Vercel (gratis)

1. Buka **vercel.com** dan pilih **Sign up with GitHub**.
2. Klik **Add New…**, pilih **Project**, pilih `split-billy`, lalu **Import**.
3. Framework Preset biarkan **Other**. Buka **Environment Variables**, lalu tambahkan:

   | Name | Value |
   |---|---|
   | `GEMINI_API_KEY` | key `AIza…` kamu |
   | `DAILY_SCAN_LIMIT` | `20` (maksimal scan per orang per hari, boleh diubah) |

4. Klik **Deploy**. Kira-kira 1 menit kemudian kamu dapat link seperti `https://split-billy.vercel.app`. Link itu yang dibagikan ke teman-teman.

## 4. (Disarankan) Batas harian yang akurat

1. Di project Vercel, buka **Storage**, pilih **Create / Connect**, lalu **Upstash for Redis** (gratis), dan hubungkan ke project.
2. Buka **Deployments**, klik **⋯**, lalu **Redeploy**.

Tanpa langkah ini, batas harian tetap jalan tapi bisa ter-reset sewaktu-waktu.

## Pasang seperti aplikasi

Buka link-nya di HP:
- **iPhone (Safari):** Share, lalu **Add to Home Screen**
- **Android (Chrome):** ⋮, lalu **Install app** / **Add to Home screen**

---

## Perlu diketahui

- **Kuota gratis.** Google memberi kuota gratis per hari. Batasnya bisa berubah dan bisa dicek di Google AI Studio. Aplikasi otomatis mencoba model Gemini lain kalau satu model sedang penuh.
- **Privasi.** Di kuota gratis, Google boleh memakai data yang dikirim untuk mengembangkan produknya. Foto struk dikirim ke Google untuk dibaca. Nama dan pembagian tagihan tetap di HP masing-masing. Kalau aplikasinya dipakai publik, tulis catatan singkat soal ini.
- **Ganti model.** Tambahkan env `GEMINI_MODEL`, misalnya `gemini-3.5-flash-lite` (lebih hemat kuota), lalu Redeploy.

## Update aplikasi

Edit atau upload file baru di GitHub. Vercel akan deploy ulang otomatis.
