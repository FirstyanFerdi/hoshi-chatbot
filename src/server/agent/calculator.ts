const MAX_EXPR_LENGTH = 256;

type Token =
  | { type: "number"; value: number }
  | { type: "ident"; name: string }
  | { type: "op"; op: "+" | "-" | "*" | "/" | "%" | "^" }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

const FUNCTIONS: Record<string, (args: number[]) => number> = {
  sqrt: ([x]) => {
    if (x === undefined || x < 0) throw new Error("Akar kuadrat membutuhkan bilangan ≥ 0.");
    return Math.sqrt(x);
  },
  abs: ([x]) => {
    if (x === undefined) throw new Error("abs membutuhkan 1 argumen.");
    return Math.abs(x);
  },
  sin: ([x]) => {
    if (x === undefined) throw new Error("sin membutuhkan 1 argumen.");
    return Math.sin(x);
  },
  cos: ([x]) => {
    if (x === undefined) throw new Error("cos membutuhkan 1 argumen.");
    return Math.cos(x);
  },
  tan: ([x]) => {
    if (x === undefined) throw new Error("tan membutuhkan 1 argumen.");
    return Math.tan(x);
  },
  log: ([x]) => {
    if (x === undefined || x <= 0) throw new Error("log membutuhkan bilangan > 0.");
    return Math.log10(x);
  },
  ln: ([x]) => {
    if (x === undefined || x <= 0) throw new Error("ln membutuhkan bilangan > 0.");
    return Math.log(x);
  },
  exp: ([x]) => {
    if (x === undefined) throw new Error("exp membutuhkan 1 argumen.");
    return Math.exp(x);
  },
  floor: ([x]) => {
    if (x === undefined) throw new Error("floor membutuhkan 1 argumen.");
    return Math.floor(x);
  },
  ceil: ([x]) => {
    if (x === undefined) throw new Error("ceil membutuhkan 1 argumen.");
    return Math.ceil(x);
  },
  round: ([x]) => {
    if (x === undefined) throw new Error("round membutuhkan 1 argumen.");
    return Math.round(x);
  },
  min: (args) => {
    if (args.length === 0) throw new Error("min membutuhkan minimal 1 argumen.");
    return Math.min(...args);
  },
  max: (args) => {
    if (args.length === 0) throw new Error("max membutuhkan minimal 1 argumen.");
    return Math.max(...args);
  },
  pow: ([a, b]) => {
    if (a === undefined || b === undefined) {
      throw new Error("pow membutuhkan 2 argumen.");
    }
    return Math.pow(a, b);
  },
};

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let raw = "";
      let dotCount = 0;
      while (i < input.length && /[0-9.]/.test(input[i]!)) {
        if (input[i] === ".") {
          dotCount += 1;
          if (dotCount > 1) throw new Error("Format angka desimal tidak valid.");
        }
        raw += input[i];
        i += 1;
      }
      // Dukungan notasi ilmiah seperti 1e-3 atau 2.5E4
      if (i < input.length && (input[i] === "e" || input[i] === "E")) {
        raw += input[i];
        i += 1;
        if (i < input.length && (input[i] === "+" || input[i] === "-")) {
          raw += input[i];
          i += 1;
        }
        let expDigits = 0;
        while (i < input.length && /[0-9]/.test(input[i]!)) {
          raw += input[i];
          i += 1;
          expDigits += 1;
        }
        if (expDigits === 0) {
          throw new Error("Notasi ilmiah tidak valid.");
        }
      }
      const value = Number(raw);
      if (!Number.isFinite(value)) throw new Error("Angka tidak valid.");
      tokens.push({ type: "number", value });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let name = "";
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i]!)) {
        name += input[i];
        i += 1;
      }
      tokens.push({ type: "ident", name: name.toLowerCase() });
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "%" || ch === "^") {
      tokens.push({ type: "op", op: ch });
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i += 1;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i += 1;
      continue;
    }

    throw new Error(`Karakter tidak dikenali dalam ekspresi: "${ch}"`);
  }

  return tokens;
}

export function evaluateMath(expression: string): number {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new Error("Ekspresi matematika tidak boleh kosong.");
  }
  if (trimmed.length > MAX_EXPR_LENGTH) {
    throw new Error("Ekspresi matematika terlalu panjang (maks 256 karakter).");
  }

  const tokens = tokenize(trimmed);
  let pos = 0;

  function peek(): Token | undefined {
    return tokens[pos];
  }

  function consume(): Token {
    const tok = tokens[pos];
    if (!tok) throw new Error("Ekspresi matematika tidak lengkap.");
    pos += 1;
    return tok;
  }

  function parseExpression(): number {
    let left = parseTerm();
    while (true) {
      const tok = peek();
      if (tok?.type === "op" && (tok.op === "+" || tok.op === "-")) {
        consume();
        const right = parseTerm();
        left = tok.op === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (true) {
      const tok = peek();
      if (tok?.type === "op" && (tok.op === "*" || tok.op === "/" || tok.op === "%")) {
        consume();
        const right = parsePower();
        if ((tok.op === "/" || tok.op === "%") && right === 0) {
          throw new Error("Pembagian atau modulo dengan nol tidak diizinkan.");
        }
        left =
          tok.op === "*"
            ? left * right
            : tok.op === "/"
              ? left / right
              : left % right;
      } else {
        break;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    const tok = peek();
    if (tok?.type === "op" && tok.op === "^") {
      consume();
      const exponent = parsePower();
      if (Math.abs(exponent) > 1000) {
        throw new Error("Pangkat terlalu besar (batas aman |eksponen| ≤ 1000).");
      }
      return Math.pow(base, exponent);
    }
    return base;
  }

  function parseUnary(): number {
    const tok = peek();
    if (tok?.type === "op" && tok.op === "+") {
      consume();
      return parseUnary();
    }
    if (tok?.type === "op" && tok.op === "-") {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = consume();
    if (tok.type === "number") {
      return tok.value;
    }

    if (tok.type === "lparen") {
      const value = parseExpression();
      const closing = peek();
      if (closing?.type !== "rparen") {
        throw new Error("Tanda kurung tutup ')' tidak ditemukan.");
      }
      consume();
      return value;
    }

    if (tok.type === "ident") {
      const next = peek();
      if (next?.type === "lparen") {
        const fn = Object.hasOwn(FUNCTIONS, tok.name) ? FUNCTIONS[tok.name] : undefined;
        if (!fn) {
          throw new Error(`Fungsi "${tok.name}" tidak didukung.`);
        }
        consume(); // '('
        const args: number[] = [];
        if (peek()?.type !== "rparen") {
          args.push(parseExpression());
          while (peek()?.type === "comma") {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek()?.type !== "rparen") {
          throw new Error(`Tanda kurung tutup ')' kurang pada fungsi ${tok.name}.`);
        }
        consume();
        return fn(args);
      }

      const constant = Object.hasOwn(CONSTANTS, tok.name) ? CONSTANTS[tok.name] : undefined;
      if (constant !== undefined) {
        return constant;
      }
      throw new Error(`Variabel atau konstanta "${tok.name}" tidak dikenal.`);
    }

    throw new Error("Sintaks ekspresi matematika tidak valid.");
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error("Terdapat token berlebih pada akhir ekspresi.");
  }
  if (!Number.isFinite(result)) {
    throw new Error("Hasil perhitungan melampaui batas angka terhingga.");
  }
  return result;
}
