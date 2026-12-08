/** A tiny Python tokenizer for the code panel (per line; good enough for lesson-sized snippets). */
export type TokenClass = "kw" | "str" | "num" | "com" | "fn" | "";
export interface Token {
  text: string;
  cls: TokenClass;
}

const KEYWORDS = new Set([
  "def", "return", "if", "elif", "else", "for", "while", "in", "not", "and", "or", "is", "None", "True", "False", "import", "from", "as", "class",
  "break", "continue", "pass", "lambda", "yield", "try", "except", "finally", "raise", "with", "global", "nonlocal", "assert", "del",
]);

const TOKEN_RE = /(#.*$)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?)|(\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/g;

export function tokenizeLine(line: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN_RE)) {
    const start = m.index ?? 0;
    if (start > last) out.push({ text: line.slice(last, start), cls: "" });
    if (m[1]) out.push({ text: m[1], cls: "com" });
    else if (m[2]) out.push({ text: m[2], cls: "str" });
    else if (m[3]) out.push({ text: m[3], cls: "num" });
    else if (m[4]) {
      const next = line.slice(start + m[4].length).trimStart()[0];
      out.push({ text: m[4], cls: KEYWORDS.has(m[4]) ? "kw" : next === "(" ? "fn" : "" });
    }
    last = start + m[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last), cls: "" });
  return out;
}
