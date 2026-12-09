import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg, type ResvgRenderOptions } from "@resvg/resvg-js";

export interface RasterOptions {
  /** PNG zoom multiplier (default: 2). Ignored if `width` is specified. */
  scale?: number;
  /** Target PNG width in pixels (overrides `scale`). */
  width?: number;
  /** Solid background color (ignored when `transparent` is true). */
  background?: string;
  /** Omit background fill when true. */
  transparent?: boolean;
  /** Custom sans-serif font family; enables system font loading in resvg. */
  customFont?: string;
}

export interface RasterResult {
  buffer: Buffer;
  width: number;
  height: number;
}

const BUNDLED_FONT_NAMES = [
  "Inter-Regular.ttf",
  "Inter-Bold.ttf",
  "JetBrainsMono-Regular.ttf",
] as const;

let cachedFontFiles: string[] | null = null;

/**
 * Locate bundled static TTF fonts in `assets/fonts/` relative to either `src/` or `dist/`.
 */
export function getBundledFontFiles(): string[] {
  if (cachedFontFiles) return cachedFontFiles;

  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, "../assets/fonts"),
    path.resolve(currentDir, "../../assets/fonts"),
  ];

  for (const dir of candidates) {
    const files = BUNDLED_FONT_NAMES.map((name) => path.join(dir, name));
    if (files.every((f) => fs.existsSync(f))) {
      cachedFontFiles = files;
      return files;
    }
  }

  throw new Error(
    `Bundled font assets not found. Expected ${BUNDLED_FONT_NAMES.join(", ")} in assets/fonts/.`,
  );
}

function extractPrimaryFontFamily(fontFamily: string): string {
  const first = fontFamily.split(",")[0]?.trim() ?? "";
  return first.replace(/^['"]|['"]$/g, "") || "Inter";
}

/**
 * Synchronously rasterize an SVG string to a PNG buffer using `@resvg/resvg-js`.
 */
export function rasterizeSvg(svg: string, options: RasterOptions = {}): RasterResult {
  const fontFiles = getBundledFontFiles();
  const fitTo: ResvgRenderOptions["fitTo"] =
    options.width !== undefined
      ? { mode: "width", value: options.width }
      : { mode: "zoom", value: options.scale ?? 2 };

  const customFont = options.customFont?.trim();
  const hasCustomFont = Boolean(customFont);
  const sansFamily = customFont ? extractPrimaryFontFamily(customFont) : "Inter";

  const resvgOpts: ResvgRenderOptions = {
    fitTo,
    font: {
      fontFiles,
      loadSystemFonts: hasCustomFont,
      defaultFontFamily: sansFamily,
      sansSerifFamily: sansFamily,
      monospaceFamily: "JetBrains Mono",
    },
    shapeRendering: 2,
    textRendering: 1,
    logLevel: "error",
  };

  if (!options.transparent && options.background) {
    resvgOpts.background = options.background;
  }

  const resvg = new Resvg(svg, resvgOpts);
  const rendered = resvg.render();
  return {
    buffer: rendered.asPng(),
    width: rendered.width,
    height: rendered.height,
  };
}
