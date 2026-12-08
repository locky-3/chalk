import { useEffect, useState } from "react";
import type { Lesson } from "@chalk/schema";
import { pickText } from "@chalk/i18n";
import { loadAllExamples } from "../examples";
import { useUi } from "../lib/ui";

/** The example index: two links per lesson (EN and PL). Shown in dev, or with `?dev=1`. */
export function DevIndex() {
  const ui = useUi();
  const [examples, setExamples] = useState<Record<string, Lesson> | null>(null);
  useEffect(() => {
    let alive = true;
    void loadAllExamples().then((e) => alive && setExamples(e));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section aria-labelledby="dev-title">
      <h2 id="dev-title" className="section-title" style={{ marginTop: 28 }}>
        {ui.tr("dev.title")}
      </h2>
      <p className="muted small">{ui.tr("app.examplesHint")}</p>
      <ul className="example-list">
        {Object.entries(examples ?? {}).map(([name, lesson]) => (
          <li key={name} className="example-item">
            <div>
              <h3 lang="en">{pickText(lesson.title, "en").text}</h3>
              <div className="muted" lang="pl">
                {pickText(lesson.title, "pl").text}
              </div>
            </div>
            <div className="example-links">
              {(["en", "pl"] as const).map((l) => (
                <a key={l} className="btn btn-sm" href={`?example=${encodeURIComponent(name)}&locale=${l}`} lang={l} aria-label={`${ui.tr("dev.open")} (${l.toUpperCase()}): ${pickText(lesson.title, l).text}`}>
                  {l.toUpperCase()}
                </a>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
