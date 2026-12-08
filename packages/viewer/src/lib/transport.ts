import type { StudentEvent } from "@chalk/schema";
import type { LiveClient } from "./live";

/**
 * Event delivery: WebSocket when open; otherwise a best-effort `POST /api/events`
 * (the documented fallback). Dev examples (no server) skip the HTTP attempt.
 */
export function makeEventSender(live: LiveClient | null, options: { http: boolean }): (event: StudentEvent) => void {
  return (event) => {
    if (live?.sendEvent(event)) return;
    if (!options.http || typeof fetch === "undefined") return;
    try {
      void fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(event), keepalive: true }).catch(() => undefined);
    } catch {
      /* ignore */
    }
  };
}
