export type Fn = (x: number, guards: number[], y?: number) => number;
const functions: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  log: Math.log,
  exp: Math.exp,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
};
export function coordinate(
  source: string,
  letter: string,
  surface = false,
  symbols?: Record<string, number>,
) {
  if (typeof source !== "string")
    throw Error("Complete all coordinate expressions.");
  const value = source.toLowerCase().replace(/\s/g, "");
  const prefix = letter + (surface ? "(u,v)=" : "(t)=");
  const body = value.startsWith(prefix) ? value.slice(prefix.length) : source;
  return surface
    ? parse(body, "u", "v", symbols)
    : parse(body, "t", undefined, symbols);
}
export function parse(
  source: string,
  first = "x",
  second?: string,
  symbols?: Record<string, number>,
): Fn {
  if (typeof source !== "string" || source.length > 160)
    throw Error("Enter up to 160 characters.");
  const input = source
    .toLowerCase()
    .replaceAll("θ", "theta")
    .replaceAll("²", "^2")
    .replaceAll("π", "pi");
  const tokens =
    input.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z][a-z0-9_]*|[^\s]/g) ??
    [];
  if (!tokens.length || tokens.length > 80)
    throw Error("Enter a function with 1–80 tokens.");
  let cursor = 0;
  const peek = (): string => tokens[cursor] ?? "";
  function group() {
    const f = expression(0);
    if (tokens[cursor++] !== ")") throw Error("Missing closing parenthesis.");
    return f;
  }
  function atom(): Fn {
    const t = tokens[cursor++];
    if (t === "(") return group();
    if (t === "-" || t === "+") {
      const f = expression(3);
      return (x, g, y) => (t === "-" ? -f(x, g, y) : f(x, g, y));
    }
    if (t === first) return (x) => x;
    if (t && t === second) return (_x, _g, y) => y!;
    if (t === "pi" || t === "e") return () => (t === "pi" ? Math.PI : Math.E);
    if (t && Number.isFinite(Number(t))) return () => Number(t);
    if (t && symbols && Object.hasOwn(symbols, t)) return () => symbols[t];
    if (t && Object.hasOwn(functions, t)) {
      if (tokens[cursor++] !== "(") throw Error("Use " + t + "(x).");
      const arg = group();
      return (x, g, y) => {
        const value = arg(x, g, y);
        if (t === "tan") {
          const c = Math.cos(value);
          g.push(c);
          if (Math.abs(c) < 1e-12) return NaN;
        }
        return functions[t](value);
      };
    }
    throw Error(
      "Unexpected " +
        (t || "end of expression") +
        ". Check the variable and function names.",
    );
  }
  function expression(min: number): Fn {
    let left = atom();
    for (;;) {
      const op = peek();
      const implicit = /^[a-z(]/.test(op);
      const power =
        op === "^"
          ? 4
          : op === "*" || op === "/" || implicit
            ? 2
            : op === "+" || op === "-"
              ? 1
              : -1;
      if (power < min) return left;
      if (!implicit) cursor++;
      const prev = left,
        right = expression(power + (op === "^" ? 0 : 1));
      left = (x, g, y) => {
        const a = prev(x, g, y),
          b = right(x, g, y);
        if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
        switch (op) {
          case "+":
            return a + b;
          case "-":
            return a - b;
          case "/":
            g.push(b);
            return a / b;
          case "^":
            if (b < 0) g.push(a);
            return a ** b;
          default:
            return a * b;
        }
      };
    }
  }
  const fn = expression(0);
  if (peek()) throw Error("Unexpected " + peek() + ".");
  return fn;
}
