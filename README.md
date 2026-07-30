# TikTok Live Overlay & Control Panel

Aplikasi full-stack (Node.js + Express + Socket.io) untuk mengelola koneksi TikTok LIVE, antrean musik dari komentar penonton (`!play`), dan alert follower - lengkap dengan dashboard control panel dan dua overlay OBS terpisah bertema hitam-putih minimalis.

## Fitur

- **Live Connection Manager** - masukkan username TikTok langsung dari dashboard (tanpa hardcode), tombol Connect/Disconnect, indikator status real-time.
- **Music Request Engine** - penonton mengetik `!play judul - artis` di live chat, dicari otomatis lewat YouTube (via `yt-search`), masuk antrean, diputar berurutan.
- **Audio diputar dari dashboard, bukan dari overlay** - pemutar musik (hidden YouTube player) ada di halaman dashboard, lengkap dengan slider volume. Jadi suara musik keluar dari tab dashboard/laptop kamu dan bisa dikecilkan/dibesarkan kapan saja tanpa menyentuh OBS. Overlay musik di OBS murni tampilan visual saja (tidak mengeluarkan suara sendiri).
- **Follow Alert Engine** - event `follow` dari TikTok ditangkap dan ditampilkan sebagai notifikasi bergaya di overlay khusus, dengan sistem antrean tampilan (4 detik per notifikasi).
- **Dashboard Control Panel** - form koneksi, daftar antrean musik (skip/pause/hapus), slider volume, log aktivitas real-time. Tema monokrom, ultra-clean.
- **Dua Overlay OBS terpisah**:
  - `/overlay/music` - widget musik ala Spotify (album art, judul, artis, "Req by @user", indikator equalizer).
  - `/overlay/follow` - widget notifikasi follow (foto profil bulat, animasi fade/slide, auto-hide 4 detik).
  Keduanya transparan, rounded besar, tanpa border tegas - tambahkan sebagai Browser Source terpisah di OBS sesuai posisi yang kamu mau.

## Struktur Proyek

```
tiktok-overlay-app/
├── package.json
├── server.js                  # Express + Socket.io + TikTok connector + music/follow engine
├── public/
│   ├── dashboard.html          # Control panel + pemutar audio ("/")
│   ├── overlay-music.html      # Overlay musik untuk OBS ("/overlay/music")
│   ├── overlay-follow.html     # Overlay follow alert untuk OBS ("/overlay/follow")
│   ├── css/
│   │   ├── dashboard.css
│   │   ├── overlay-music.css
│   │   └── overlay-follow.css
│   └── js/
│       ├── dashboard.js
│       ├── overlay-music.js
│       └── overlay-follow.js
└── README.md
```

## Instalasi & Menjalankan

**Prasyarat:** Node.js versi 18 ke atas.

1. Masuk ke folder proyek:
   ```bash
   cd tiktok-overlay-app
   ```

2. Install dependensi:
   ```bash
   npm install
   ```

3. Jalankan server:
   ```bash
   npm start
   ```
   Atau mode development (auto-restart saat file berubah, perlu `nodemon`):
   ```bash
   npm run dev
   ```

4. Server akan berjalan di:
   - **Dashboard**: http://localhost:3000
   - **Overlay Musik (untuk OBS)**: http://localhost:3000/overlay/music
   - **Overlay Follow (untuk OBS)**: http://localhost:3000/overlay/follow
   - **Link Publik**: otomatis dibuat lewat `localtunnel` beberapa detik setelah server start, muncul langsung di dashboard (lihat bagian "Link Publik" di bawah kolom koneksi). Berguna kalau kamu perlu link yang bisa diakses dari luar jaringan lokal - misalnya karena TikTok Live Studio menolak link `localhost`.

## Link Publik (biar bukan `localhost`)

`localhost:3000` cuma bisa diakses dari komputer kamu sendiri, jadi kalau dibutuhkan link publik (misalnya diminta TikTok Live Studio, atau mau pasang overlay di perangkat/OBS lain), server ini otomatis membuka **tunnel publik** memakai `localtunnel` setiap kali dijalankan - tidak perlu install aplikasi tambahan atau daftar akun.

Begitu server nyala, tunggu beberapa detik, dan link publiknya akan muncul otomatis di dashboard dalam kotak **"Link publik aktif"**, lengkap dengan dua link overlay versi publik yang tinggal di-copy.

Beberapa catatan:
- Link publik ini **acak dan berubah setiap kali server di-restart** (bawaan `localtunnel` versi gratis).
- Kalau tunnel gagal terhubung (mis. jaringan server memblokir domain `loca.lt`), dashboard akan menampilkan status **"Gagal membuat link publik"** dan server otomatis mencoba lagi tiap beberapa detik - aplikasi tetap jalan normal secara lokal walau tunnel gagal.
- Untuk mematikan fitur ini (misal hanya mau dipakai lokal saja), jalankan dengan:
  ```bash
  DISABLE_TUNNEL=true npm start
  ```
- **Penting - keamanan**: hanya bagikan **link overlay** (`/overlay/music` dan `/overlay/follow`, versi publik maupun lokal) ke OBS/TikTok Live Studio. **Jangan pernah bagikan link dashboard** (halaman utama `/`) ke orang lain - siapa pun yang membuka link dashboard bisa ikut mengontrol koneksi TikTok dan antrean musikmu, karena saat ini dashboard belum punya proteksi password.

## Cara Pakai

### 1. Menghubungkan ke TikTok LIVE
1. Buka `http://localhost:3000`.
2. Masukkan username TikTok (tanpa `@`) yang sedang LIVE di kolom input.
3. Klik **Connect**. Status akan berubah: `Connecting...` -> `Connected @username`.
4. Klik **Disconnect** kapan saja untuk memutus koneksi.

