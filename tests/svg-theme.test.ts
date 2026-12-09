import { describe, expect, it } from "vitest";
import {
  inlineTheme,
  inlineThemeWithMetadata,
  parseCssVars,
  replaceVarCalls,
  resolveColorMix,
} from "../src/svg-theme.js";
import { THEMES } from "../src/themes.js";

describe("parseCssVars", () => {
  it("parses --pele-* declarations across selectors and ignores comments", () => {
    const css = `
      /* Leading comment with --pele-bg: #000; */
      :root {
        --pele-bg: #fafafa;
        --pele-accent: #6554c0 !important;
        --other-var: ignored;
      }
      .pele /* inline comment */ {
        --pele-font: "IBM Plex Sans", sans-serif;
        --pele-radius: 8px /* trailing comment */
      }
    `;

    expect(parseCssVars(css)).toEqual({
      "--pele-bg": "#fafafa",
      "--pele-accent": "#6554c0",
      "--pele-font": '"IBM Plex Sans", sans-serif',
      "--pele-radius": "8px",
    });
  });

  it("lets later declarations override earlier ones and ignores var(--pele-*) references", () => {
    const css = `
      .pele {
        --pele-accent: #111111;
        --pele-border: var(--pele-accent);
        --pele-accent: #222222;
      }
    `;
    expect(parseCssVars(css)).toEqual({
      "--pele-accent": "#222222",
      "--pele-border": "var(--pele-accent)",
    });
  });

  it("handles quoted strings containing semicolons and braces", () => {
    const css = `
      :root {
        --pele-font: "Foo;Bar}Baz", sans-serif;
        --pele-bg: #ffffff;
      }
    `;
    expect(parseCssVars(css)).toEqual({
      "--pele-font": '"Foo;Bar}Baz", sans-serif',
      "--pele-bg": "#ffffff",
    });
  });
});

describe("replaceVarCalls", () => {
  it("resolves nested var() calls and fallbacks", () => {
    const map = new Map<string, string>([["--primary", "#0969da"]]);
    const resolve = (name: string, fb: string | undefined): string | undefined => {
      if (map.has(name)) return map.get(name);
      return fb !== undefined ? replaceVarCalls(fb, resolve) : undefined;
    };

    const result = replaceVarCalls(
      "fill: var(--missing, var(--also-missing, var(--primary)))",
      resolve,
    );
    expect(result).toBe("fill: #0969da");
  });

  it("preserves comma-separated fallback values such as font stacks", () => {
    const resolve = (_name: string, fb: string | undefined) => fb;
    expect(replaceVarCalls("var(--pele-font, Inter, Helvetica, sans-serif)", resolve)).toBe(
      "Inter, Helvetica, sans-serif",
    );
  });
});

describe("resolveColorMix", () => {
  it("evaluates 50/50 default srgb mix", () => {
    expect(resolveColorMix("color-mix(in srgb, #000000, #ffffff)")).toBe("#808080");
    expect(resolveColorMix("color-mix(in srgb, black, white)")).toBe("#808080");
  });

  it("evaluates explicit single and dual percentages", () => {
    expect(resolveColorMix("color-mix(in srgb, #e9f2ff 50%, #ffffff)")).toBe("#f4f9ff");
    expect(resolveColorMix("color-mix(in srgb, #ff0000 25%, #0000ff)")).toBe("#4000bf");
    expect(resolveColorMix("color-mix(in srgb, #ff0000, #0000ff 25%)")).toBe("#bf0040");
    expect(resolveColorMix("color-mix(in srgb, 25% #ff0000, 75% #0000ff)")).toBe("#4000bf");
  });

  it("supports 3-digit hex, rgb() comma and space syntax, and nested color-mix()", () => {
    expect(resolveColorMix("color-mix(in srgb, #f00 50%, #00f)")).toBe("#800080");
    expect(resolveColorMix("color-mix(in srgb, rgb(255, 0, 0) 50%, rgb(0, 0, 255))")).toBe(
      "#800080",
    );
    expect(resolveColorMix("color-mix(in srgb, rgb(255 0 0) 50%, rgb(0 0 255))")).toBe("#800080");
    expect(resolveColorMix("color-mix(in srgb, color-mix(in srgb, #000, #fff) 50%, #ffffff)")).toBe(
      "#c0c0c0",
    );
  });
});

