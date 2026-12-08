import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** Python helpers live in <pkg>/python when published, <repo>/python in the monorepo. */
export function findPythonDir(): string | undefined {
  for (const c of [process.env.CHALK_PYTHON_DIR, resolve(here, "../python"), resolve(here, "../../../python")]) {
    if (c && existsSync(join(c, "sympy_check.py"))) return c;
  }
  return undefined;
}

export interface PythonCommand {
  command: string;
  /** Args placed before the script path. */
  prefix: string[];
  description: string;
}

let cached: PythonCommand | { error: string } | undefined;

function works(command: string, args: string[]): boolean {
  try {
    const r = spawnSync(command, args, { stdio: "ignore", timeout: 60_000 });
    return r.status === 0;
  } catch {
    return false;
  }
}

/**
 * Resolve how to run Python with SymPy available:
 *  1. $CHALK_PYTHON, 2. python3 / python with sympy importable,
 *  3. `uv run --with sympy python` when uv is installed (no global install needed).
 */
export function resolvePython(): PythonCommand | { error: string } {
  if (cached) return cached;
  const candidates = [process.env.CHALK_PYTHON, "python3", "python"].filter((c): c is string => !!c);
  for (const c of candidates) {
    if (works(c, ["-c", "import sympy"])) return (cached = { command: c, prefix: ["-I"], description: c });
  }
  if (works("uv", ["--version"])) {
    const prefix = ["run", "--quiet", "--no-project", "--with", "sympy", "python", "-I"];
    if (works("uv", [...prefix.slice(0, -1), "-c", "import sympy"])) return (cached = { command: "uv", prefix, description: "uv run --with sympy" });
  }
  const anyPython = candidates.find((c) => works(c, ["--version"]));
  return (cached = {
    error: anyPython
      ? `SymPy is not installed for ${anyPython}. Run \`${anyPython} -m pip install sympy\` (or install uv), or set CHALK_PYTHON.`
      : "Python 3.10+ was not found. Install Python 3 with SymPy (`pip install sympy`) or set CHALK_PYTHON.",
  });
}

/** Reset the cached interpreter (tests). */
export function resetPythonCache(): void {
  cached = undefined;
}

export interface RunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/** Run a Python script once with JSON on stdin; kills it after `timeoutMs`. */
export function runPythonScript(script: string, input: string, timeoutMs: number, plain = false): Promise<RunResult> {
  return new Promise((resolvePromise) => {
    const py: PythonCommand | { error: string } = plain ? { command: process.env.CHALK_PYTHON ?? "python3", prefix: ["-I"], description: "" } : resolvePython();
    if ("error" in py) return resolvePromise({ ok: false, stdout: "", stderr: py.error, timedOut: false });
    const child = spawn(py.command, [...py.prefix, script], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (d: Buffer) => {
      stdout += d.toString("utf8");
      if (stdout.length > 20_000_000) child.kill("SIGKILL");
    });
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString("utf8").slice(0, 10_000)));
    child.on("error", (e) => {
      clearTimeout(timer);
      resolvePromise({ ok: false, stdout, stderr: String(e), timedOut });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolvePromise({ ok: code === 0 && !timedOut, stdout, stderr, timedOut });
    });
    child.stdin.end(input);
  });
}

interface Pending {
  resolve: (v: Record<string, unknown>) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Persistent `sympy_check.py --serve` worker (avoids paying the SymPy import per request). */
export class SympyWorker {
  private child: ChildProcessWithoutNullStreams | undefined;
  private buffer = "";
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private stderr = "";

  constructor(private readonly timeoutMs = 20_000) {}

  private start(): string | undefined {
    const dir = findPythonDir();
    if (!dir) return "Chalk's python helpers were not found (sympy_check.py).";
    const py = resolvePython();
    if ("error" in py) return py.error;
    const child = spawn(py.command, [...py.prefix, join(dir, "sympy_check.py"), "--serve"], { stdio: ["pipe", "pipe", "pipe"] });
    this.child = child;
    this.buffer = "";
    this.stderr = "";
    child.stdout.on("data", (d: Buffer) => this.onData(d.toString("utf8")));
    child.stderr.on("data", (d: Buffer) => (this.stderr = (this.stderr + d.toString("utf8")).slice(-4000)));
    const fail = (why: string) => {
      if (this.child !== child) return;
      this.child = undefined;
      for (const [id, p] of this.pending) {
        clearTimeout(p.timer);
        p.resolve({ ok: false, error: `${why}${this.stderr ? `: ${this.stderr.trim().split("\n").pop()}` : ""}` });
        this.pending.delete(id);
      }
    };
    child.on("exit", () => fail("sympy worker exited"));
    child.on("error", (e) => fail(`sympy worker failed to start (${e.message})`));
    return undefined;
  }

  private onData(chunk: string) {
    this.buffer += chunk;
    let nl: number;
    while ((nl = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (!line) continue;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
      const id = typeof msg.id === "number" ? msg.id : undefined;
      const p = id === undefined ? undefined : this.pending.get(id);
      if (!p || id === undefined) continue;
      this.pending.delete(id);
      clearTimeout(p.timer);
      delete msg.id;
      p.resolve(msg);
    }
  }

  request(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.child) {
      const err = this.start();
      if (err) return Promise.resolve({ ok: false, error: err });
    }
    const id = this.nextId++;
    return new Promise((resolvePromise) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolvePromise({ ok: false, error: `SymPy timed out after ${this.timeoutMs} ms` });
        this.child?.kill("SIGKILL"); // a stuck simplify blocks the queue: restart
      }, this.timeoutMs);
      this.pending.set(id, { resolve: resolvePromise, timer });
      this.child!.stdin.write(JSON.stringify({ ...payload, id }) + "\n");
    });
  }

  dispose(): void {
    this.child?.kill();
    this.child = undefined;
  }
}
