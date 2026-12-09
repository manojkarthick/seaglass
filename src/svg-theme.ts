import { DEFAULT_FONT_FAMILY, normalizeVarName } from "./themes.js";

export interface InlineThemeOptions {
  themeVars: Readonly<Record<string, string>>;
  cssVars?: Readonly<Record<string, string>>;
  cliVars?: Readonly<Record<string, string>>;
  font?: string;
  fontSize?: number;
  transparent?: boolean;
}

export interface InlineThemeResult {
  svg: string;
  bgColor: string;
  fgColor: string;
  fontFamily: string;
}

/**
 * Strip CSS block comments (`/* ... *\/`) while preserving quoted strings.
 */
function stripCssComments(css: string): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out += ch;
      i++;
      while (i < css.length) {
        const c = css[i];
        out += c;
        i++;
        if (c === "\\" && i < css.length) {
          out += css[i];
          i++;
        } else if (c === quote) {
          break;
        }
      }
    } else if (ch === "/" && css[i + 1] === "*") {
      i += 2;
      while (i < css.length && !(css[i] === "*" && css[i + 1] === "/")) {
        i++;
      }
      i += 2;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

/**
 * Parse `--pele-*` custom property declarations from a CSS file.
 * Supports multiple selectors/blocks, comments, quoted strings, and `!important`.
 * Later declarations override earlier ones.
 */
export function parseCssVars(cssText: string): Record<string, string> {
  const cleaned = stripCssComments(cssText);
  const vars: Record<string, string> = {};

  let i = 0;
  while (i < cleaned.length) {
    const idx = cleaned.indexOf("--pele-", i);
    if (idx === -1) break;

    // Ensure `--pele-` starts a property name (not inside a value like `var(--pele-bg)`)
    const prev = idx > 0 ? cleaned[idx - 1] : "";
    if (prev && !/[\s{;]/.test(prev)) {
      i = idx + 7;
      continue;
    }

    // Read property name
    let nameEnd = idx;
    while (nameEnd < cleaned.length && /[a-zA-Z0-9_-]/.test(cleaned[nameEnd] ?? "")) {
      nameEnd++;
    }
    const name = cleaned.slice(idx, nameEnd);

    // Skip whitespace to colon
    let cursor = nameEnd;
    while (cursor < cleaned.length && /\s/.test(cleaned[cursor] ?? "")) {
      cursor++;
    }
    if (cleaned[cursor] !== ":") {
      i = nameEnd;
      continue;
    }
    cursor++; // skip ':'

    // Read value up to unquoted/top-level ';' or '}'
    const valStart = cursor;
    let parenDepth = 0;
    while (cursor < cleaned.length) {
      const c = cleaned[cursor];
      if (c === '"' || c === "'") {
        const quote = c;
        cursor++;
        while (cursor < cleaned.length) {
          if (cleaned[cursor] === "\\") {
            cursor += 2;
            continue;
          }
          if (cleaned[cursor] === quote) {
            cursor++;
            break;
          }
          cursor++;
        }
        continue;
      }
      if (c === "(") {
        parenDepth++;
      } else if (c === ")") {
        if (parenDepth > 0) parenDepth--;
      } else if (parenDepth === 0 && (c === ";" || c === "}")) {
        break;
      }
      cursor++;
    }

    const rawVal = cleaned
      .slice(valStart, cursor)
      .replace(/\s*!important\s*$/i, "")
      .trim();

    if (rawVal.length > 0) {
      vars[name] = rawVal;
    }

    i = cursor + 1;
  }

  return vars;
}

/**
 * Find the matching closing parenthesis index for an opening `(` at `openIdx`.
 * Returns -1 if unbalanced.
 */
function findMatchingParen(input: string, openIdx: number): number {
  let depth = 0;
  for (let j = openIdx; j < input.length; j++) {
    const ch = input[j];
    if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      depth--;
      if (depth === 0) return j;
    }
  }
  return -1;
}

/**
 * Split a string by top-level commas (ignoring commas inside nested parentheses).
 */
function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "(") depth++;
    else if (ch === ")" && depth > 0) depth--;
    else if (ch === "," && depth === 0) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

/**
 * Replace all `var(--name)` and `var(--name, fallback)` calls in `input`.
 */
