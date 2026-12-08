import { useMemo } from "react";
import type { Locale, LocalizedText } from "@chalk/schema";
import { renderLatex, renderMarkdown } from "../lib/markdown";
import { useUi } from "../lib/ui";

export function Markdown({ text, locale, inline = false, className }: { text: string; locale: Locale; inline?: boolean; className?: string }) {
  const html = useMemo(() => renderMarkdown(text, locale, inline), [text, locale, inline]);
  const Tag = inline ? "span" : "div";
  return <Tag className={`md${className ? ` ${className}` : ""}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Rendered LocalizedText for the current locale, with the "not translated" pill on fallback. */
export function LText({ text, inline = false, className }: { text: LocalizedText | undefined; inline?: boolean; className?: string }) {
  const ui = useUi();
  const picked = ui.pick(text);
  if (!picked.text) return null;
  return (
    <>
      <Markdown text={picked.text} locale={picked.locale} inline={inline} {...(className ? { className } : {})} />
      {picked.fallback && (
        <span className="pill pill-warn" lang={picked.locale} title={ui.tr("badge.notTranslated")}>
          {ui.tr("badge.notTranslated")}
        </span>
      )}
    </>
  );
}

/** Display-mode LaTeX (canonical source; localized for tg/ctg and decimal commas). */
export function Latex({ latex, display = true, className }: { latex: string; display?: boolean; className?: string }) {
  const { locale } = useUi();
  const html = useMemo(() => renderLatex(latex, locale, display), [latex, locale, display]);
  return <span className={`latex${className ? ` ${className}` : ""}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
