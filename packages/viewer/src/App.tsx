import { useCallback, useEffect, useMemo, useState } from "react";
import type { Locale } from "@chalk/schema";
import { Header } from "./components/Header";
import { LessonView } from "./components/LessonView";
import { DevIndex } from "./dev/DevIndex";
import { parseQuery } from "./lib/query";
import { readStoredLocale, storeLocale } from "./lib/locale";
import { UiProvider, translate } from "./lib/ui";
import { useLessonSource } from "./lib/useLessonSource";
import { useTheme } from "./lib/useTheme";

export function App() {
  const query = useMemo(() => parseQuery(location.search), []);
  const source = useLessonSource(query);
  const [theme, setTheme] = useTheme();

  // `?locale=` > the student's saved choice > the first lesson's language. A hot-swapped lesson keeps it.
  const [chosen, setChosen] = useState<Locale | undefined>(() => query.locale ?? readStoredLocale());
  const [firstLessonLocale, setFirstLessonLocale] = useState<Locale | undefined>();
  useEffect(() => {
    if (source.lesson && !firstLessonLocale) setFirstLessonLocale(source.lesson.locale);
  }, [source.lesson, firstLessonLocale]);
  const locale: Locale = chosen ?? firstLessonLocale ?? source.lesson?.locale ?? "en";

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const onLocale = useCallback((l: Locale) => {
    setChosen(l);
    storeLocale(l);
  }, []);

  const tr = (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) => translate(locale, key, vars);
  const showExamples = import.meta.env.DEV || query.dev;

  return (
    <UiProvider locale={locale}>
      <div className="app">
        <a className="skip-link" href="#lesson">
          {tr("a11y.skip")}
        </a>
        <Header lesson={source.lesson} onLocale={onLocale} theme={theme} onTheme={setTheme} connected={source.connected} />
        {source.lesson ? (
          <LessonView key={source.version} lesson={source.lesson} locale={locale} live={source.live} query={query} />
        ) : (
          <main id="lesson" className="state-screen">
            {source.error ? (
              <>
                <h1>{source.error.key === "notFound" ? tr("app.lessonNotFound", { id: source.error.id ?? "" }) : tr("app.lessonInvalid", { count: source.error.count ?? 0 })}</h1>
                {source.error.detail && <pre className="error-card">{source.error.detail}</pre>}
              </>
            ) : (
              <>
                {source.loading && <div className="spinner" role="status" aria-label={tr("app.loading")} />}
                <h1>{source.loading ? tr("app.loading") : tr("app.waiting")}</h1>
              </>
            )}
            {showExamples && !query.example && !query.lesson && <DevIndex />}
          </main>
        )}
      </div>
    </UiProvider>
  );
}
