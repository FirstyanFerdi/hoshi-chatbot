import { spawn, execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import http from "node:http";
import path from "node:path";

const PORT = Number(process.env.PORT || 4100);
const SANDBOX_IMAGE = process.env.SANDBOX_IMAGE || "hoshi-python-sandbox:latest";
const WORKSPACES_VOLUME = process.env.WORKSPACES_VOLUME_NAME || "hoshi-chatbot_workspaces";
const EXECUTOR_TOKEN = process.env.SANDBOX_EXECUTOR_TOKEN || "";

const MAX_OUTPUT_BYTES = 128 * 1024;
const DEFAULT_CPUS = 1.0;
const MAX_CPUS = 2.0;
const DEFAULT_MEMORY_MB = 1024;
const MAX_MEMORY_MB = 2048;
const DEFAULT_TIMEOUT_SEC = 120;
const MAX_TIMEOUT_SEC = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXEC_ID_RE = /^[a-zA-Z0-9_-]{6,64}$/;

const activeContainers = new Map();

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Body permintaan terlalu besar."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf-8") || "{}"));
      } catch {
        reject(new Error("JSON tidak valid."));
      }
    });
    req.on("error", reject);
  });
}

function validateRelPath(raw) {
  if (typeof raw !== "string" || !raw.trim() || raw.includes("\0") || raw.includes("\\")) {
    return null;
  }
  if (path.isAbsolute(raw)) return null;
  const norm = path.posix.normalize(raw.trim()).replace(/^\.\//, "");
  if (!norm || norm === "." || norm === ".." || norm.startsWith("../") || norm.includes("/../")) {
    return null;
  }
  return norm;
}

function clampNumber(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function buildSandboxDockerArgs(projectId, containerName, cpus, memoryMb, interactiveStdin) {
  const safeVol = WORKSPACES_VOLUME;
  const args = [
    "run",
    "--rm",
    "--name",
    containerName,
    "--network",
    "none",
    "--user",
    "1000:1000",
    "--read-only",
    "--tmpfs",
    "/tmp:rw,noexec,nosuid,size=256m",
    "--cpus",
    String(cpus),
    "--memory",
    `${Math.round(memoryMb)}m`,
    "--memory-swap",
    `${Math.round(memoryMb)}m`,
    "--pids-limit",
    "128",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--env",
    "PYTHONDONTWRITEBYTECODE=1",
    "--env",
    "PYTHONUNBUFFERED=1",
    "--env",
    "MPLBACKEND=Agg",
    "--env",
    "MPLCONFIGDIR=/tmp/mpl",
    "--env",
    "HOME=/tmp",
    "--env",
    "OPENBLAS_NUM_THREADS=1",
    "--env",
    "OMP_NUM_THREADS=1",
    "--workdir",
    "/workspace",
    "--mount",
    `type=volume,src=${safeVol},dst=/workspace,volume-subpath=${projectId}`,
    "--mount",
    `type=volume,src=${safeVol},dst=/workspace/data/raw,volume-subpath=${projectId}/data/raw,readonly`,
  ];

  if (interactiveStdin) {
    args.push("-i");
  }
  args.push(SANDBOX_IMAGE);
  return args;
}

function killContainer(containerName) {
  return new Promise((resolve) => {
    execFile("docker", ["kill", containerName], { timeout: 5000 }, () => resolve());
  });
}

function appendCapped(current, chunk) {
  if (current.len >= MAX_OUTPUT_BYTES) {
    current.truncated = true;
    return;
  }
  const remaining = MAX_OUTPUT_BYTES - current.len;
  if (chunk.length > remaining) {
    current.bufs.push(chunk.subarray(0, remaining));
    current.len += remaining;
    current.truncated = true;
  } else {
    current.bufs.push(chunk);
    current.len += chunk.length;
  }
}

function runEphemeralPython({
  executionId,
  projectId,
  pythonArgs,
  stdinData,
  timeoutSec,
  cpus,
  memoryMb,
}) {
  const containerName = `hoshi-py-${executionId}`;
  const dockerArgs = [
    ...buildSandboxDockerArgs(projectId, containerName, cpus, memoryMb, Boolean(stdinData)),
    "python3",
    ...pythonArgs,
  ];

  return new Promise((resolve) => {
    const started = Date.now();
    const stdoutState = { bufs: [], len: 0, truncated: false };
    const stderrState = { bufs: [], len: 0, truncated: false };
    let timedOut = false;
    let killed = false;

    const child = spawn("docker", dockerArgs, {
      stdio: [stdinData ? "pipe" : "ignore", "pipe", "pipe"],
    });

    activeContainers.set(executionId, {
      containerName,
      markKilled: () => {
        killed = true;
      },
    });

    const timer = setTimeout(() => {
      timedOut = true;
      void killContainer(containerName);
    }, timeoutSec * 1000);

    child.stdout.on("data", (chunk) => appendCapped(stdoutState, chunk));
    child.stderr.on("data", (chunk) => appendCapped(stderrState, chunk));

    if (stdinData && child.stdin) {
      child.stdin.write(stdinData);
      child.stdin.end();
    }

    child.on("error", (err) => {
      clearTimeout(timer);
      activeContainers.delete(executionId);
      resolve({
        executionId,
        exitCode: -1,
        stdout: "",
        stderr: `Gagal menjalankan container sandbox: ${err.message}`,
        timedOut,
        killed,
        durationMs: Date.now() - started,
        truncated: false,
      });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      activeContainers.delete(executionId);
      const stdout = Buffer.concat(stdoutState.bufs).toString("utf-8");
      const stderr = Buffer.concat(stderrState.bufs).toString("utf-8");
      resolve({
        executionId,
        exitCode: typeof code === "number" ? code : -1,
        stdout: stdoutState.truncated ? `${stdout}\n... [stdout dipotong]` : stdout,
        stderr: stderrState.truncated ? `${stderr}\n... [stderr dipotong]` : stderr,
        timedOut,
        killed,
        durationMs: Date.now() - started,
        truncated: stdoutState.truncated || stderrState.truncated,
      });
    });
  });
}

function checkAuth(req, res) {
  if (!EXECUTOR_TOKEN) return true;
  if (req.headers["x-sandbox-token"] !== EXECUTOR_TOKEN) {
    sendJson(res, 401, { error: "Token sandbox tidak valid." });
    return false;
  }
  return true;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");

  if (req.method === "GET" && url.pathname === "/health") {
    execFile(
      "docker",
      ["image", "inspect", SANDBOX_IMAGE, "--format", "{{.Id}}"],
      { timeout: 5000 },
      (err, stdout) => {
        if (err) {
          sendJson(res, 503, {
            ok: false,
            error: `Image sandbox ${SANDBOX_IMAGE} tidak tersedia.`,
          });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          image: SANDBOX_IMAGE,
          imageId: stdout.trim().slice(0, 19),
          volume: WORKSPACES_VOLUME,
          activeRuns: activeContainers.size,
        });
      },
    );
    return;
  }

  if (!checkAuth(req, res)) return;

  if (req.method === "POST" && url.pathname === "/execute") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
      return;
    }

    const projectId = typeof body.projectId === "string" ? body.projectId.trim().toLowerCase() : "";
    if (!UUID_RE.test(projectId)) {
      sendJson(res, 400, { error: "projectId tidak valid (harus UUID)." });
      return;
    }

    const executionId =
      typeof body.executionId === "string" && EXEC_ID_RE.test(body.executionId)
        ? body.executionId
        : randomUUID();

    const scriptPath = body.scriptPath ? validateRelPath(body.scriptPath) : null;
    if (!scriptPath) {
      sendJson(res, 400, { error: "scriptPath relatif tidak valid." });
      return;
    }

    const timeoutSec = clampNumber(body.timeoutSec, 1, MAX_TIMEOUT_SEC, DEFAULT_TIMEOUT_SEC);
    const cpus = clampNumber(body.cpus, 0.25, MAX_CPUS, DEFAULT_CPUS);
    const memoryMb = clampNumber(body.memoryMb, 256, MAX_MEMORY_MB, DEFAULT_MEMORY_MB);

    const result = await runEphemeralPython({
      executionId,
      projectId,
      pythonArgs: [`/workspace/${scriptPath}`],
      stdinData: null,
      timeoutSec,
      cpus,
      memoryMb,
    });
    sendJson(res, 200, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/predict") {
    let body;
    try {
      body = await readJsonBody(req, 512 * 1024);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
      return;
    }

    const projectId = typeof body.projectId === "string" ? body.projectId.trim().toLowerCase() : "";
    if (!UUID_RE.test(projectId)) {
      sendJson(res, 400, { error: "projectId tidak valid." });
      return;
    }

    const artifactRelPath = validateRelPath(body.artifactRelPath || "models/deployed/model.joblib");
    if (!artifactRelPath || !artifactRelPath.endsWith(".joblib")) {
      sendJson(res, 400, { error: "artifactRelPath model tidak valid." });
      return;
    }

    if (!body.features || typeof body.features !== "object" || Array.isArray(body.features)) {
      sendJson(res, 400, { error: "features harus berupa objek JSON." });
      return;
    }

    const executionId = `pred-${randomUUID()}`;
    const result = await runEphemeralPython({
      executionId,
      projectId,
      pythonArgs: ["/opt/hoshi/predict_helper.py"],
      stdinData: JSON.stringify({ artifactRelPath, features: body.features }),
      timeoutSec: 30,
      cpus: DEFAULT_CPUS,
      memoryMb: DEFAULT_MEMORY_MB,
    });

    if (result.exitCode !== 0) {
      sendJson(res, 500, {
        error: result.timedOut
          ? "Prediksi melebihi batas waktu 30 detik."
          : result.stderr || "Gagal menjalankan inferensi model.",
        durationMs: result.durationMs,
      });
      return;
    }

    try {
      const parsed = JSON.parse(result.stdout.trim());
      sendJson(res, 200, { ...parsed, durationMs: result.durationMs });
    } catch {
      sendJson(res, 500, {
        error: "Output inferensi model bukan JSON valid.",
        durationMs: result.durationMs,
      });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/cancel") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
      return;
    }

    const executionId = typeof body.executionId === "string" ? body.executionId : "";
    if (!EXEC_ID_RE.test(executionId)) {
      sendJson(res, 400, { error: "executionId tidak valid." });
      return;
    }

    const entry = activeContainers.get(executionId);
    if (!entry) {
      sendJson(res, 200, { cancelled: false, reason: "Tidak aktif." });
      return;
    }

    entry.markKilled();
    await killContainer(entry.containerName);
    sendJson(res, 200, { cancelled: true, executionId });
    return;
  }

  sendJson(res, 404, { error: "Endpoint sandbox tidak ditemukan." });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`hoshi sandbox-executor listening on :${PORT} (image=${SANDBOX_IMAGE}, volume=${WORKSPACES_VOLUME})`);
});
