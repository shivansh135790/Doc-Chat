import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backendDir = path.join(rootDir, "backend");
const envFile = path.join(backendDir, ".env");

const venvPython =
  process.platform === "win32"
    ? path.join(backendDir, ".venv", "Scripts", "python.exe")
    : path.join(backendDir, ".venv", "bin", "python");

const pythonCmd = fs.existsSync(venvPython) ? venvPython : "python";
const env = { ...process.env };

if (!fs.existsSync(envFile)) {
  env.DATABASE_URL ??= "sqlite:///./docchat_local.db";
  env.EMBEDDING_PROVIDER ??= "local";
  env.LLM_PROVIDER ??= "mock";
  env.EMBEDDING_DIM ??= "256";
  console.log(
    "[backend] No backend/.env found — starting with local SQLite + local embeddings + mock LLM. Copy backend/.env.example to backend/.env for Postgres/OpenAI.",
  );
}

const child = spawn(
  pythonCmd,
  ["-m", "uvicorn", "app.main:app", "--reload", "--host", "127.0.0.1", "--port", "8000"],
  {
    cwd: backendDir,
    env,
    stdio: "inherit",
  },
);

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
