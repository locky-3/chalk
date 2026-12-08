export { en } from "./dict/en.js";
export { pl } from "./dict/pl.js";
export { t, createTranslator, dictionaries, type MessageKey, type Translator } from "./t.js";
export { pickText, hasLocale, otherLocale, type PickedText } from "./text.js";
export {
  formatNumber,
  formatNumberLatex,
  formatQuantity,
  parseLocaleNumber,
  THIN_SPACE,
  NBSP,
  MINUS,
  type FormatOptions,
} from "./format.js";
export { KATEX_MACROS, katexOptions, localizeLatex, localizeMarkdownMath } from "./katex.js";
export { levelLabel, subjectLabel, DEFAULT_LEVEL } from "./levels.js";
export { glossary, lookupTerm, termsForSubject, type Glossary, type GlossaryTerm } from "./glossary.js";
