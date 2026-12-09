import {
  type DiagramType,
  PeleError,
  type RenderOptions as PeleRenderOptions,
  render as peleRender,
} from "pele";
import { type RasterResult, rasterizeSvg } from "./raster.js";
import { inlineThemeWithMetadata } from "./svg-theme.js";
import {
  DEFAULT_FONT_FAMILY,
  DEFAULT_MONO_FONT_FAMILY,
  isThemeName,
  normalizeVarName,
  THEME_NAMES,
  THEMES,
  type ThemeName,
} from "./themes.js";

export type OutputFormat = "svg" | "png" | "both";

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export interface RenderDiagramOptions {
  /** Theme preset name (default: "light"). */
  theme?: ThemeName;
  /** CSS variables parsed from a --css file (applied above theme preset). */
  cssVars?: Readonly<Record<string, string>>;
  /** Highest-precedence variable overrides (e.g. from --var flags). */
  vars?: Readonly<Record<string, string>>;
  /** Output format: "svg", "png", or "both" (default: "svg"). */
  format?: OutputFormat;
  /** PNG zoom multiplier (default: 2). Ignored if `width` is set or SVG-only. */
  scale?: number;
  /** Target PNG width in pixels (overrides `scale`). */
  width?: number;
  /** Outer diagram padding in px passed to Pele (default: 16). */
  padding?: number;
  /** Override sans-serif font family; enables system font loading in resvg. */
  font?: string;
  /** Base font size in px passed to Pele (default: 16). */
  fontSize?: number;
  /** Omit solid background rect in SVG and background fill in PNG. */
  transparent?: boolean;
}

export interface RenderedDiagram {
  type: DiagramType;
  svg: string;
  svgWidth: number;
  svgHeight: number;
  png?: RasterResult;
}

export function renderDiagram(source: string, options: RenderDiagramOptions = {}): RenderedDiagram {
  const theme = options.theme ?? "light";
  if (!isThemeName(theme)) {
    throw new UsageError(
      `Unknown theme "${String(theme)}". Available themes: ${THEME_NAMES.join(", ")}.`,
    );
  }

  const format = options.format ?? "svg";
  if (format !== "svg" && format !== "png" && format !== "both") {
    throw new UsageError(`Invalid format "${String(format)}". Expected svg, png, or both.`);
  }

  const needsPng = format === "png" || format === "both";
  if (theme === "raw" && needsPng) {
    throw new UsageError(
      `--theme raw keeps CSS variables unresolved and only supports --format svg. Choose a concrete theme (e.g. light, atlassian, dark) for PNG output.`,
    );
  }

  const padding = options.padding ?? 16;
  const fontSize = options.fontSize ?? 16;
  const transparent = options.transparent ?? false;

  const peleOpts: PeleRenderOptions = {
    padding,
    fontSize,
  };

  if (theme === "raw") {
    if (options.font) {
      peleOpts.fontFamily = options.font;
    }
    const peleResult = peleRender(source, peleOpts);
    return {
      type: peleResult.type,
      svg: peleResult.svg,
      svgWidth: peleResult.width,
      svgHeight: peleResult.height,
    };
  }

  const presetVars = THEMES[theme];
  const mergedFontVars: Record<string, string> = { ...presetVars };
  if (options.cssVars) {
    for (const [k, v] of Object.entries(options.cssVars)) {
      mergedFontVars[normalizeVarName(k)] = v;
    }
  }
  if (options.vars) {
    for (const [k, v] of Object.entries(options.vars)) {
      mergedFontVars[normalizeVarName(k)] = v;
    }
  }
  if (options.font) {
    mergedFontVars["--pele-font"] = options.font;
  }

  peleOpts.fontFamily = mergedFontVars["--pele-font"] ?? DEFAULT_FONT_FAMILY;
  peleOpts.fontFamilyMono = mergedFontVars["--pele-font-mono"] ?? DEFAULT_MONO_FONT_FAMILY;

  const peleResult = peleRender(source, peleOpts);
  const themed = inlineThemeWithMetadata(peleResult.svg, {
    themeVars: presetVars,
    cssVars: options.cssVars,
    cliVars: options.vars,
    font: options.font,
    fontSize,
    transparent,
  });

  if (!needsPng) {
    return {
      type: peleResult.type,
      svg: themed.svg,
      svgWidth: peleResult.width,
      svgHeight: peleResult.height,
    };
  }

  const png = rasterizeSvg(themed.svg, {
    scale: options.scale ?? 2,
    width: options.width,
    background: themed.bgColor,
    transparent,
    customFont: options.font,
  });

  return {
    type: peleResult.type,
    svg: themed.svg,
    svgWidth: peleResult.width,
    svgHeight: peleResult.height,
    png,
  };
}

export { PeleError };
