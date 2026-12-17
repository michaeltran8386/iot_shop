import { app } from "./app.js";
import { initDb, isPostgres } from "./db.js";
import { googleClientId } from "./google.js";
import { seedIfEmpty } from "./seed.js";
import { dropOldDrafts } from "./student-identity.js";

await initDb();
await seedIfEmpty();
await dropOldDrafts();
if (!googleClientId()) console.log("[google] chưa có GOOGLE_CLIENT_ID: trang đăng nhập chỉ hiện email + mật khẩu");
const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`API (${isPostgres ? "PostgreSQL/Neon" : "SQLite"}) http://localhost:${port}/api/health`));
