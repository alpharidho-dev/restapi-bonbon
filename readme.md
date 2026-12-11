# BonBon REST API

Layanan backend BonBon untuk pencatatan utang piutang antar perorangan dengan
bukti bon digital. API ini menangani autentikasi, pengelolaan toko, siklus bon,
klaim pembayaran, sengketa, notifikasi, unggah bukti, dan pengawasan oleh
customer service.

## Daftar Isi

- [Teknologi](#teknologi)
- [Struktur Proyek](#struktur-proyek)
- [Menjalankan Layanan](#menjalankan-layanan)
- [Konfigurasi](#konfigurasi)
- [Autentikasi dan Peran](#autentikasi-dan-peran)
- [Format Respons](#format-respons)
- [Daftar Endpoint](#daftar-endpoint)
- [Aturan Bisnis Utama](#aturan-bisnis-utama)
- [Notifikasi dan Push](#notifikasi-dan-push)
- [Database](#database)
- [Pengujian](#pengujian)

## Teknologi

| Kategori | Pilihan |
| --- | --- |
| Runtime | Node.js, TypeScript (ESM) |
| Framework | Express 5 |
| Database | PostgreSQL melalui Drizzle ORM |
| Validasi | Zod 4 |
| Autentikasi | JWT, `bcryptjs` |
| Unggah berkas | Multer, Cloudinary |
| Push notification | Firebase Admin SDK |
| Dokumentasi API | Swagger (OpenAPI) |
| Keamanan | Helmet, CORS, rate limit |

## Struktur Proyek

```text
src/
├── index.ts          Titik masuk: middleware global, router, health check
├── config/           Koneksi database, skema Drizzle, Cloudinary, Firebase, Swagger
├── controllers/      Logika penanganan tiap domain
├── middlewares/      Autentikasi JWT dan pembatasan peran
├── routes/           Definisi endpoint beserta anotasi OpenAPI
├── utils/            Notifikasi, batching, dan pengiriman push
├── validations/      Skema Zod untuk masukan request
└── types/            Deklarasi tipe tambahan untuk Express

test/                 Unit test (node:test)
drizzle/              Berkas migrasi SQL
api/                  Handler untuk deployment serverless
dist/                 Hasil build
```

Setiap domain mengikuti satu pola: `routes` memasang middleware dan anotasi,
`controllers` menjalankan logika, dan `validations` memeriksa masukan sebelum
menyentuh database.

## Menjalankan Layanan

Prasyarat:

- Node.js 20 atau lebih baru.
- PostgreSQL yang dapat dijangkau, misalnya instance Aiven.
- Kredensial Cloudinary untuk unggah gambar.
- Service account Firebase bila push notification ingin diaktifkan.

Langkah:

```bash
npm install
cp .env.example .env
npm run dev
```

Untuk menjalankan hasil build:

```bash
npm run build
npm start
```

Layanan berjalan pada `PORT` yang ditentukan, default `3000`. Dokumentasi
OpenAPI tersedia di `/api-docs`, dan pemeriksaan kesehatan di `/health`.

### Skrip

| Perintah | Kegunaan |
| --- | --- |
| `npm run dev` | Menjalankan server dengan `nodemon` dan `ts-node`. |
| `npm run build` | Mengompilasi TypeScript ke `dist/`. |
| `npm start` | Menjalankan hasil kompilasi. |
| `npm test` | Menjalankan unit test dengan `node:test`. |

## Konfigurasi

Seluruh konfigurasi dibaca dari `.env` di akar proyek. Salin `.env.example`
sebagai titik awal.

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | Ya | Connection string PostgreSQL. Sertakan `sslmode=require` untuk penyedia terkelola. |
| `PORT` | Tidak | Port HTTP, default `3000`. |
| `JWT_SECRET` | Ya | Kunci penandatanganan token. Gunakan nilai acak yang panjang. |
| `CLOUDINARY_CLOUD_NAME` | Ya | Nama cloud untuk unggah bukti. |
| `CLOUDINARY_API_KEY` | Ya | API key Cloudinary. |
| `CLOUDINARY_API_SECRET` | Ya | API secret Cloudinary. |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | Tidak | Path berkas service account, default `service-account.json`. |
| `FIREBASE_SERVICE_ACCOUNT` | Tidak | Isi JSON service account atau bentuk base64-nya, untuk deployment tanpa berkas. |

`FIREBASE_SERVICE_ACCOUNT` diprioritaskan di atas `FIREBASE_SERVICE_ACCOUNT_PATH`.
Bila keduanya tidak tersedia, server tetap berjalan dan fitur push dimatikan
dengan peringatan di log.

Berkas `.env` dan `service-account.json` tidak boleh dimasukkan ke repositori.

## Autentikasi dan Peran

Endpoint terproteksi memerlukan header berikut:

```http
Authorization: Bearer <token>
```

Token diterbitkan oleh `POST /api/auth/login` dan `POST /api/auth/register`.
Middleware autentikasi membaca ulang identitas dan peran dari database, bukan
mempercayai klaim token, sehingga perubahan peran atau penangguhan akun langsung
berlaku.

Peran yang dikenal:

| Peran | Cakupan |
| --- | --- |
| `customer` | Mengajukan bon, mengonfirmasi penerimaan, mengklaim pembayaran, membuka sengketa. |
| `owner` | Mengelola toko, menyetujui atau menolak bon, memverifikasi pembayaran, mencatat cicilan. |
| `cs` | Menangani sengketa, investigasi AML, dan penangguhan akun. |

Satu akun dapat memiliki lebih dari satu peran. Endpoint yang membutuhkan peran
tertentu mengembalikan `403` bila peran tersebut tidak dimiliki.

## Format Respons

Sebagian besar endpoint mengembalikan bentuk berikut:

```json
{
  "status": "success",
  "message": "Deskripsi singkat hasil",
  "data": {}
}
```

Kegagalan memakai `status: "error"` beserta `message` yang dapat ditampilkan ke
pengguna. Beberapa endpoint diagnostik lama masih memakai kunci `success` dan
dipertahankan apa adanya untuk kompatibilitas.

## Daftar Endpoint

### Autentikasi

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Publik | Registrasi akun. |
| `POST` | `/api/auth/login` | Publik | Login dan penerbitan token. |

Endpoint autentikasi dibatasi 5 permintaan per menit per alamat IP.

### Pengguna

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| `GET` | `/api/users/profile` | Terautentikasi | Profil pengguna. |
| `PATCH` | `/api/users/profile` | Terautentikasi | Perbarui profil dan pengaturan. |
| `PATCH` | `/api/users/fcm-token` | Terautentikasi | Simpan token FCM perangkat. |
| `GET` | `/api/profile` | Terautentikasi | Muatan token yang sedang aktif. |

### Toko

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| `POST` | `/api/stores` | `owner` | Daftarkan toko. |
| `GET` | `/api/stores/me` | `owner` | Toko milik pengguna. |
| `GET` | `/api/stores/qr/:qrCodeToken` | Publik | Cari toko dari token QR. |

### Bon

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| `POST` | `/api/debts` | `customer` | Ajukan bon baru. |
| `GET` | `/api/debts/customer` | `customer` | Daftar bon milik customer. |
| `GET` | `/api/debts/owner/inbox` | `owner` | Bon menunggu persetujuan dan verifikasi. |
| `GET` | `/api/debts/owner/all` | `owner` | Seluruh bon toko. |
| `PATCH` | `/api/debts/:id/approve` | `owner` | Setujui bon. |
| `PATCH` | `/api/debts/:id/reject` | `owner` | Tolak bon disertai alasan. |
| `PATCH` | `/api/debts/:id/confirm` | `customer` | Konfirmasi bon diterima. |
| `PATCH` | `/api/debts/:id/claim` | `customer` | Klaim pembayaran dengan bukti. |
| `PATCH` | `/api/debts/:id/verify` | `owner` | Verifikasi atau tolak klaim pembayaran. |
| `POST` | `/api/debts/:id/partial` | `owner` | Catat pembayaran sebagian. |
| `GET` | `/api/debts/:id/events` | Terautentikasi | Riwayat aksi pada bon. |

### Sengketa

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| `POST` | `/api/disputes` | Terautentikasi | Buka sengketa atas bon. |
| `GET` | `/api/cs/disputes` | `cs` | Daftar sengketa. |
| `PATCH` | `/api/cs/disputes/:id/resolve` | `cs` | Selesaikan sengketa. |

### Customer Service

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| `PATCH` | `/api/cs/users/:id/suspend` | `cs` | Tangguhkan akun. |
| `PATCH` | `/api/cs/debts/:id/aml` | `cs` | Putuskan investigasi AML. |

### Notifikasi dan Unggah

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| `GET` | `/api/notifications` | Terautentikasi | Daftar notifikasi pengguna. |
| `PATCH` | `/api/notifications/:id/read` | Terautentikasi | Tandai notifikasi dibaca. |
| `POST` | `/api/upload` | Terautentikasi | Unggah satu gambar bukti. |

### Diagnostik

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| `GET` | `/health` | Publik | Status layanan dan koneksi database. |
| `GET` | `/api/owner/dashboard` | `owner` | Uji cakupan peran owner. |
| `GET` | `/api/cs/dashboard` | `cs` | Uji cakupan peran cs. |

## Aturan Bisnis Utama

### Siklus Status Bon

```text
MENUNGGU -> DISETUJUI -> AKTIF -> VERIFIKASI -> LUNAS
    |                                 |
    v                                 v
 DITOLAK                       AKTIF (klaim ditolak)
```

- Bon diajukan customer dengan status `MENUNGGU`. Owner dapat menyetujui
  menjadi `DISETUJUI` atau menolaknya menjadi `DITOLAK` selama status masih
  `MENUNGGU`.
- Setelah disetujui, customer mengonfirmasi penerimaan sehingga status menjadi
  `AKTIF`.
- Customer mengklaim pembayaran dan bon masuk ke `VERIFIKASI`. Klaim di atas
  Rp2.000.000 diarahkan ke `PENDING_INVESTIGATION` untuk ditinjau CS.
- Owner memverifikasi klaim sehingga bon menjadi `LUNAS`, atau menolaknya
  sehingga kembali ke `AKTIF` dan bukti lama dibuang.
- Pembayaran sebagian dicatat owner tanpa mengubah status akhir bon.

### Anti-Wash Trading

- Maksimal 3 bon per 10 menit per customer. Permintaan berikutnya menerima
  `429`.
- Bon baru ditolak dengan `400` bila customer memiliki 10 bon berstatus `LUNAS`
  dalam 24 jam terakhir, indikasi transaksi fiktif.

### Batas Nominal dan Investigasi

- Klaim pembayaran di atas Rp2.000.000 tidak langsung diverifikasi owner, tetapi
  masuk `PENDING_INVESTIGATION` dan diputuskan melalui endpoint AML oleh CS.

### Unggah Bukti

- Hanya satu gambar per permintaan. Multer membatasi ukuran maksimum 2 MB dan
  tipe berkas JPEG atau PNG.
- Watermark `BonBon` dibakar saat unggah melalui transformasi Cloudinary, bukan
  ditambahkan pada URL, sehingga berkas asli tidak dapat dipakai tanpa label.

## Notifikasi dan Push

`src/utils/notification.ts` menyimpan notifikasi dan mengirim push sebagai dua
langkah terpisah:

- Notifikasi dengan `user_id` dan `type` yang sama, masih belum dibaca, dan
  berumur kurang dari 10 menit digabung menjadi satu baris. Pesan diberi prefiks
  jumlah, misalnya `[3] Ada bon baru`, dan `created_at` dimajukan. Referensi
  `debtId` ikut diperbarui agar navigasi menunjuk bon terakhir.
- Tipe notifikasi: `DEBT_NEW`, `DEBT_APPROVED`, `DEBT_REJECTED`,
  `PAYMENT_CLAIMED`, `PAYMENT_VERIFIED`, `DISPUTE_OPENED`, `DISPUTE_RESOLVED`.
- Push dikirim setelah notifikasi tersimpan. Kegagalan database maupun Firebase
  ditangani tanpa menggagalkan permintaan utama; pengguna tanpa token FCM
  dilewati.

## Database

Skema didefinisikan di `src/config/schema.ts` dan mencakup tabel `users`,
`roles`, `user_roles`, `stores`, `debts`, `debt_events`, `disputes`, dan
`notifications`.

Beberapa kolom baru belum memiliki berkas migrasi di `drizzle/`, termasuk
`users.fcm_token`, `notifications.type`, dan `notifications.debt_id`. Perubahan
tersebut belum dapat diterapkan ke database sampai migrasi dibuat dan
dijalankan.

Aturan operasional pada `AGENTS.md` berlaku untuk seluruh pekerjaan di
repositori ini: akses database bersifat baca saja. Operasi tulis, DDL, atau
migrasi hanya boleh dijalankan setelah mendapat izin eksplisit dari pemilik
proyek, disertai penjelasan tabel dan perintah yang akan dijalankan.

## Pengujian

```bash
npx tsc --noEmit
npm test
```

Test saat ini berfokus pada `src/utils/notification.ts`: pembuatan notifikasi,
penggabungan berdasarkan tipe dan waktu, pembaruan `debtId`, perilaku tanpa
token FCM, kegagalan Firebase, dan kegagalan database yang tidak dilempar ke
pemanggil. Database dan jaringan tidak diakses selama test berjalan.

## Dokumentasi Terkait

- `../docs/README.md` - indeks dokumentasi proyek.
- `../docs/FITUR_TERBARU_2026-12-12.md` - status fitur dan perubahan terakhir.
- `../docs/audit/AUDIT_KODE_TIDAK_TERPAKAI_2026-12-12.md` - temuan kode mati.
- `../docs/allcode/RESTAPI_BONBON_01.md` - kode sumber lengkap layanan.