export function replaceVarCalls(
  input: string,
  resolveFn: (name: string, fallback: string | undefined) => string | undefined,
): string {
  let out = "";
  let i = 0;
  while (i < input.length) {
    const start = input.indexOf("var(", i);
    if (start === -1) {
      out += input.slice(i);
      break;
    }
    out += input.slice(i, start);
    const end = findMatchingParen(input, start + 3);
    if (end === -1) {
      out += input.slice(start);
      break;
    }

    const inner = input.slice(start + 4, end);
    let commaIdx = -1;
    let depth = 0;
    for (let j = 0; j < inner.length; j++) {
      const ch = inner[j];
      if (ch === "(") depth++;
      else if (ch === ")" && depth > 0) depth--;
      else if (ch === "," && depth === 0) {
        commaIdx = j;
        break;
      }
    }

    const varName = (commaIdx === -1 ? inner : inner.slice(0, commaIdx)).trim();
    const fallback = commaIdx === -1 ? undefined : inner.slice(commaIdx + 1).trim();
    const resolved = resolveFn(varName, fallback);
    out += resolved !== undefined ? resolved : input.slice(start, end + 1);
    i = end + 1;
  }
  return out;
}

type RgbTuple = [number, number, number];

function parseColor(color: string): RgbTuple | null {
  const c = color.trim().toLowerCase();
  if (c === "white") return [255, 255, 255];
  if (c === "black") return [0, 0, 0];

  const hex3 = c.match(/^#([0-9a-f]{3})$/);
  if (hex3?.[1]) {
    const h = hex3[1];
    const r = h.charAt(0);
    const g = h.charAt(1);
    const b = h.charAt(2);
    return [Number.parseInt(r + r, 16), Number.parseInt(g + g, 16), Number.parseInt(b + b, 16)];
  }

  const hex6 = c.match(/^#([0-9a-f]{6})$/);
  if (hex6?.[1]) {
    const h = hex6[1];
    return [
      Number.parseInt(h.slice(0, 2), 16),
      Number.parseInt(h.slice(2, 4), 16),
      Number.parseInt(h.slice(4, 6), 16),
    ];
  }

  const rgbComma = c.match(
    /^rgb\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*\)$/,
  );
  if (rgbComma?.[1] && rgbComma[2] && rgbComma[3]) {
    return [Number(rgbComma[1]), Number(rgbComma[2]), Number(rgbComma[3])];
  }

  const rgbSpace = c.match(/^rgb\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*\)$/);
  if (rgbSpace?.[1] && rgbSpace[2] && rgbSpace[3]) {
    return [Number(rgbSpace[1]), Number(rgbSpace[2]), Number(rgbSpace[3])];
  }

  return null;
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

function parseColorMixPart(part: string): { color: string; pct: number | null } {
  const trimmed = part.trim();
  // `<color> <pct>%`
  const trailingPct = trimmed.match(/^(.+?)\s+(\d+(?:\.\d+)?)%$/);
  if (trailingPct?.[1] && trailingPct[2]) {
    return { color: trailingPct[1].trim(), pct: Number.parseFloat(trailingPct[2]) };
  }
  // `<pct>% <color>`
  const leadingPct = trimmed.match(/^(\d+(?:\.\d+)?)%\s+(.+)$/);
  if (leadingPct?.[1] && leadingPct[2]) {
    return { color: leadingPct[2].trim(), pct: Number.parseFloat(leadingPct[1]) };
  }
  return { color: trimmed, pct: null };
}

/**
 * Evaluate `color-mix(in srgb, <c1> [p1%], <c2> [p2%])` expressions to concrete `#rrggbb` hex.
 * Handles nested `color-mix()` and `rgb()` arguments cleanly.
 */
export function resolveColorMix(svg: string): string {
  let out = "";
  let i = 0;
  const lower = svg.toLowerCase();

  while (i < svg.length) {
    const start = lower.indexOf("color-mix(", i);
    if (start === -1) {
      out += svg.slice(i);
      break;
    }
    out += svg.slice(i, start);

    const openParen = start + "color-mix".length;
    const end = findMatchingParen(svg, openParen);
    if (end === -1) {
      out += svg.slice(start);
      break;
    }

    // Recursively resolve any nested color-mix inside arguments first
    const innerResolved = resolveColorMix(svg.slice(openParen + 1, end));
    const args = splitTopLevelCommas(innerResolved);

    let replaced: string | null = null;
    const [rawSpace, rawPart1, rawPart2] = args;
    if (
      args.length === 3 &&
      rawSpace !== undefined &&
      rawPart1 !== undefined &&
      rawPart2 !== undefined
    ) {
      const space = rawSpace.trim().toLowerCase().replace(/\s+/g, " ");
      if (space === "in srgb") {
        const a = parseColorMixPart(rawPart1);
        const b = parseColorMixPart(rawPart2);
        const rgb1 = parseColor(a.color);
        const rgb2 = parseColor(b.color);
        if (rgb1 && rgb2) {
          let p1 = a.pct;
          let p2 = b.pct;
          if (p1 === null && p2 === null) {
            p1 = 50;
            p2 = 50;
          } else if (p1 === null && p2 !== null) {
            p1 = 100 - p2;
          } else if (p2 === null && p1 !== null) {
            p2 = 100 - p1;
          }
          const total = (p1 ?? 0) + (p2 ?? 0);
          if (total > 0) {
            const w1 = (p1 ?? 0) / total;
            const w2 = (p2 ?? 0) / total;
            replaced = toHex(
              rgb1[0] * w1 + rgb2[0] * w2,
              rgb1[1] * w1 + rgb2[1] * w2,
              rgb1[2] * w1 + rgb2[2] * w2,
            );
          }
        }
      }
    }

    out += replaced ?? svg.slice(start, end + 1);
    i = end + 1;
  }

  return out;
}

/**
 * Normalize a Pele SVG by resolving all CSS custom properties, evaluating `color-mix()`,
 * converting `style="rx:..."` to presentation attributes, cleaning up the root `<svg>`,
 * and inserting a solid background `<rect>` unless `transparent` is true.
 */
export function inlineThemeWithMetadata(
  rawSvg: string,
  options: InlineThemeOptions,
): InlineThemeResult {
  const fontSize = options.fontSize ?? 16;
  const transparent = options.transparent ?? false;

  const openTagMatch = rawSvg.match(/^<svg\b[^>]*>/);
  if (!openTagMatch) {
    return {
      svg: rawSvg,
      bgColor: options.themeVars["--pele-bg"] ?? "#ffffff",
      fgColor: options.themeVars["--pele-fg"] ?? "#1f2328",
      fontFamily: options.font ?? options.themeVars["--pele-font"] ?? DEFAULT_FONT_FAMILY,
    };
  }
  const openTag = openTagMatch[0];

  // 1. Collect Pele's built-in root <svg style="..."> custom property definitions
  const definedVars = new Map<string, string>();
  const styleMatch = openTag.match(/\bstyle="([^"]*)"/);
  if (styleMatch?.[1]) {
    for (const decl of styleMatch[1].split(";")) {
      const colon = decl.indexOf(":");
      if (colon === -1) continue;
      const prop = decl.slice(0, colon).trim();
      const val = decl.slice(colon + 1).trim();
      if (prop.startsWith("--") && val) {
        definedVars.set(prop, val);
      }
    }
  }

  // 2. Apply theme preset
  for (const [k, v] of Object.entries(options.themeVars)) {
    definedVars.set(normalizeVarName(k), v);
  }

  // 3. Apply --css overrides
  if (options.cssVars) {
    for (const [k, v] of Object.entries(options.cssVars)) {
      definedVars.set(normalizeVarName(k), v);
    }
  }

  // 4. Apply --var overrides
  if (options.cliVars) {
    for (const [k, v] of Object.entries(options.cliVars)) {
      definedVars.set(normalizeVarName(k), v);
    }
  }

  // 5. Apply --font override (highest precedence for --pele-font)
  if (options.font) {
    definedVars.set("--pele-font", options.font);
  }

  // Recursive var(...) resolver with cycle protection.
  // Only memoizes values sourced from `definedVars` when no cycle was encountered
  // so fallback values and cyclic branches never pollute subsequent lookups.
  const cache = new Map<string, string>();
  const visiting = new Set<string>();

  function resolveVar(name: string, fallback: string | undefined): string | undefined {
    const res = resolveVarInternal(name, fallback);
    return res.value;
  }

  function resolveVarInternal(
    name: string,
    fallback: string | undefined,
  ): { value: string | undefined; cyclic: boolean } {
    if (cache.has(name)) {
      return { value: cache.get(name), cyclic: false };
    }

    if (visiting.has(name)) {
      if (fallback !== undefined) {
        return { value: replaceVarCalls(fallback, resolveVar), cyclic: true };
      }
      return { value: undefined, cyclic: true };
    }

    const raw = definedVars.get(name);
    if (raw !== undefined) {
      visiting.add(name);
      let sawCycle = false;
      let unresolvedCycle = false;
      const resolved = replaceVarCalls(raw, (nestedName, nestedFallback) => {
        const nested = resolveVarInternal(nestedName, nestedFallback);
        if (nested.cyclic) {
          sawCycle = true;
          if (nested.value === undefined) {
            unresolvedCycle = true;
          }
        }
        return nested.value;
      });
      visiting.delete(name);

      if (unresolvedCycle) {
        if (fallback !== undefined) {
          return { value: replaceVarCalls(fallback, resolveVar), cyclic: true };
        }
        return { value: undefined, cyclic: true };
      }

      if (!sawCycle) {
        cache.set(name, resolved);
      }
      return { value: resolved, cyclic: sawCycle };
    }

    if (fallback !== undefined) {
      visiting.add(name);
      let sawCycle = false;
      const resolvedFallback = replaceVarCalls(fallback, (nestedName, nestedFallback) => {
        const nested = resolveVarInternal(nestedName, nestedFallback);
        if (nested.cyclic) sawCycle = true;
        return nested.value;
      });
      visiting.delete(name);
      return { value: resolvedFallback, cyclic: sawCycle };
    }

    return { value: undefined, cyclic: false };
  }

  // Expand all var(...) calls across the SVG
  let svg = replaceVarCalls(rawSvg, resolveVar);

  // Evaluate color-mix(...) expressions
  svg = resolveColorMix(svg);

  // Normalize style="rx:<n>px" to rx="<n>" and strip resolved --* custom properties
  svg = svg.replace(/\bstyle="([^"]*)"/g, (_full, styleText: string) => {
    const kept: string[] = [];
    let rxAttr: string | null = null;
    for (const rawDecl of styleText.split(";")) {
      const decl = rawDecl.trim();
      if (!decl) continue;
      const colon = decl.indexOf(":");
      if (colon === -1) continue;
      const prop = decl.slice(0, colon).trim().toLowerCase();
      const val = decl.slice(colon + 1).trim();
      if (prop === "rx") {
        rxAttr = val.replace(/px$/i, "");
      } else if (prop.startsWith("--")) {
        // Drop custom property definitions once inlined
      } else {
        kept.push(`${prop}:${val}`);
      }
    }
    const parts: string[] = [];
    if (rxAttr !== null) parts.push(`rx="${rxAttr}"`);
    if (kept.length > 0) parts.push(`style="${kept.join(";")}"`);
    return parts.join(" ");
  });

  const fontFamily = resolveVar("--pele-font", DEFAULT_FONT_FAMILY) ?? DEFAULT_FONT_FAMILY;
  const fgColor = resolveVar("--pele-fg", "#1f2328") ?? "#1f2328";
  const bgColor = resolveVar("--pele-bg", "#ffffff") ?? "#ffffff";

  // Clean up root <svg> typography & fill attributes
  svg = svg.replace(/^<svg\b([^>]*)>/, (_match, attrs: string) => {
    let cleaned = attrs.replace(/\bstyle="([^"]*)"/, (_m, styleContent: string) => {
      const kept = styleContent
        .split(";")
        .map((d) => d.trim())
        .filter((d) => {
          if (!d) return false;
          const colon = d.indexOf(":");
          if (colon === -1) return false;
          const prop = d.slice(0, colon).trim().toLowerCase();
          return prop !== "font" && prop !== "font-family" && prop !== "color";
        });
      return kept.length > 0 ? `style="${kept.join(";")}"` : "";
    });

    // Remove existing root font-family / font-size so we set explicit normalized ones once
    cleaned = cleaned.replace(/\bfont-family="[^"]*"/g, "");
    cleaned = cleaned.replace(/\bfont-size="[^"]*"/g, "");
    cleaned = cleaned.replace(/\s+/g, " ").trim();

    const extra = [`font-family="${fontFamily.replace(/"/g, "'")}"`, `font-size="${fontSize}"`];
    if (!/\bfill=/.test(cleaned)) {
      extra.push(`fill="${fgColor}"`);
    }

    return `<svg ${cleaned} ${extra.join(" ")}>`;
  });

  // Insert solid background rect unless --transparent
  if (!transparent) {
    svg = svg.replace(/^(<svg\b[^>]*>)/, `$1<rect width="100%" height="100%" fill="${bgColor}"/>`);
  }

  return { svg, bgColor, fgColor, fontFamily };
}

export function inlineTheme(rawSvg: string, options: InlineThemeOptions): string {
  return inlineThemeWithMetadata(rawSvg, options).svg;
}