> Catatan: `tiktok-live-connector` terhubung ke sesi LIVE publik TikTok. Username harus sedang LIVE saat proses connect dilakukan.

### 2. Menambahkan Overlay ke OBS
Tambahkan **dua** Browser Source terpisah (boleh di scene yang sama, posisi bebas):

1. Di OBS, tambahkan **Source** baru -> **Browser**.
2. Untuk widget musik, isi URL: `http://localhost:3000/overlay/music`.
3. Tambahkan **Source Browser** kedua untuk follow alert, isi URL: `http://localhost:3000/overlay/follow`.
4. Atur ukuran Width/Height sesuai kanvas (misal 1920x1080), background transparan otomatis didukung.
5. Aktifkan opsi **"Shutdown source when not visible"** = OFF, dan **"Refresh browser when scene becomes active"** sesuai kebutuhan.

> Overlay musik di OBS **tidak** mengeluarkan suara. Suara musik keluar dari tab dashboard (langkah berikutnya) supaya kamu bisa atur volumenya sendiri tanpa bolak-balik ke OBS.

> Kalau butuh link yang bisa dipakai di TikTok Live Studio atau perangkat lain (bukan cuma `localhost`), pakai link publik yang otomatis muncul di dashboard - lihat bagian "Link Publik" di atas.

### 3. Request Musik dari Chat
Penonton mengetik di kolom komentar TikTok LIVE:
```
!play judul lagu - nama artis
```
Contoh: `!play blinding lights - the weeknd`

Sistem akan:
- Mencari video di YouTube.
- Menambahkan ke antrean (terlihat di dashboard).
- Otomatis memutar jika tidak ada lagu lain yang sedang berjalan. Audio keluar dari tab dashboard (`http://localhost:3000`) - **pastikan tab dashboard tetap terbuka** selama live berlangsung.
- Overlay musik menampilkan widget ala Spotify dengan thumbnail, judul, artis, dan "Req by @username", sinkron dengan apa yang sedang diputar.

Kontrol dari dashboard:
- **Skip** - lompat ke lagu berikutnya.
- **Pause/Resume** - jeda/lanjutkan pemutaran.
- **Slider Volume** - atur besar/kecil suara musik langsung dari dashboard, tanpa memengaruhi tampilan overlay di OBS.
- Tombol **x** pada tiap item antrean - hapus dari antrean tanpa memutarnya.

### 4. Follow Alert
Setiap ada penonton baru yang follow saat LIVE, overlay `/overlay/follow` otomatis menampilkan notifikasi (foto profil, `@username`, "Mulai mengikuti") selama 4 detik dengan animasi fade/slide, lalu hilang. Jika banyak follower masuk bersamaan, notifikasi ditampilkan satu per satu secara berurutan (antrean).

### 5. Mode Uji Tanpa Live TikTok (opsional)
Di bagian bawah dashboard ada panel **"Alat Uji"** untuk mensimulasikan event follow dan `!play` tanpa perlu koneksi TikTok LIVE aktif - berguna untuk mendesain/menguji tampilan kedua overlay di OBS terlebih dahulu.

## Dependensi Utama

| Package | Fungsi |
|---|---|
| `express` | Web server & static file serving |
| `socket.io` | Komunikasi real-time server, dashboard, dan kedua overlay |
| `tiktok-live-connector` | Koneksi ke event TikTok LIVE (chat, follow, dll) - pakai subpath `/legacy` untuk struktur data flat |
| `yt-search` | Pencarian video/lagu YouTube tanpa API key |
| `localtunnel` | Membuat link publik otomatis (bukan `localhost`) yang tampil di dashboard |

## Catatan Teknis

- Audio musik diputar melalui **YouTube IFrame Player API** yang disembunyikan (ukuran 1x1px, posisi di luar layar) di halaman **dashboard**, bukan di overlay - sehingga volume bisa diatur dari dashboard tanpa perlu menyentuh OBS, dan tidak perlu menyimpan file audio.
- Overlay musik dan overlay follow adalah dua halaman independen yang keduanya tersinkron lewat Socket.io - kamu bisa menambahkan salah satu saja, atau keduanya, sesuai kebutuhan layout stream.
- Jika port `3000` sudah dipakai, jalankan dengan port lain:
  ```bash
  PORT=4000 npm start
  ```
- Semua state (antrean musik, status koneksi) disimpan di memori server. Merestart server akan mereset state.
- Untuk produksi/streaming jangka panjang, pertimbangkan menambahkan reconnect otomatis pada `tiktok-live-connector` dan persistensi antrean (database/file) sesuai kebutuhan.

## Troubleshooting

- **Gagal connect ke TikTok**: pastikan username benar dan akun sedang LIVE. TikTok dapat membatasi koneksi dari region/IP tertentu - coba lagi setelah beberapa saat.
- **Lagu tidak ditemukan**: coba format query lain, mis. `!play judul` tanpa nama artis.
- **Tidak ada suara musik**: pastikan tab dashboard (`http://localhost:3000`) tetap terbuka dan tidak di-mute oleh browser, lalu cek slider volume di dashboard.
- **Overlay tidak transparan di OBS**: pastikan menggunakan Source **Browser** (bukan screen capture) dan opsi background transparan pada versi OBS Anda aktif.
- **Link publik terus gagal / status "error"**: cek koneksi internet server, atau coba restart server. Kalau tetap gagal, jaringan tempat server berjalan mungkin memblokir domain `loca.lt` - aplikasi tetap bisa dipakai secara lokal (`localhost:3000`) sambil menunggu.
