import { app } from "./app.js";
import { seedIfEmpty } from "./seed.js";

seedIfEmpty();
const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`API http://localhost:${port}/api/health`));
