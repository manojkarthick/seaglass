# seaglass

Browserless Mermaid-to-SVG and high-DPI PNG CLI powered by [Pele](https://pele.run/) and [`@resvg/resvg-js`](https://github.com/yisibl/resvg-js), with resolved theming, bundled deterministic fonts (`Inter` + `JetBrains Mono`), and first-class Markdown extraction.

## Features

- **Zero headless browser:** Renders all Mermaid 12.1.0 diagram types synchronously in milliseconds with no Puppeteer or Chromium.
- **Standalone SVG & high-DPI PNG:** Resolves nested `var(--pele-*)` custom properties, evaluates `color-mix(in srgb, ...)`, converts CSS `style="rx:..."` to SVG `rx` attributes, and inserts a solid background (unless `--transparent` is set).
- **Deterministic bundled fonts:** Ships static OFL `Inter` (Regular + Bold) and `JetBrains Mono` `.ttf` fonts so PNG output matches across macOS, Linux, and headless CI containers.
- **Markdown extraction:** Automatically detects `.md`/`.markdown` inputs (or `--from-markdown` on stdin) and extracts fenced ```` ```mermaid ```` / `~~~mermaid` blocks with adjusted line numbers on syntax errors.
- **Script & agent friendly:** Tab-separated stdout summary by default, `--json` structured output, and clean exit codes (`0` success, `1` Mermaid parse/render error, `2` usage/config/I/O error).

## Installation & Quick Start

Requires Node.js `>=20`.

```bash
# Run on demand
pnpm dlx @manojkarthick/seaglass render diagram.mmd -o diagram.png --theme atlassian

# Or install globally via pnpm
pnpm add -g @manojkarthick/seaglass

# Or install via Homebrew
brew install manojkarthick/tap/seaglass
```

### Examples

```bash
# Render a Mermaid file to high-DPI PNG (2x scale by default)
seaglass render architecture.mmd -o architecture.png --theme light

# Render from stdin to SVG on stdout
printf 'flowchart LR\n  A[Input] --> B[SVG]\n' | seaglass render

# Render both SVG and PNG from a single stem
seaglass render diagram.mmd -o out/diagram --format both --theme dark

# Extract all Mermaid blocks from a Markdown note
seaglass render proposal.md --out-dir ./diagrams --format png --theme atlassian --json

# Render only the 2nd Mermaid block from Markdown with variable overrides
seaglass render proposal.md --block 2 --out-dir ./diagrams --var accent=#6554c0 --var radius=8px

# Preserve native Pele CSS variables for web embeds (SVG only)
seaglass render diagram.mmd -o embed.svg --theme raw
```

## Themes

| Preset | Intended Target |
| --- | --- |
| `light` (default) | GitHub, general docs, Slack |
| `atlassian` | Confluence, Jira |
| `obsidian-light` | Obsidian light vault / Flexoki |
| `dark` | Dark slides, dark docs, GitHub dark |
| `obsidian-dark` | Obsidian dark vault |
| `raw` | Host-styled web embeds (SVG only) |

Override variables with `--css <file>` (applied on top of `--theme`) and repeatable `--var <name=value>` flags (`accent=#6554c0` normalizes to `--pele-accent`).

## CLI Reference

```text
seaglass render [input] [options]
seaglass --help | -h
seaglass --version | -v
```

| Flag | Default | Description |
| --- | --- | --- |
| `-o, --output <path>` | stdout (single) | Output path (`.svg`, `.png`, or stem with `--format both`), or `-` for stdout |
| `-f, --format <svg\|png\|both>` | inferred from `-o`, else `svg` | Output format |
| `-t, --theme <name>` | `light` | Theme preset |
| `--css <file>` | none | CSS file with `--pele-*` overrides |
| `--var <name=value>` | none | Override a single CSS variable (repeatable) |
| `--scale <n>` | `2` | PNG zoom multiplier |
| `--width <px>` | none | Target PNG width in pixels (overrides `--scale`) |
| `--padding <px>` | `16` | Outer diagram padding in px |
| `--font <family>` | `Inter` | Override sans-serif font family (enables host system font loading) |
| `--font-size <px>` | `16` | Base font size in px |
| `--transparent` | `false` | Omit solid background fill |
| `--from-markdown` | auto on `.md`/`.markdown` | Force Markdown fence extraction |
| `--out-dir <dir>` | `.` | Output directory in Markdown mode |
| `--prefix <name>` | file slug | Filename prefix in Markdown mode |
| `--block <n>` | all | Render only the Nth (1-indexed) Mermaid block |
| `--json` | `false` | Emit structured JSON metadata to stdout |
| `-q, --quiet` | `false` | Suppress non-error stdout summary lines |

## Exit Codes

- `0` — Success
- `1` — Mermaid parse or render error (`PeleError`), with file path and line/column adjusted to the original Markdown file when applicable
- `2` — Usage, configuration, or I/O error

## Programmatic Usage

```ts
import { renderDiagram, extractMermaidBlocks } from "@manojkarthick/seaglass";

const result = renderDiagram("flowchart LR\n  A --> B", {
  theme: "atlassian",
  format: "both",
  scale: 2,
});
```

## License

MIT — bundled fonts (`Inter`, `JetBrains Mono`) are licensed under the SIL Open Font License 1.1 (`assets/fonts/LICENSE.txt`).
