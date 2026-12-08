import type { ReactElement } from "react";
import type { Lesson, Locale } from "@chalk/schema";
import { levelLabel, subjectLabel } from "@chalk/i18n";
import { LText } from "./Markdown";
import { BrandMark, MonitorIcon, MoonIcon, SunIcon } from "./Icons";
import { useUi } from "../lib/ui";
import type { ThemePref } from "../lib/locale";

interface HeaderProps {
  lesson: Lesson | null;
  onLocale: (locale: Locale) => void;
  theme: ThemePref;
  onTheme: (theme: ThemePref) => void;
  connected: boolean;
}

export function Header({ lesson, onLocale, theme, onTheme, connected }: HeaderProps) {
  const ui = useUi();
  const themes: Array<{ id: ThemePref; icon: ReactElement; label: string }> = [
    { id: "light", icon: <SunIcon />, label: ui.tr("header.theme.light") },
    { id: "system", icon: <MonitorIcon />, label: ui.tr("header.theme.system") },
    { id: "dark", icon: <MoonIcon />, label: ui.tr("header.theme.dark") },
  ];
  return (
    <header className="header">
      <div className="header-inner">
        <a className="brand" href="./" aria-label={ui.tr("app.name")}>
          <BrandMark className="brand-mark" />
          <span className="brand-name">{ui.tr("app.name")}</span>
        </a>

        <div className="header-title">
          {lesson && (
            <>
              <h1>
                <LText text={lesson.title} inline />
              </h1>
              <span className="badge badge-subject" title={ui.tr("badge.subject")}>
                {subjectLabel(lesson.subject, ui.locale)}
              </span>
              <span className="badge" title={ui.tr("badge.level")}>
                {levelLabel(lesson.level, ui.locale)}
              </span>
            </>
          )}
        </div>

        <div className="header-tools">
          <span className="conn" data-on={connected} role="status" title={connected ? ui.tr("app.connected") : ui.tr("app.disconnected")}>
            <span className="conn-dot" aria-hidden />
            <span className="conn-label">{connected ? ui.tr("app.connected") : ui.tr("app.disconnected")}</span>
          </span>
          <div className="seg" role="group" aria-label={ui.tr("header.language")}>
            {(["en", "pl"] as const).map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={ui.locale === l} onClick={() => onLocale(l)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label={ui.tr("header.theme")}>
            {themes.map((th) => (
              <button key={th.id} type="button" aria-pressed={theme === th.id} aria-label={th.label} title={th.label} onClick={() => onTheme(th.id)}>
                {th.icon}
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}
