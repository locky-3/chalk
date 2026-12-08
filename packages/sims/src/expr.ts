import { create, all, type MathNode, type EvalFunction } from "mathjs";

/**
 * Safe expression layer. Expressions are parsed with mathjs and checked against a whitelist of
 * node types, operators, functions and symbols BEFORE compiling. Nothing is ever passed to eval.
 */
const math = create(all!, {});

export const ALLOWED_FUNCTIONS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "asin", "acos", "atan", "acot", "atan2",
  "sinh", "cosh", "tanh", "asinh", "acosh", "atanh",
  "exp", "log", "log10", "log2", "log1p", "sqrt", "cbrt", "nthRoot", "abs", "sign",
  "floor", "ceil", "round", "fix", "min", "max", "pow", "mod", "hypot", "square", "cube",
]);

export const CONSTANTS = new Set(["pi", "e", "tau", "phi", "Infinity"]);

const ALLOWED_OPERATORS = new Set([
  "add", "subtract", "multiply", "divide", "pow", "unaryMinus", "unaryPlus", "mod", "factorial",
  "smaller", "larger", "smallerEq", "largerEq", "equal", "unequal", "and", "or", "not", "xor",
  "dotMultiply", "dotDivide", "dotPow",
]);

const ALLOWED_NODES = new Set([
  "ConstantNode", "SymbolNode", "OperatorNode", "ParenthesisNode", "FunctionNode", "ConditionalNode", "RelationalNode",
]);

export interface ExprError {
  message: string;
}

export interface CompiledExpr {
  source: string;
  /** Free symbols referenced (excluding function names and constants). */
  symbols: string[];
  /** Evaluate over a scope. Booleans become 1/0; non-numbers become NaN. */
  evaluate(scope: Record<string, number>): number;
}

export type ParseResult = { ok: true; expr: CompiledExpr } | { ok: false; error: ExprError };

/**
 * Parse and validate an expression.
 * @param allowed symbols that may appear (constants are always allowed). Pass `null` to skip the
 *                symbol check (only node/function whitelists apply) — use for introspection only.
 */
export function parseExpr(source: string | number, allowed: ReadonlySet<string> | null): ParseResult {
  if (typeof source === "number") {
    const v = source;
    return { ok: true, expr: { source: String(v), symbols: [], evaluate: () => v } };
  }
  let node: MathNode;
  try {
    node = math.parse(source);
  } catch (e) {
    return { ok: false, error: { message: `Cannot parse "${source}": ${(e as Error).message}` } };
  }
  const symbols = new Set<string>();
  let problem: string | null = null;
  node.traverse((n: MathNode, path: string, parent: MathNode | null) => {
    if (problem) return;
    if (!ALLOWED_NODES.has(n.type)) {
      problem = `"${n.type}" is not allowed (only arithmetic, comparisons, ?: and whitelisted functions)`;
      return;
    }
    if (n.type === "OperatorNode") {
      const fn = (n as unknown as { fn: string }).fn;
      if (!ALLOWED_OPERATORS.has(fn)) problem = `Operator "${fn}" is not allowed`;
    } else if (n.type === "FunctionNode") {
      const fnNode = (n as unknown as { fn: MathNode }).fn;
      const name = fnNode.type === "SymbolNode" ? (fnNode as unknown as { name: string }).name : null;
      if (!name || !ALLOWED_FUNCTIONS.has(name)) problem = `Function "${name ?? "?"}" is not allowed`;
    } else if (n.type === "SymbolNode") {
      if (parent?.type === "FunctionNode" && path === "fn") return;
      const name = (n as unknown as { name: string }).name;
      if (CONSTANTS.has(name)) return;
      if (allowed && !allowed.has(name)) problem = `Unknown symbol "${name}"`;
      symbols.add(name);
    }
  });
  if (problem) return { ok: false, error: { message: `${problem} in "${source}"` } };
  let compiled: EvalFunction;
  try {
    compiled = node.compile();
  } catch (e) {
    return { ok: false, error: { message: `Cannot compile "${source}": ${(e as Error).message}` } };
  }
  return {
    ok: true,
    expr: {
      source,
      symbols: [...symbols],
      evaluate(scope) {
        let v: unknown;
        try {
          v = compiled.evaluate({ ...scope });
        } catch {
          return Number.NaN;
        }
        if (typeof v === "number") return v;
        if (typeof v === "boolean") return v ? 1 : 0;
        return Number.NaN;
      },
    },
  };
}

/** Parse or throw (for engine runtime, after validation succeeded). */
export function compileExpr(source: string | number, allowed: ReadonlySet<string> | null = null): CompiledExpr {
  const r = parseExpr(source, allowed);
  if (!r.ok) throw new Error(r.error.message);
  return r.expr;
}

/** Evaluate a literal-or-expression once over a scope. */
export function evalNumOrExpr(v: string | number, scope: Record<string, number>): number {
  return typeof v === "number" ? v : compileExpr(v).evaluate(scope);
}
