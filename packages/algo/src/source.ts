import type { TraceValue } from "@chalk/schema";

const NAME = String.raw`[\p{ID_Start}_][\p{ID_Continue}]*`;
const ACCESS = String.raw`(?<![\p{ID_Continue}.])(${NAME})\s*\[\s*((?:${NAME})(?:\s*\.\s*${NAME})*|-?\d+)\s*([+-]\s*\d+)?\s*\]`;
type Index = { name: string; offset: number };

function index(match: RegExpMatchArray, start: number): Index {
  return { name: match[start]!.replace(/\s/g, ""), offset: Number(match[start + 1]?.replace(/\s/g, "") ?? 0) };
}

export function scanSource(code: string) {
  const pointers = new Map<string, Index[]>();
  // Mask strings and comments without shifting source line numbers.
  const lines = code.replace(/"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g,
    (match) => match.replace(/[^\n]/g, " ")).split("\n");
  const comparator = new RegExp(
    ACCESS + String.raw`\s*(?:==|!=|<=|>=|<|>|is(?:\s+not)?|(?:not\s+)?in)\s*` + ACCESS,
    "uy",
  );
  const comparisons = lines.map((line) => {
    const pairs = [];
    for (const match of line.matchAll(new RegExp(ACCESS, "gu"))) {
      const variable = match[1]!;
      const entries = pointers.get(variable) ?? [];
      const expr = index(match, 2);
      if (!/^-?\d+$/.test(expr.name) && !entries.some((entry) => entry.name === expr.name && entry.offset === expr.offset)) {
        entries.push(expr);
        pointers.set(variable, entries);
      }
      comparator.lastIndex = match.index;
      const pair = comparator.exec(line);
      if (pair && pair[1] === pair[4]) {
        pairs.push({ variable, indices: [index(pair, 2), index(pair, 5)] });
      }
    }
    return pairs;
  });
  return { pointers, comparisons };
}

export function integerAt(locals: Record<string, TraceValue>, name: string): number | undefined {
  if (/^-?\d+$/.test(name)) return Number(name);
  const [root, ...fields] = name.split(".");
  let value = Object.hasOwn(locals, root!) ? locals[root!] : undefined;
  for (const field of fields) {
    if (!value || typeof value !== "object" || !("$obj" in value) || !Object.hasOwn(value.fields, field)) return;
    value = value.fields[field];
  }
  return typeof value === "number" && Number.isInteger(value) ? value : undefined;
}
