// Entrypoint Vercel: setiap request yang di-rewrite ke /api/index masuk ke
// Express app yang sama dengan yang dipakai `npm run dev`.
// `src/index.ts` hanya memanggil `app.listen` saat tidak berjalan di Vercel,
// jadi aman diimpor sebagai handler serverless.
import app from "../src/index.js";

export default app;
