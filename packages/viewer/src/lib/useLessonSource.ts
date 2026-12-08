import { useEffect, useRef, useState } from "react";
import { Lesson, type Locale } from "@chalk/schema";
import { loadExample } from "../examples";
import { LiveClient } from "./live";
import type { ViewerQuery } from "./query";

export interface LessonSource {
  lesson: Lesson | null;
  /** Bumped for every lesson that arrives (also a hot-swap of the same id). */
  version: number;
  loading: boolean;
  error: { key: "notFound" | "invalid"; id?: string; count?: number; detail?: string } | null;
  connected: boolean;
  live: LiveClient | null;
}

/** Summarize the first zod problems for the error screen. */
export function describeIssues(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`)
    .join("\n");
}

/**
 * Where lessons come from: the WebSocket (hot-swap), `?lesson=<id>`, `/api/lessons/current`, or a
 * bundled `?example=<name>`. Previews never open a socket (their events must not count as student activity).
 */
export function useLessonSource(query: ViewerQuery): LessonSource {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LessonSource["error"]>(null);
  const [connected, setConnected] = useState(false);
  const liveRef = useRef<LiveClient | null>(null);
  const [live, setLive] = useState<LiveClient | null>(null);

  useEffect(() => {
    let alive = true;
    const accept = (l: Lesson) => {
      if (!alive) return;
      setLesson(l);
      setVersion((v) => v + 1);
      setError(null);
      setLoading(false);
      liveRef.current?.setLessonId(l.id);
    };

    // Bundled example: pinned, no live swaps.
    if (query.example) {
      void loadExample(query.example).then((l) => {
        if (!alive) return;
        if (l) accept(l);
        else {
          setError({ key: "notFound", id: query.example! });
          setLoading(false);
        }
      });
      if (query.preview) return () => void (alive = false);
    }

    let client: LiveClient | null = null;
    if (!query.preview) {
      client = new LiveClient({
        onLesson: (l) => !query.example && accept(l),
        onStatus: (c) => alive && setConnected(c),
      });
      liveRef.current = client;
      setLive(client);
      client.connect();
    }

    if (!query.example) {
      const url = query.lesson ? `/api/lessons/${encodeURIComponent(query.lesson)}` : "/api/lessons/current";
      void fetch(url)
        .then(async (r) => {
          if (!alive) return;
          if (!r.ok) {
            if (query.lesson) setError({ key: "notFound", id: query.lesson });
            setLoading(false);
            return;
          }
          const parsed = Lesson.safeParse(await r.json());
          if (parsed.success) accept(parsed.data);
          else {
            setError({ key: "invalid", count: parsed.error.issues.length, detail: describeIssues(parsed.error) });
            setLoading(false);
          }
        })
        .catch(() => alive && setLoading(false));
    }

    return () => {
      alive = false;
      client?.close();
      liveRef.current = null;
    };
  }, [query.example, query.lesson, query.preview]);

  return { lesson, version, loading, error, connected, live };
}

export type { Locale };
