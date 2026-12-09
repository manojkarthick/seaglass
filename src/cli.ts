import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { PeleError } from "pele";
import { extractMermaidBlocks, type MermaidBlock, slugify } from "./markdown.js";
import { type OutputFormat, type RenderedDiagram, renderDiagram, UsageError } from "./render.js";
import { parseCssVars } from "./svg-theme.js";
import { isThemeName, normalizeVarName, THEME_NAMES, type ThemeName } from "./themes.js";

export interface OutputFileMetadata {
  format: "svg" | "png";
  path: string;
  width: number;
  height: number;
}

export interface DiagramMetadata {
  block?: number;
  type: string;
  svgWidth: number;
  svgHeight: number;
  outputs: OutputFileMetadata[];
}

export interface JsonOutputEnvelope {
  source: string;
  diagrams: DiagramMetadata[];
}

export interface CliIo {
  stdinIsTTY?: boolean;
  stdoutIsTTY?: boolean;
  readStdin?: () => string;
  writeStdout?: (chunk: string | Buffer) => void;
  writeStderr?: (chunk: string) => void;
}

let cachedVersion: string | null = null;

function getPackageVersion(): string {
  if (cachedVersion !== null) return cachedVersion;
  try {
    const pkgPath = new URL("../package.json", import.meta.url);
    const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { version?: string };
    cachedVersion = parsed.version ?? "0.0.0";
  } catch {
    cachedVersion = "0.0.0";
  }
  return cachedVersion;
}

function getMainHelp(): string {
  return `seaglass — Browserless Mermaid-to-SVG and high-DPI PNG CLI

Usage:
  seaglass render [input] [options]
  seaglass --help | -h
  seaglass --version | -v

Commands:
  render    Render a Mermaid diagram or extract Mermaid blocks from Markdown

Run "seaglass render --help" for render options.
`;
}

function getRenderHelp(): string {
  return `Usage:
  seaglass render [input] [options]

Input:
  diagram.mmd        Render a single Mermaid diagram
  note.md            Auto-detect Markdown and extract fenced \`\`\`mermaid / ~~~mermaid blocks
  - or omitted       Read Mermaid (or Markdown with --from-markdown) from stdin

Options:
  -o, --output <path>            Output file path (.svg, .png, or stem with --format both), or - for stdout
  -f, --format <svg|png|both>    Output format (default: inferred from -o, else svg)
  -t, --theme <name>             Theme preset: light, dark, atlassian, obsidian-light, obsidian-dark, raw (default: light)
      --css <file>               CSS file with --pele-* custom property overrides
      --var <name=value>         Override a CSS variable (repeatable; accent=#6554c0 -> --pele-accent)
      --scale <n>                PNG zoom multiplier (default: 2)
      --width <px>               Target PNG width in pixels (overrides --scale)
      --padding <px>             Outer padding in px passed to Pele (default: 16)
      --font <family>            Override sans-serif font family (enables system font loading)
      --font-size <px>           Base font size in px passed to Pele (default: 16)
      --transparent              Omit solid background rect in SVG and background fill in PNG
      --from-markdown            Force Markdown fenced block extraction
      --out-dir <dir>            Output directory in Markdown mode (default: .)
      --prefix <name>            Filename prefix in Markdown mode (default: slugified filename or "diagram")
      --block <n>                Render only the Nth (1-indexed) Mermaid block in Markdown mode
      --json                     Emit structured JSON metadata to stdout
  -q, --quiet                    Suppress non-error stdout summary lines
  -h, --help                     Show help for render
`;
}

function parsePositiveNumber(raw: string, flag: string): number {
  const trimmed = raw.trim();
  if (!trimmed) throw new UsageError(`${flag} must be a positive finite number`);
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) {
    throw new UsageError(`${flag} must be a positive finite number, got "${raw}"`);
  }
  return n;
}

function parsePositiveInt(raw: string, flag: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new UsageError(`${flag} must be a positive integer, got "${raw}"`);
  }
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new UsageError(`${flag} must be a positive integer, got "${raw}"`);
  }
  return n;
}

function parseNonNegativeInt(raw: string, flag: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new UsageError(`${flag} must be a non-negative integer, got "${raw}"`);
  }
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new UsageError(`${flag} must be a non-negative integer, got "${raw}"`);
  }
  return n;
}

