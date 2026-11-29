# Aturan Kerja — BonBon API

## Database: READ ONLY

- Akses database hanya boleh **read** (`SELECT`). Jangan pernah menjalankan `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, DDL (`ALTER`/`CREATE`/`DROP`), atau migrasi apa pun tanpa izin eksplisit dari pemilik project.
- Jika sebuah tugas butuh operasi tulis ke database, **berhenti dan minta izin dulu**: jelaskan tabel, query/perintah yang akan dijalankan, dan alasannya. Tunggu persetujuan sebelum eksekusi.
- Jangan menjalankan `drizzle-kit push`, `drizzle-kit migrate`, atau `generate` yang menyentuh database tanpa izin.
- Seeder/fixture yang menulis data juga termasuk operasi tulis — perlakukan sama.
