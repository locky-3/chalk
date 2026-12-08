import type { TraceValue } from "@chalk/schema";
import type { Locale } from "@chalk/schema";
import { formatNumber } from "@chalk/i18n";

/** Python-flavoured display of a TraceValue; numbers follow the locale (decimal comma in Polish). */
export function formatTraceValue(v: TraceValue, locale: Locale, maxItems = 8, depth = 0): string {
  const sep = locale === "pl" ? "; " : ", ";
  const list = (items: TraceValue[]) => {
    const shown = items.slice(0, maxItems).map((x) => formatTraceValue(x, locale, maxItems, depth + 1));
    if (items.length > maxItems) shown.push("…");
    return shown.join(sep);
  };
  if (v === null) return "None";
  switch (typeof v) {
    case "number":
      return formatNumber(v, locale, { digits: 4 });
    case "boolean":
      return v ? "True" : "False";
    case "string":
      return depth === 0 && v.length > 40 ? `'${v.slice(0, 40)}…'` : `'${v}'`;
  }
  if (Array.isArray(v)) return `[${list(v)}]`;
  if ("$tuple" in v) return v.$tuple.length === 1 ? `(${list(v.$tuple)},)` : `(${list(v.$tuple)})`;
  if ("$set" in v) return v.$set.length === 0 ? "set()" : `{${list(v.$set)}}`;
  if ("$dict" in v) {
    const shown = v.$dict.slice(0, maxItems).map(([k, val]) => `${formatTraceValue(k, locale, maxItems, depth + 1)}: ${formatTraceValue(val, locale, maxItems, depth + 1)}`);
    if (v.$dict.length > maxItems) shown.push("…");
    return `{${shown.join(sep)}}`;
  }
  if ("$float" in v) return v.$float === "nan" ? "nan" : v.$float === "inf" ? "∞" : "−∞";
  if ("$obj" in v) {
    const fields = Object.entries(v.fields)
      .slice(0, maxItems)
      .map(([k, val]) => `${k}=${formatTraceValue(val, locale, maxItems, depth + 1)}`);
    return `${v.$obj}(${fields.join(sep)})`;
  }
  if ("$trunc" in v) return "…";
  if ("$repr" in v) return v.$repr;
  if ("$ref" in v) return `↺#${v.$ref}`;
  return String(v);
}

/** Short one-line label (for tree nodes and call frames). */
export function shortValue(v: TraceValue, locale: Locale, max = 14): string {
  const s = formatTraceValue(v, locale, 4);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
