import { spawn } from "node:child_process";

/** Open a URL in the user's default browser (detached, never throws). Disabled by CHALK_NO_OPEN=1. */
export function openBrowser(url: string): boolean {
  if (process.env.CHALK_NO_OPEN === "1" || process.env.CI) return false;
  const [cmd, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args as string[], { detached: true, stdio: "ignore" });
    child.on("error", () => undefined);
    child.unref();
    return true;
  } catch {
    return false;
  }
}
