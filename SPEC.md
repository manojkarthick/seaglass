# `seaglass` — Specification

> Browserless Mermaid-to-SVG and high-DPI PNG CLI powered by [Pele](https://pele.run/) and `@resvg/resvg-js`, with resolved theming, bundled deterministic fonts, and Markdown block extraction.

## 1. Problem & Motivation

Rendering Mermaid diagrams outside browsers (Confluence, Slack, slides, PDFs, CI pipelines, and AI agent workflows) currently forces an awkward tradeoff:

- `@mermaid-js/mermaid-cli` (`mmdc`) requires Puppeteer + ~170–300 MB Chromium and takes 2–3 seconds per diagram.
- `pele` (from the Obsidian team) renders all Mermaid 12.1.0 diagram types synchronously in <1 ms with zero runtime dependencies, **but** ships library-only and outputs SVGs styled with CSS custom properties (`var(--pele-*)`), `color-mix()`, and CSS `style="rx:..."`. Non-browser targets and SVG rasterizers (`resvg`, Confluence, Slack) drop or misrender those features.
- Existing community Pele CLIs each cover only a slice of the workflow (SVG-only, PNG-only without Markdown support, or PNG without theme resolution).

**`seaglass`** fills this gap with one small, fast TypeScript/Node CLI that combines:
1. Standalone SVG **and** high-DPI PNG output (`@resvg/resvg-js`).
2. Full CSS normalization (resolved `var()`, `color-mix()`, `rx` attributes, solid background) with built-in theme presets + CSS/variable overrides.
3. Bundled open-source fonts (`Inter` + `JetBrains Mono`) so PNG output is identical on macOS, Linux, and headless CI containers.
4. First-class Markdown ```` ```mermaid ```` extraction and structured `--json` output for scripts and AI agents.

## 2. Non-Goals (v1)

- Not a drop-in flag-for-flag clone of `mmdc` (no Puppeteer flags, no `%%{init}%%` Mermaid theme emulation).
- No PDF, JPEG, or ASCII/Unicode terminal output in v1.
- No `check`, `themes`, or `types` subcommands in v1 (CLI uses a subcommand structure so they can be added cleanly in v1.x without breaking changes).
- No watch mode or multi-file glob batching in v1 (one input file or stdin per invocation).

## 3. Runtime, Packaging & Distribution

- **Language:** TypeScript (ESM, strict mode), compiled to `dist/` with `tsdown` or `tsc`.
- **Runtime:** Node.js `>=20`.
- **Package manager:** `pnpm`.
- **Package & binary name:** `seaglass` (unscoped on npm; verified unclaimed).
  - Run on demand: `pnpm dlx seaglass render ...` / `npx seaglass render ...`
  - Global install: `pnpm add -g seaglass`
- **Runtime dependencies (minimal):**
  - `pele` (pinned semver range, e.g. `^1.13.0`)
  - `@resvg/resvg-js` (pinned semver range, e.g. `^2.6.2`)
  - CLI argument parsing uses Node's built-in `node:util` `parseArgs` (zero extra CLI framework dependencies).
- **Bundled fonts:** Static `.ttf` files (OFL-licensed) shipped inside `assets/fonts/` (Resvg's `fontdb` loads `.ttf`/`.otf` directly, not `.woff2`):
  - `Inter-Regular.ttf`, `Inter-Bold.ttf` (sans-serif UI/diagram labels)
  - `JetBrainsMono-Regular.ttf` (monospace labels/code)
- **Releases:** Automated via `release-please` + GitHub Actions with npm OIDC trusted publishing.

## 4. CLI Interface

### Subcommands (v1)

```text
seaglass render [input] [options]
seaglass --help | -h
seaglass --version | -v
```

### Input Handling

| Input form | Behavior |
| --- | --- |
| `diagram.mmd` / `diagram.mermaid` (or any non-`.md` file) | Renders single Mermaid diagram. |
| `-` or omitted (when stdin is piped) | Reads single Mermaid diagram from stdin. |
| `note.md` / `note.markdown` | **Auto-detected as Markdown:** extracts fenced ```` ```mermaid ```` (or `~~~mermaid`) blocks in document order. |
| `--from-markdown` | Forces Markdown extraction on any input path or stdin (useful when piping a `.md` file via stdin). |

### Output Handling

- **Single diagram mode:**
  - `-o, --output <path>`: Format inferred from extension (`.svg` or `.png`). With `--format both`, `<path>` is treated as a stem (stripping `.svg`/`.png` if present) and writes `<stem>.svg` and `<stem>.png`.
  - Omitting `-o` (or `-o -`): writes SVG to stdout. Writing binary PNG to an interactive TTY fails with exit code `2`; piping PNG to stdout (`-f png -o - > out.png`) is allowed.
- **Markdown mode:**
  - `--out-dir <dir>` (default: `.`): directory where rendered files are written (created recursively if missing).
  - `--prefix <name>` (default: slugified basename of the Markdown file, or `diagram` for stdin): writes `<out-dir>/<prefix>-<n>.<ext>` (1-indexed).
  - `--block <n>`: renders only the `n`th (1-indexed) Mermaid block. Errors with exit code `2` if `n` exceeds the block count.
  - Default format in Markdown mode: inferred from `--format` (defaults to `svg` if omitted).

### Flags (`seaglass render`)

| Flag | Default | Description |
| --- | --- | --- |
| `-o, --output <path>` | stdout (single) | Output file path (`.svg`, `.png`, or stem with `--format both`), or `-` for stdout. |
| `-f, --format <svg\|png\|both>` | inferred from `-o`, else `svg` | Output format. |
| `-t, --theme <name>` | `light` | Theme preset: `light`, `dark`, `atlassian`, `obsidian-light`, `obsidian-dark`, or `raw`. |
| `--css <file>` | none | CSS file containing `--pele-*` custom property overrides (applied on top of `--theme`). |
| `--var <name=value>` | none | Override a single CSS variable (repeatable; `accent=#6554c0` normalizes to `--pele-accent`). Highest precedence. |
| `--scale <n>` | `2` | PNG zoom multiplier (positive finite number). Ignored for SVG-only output. |
| `--width <px>` | none | Target PNG width in pixels (overrides `--scale`). |
| `--padding <px>` | `16` | Outer padding passed to Pele. |
| `--font <family>` | `Inter` | Override sans-serif font family. If customized, enables host system font loading in `resvg`. |
| `--font-size <px>` | `16` | Base font size passed to Pele. |
| `--transparent` | `false` | Omit solid background `<rect>` in SVG and background fill in PNG. |
| `--from-markdown` | auto on `.md`/`.markdown` | Force Markdown fence extraction. |
| `--out-dir <dir>` | `.` | Output directory in Markdown mode. |
| `--prefix <name>` | file slug | Filename prefix in Markdown mode. |
| `--block <n>` | all | Render only the Nth (1-indexed) Mermaid block in Markdown mode. |
| `--json` | `false` | Emit structured JSON metadata to stdout instead of tab-separated lines. |
| `-q, --quiet` | `false` | Suppress non-error stdout summary lines (ignored when writing SVG/PNG to stdout). |
| `-h, --help` | — | Print help for command. |

### Stdout Contract (when writing files)

- **Default (human/shell-friendly):** one tab-separated line per written file:
  ```text
  <path>\t<diagram-type>\t<width>x<height>
  ```
- **`--json` (agent/script-friendly):**
  ```json
  {
    "source": "proposal.md",
    "diagrams": [
      {
        "block": 1,
        "type": "flowchart",
        "svgWidth": 733,
        "svgHeight": 1053,
        "outputs": [
          { "format": "png", "path": "/tmp/proposal-1.png", "width": 1466, "height": 2106 }
        ]
      }
    ]
  }
  ```
  (In single-diagram mode, `block` is omitted and `source` is the file path or `"-"`.)

### Exit Codes

| Code | Meaning |
| --- | --- |
| `0` | Success. |
| `1` | Mermaid parse or render error (`PeleError`). Prints file path, line/column (adjusted to the original Markdown file line number when extracted from Markdown), and error message to stderr. Writes no partial output for the failed diagram. |
| `2` | Usage, configuration, or I/O error (unknown flag, missing file, `--theme raw` combined with PNG, no Mermaid blocks in Markdown, invalid `--block`, binary PNG to TTY). |

## 5. Theme & SVG Normalization Pipeline

When `--theme raw` is selected:
- Only `--format svg` is permitted (`--format png` or `both` exits `2` with a clear message).
- Pele's SVG output is returned untouched with its native CSS variables for web pages that style `.pele` via external CSS.

For all concrete presets (`light`, `dark`, `atlassian`, `obsidian-light`, `obsidian-dark`), `seaglass` applies the following deterministic pipeline before writing SVG or rasterizing PNG:

1. **Variable precedence (lowest → highest):**
   1. Pele's built-in root `<svg style="...">` fallback definitions (`--_bg`, `--_fg`, `--_m`, `--_l`, `--_s`, `--_a`, `--_b`, `--_c`, `--_r`, `--_fm`, `--_tw`, `--_hw`, `--_w`).
   2. Selected theme preset (`--pele-bg`, `--pele-fg`, `--pele-muted`, `--pele-line`, `--pele-surface`, `--pele-surface-alt`, `--pele-border`, `--pele-accent`, `--pele-critical`, `--pele-error`, `--pele-fg-on-dark`, `--pele-fg-on-light`, `--pele-radius`, `--pele-font`, `--pele-font-mono`, `--pele-series-1..8`).
   3. `--css <file>` declarations matching `--pele-*` (parsed from CSS blocks, ignoring comments).
   4. `--var <name=value>` flags.
   5. `--font <family>` (sets `--pele-font`).
2. **Recursive `var(...)` expansion:** Resolves all nested `var(--name)` and `var(--name, fallback)` calls across the entire SVG with cycle protection.
3. **`color-mix()` evaluation:** Evaluates `color-mix(in srgb, <c1> [p1%], <c2> [p2%])` (used by Pele for cluster title halos) to concrete `#rrggbb` hex colors. Supports 3- and 6-digit hex, `rgb()`, `white`, and `black`.
4. **`rx` attribute normalization:** Converts CSS `style="rx:<n>px"` (ignored by `resvg` and SVG 1.1 viewers) into SVG presentation attribute `rx="<n>"`, preserving any other non-custom style declarations.
5. **Root `<svg>` cleanup:** Strips resolved `--*` custom property declarations from `style="..."`, removes shorthand `font:` conflicts, and sets explicit `font-family`, `font-size`, and `fill` attributes on `<svg>`.
6. **Background fill:** Unless `--transparent` is set, inserts `<rect width="100%" height="100%" fill="<bg>"/>` immediately after `<svg ...>` so SVGs remain legible on both light and dark host surfaces.

### Built-in Theme Presets

| Preset | Intended Target | Palette Summary |
| --- | --- | --- |
| `light` (default) | GitHub, general docs, Slack | White bg (`#ffffff`), slate text (`#1f2328`), soft gray surface (`#f6f8fa`), blue accent (`#0969da`) |
| `atlassian` | Confluence, Jira | White bg (`#ffffff`), Atlassian navy text (`#172b4d`), subtle blue cluster tint (`#e9f2ff`), Atlassian blue accent (`#0c66e4`) |
| `obsidian-light` | Obsidian light vault / Flexoki | Warm paper bg (`#fffcf0`), ink text (`#100f0f`), sand surfaces (`#f2f0e5` / `#e6e4d9`), Flexoki blue accent (`#205ea6`) |
| `dark` | Dark slides, dark docs, GitHub dark | Charcoal bg (`#0d1117`), light text (`#e6edf3`), dark surfaces (`#161b22` / `#21262d`), sky accent (`#58a6ff`) |
| `obsidian-dark` | Obsidian dark vault | Obsidian bg (`#1e1e1e`), light gray text (`#dadada`), elevated surfaces (`#262626` / `#303030`), purple accent (`#7f6df2`) |
| `raw` | Host-styled web embeds (SVG only) | Untouched Pele SVG with native `--pele-*` CSS variables |

## 6. PNG Rasterization & Fonts

- Uses `@resvg/resvg-js` (`Resvg`) synchronously:
  - `fitTo`: `{ mode: "width", value: width }` when `--width` is passed, else `{ mode: "zoom", value: scale }` (default `2`).
  - `background`: resolved `--pele-bg` unless `--transparent`.
  - `shapeRendering: 2` (`geometricPrecision`), `textRendering: 1` (`optimizeLegibility`).
- **Deterministic fonts by default:**
  - Loads bundled `Inter-Regular.ttf`, `Inter-Bold.ttf`, and `JetBrainsMono-Regular.ttf` via `font.fontFiles` with `loadSystemFonts: false`, `defaultFontFamily: "Inter"`, `sansSerifFamily: "Inter"`, `monospaceFamily: "JetBrains Mono"`.
  - This both eliminates system-font scanning overhead and guarantees identical PNG layout on headless Linux CI containers and macOS laptops.
  - When `--font` is explicitly passed, `loadSystemFonts` switches to `true` and `defaultFontFamily`/`sansSerifFamily` use the primary family from `--font`.

## 7. Repository Layout

```text
seaglass/
├── SPEC.md
├── package.json
├── tsconfig.json
├── assets/
│   └── fonts/
│       ├── Inter-Regular.ttf
│       ├── Inter-Bold.ttf
│       ├── JetBrainsMono-Regular.ttf
│       └── LICENSE.txt          # SIL OFL 1.1 for Inter & JetBrains Mono
├── src/
│   ├── bin.ts                   # CLI entry point (#!/usr/bin/env node)
│   ├── cli.ts                   # Argument parsing, subcommand dispatch, exit codes
│   ├── render.ts                # Core render pipeline (Pele + theme + optional raster)
│   ├── svg-theme.ts             # CSS var expansion, color-mix(), rx & root normalization, --css parser
│   ├── themes.ts                # Theme preset definitions
│   ├── raster.ts                # @resvg/resvg-js wrapper + bundled font path resolution
│   ├── markdown.ts              # Fenced mermaid block extractor with line-number tracking
│   └── index.ts                 # Clean programmatic export (optional library reuse)
├── tests/
│   ├── svg-theme.test.ts
│   ├── markdown.test.ts
│   ├── render.test.ts           # Multi-diagram SVG & PNG integration tests
│   └── cli.test.ts              # Subprocess CLI, exit codes, JSON output, error line numbers
└── .github/
    └── workflows/
        ├── ci.yml               # Typecheck, lint, vitest on macOS + Ubuntu (Node 20, 22)
        └── release-please.yml   # Automated versioning + npm OIDC publish
```

## 8. Verification & Test Plan

1. **Unit tests (`vitest`):**
   - `svg-theme`: nested `var()` expansion, fallback chains, cycle guard, `color-mix(in srgb, ...)` accuracy, `rx` extraction with and without sibling style props, `--css` file parsing (including comments & multiple selectors), precedence (`--var` > `--css` > preset), `--transparent` vs solid background rect.
   - `markdown`: 3+ backticks, tildes (`~~~mermaid`), info strings with trailing args, nested fences inside non-mermaid blocks, accurate 1-based start line numbers, `--block N` bounds checks.
2. **Integration tests:**
   - Render flowchart (with subgraphs/cluster halos), sequence diagram, pie chart (`--pele-series-*`), ER diagram, and state diagram to both SVG and PNG.
   - Assert zero remaining `var(` or `color-mix(` in normalized SVG; assert `var(--` preserved in `--theme raw`.
   - Assert PNG magic header (`\x89PNG\r\n\x1a\n`) and exact expected pixel dimensions for `--scale 1`, `--scale 2`, and `--width`.
   - Assert Markdown syntax errors report the exact Markdown line number and exit `1`.
   - Assert `--theme raw --format png` exits `2`.
3. **Cross-platform CI:** Run full test suite on both `ubuntu-latest` (verifies bundled TTF fonts with `loadSystemFonts: false`) and `macos-latest`.
4. **Visual smoke check:** Render a real multi-subgraph Obsidian note in `atlassian`, `light`, and `dark` themes and inspect the resulting PNGs.

## 9. Follow-Up Integration with `manojkarthick/skills`

Once `seaglass` v0.1.0 is published (or linked locally):
1. Replace `skills/render-mermaid/scripts/` with a thin `skills/render-mermaid/SKILL.md` invoking `pnpm dlx seaglass render ...` (or installed `seaglass`), matching the `skills/sfgate/SKILL.md` pattern.
2. Update `skills/obsidian-to-confluence/SKILL.md` to call `seaglass render <note.md> --out-dir /tmp/confluence-diagrams --format png --theme atlassian --scale 2` via `render-mermaid`.
3. Remove the temporary prototype scripts from `skills/render-mermaid/scripts/`.