function ensureParentDir(filePath: string): void {
  const dir = path.dirname(filePath);
  if (dir && dir !== ".") {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function formatPeleError(err: PeleError, sourceLabel: string, contentStartLine?: number): string {
  const hasLine = typeof err.line === "number" && err.line > 0;
  const col = typeof err.column === "number" && err.column > 0 ? err.column : 1;

  if (contentStartLine !== undefined) {
    const adjustedLine = hasLine ? contentStartLine + err.line - 1 : contentStartLine;
    const adjustedMessage = hasLine
      ? err.message.replace(new RegExp(`\\bon line ${err.line}\\b`), `on line ${adjustedLine}`)
      : err.message;
    return `${sourceLabel}:${adjustedLine}:${col}: ${adjustedMessage}`;
  }

  if (hasLine) {
    return `${sourceLabel}:${err.line}:${col}: ${err.message}`;
  }
  return `${sourceLabel}: ${err.message}`;
}

function inferFormat(rawFormat: string | undefined, outputPath: string | undefined): OutputFormat {
  if (rawFormat !== undefined) {
    const normalized = rawFormat.trim().toLowerCase();
    if (normalized === "svg" || normalized === "png" || normalized === "both") {
      return normalized;
    }
    throw new UsageError(`Invalid --format "${rawFormat}". Expected svg, png, or both.`);
  }

  if (outputPath && outputPath !== "-") {
    const ext = path.extname(outputPath).toLowerCase();
    if (ext === ".png") return "png";
    if (ext === ".svg") return "svg";
  }

  return "svg";
}

function requirePng(rendered: RenderedDiagram): NonNullable<RenderedDiagram["png"]> {
  if (!rendered.png) {
    throw new Error("Internal error: PNG rasterization result missing");
  }
  return rendered.png;
}

function writeDiagramFiles(
  rendered: RenderedDiagram,
  format: OutputFormat,
  target: { mode: "exact"; outputPath: string } | { mode: "stem"; stem: string },
): OutputFileMetadata[] {
  const outputs: OutputFileMetadata[] = [];

  if (target.mode === "exact" && format !== "both") {
    ensureParentDir(target.outputPath);
    if (format === "svg") {
      fs.writeFileSync(target.outputPath, rendered.svg, "utf8");
      outputs.push({
        format: "svg",
        path: target.outputPath,
        width: rendered.svgWidth,
        height: rendered.svgHeight,
      });
    } else {
      const png = requirePng(rendered);
      fs.writeFileSync(target.outputPath, png.buffer);
      outputs.push({
        format: "png",
        path: target.outputPath,
        width: png.width,
        height: png.height,
      });
    }
    return outputs;
  }

  let stem: string;
  if (target.mode === "stem") {
    stem = target.stem;
  } else {
    const ext = path.extname(target.outputPath).toLowerCase();
    stem =
      ext === ".svg" || ext === ".png"
        ? target.outputPath.slice(0, -ext.length)
        : target.outputPath;
  }

  if (format === "svg" || format === "both") {
    const svgPath = `${stem}.svg`;
    ensureParentDir(svgPath);
    fs.writeFileSync(svgPath, rendered.svg, "utf8");
    outputs.push({
      format: "svg",
      path: svgPath,
      width: rendered.svgWidth,
      height: rendered.svgHeight,
    });
  }

  if (format === "png" || format === "both") {
    const png = requirePng(rendered);
    const pngPath = `${stem}.png`;
    ensureParentDir(pngPath);
    fs.writeFileSync(pngPath, png.buffer);
    outputs.push({
      format: "png",
      path: pngPath,
      width: png.width,
      height: png.height,
    });
  }

  return outputs;
}

function emitSummary(
  source: string,
  diagrams: DiagramMetadata[],
  options: { json: boolean; quiet: boolean },
  writeStdout: (chunk: string | Buffer) => void,
): void {
  if (options.json) {
    const envelope: JsonOutputEnvelope = { source, diagrams };
    writeStdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return;
  }

  if (options.quiet) return;

  for (const diagram of diagrams) {
    for (const out of diagram.outputs) {
      writeStdout(`${out.path}\t${diagram.type}\t${out.width}x${out.height}\n`);
    }
  }
}

function runRenderCommand(args: string[], io: Required<CliIo>): number {
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args,
      options: {
        output: { type: "string", short: "o" },
        format: { type: "string", short: "f" },
        theme: { type: "string", short: "t" },
        css: { type: "string" },
        var: { type: "string", multiple: true },
        scale: { type: "string" },
        width: { type: "string" },
        padding: { type: "string" },
        font: { type: "string" },
        "font-size": { type: "string" },
        transparent: { type: "boolean" },
        "from-markdown": { type: "boolean" },
        "out-dir": { type: "string" },
        prefix: { type: "string" },
        block: { type: "string" },
        json: { type: "boolean" },
        quiet: { type: "boolean", short: "q" },
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    io.writeStderr(`seaglass: ${msg}\n`);
    return 2;
  }

  const values = parsed.values;
  if (values.help) {
    io.writeStdout(getRenderHelp());
    return 0;
  }

  if (parsed.positionals.length > 1) {
    io.writeStderr(
      `seaglass: unexpected extra positional argument "${parsed.positionals[1]}". Pass one input file or "-" for stdin.\n`,
    );
    return 2;
  }

  const rawInput = parsed.positionals[0];
  const outputPath = typeof values.output === "string" ? values.output : undefined;
  const rawFormat = typeof values.format === "string" ? values.format : undefined;
  const rawTheme = typeof values.theme === "string" ? values.theme.trim().toLowerCase() : "light";
  const cssPath = typeof values.css === "string" ? values.css : undefined;
  const rawVars = Array.isArray(values.var)
    ? values.var.filter((v): v is string => typeof v === "string")
    : [];
  const rawScale = typeof values.scale === "string" ? values.scale : undefined;
  const rawWidth = typeof values.width === "string" ? values.width : undefined;
  const rawPadding = typeof values.padding === "string" ? values.padding : undefined;
  const font = typeof values.font === "string" ? values.font : undefined;
  const rawFontSize = typeof values["font-size"] === "string" ? values["font-size"] : undefined;
  const transparent = Boolean(values.transparent);
  const fromMarkdownFlag = Boolean(values["from-markdown"]);
  const outDir = typeof values["out-dir"] === "string" ? values["out-dir"] : ".";
  const prefixFlag = typeof values.prefix === "string" ? values.prefix : undefined;
  const rawBlock = typeof values.block === "string" ? values.block : undefined;
  const json = Boolean(values.json);
  const quiet = Boolean(values.quiet);

  // Validate theme & options before reading files
  if (!isThemeName(rawTheme)) {
    io.writeStderr(
      `seaglass: unknown theme "${rawTheme}". Available themes: ${THEME_NAMES.join(", ")}.\n`,
    );
    return 2;
  }
  const theme: ThemeName = rawTheme;

  const format = inferFormat(rawFormat, outputPath);
  if (theme === "raw" && (format === "png" || format === "both")) {
    io.writeStderr(
      `seaglass: --theme raw keeps CSS variables unresolved and only supports --format svg. Choose a concrete theme (e.g. light, atlassian, dark) for PNG output.\n`,
    );
    return 2;
  }

  const scale = rawScale !== undefined ? parsePositiveNumber(rawScale, "--scale") : 2;
  const width = rawWidth !== undefined ? parsePositiveInt(rawWidth, "--width") : undefined;
  const padding = rawPadding !== undefined ? parseNonNegativeInt(rawPadding, "--padding") : 16;
  const fontSize = rawFontSize !== undefined ? parsePositiveNumber(rawFontSize, "--font-size") : 16;
  const blockNum = rawBlock !== undefined ? parsePositiveInt(rawBlock, "--block") : undefined;

  const cliVars: Record<string, string> = {};
  for (const entry of rawVars) {
    const eq = entry.indexOf("=");
    if (eq < 1) {
      throw new UsageError(`Invalid --var "${entry}"; expected name=value`);
    }
    const k = normalizeVarName(entry.slice(0, eq));
    const v = entry.slice(eq + 1).trim();
    if (!v) {
      throw new UsageError(`Invalid --var "${entry}"; value cannot be empty`);
    }
    cliVars[k] = v;
  }

  let cssVars: Record<string, string> | undefined;
  if (cssPath !== undefined) {
    try {
      const cssText = fs.readFileSync(cssPath, "utf8");
      cssVars = parseCssVars(cssText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new UsageError(`Failed to read --css file "${cssPath}": ${msg}`);
    }
  }

  // Read input (file or stdin)
  let sourceLabel: string;
  let inputContent: string;
  const readingStdin = !rawInput || rawInput === "-";

  if (readingStdin) {
    if (!rawInput && io.stdinIsTTY) {
      throw new UsageError(
        `No input file provided and stdin is an interactive terminal. Pass an input file or pipe Mermaid source to stdin.`,
      );
    }
    sourceLabel = "-";
    try {
      inputContent = io.readStdin();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new UsageError(`Failed to read stdin: ${msg}`);
    }
  } else {
    sourceLabel = rawInput;
    try {
      inputContent = fs.readFileSync(rawInput, "utf8");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new UsageError(`Failed to read "${rawInput}": ${msg}`);
    }
  }

  const inputExt = !readingStdin ? path.extname(rawInput).toLowerCase() : "";
  const isMarkdown = fromMarkdownFlag || inputExt === ".md" || inputExt === ".markdown";

  const renderOpts = {
    theme,
    cssVars,
    vars: cliVars,
    format,
    scale,
    width,
    padding,
    font,
    fontSize,
    transparent,
  };

  if (isMarkdown) {
    const blocks = extractMermaidBlocks(inputContent);
    if (blocks.length === 0) {
      throw new UsageError(`No mermaid code blocks found in ${sourceLabel}`);
    }

    let selectedBlocks: MermaidBlock[];
    if (blockNum !== undefined) {
      const targetBlock = blocks[blockNum - 1];
      if (!targetBlock) {
        throw new UsageError(
          `Requested --block ${blockNum}, but ${sourceLabel} only has ${blocks.length} mermaid block(s)`,
        );
      }
      selectedBlocks = [targetBlock];
    } else {
      selectedBlocks = blocks;
    }

    if (outputPath !== undefined && blockNum === undefined) {
      throw new UsageError(
        `Cannot use -o/--output with multiple Markdown blocks; use --out-dir/--prefix or select one block with --block <n>`,
      );
    }

    // Validate stdout constraints if -o - is used with --block <n>
    const writingSingleBlockToStdout = outputPath === "-";
    if (writingSingleBlockToStdout) {
      if (format === "both") {
        throw new UsageError(`Cannot write --format both to stdout; specify an output path`);
      }
      if (json) {
        throw new UsageError(`Cannot combine --json with stdout diagram output`);
      }
      if (format === "png" && io.stdoutIsTTY) {
        throw new UsageError(
          `Refusing to write binary PNG to an interactive terminal. Pipe stdout or pass -o <file>.`,
        );
      }
    }

    // Render all selected blocks in memory first so no partial files are written on failure
    const renderedBlocks: Array<{ block: MermaidBlock; rendered: RenderedDiagram }> = [];
    for (const block of selectedBlocks) {
      try {
        const rendered = renderDiagram(block.content, renderOpts);
        renderedBlocks.push({ block, rendered });
      } catch (err) {
        if (err instanceof PeleError) {
          io.writeStderr(`${formatPeleError(err, sourceLabel, block.contentStartLine)}\n`);
          return 1;
        }
        throw err;
      }
    }

    if (writingSingleBlockToStdout) {
      const firstRendered = renderedBlocks[0];
      if (!firstRendered) {
        throw new Error("Internal error: no rendered block available");
      }
      if (format === "png") {
        io.writeStdout(requirePng(firstRendered.rendered).buffer);
      } else {
        io.writeStdout(firstRendered.rendered.svg);
      }
      return 0;
    }

    const diagrams: DiagramMetadata[] = [];
    if (outputPath !== undefined && blockNum !== undefined) {
      const firstRendered = renderedBlocks[0];
      if (!firstRendered) {
        throw new Error("Internal error: no rendered block available");
      }
      const { block, rendered } = firstRendered;
      try {
        const outputs = writeDiagramFiles(rendered, format, { mode: "exact", outputPath });
        diagrams.push({
          block: block.index,
          type: rendered.type,
          svgWidth: rendered.svgWidth,
          svgHeight: rendered.svgHeight,
          outputs,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new UsageError(`Failed to write output: ${msg}`);
      }
    } else {
      const prefix =
        prefixFlag ||
        (!readingStdin ? slugify(path.basename(rawInput, path.extname(rawInput))) : "diagram");

      try {
        fs.mkdirSync(outDir, { recursive: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new UsageError(`Failed to create output directory "${outDir}": ${msg}`);
      }

      for (const { block, rendered } of renderedBlocks) {
        const stem = path.join(outDir, `${prefix}-${block.index}`);
        try {
          const outputs = writeDiagramFiles(rendered, format, { mode: "stem", stem });
          diagrams.push({
            block: block.index,
            type: rendered.type,
            svgWidth: rendered.svgWidth,
            svgHeight: rendered.svgHeight,
            outputs,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          throw new UsageError(`Failed to write output: ${msg}`);
        }
      }
    }

    emitSummary(sourceLabel, diagrams, { json, quiet }, io.writeStdout);
    return 0;
  }

  // Single diagram mode
  if (blockNum !== undefined) {
    throw new UsageError(
      `--block can only be used in Markdown mode (--from-markdown or .md input)`,
    );
  }

  if (!inputContent.trim()) {
    throw new UsageError(`Empty Mermaid input from ${sourceLabel}`);
  }

  const toStdout = outputPath === undefined || outputPath === "-";
  if (toStdout) {
    if (format === "both") {
      throw new UsageError(`Cannot write --format both to stdout; specify -o/--output <stem>`);
    }
    if (json) {
      throw new UsageError(`Cannot combine --json with stdout diagram output; specify -o/--output`);
    }
    if (format === "png" && io.stdoutIsTTY) {
      throw new UsageError(
        `Refusing to write binary PNG to an interactive terminal. Pipe stdout or pass -o <file>.`,
      );
    }
  }

  let rendered: RenderedDiagram;
  try {
    rendered = renderDiagram(inputContent, renderOpts);
  } catch (err) {
    if (err instanceof PeleError) {
      io.writeStderr(`${formatPeleError(err, sourceLabel)}\n`);
      return 1;
    }
    throw err;
  }

  if (toStdout) {
    if (format === "png") {
      io.writeStdout(requirePng(rendered).buffer);
    } else {
      io.writeStdout(rendered.svg);
    }
    return 0;
  }

  let outputs: OutputFileMetadata[];
  try {
    outputs = writeDiagramFiles(rendered, format, { mode: "exact", outputPath });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new UsageError(`Failed to write output: ${msg}`);
  }

  const diagrams: DiagramMetadata[] = [
    {
      type: rendered.type,
      svgWidth: rendered.svgWidth,
      svgHeight: rendered.svgHeight,
      outputs,
    },
  ];
  emitSummary(sourceLabel, diagrams, { json, quiet }, io.writeStdout);
  return 0;
}

export function runCli(argv: string[], customIo: CliIo = {}): number {
  const io: Required<CliIo> = {
    stdinIsTTY: customIo.stdinIsTTY ?? Boolean(process.stdin.isTTY),
    stdoutIsTTY: customIo.stdoutIsTTY ?? Boolean(process.stdout.isTTY),
    readStdin: customIo.readStdin ?? (() => fs.readFileSync(0, "utf8")),
    writeStdout: customIo.writeStdout ?? ((chunk) => process.stdout.write(chunk)),
    writeStderr: customIo.writeStderr ?? ((chunk) => process.stderr.write(chunk)),
  };

  const first = argv[0];
  if (first === undefined) {
    io.writeStderr(getMainHelp());
    return 2;
  }
  if (first === "-h" || first === "--help") {
    io.writeStdout(getMainHelp());
    return 0;
  }

  if (first === "-v" || first === "--version") {
    io.writeStdout(`${getPackageVersion()}\n`);
    return 0;
  }

  if (first === "render") {
    try {
      return runRenderCommand(argv.slice(1), io);
    } catch (err) {
      if (err instanceof UsageError) {
        io.writeStderr(`seaglass: ${err.message}\n`);
        return 2;
      }
      if (err instanceof PeleError) {
        io.writeStderr(`seaglass: ${err.message}\n`);
        return 1;
      }
      const msg = err instanceof Error ? err.message : String(err);
      io.writeStderr(`seaglass: ${msg}\n`);
      return 2;
    }
  }

  io.writeStderr(`seaglass: unknown command "${first}". Run "seaglass --help" for usage.\n`);
  return 2;
}
