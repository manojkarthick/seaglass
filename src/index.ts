export {
  type CliIo,
  type DiagramMetadata,
  type JsonOutputEnvelope,
  type OutputFileMetadata,
  runCli,
} from "./cli.js";
export { extractMermaidBlocks, type MermaidBlock, slugify } from "./markdown.js";
export {
  getBundledFontFiles,
  type RasterOptions,
  type RasterResult,
  rasterizeSvg,
} from "./raster.js";
export {
  type OutputFormat,
  PeleError,
  type RenderDiagramOptions,
  type RenderedDiagram,
  renderDiagram,
  UsageError,
} from "./render.js";
export {
  type InlineThemeOptions,
  type InlineThemeResult,
  inlineTheme,
  inlineThemeWithMetadata,
  parseCssVars,
  replaceVarCalls,
  resolveColorMix,
} from "./svg-theme.js";
export {
  DEFAULT_FONT_FAMILY,
  DEFAULT_MONO_FONT_FAMILY,
  isPresetThemeName,
  isThemeName,
  normalizeVarName,
  PRESET_THEME_NAMES,
  type PresetThemeName,
  THEME_NAMES,
  THEMES,
  type ThemeName,
} from "./themes.js";
