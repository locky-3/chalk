import type { Locale } from "@chalk/schema";

/**
 * Per-locale KaTeX macros. Agents write canonical LaTeX (`\tan`, `\cot`, decimal point);
 * the viewer passes these macros to KaTeX so Polish renders `tg x`, `ctg x`.
 * `\tg` / `\ctg` are accepted in both locales.
 */
export const KATEX_MACROS: Record<Locale, Record<string, string>> = {
  en: {
    "\\tg": "\\tan",
    "\\ctg": "\\cot",
    "\\arctg": "\\arctan",
    "\\arcctg": "\\operatorname{arccot}",
    "\\arccot": "\\operatorname{arccot}",
  },
  pl: {
    "\\tan": "\\operatorname{tg}",
    "\\cot": "\\operatorname{ctg}",
    "\\arctan": "\\operatorname{arctg}",
    "\\arccot": "\\operatorname{arcctg}",
    "\\tg": "\\operatorname{tg}",
    "\\ctg": "\\operatorname{ctg}",
    "\\arctg": "\\operatorname{arctg}",
    "\\arcctg": "\\operatorname{arcctg}",
    "\\csc": "\\operatorname{cosec}",
  },
};

/** Options to pass to katex.render / renderToString. */
export function katexOptions(locale: Locale): { macros: Record<string, string>; throwOnError: false; strict: "ignore" } {
  // KaTeX mutates the macros object when \gdef is used; give each call a copy.
  return { macros: { ...KATEX_MACROS[locale] }, throwOnError: false, strict: "ignore" };
}

/**
 * Localize canonical LaTeX source for display.
 * pl: decimal points between digits become `{,}` (9.81 -> 9{,}81). Text inside \text{...} is left alone.
 * en: unchanged.
 */
export function localizeLatex(latex: string, locale: Locale): string {
  if (locale === "en") return latex;
  const parts = latex.split(/(\\text\{[^}]*\})/g);
  return parts.map((part, i) => (i % 2 === 1 ? part : part.replace(/(\d)\.(\d)/g, "$1{,}$2"))).join("");
}

/** Localize KaTeX inside a markdown string: only the `$...$` / `$$...$$` segments are touched. */
export function localizeMarkdownMath(markdown: string, locale: Locale): string {
  if (locale === "en") return markdown;
  return markdown.replace(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g, (m) => localizeLatex(m, locale));
}
