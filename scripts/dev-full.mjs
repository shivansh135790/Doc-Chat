import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frontendDir = path.join(rootDir, "frontend");
const nextBin = path.join(frontendDir, "node_modules", "next", "dist", "bin", "next");

function startProcess(label, command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env },
    stdio: ["inherit", "pipe", "pipe"],
  });

  const prefix = (chunk, stream) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) {
        stream.write(`[${label}] ${lines[i]}\n`);
      }
    }
  };

  child.stdout?.on("data", (chunk) => prefix(chunk, process.stdout));
  child.stderr?.on("data", (chunk) => prefix(chunk, process.stderr));
  return child;
}

const backend = startProcess("backend", process.execPath, [path.join(rootDir, "scripts", "dev-backend.mjs")], rootDir);
const frontend = startProcess("frontend", process.execPath, [nextBin, "dev"], frontendDir);

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  backend.kill("SIGTERM");
  frontend.kill("SIGTERM");
  setTimeout(() => process.exit(code), 300);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

backend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[dev:full] backend exited with code ${code ?? 0}`);
    shutdown(code ?? 1);
  }
});

frontend.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[dev:full] frontend exited with code ${code ?? 0}`);
    shutdown(code ?? 1);
  }
});
