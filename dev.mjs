// npm run dev: API (3001) and UI (5173) together; Ctrl+C stops both
import { spawn } from "node:child_process";
const run = (dir) => spawn(`npm --prefix ${dir} run dev`, { stdio: "inherit", shell: true });
const all = [run("backend"), run("frontend")];
const stop = () => {
  for (const p of all) p.kill();
};
for (const p of all) p.on("exit", stop);
process.on("SIGINT", stop);
