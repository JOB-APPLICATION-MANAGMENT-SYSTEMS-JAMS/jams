/** The built app on a free port, talking to the given API. */
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const listen = (server) => new Promise((r) => server.listen(0, "127.0.0.1", () => r(server.address().port)));

export async function startApp(apiBase) {
  const spare = http.createServer();
  const port = await listen(spare);
  await new Promise((r) => spare.close(r));
  const child = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], { cwd: root, env: { ...process.env, API_BASE_URL: apiBase }, stdio: "ignore" });
  for (let i = 0; i < 150; i++) {
    if (await fetch(`http://127.0.0.1:${port}/offline.html`).then((r) => r.ok, () => false)) return { port, stop: () => child.kill() };
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill();
  throw new Error("The app did not start. Run `pnpm build` first.");
}
