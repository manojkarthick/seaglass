export type PresetThemeName = "light" | "atlassian" | "obsidian-light" | "dark" | "obsidian-dark";

export type ThemeName = PresetThemeName | "raw";

export const PRESET_THEME_NAMES = [
  "light",
  "atlassian",
  "obsidian-light",
  "dark",
  "obsidian-dark",
] as const;

export const THEME_NAMES: readonly ThemeName[] = [...PRESET_THEME_NAMES, "raw"] as const;

export const DEFAULT_FONT_FAMILY = "Inter, sans-serif";
export const DEFAULT_MONO_FONT_FAMILY = "JetBrains Mono, monospace";

export const THEMES: Record<PresetThemeName, Readonly<Record<string, string>>> = {
  light: {
    "--pele-bg": "#ffffff",
    "--pele-fg": "#1f2328",
    "--pele-muted": "#59636e",
    "--pele-line": "#59636e",
    "--pele-surface": "#f6f8fa",
    "--pele-surface-alt": "#eaeef2",
    "--pele-border": "#8c959f",
    "--pele-accent": "#0969da",
    "--pele-critical": "#cf222e",
    "--pele-error": "#cf222e",
    "--pele-fg-on-dark": "#ffffff",
    "--pele-fg-on-light": "#1f2328",
    "--pele-radius": "6px",
    "--pele-font": DEFAULT_FONT_FAMILY,
    "--pele-font-mono": DEFAULT_MONO_FONT_FAMILY,
    "--pele-series-1": "#0969da",
    "--pele-series-2": "#1a7f37",
    "--pele-series-3": "#9a6700",
    "--pele-series-4": "#8250df",
    "--pele-series-5": "#cf222e",
    "--pele-series-6": "#0e8a9c",
    "--pele-series-7": "#bf3989",
    "--pele-series-8": "#6e7781",
  },
  atlassian: {
    "--pele-bg": "#ffffff",
    "--pele-fg": "#172b4d",
    "--pele-muted": "#44546f",
    "--pele-line": "#44546f",
    "--pele-surface": "#f7f8f9",
    "--pele-surface-alt": "#e9f2ff",
    "--pele-border": "#8590a2",
    "--pele-accent": "#0c66e4",
    "--pele-critical": "#c9372c",
    "--pele-error": "#c9372c",
    "--pele-fg-on-dark": "#ffffff",
    "--pele-fg-on-light": "#172b4d",
    "--pele-radius": "6px",
    "--pele-font": DEFAULT_FONT_FAMILY,
    "--pele-font-mono": DEFAULT_MONO_FONT_FAMILY,
    "--pele-series-1": "#0c66e4",
    "--pele-series-2": "#1f845a",
    "--pele-series-3": "#cf9f02",
    "--pele-series-4": "#6e5dc6",
    "--pele-series-5": "#c9372c",
    "--pele-series-6": "#227d9b",
    "--pele-series-7": "#ae4787",
    "--pele-series-8": "#626f86",
  },
  "obsidian-light": {
    "--pele-bg": "#fffcf0",
    "--pele-fg": "#100f0f",
    "--pele-muted": "#6f6e69",
    "--pele-line": "#100f0f",
    "--pele-surface": "#f2f0e5",
    "--pele-surface-alt": "#e6e4d9",
    "--pele-border": "#b7b5ac",
    "--pele-accent": "#205ea6",
    "--pele-critical": "#af3029",
    "--pele-error": "#af3029",
    "--pele-fg-on-dark": "#fffcf0",
    "--pele-fg-on-light": "#100f0f",
    "--pele-radius": "4px",
    "--pele-font": DEFAULT_FONT_FAMILY,
    "--pele-font-mono": DEFAULT_MONO_FONT_FAMILY,
    "--pele-series-1": "#205ea6",
    "--pele-series-2": "#66800b",
    "--pele-series-3": "#ad8301",
    "--pele-series-4": "#5e409d",
    "--pele-series-5": "#af3029",
    "--pele-series-6": "#24837b",
    "--pele-series-7": "#a02f6f",
    "--pele-series-8": "#bc5215",
  },
  dark: {
    "--pele-bg": "#0d1117",
    "--pele-fg": "#e6edf3",
    "--pele-muted": "#8b949e",
    "--pele-line": "#8b949e",
    "--pele-surface": "#161b22",
    "--pele-surface-alt": "#21262d",
    "--pele-border": "#30363d",
    "--pele-accent": "#58a6ff",
    "--pele-critical": "#f85149",
    "--pele-error": "#f85149",
    "--pele-fg-on-dark": "#ffffff",
    "--pele-fg-on-light": "#0d1117",
    "--pele-radius": "6px",
    "--pele-font": DEFAULT_FONT_FAMILY,
    "--pele-font-mono": DEFAULT_MONO_FONT_FAMILY,
    "--pele-series-1": "#58a6ff",
    "--pele-series-2": "#3fb950",
    "--pele-series-3": "#d29922",
    "--pele-series-4": "#a371f7",
    "--pele-series-5": "#f85149",
    "--pele-series-6": "#39c5cf",
    "--pele-series-7": "#db61a2",
    "--pele-series-8": "#8b949e",
  },
  "obsidian-dark": {
    "--pele-bg": "#1e1e1e",
    "--pele-fg": "#dadada",
    "--pele-muted": "#999999",
    "--pele-line": "#999999",
    "--pele-surface": "#262626",
    "--pele-surface-alt": "#303030",
    "--pele-border": "#4a4a4a",
    "--pele-accent": "#7f6df2",
    "--pele-critical": "#fb464c",
    "--pele-error": "#fb464c",
    "--pele-fg-on-dark": "#ffffff",
    "--pele-fg-on-light": "#1e1e1e",
    "--pele-radius": "4px",
    "--pele-font": DEFAULT_FONT_FAMILY,
    "--pele-font-mono": DEFAULT_MONO_FONT_FAMILY,
    "--pele-series-1": "#7f6df2",
    "--pele-series-2": "#44cf6e",
    "--pele-series-3": "#e0de71",
    "--pele-series-4": "#a882ff",
    "--pele-series-5": "#fb464c",
    "--pele-series-6": "#53dfdd",
    "--pele-series-7": "#fa99cd",
    "--pele-series-8": "#e9973f",
  },
};

export function isThemeName(name: string): name is ThemeName {
  return (THEME_NAMES as readonly string[]).includes(name);
}

export function isPresetThemeName(name: string): name is PresetThemeName {
  return (PRESET_THEME_NAMES as readonly string[]).includes(name);
}

export function normalizeVarName(rawName: string): string {
  const trimmed = rawName.trim();
  if (trimmed.startsWith("--")) return trimmed;
  return `--pele-${trimmed}`;
}
