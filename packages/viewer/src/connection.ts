import { ServerMessage, type ClientMessage, type Lesson } from "@chalk/schema";

/** Minimal live connection: receives hot-swapped lessons from the MCP server. */
export function connectLive(onLesson: (lesson: Lesson) => void, onStatus: (connected: boolean) => void): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const open = () => {
    const url = new URL("ws", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(url);
    ws.onopen = () => {
      onStatus(true);
      const hello: ClientMessage = { type: "hello", clientVersion: "0.1.0" };
      ws?.send(JSON.stringify(hello));
    };
    ws.onmessage = (ev) => {
      const msg = ServerMessage.safeParse(JSON.parse(String(ev.data)));
      if (msg.success && msg.data.type === "lesson") onLesson(msg.data.lesson);
    };
    ws.onclose = () => {
      onStatus(false);
      if (!closed) retry = setTimeout(open, 2000);
    };
  };
  open();
  return () => {
    closed = true;
    clearTimeout(retry);
    ws?.close();
  };
}
