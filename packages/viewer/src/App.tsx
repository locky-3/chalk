import { useEffect, useMemo, useState } from "react";
import type { Lesson, Locale } from "@chalk/schema";
import { createTranslator, levelLabel, pickText, subjectLabel } from "@chalk/i18n";
import { connectLive } from "./connection";
import { examples } from "./examples";
import { readStored, writeStored } from "./storage";

/**
 * PHASE-0 SHELL (owner: VIEWER replaces it). Renders the raw lesson JSON with a localized header,
 * an EN/PL toggle, live WebSocket hot-swap and a dev list of /examples (?example=<name>).
 */
export function App() {
  const [locale, setLocale] = useState<Locale>(() => (readStored("chalk.locale") === "pl" ? "pl" : "en"));
  const [connected, setConnected] = useState(false);
  const initial = new URLSearchParams(location.search).get("example");
  const [lesson, setLesson] = useState<Lesson | null>(initial ? (examples[initial] ?? null) : null);
  const t = useMemo(() => createTranslator(locale), [locale]);

  useEffect(() => connectLive(setLesson, setConnected), []);
  useEffect(() => {
    writeStored("chalk.locale", locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const title = pickText(lesson?.title, locale);

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", maxWidth: 960, margin: "0 auto", padding: 16 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong>{t("app.name")}</strong>
        <span style={{ fontSize: 12, opacity: 0.7 }}>{connected ? t("app.connected") : t("app.disconnected")}</span>
        <div role="group" aria-label={t("header.language")}>
          {(["en", "pl"] as const).map((l) => (
            <button key={l} onClick={() => setLocale(l)} aria-pressed={locale === l} style={{ fontWeight: locale === l ? 700 : 400 }}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      {lesson ? (
        <main>
          <h1>
            {title.text}{" "}
            {title.fallback && <small style={{ fontSize: 12, opacity: 0.7 }}>({t("badge.notTranslated")})</small>}
          </h1>
          <p>
            {subjectLabel(lesson.subject, locale)} · {levelLabel(lesson.level, locale)} · {lesson.visual.kind}
          </p>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, background: "#8881", padding: 12 }}>{JSON.stringify(lesson, null, 2)}</pre>
        </main>
      ) : (
        <main>
          <p>{t("app.waiting")}</p>
          <h2>{t("dev.title")}</h2>
          <ul>
            {Object.keys(examples).map((name) => (
              <li key={name}>
                <a href={`?example=${name}`} onClick={(e) => (e.preventDefault(), setLesson(examples[name] ?? null), history.pushState(null, "", `?example=${name}`))}>
                  {pickText(examples[name]?.title, locale).text}
                </a>
              </li>
            ))}
          </ul>
        </main>
      )}
    </div>
  );
}
