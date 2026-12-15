import { app } from "./app.js";
import { initDb, isPostgres } from "./db.js";
import { seedIfEmpty } from "./seed.js";

await initDb();
await seedIfEmpty();
const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`API (${isPostgres ? "PostgreSQL/Neon" : "SQLite"}) http://localhost:${port}/api/health`));