describe("inlineTheme", () => {
  const sampleSvg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" width="100" height="50"',
    ' style="max-width:100%;height:auto;--_bg:var(--pele-bg,#fff);--_fg:var(--pele-fg,#111);--_a:var(--pele-surface-alt,#eee);--_r:var(--pele-radius,4px);color:var(--_fg);font:16px sans-serif;font-family:var(--pele-font,sans-serif)"',
    ' fill="var(--_fg)">',
    '<rect x="0" y="0" width="50" height="20" fill="color-mix(in srgb,var(--_a) 50%,var(--_bg))" style="rx:var(--_r)"/>',
    '<rect x="50" y="0" width="50" height="20" fill="var(--missing-a, #111111)" stroke="var(--missing-a, #222222)" style="rx:var(--_r);opacity:0.8"/>',
    "</svg>",
  ].join("");

  it("applies precedence: --font > --var > --css > preset > pele fallbacks", () => {
    const result = inlineThemeWithMetadata(sampleSvg, {
      themeVars: THEMES.light,
      cssVars: {
        "--pele-bg": "#111111",
        "--pele-fg": "#222222",
        "--pele-font": "Georgia, serif",
      },
      cliVars: {
        "--pele-fg": "#333333",
        "--pele-font": "Verdana, sans-serif",
      },
      font: "Fira Sans, sans-serif",
      fontSize: 18,
      transparent: false,
    });

    expect(result.bgColor).toBe("#111111");
    expect(result.fgColor).toBe("#333333");
    expect(result.fontFamily).toBe("Fira Sans, sans-serif");
    expect(result.svg).toContain('font-family="Fira Sans, sans-serif"');
    expect(result.svg).toContain('font-size="18"');
    expect(result.svg).toContain('fill="#333333"');
    expect(result.svg).toContain('<rect width="100%" height="100%" fill="#111111"/>');
    expect(result.svg).not.toContain("var(");
    expect(result.svg).not.toContain("color-mix(");
  });

  it("does not pollute cache with fallbacks for undefined variables", () => {
    const out = inlineTheme(sampleSvg, { themeVars: THEMES.light });
    expect(out).toContain('fill="#111111"');
    expect(out).toContain('stroke="#222222"');
  });

  it("handles cyclic custom properties without infinite recursion", () => {
    const cyclicWithInnerFallback =
      '<svg xmlns="http://www.w3.org/2000/svg" style="--a:var(--b);--b:var(--a,#abcdef)"><rect fill="var(--a,#fedcba)"/></svg>';
    expect(inlineTheme(cyclicWithInnerFallback, { themeVars: THEMES.light })).toContain(
      'fill="#abcdef"',
    );

    const pureCycleWithOuterFallback =
      '<svg xmlns="http://www.w3.org/2000/svg" style="--a:var(--b);--b:var(--a)"><rect fill="var(--a,#fedcba)"/></svg>';
    expect(inlineTheme(pureCycleWithOuterFallback, { themeVars: THEMES.light })).toContain(
      'fill="#fedcba"',
    );
  });

  it("extracts style=rx into rx attribute and preserves sibling style declarations", () => {
    const out = inlineTheme(sampleSvg, { themeVars: THEMES.light });
    expect(out).toContain('rx="6"');
    expect(out).toContain('rx="6" style="opacity:0.8"');
    expect(out).not.toContain('style="rx:');
  });

  it("omits background rect when transparent is true", () => {
    const solid = inlineTheme(sampleSvg, { themeVars: THEMES.light, transparent: false });
    const transparent = inlineTheme(sampleSvg, { themeVars: THEMES.light, transparent: true });
    expect(solid).toContain('<rect width="100%" height="100%" fill="#ffffff"/>');
    expect(transparent).not.toContain('<rect width="100%" height="100%"');
  });
});
