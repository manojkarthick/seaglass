import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type JsonOutputEnvelope, runCli } from "../src/cli.js";

const BIN_PATH = path.resolve(import.meta.dirname, "../dist/bin.js");
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function execCli(args: string[], input?: string) {
  return spawnSync(process.execPath, [BIN_PATH, ...args], {
    input: input !== undefined ? Buffer.from(input, "utf8") : undefined,
  });
}

describe("CLI subprocess & contract tests", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "seaglass-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("handles --help, render --help, --version, and unknown commands", () => {
    const help = execCli(["--help"]);
    expect(help.status).toBe(0);
    expect(help.stdout.toString("utf8")).toContain("seaglass render");

    const renderHelp = execCli(["render", "--help"]);
    expect(renderHelp.status).toBe(0);
    expect(renderHelp.stdout.toString("utf8")).toContain("--from-markdown");

    const version = execCli(["--version"]);
    expect(version.status).toBe(0);
    expect(version.stdout.toString("utf8").trim()).toMatch(/^\d+\.\d+\.\d+/);

    const unknown = execCli(["bogus"]);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr.toString("utf8")).toContain('unknown command "bogus"');

    const unknownFlag = execCli(["render", "--does-not-exist"]);
    expect(unknownFlag.status).toBe(2);
  });

  it("renders stdin to SVG stdout and PNG stdout when piped", () => {
    const diagram = "flowchart LR\n  A[Start] --> B[End]\n";

    const svgRes = execCli(["render"], diagram);
    expect(svgRes.status).toBe(0);
    expect(svgRes.stdout.toString("utf8")).toContain("<svg ");
    expect(svgRes.stdout.toString("utf8")).not.toContain("var(");

    const pngRes = execCli(["render", "-", "-f", "png", "-o", "-"], diagram);
    expect(pngRes.status).toBe(0);
    expect(pngRes.stdout.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
  });

  it("refuses binary PNG to an interactive TTY with exit code 2", () => {
    const stderr: string[] = [];
    const code = runCli(["render", "-", "-f", "png", "-o", "-"], {
      stdinIsTTY: false,
      stdoutIsTTY: true,
      readStdin: () => "flowchart LR\n  A --> B\n",
      writeStdout: () => {},
      writeStderr: (s) => stderr.push(s),
    });
    expect(code).toBe(2);
    expect(stderr.join("")).toContain("interactive terminal");
  });

  it("renders single file to .png, .svg, and --format both with TSV, --quiet, and --json output", () => {
    const inputFile = path.join(tmpDir, "flow.mmd");
    fs.writeFileSync(inputFile, "flowchart LR\n  A --> B\n", "utf8");

    const pngOut = path.join(tmpDir, "flow.png");
    const tsvRes = execCli(["render", inputFile, "-o", pngOut, "--theme", "dark"]);
    expect(tsvRes.status).toBe(0);
    expect(fs.existsSync(pngOut)).toBe(true);
    expect(fs.readFileSync(pngOut).subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
    const tsvLine = tsvRes.stdout.toString("utf8").trim();
    expect(tsvLine).toMatch(
      new RegExp(`^${pngOut.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\tflowchart\\t\\d+x\\d+$`),
    );

    const quietOut = path.join(tmpDir, "quiet.svg");
    const quietRes = execCli(["render", inputFile, "-o", quietOut, "-q"]);
    expect(quietRes.status).toBe(0);
    expect(quietRes.stdout.toString("utf8")).toBe("");
    expect(fs.existsSync(quietOut)).toBe(true);

    const bothStem = path.join(tmpDir, "nested", "diagram.png");
    const jsonRes = execCli(["render", inputFile, "-o", bothStem, "--format", "both", "--json"]);
    expect(jsonRes.status).toBe(0);
    const parsed = JSON.parse(jsonRes.stdout.toString("utf8")) as JsonOutputEnvelope;
    expect(parsed.source).toBe(inputFile);
    expect(parsed.diagrams).toHaveLength(1);
    expect(parsed.diagrams[0]?.block).toBeUndefined();
    expect(parsed.diagrams[0]?.outputs.map((o) => o.format)).toEqual(["svg", "png"]);
    expect(fs.existsSync(path.join(tmpDir, "nested", "diagram.svg"))).toBe(true);
    expect(fs.existsSync(path.join(tmpDir, "nested", "diagram.png"))).toBe(true);
  });

  it("auto-detects Markdown files, extracts all blocks, supports --block and --from-markdown stdin", () => {
    const mdFile = path.join(tmpDir, "System Proposal.md");
    fs.writeFileSync(
      mdFile,
      [
        "# System Proposal",
        "",
        "```mermaid",
        "flowchart LR",
        "  A --> B",
        "```",
        "",
        "~~~mermaid",
        "pie title Split",
        '  "X" : 60',
        '  "Y" : 40',
        "~~~",
      ].join("\n"),
      "utf8",
    );

    const outDir = path.join(tmpDir, "out");
    const res = execCli(["render", mdFile, "--out-dir", outDir, "--format", "png", "--json"]);
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout.toString("utf8")) as JsonOutputEnvelope;
    expect(parsed.source).toBe(mdFile);
    expect(parsed.diagrams).toHaveLength(2);
    expect(parsed.diagrams[0]?.block).toBe(1);
    expect(parsed.diagrams[1]?.block).toBe(2);
    expect(fs.existsSync(path.join(outDir, "system-proposal-1.png"))).toBe(true);
    expect(fs.existsSync(path.join(outDir, "system-proposal-2.png"))).toBe(true);

    // --block 2 with custom --prefix
    const singleBlockDir = path.join(tmpDir, "single");
    const blockRes = execCli([
      "render",
      mdFile,
      "--out-dir",
      singleBlockDir,
      "--prefix",
      "fig",
      "--block",
      "2",
    ]);
    expect(blockRes.status).toBe(0);
    expect(fs.existsSync(path.join(singleBlockDir, "fig-2.svg"))).toBe(true);
    expect(fs.existsSync(path.join(singleBlockDir, "fig-1.svg"))).toBe(false);

    // --block out of bounds -> exit 2
    const oob = execCli(["render", mdFile, "--out-dir", singleBlockDir, "--block", "5"]);
    expect(oob.status).toBe(2);

    // --from-markdown on stdin defaults prefix to "diagram"
    const stdinDir = path.join(tmpDir, "stdin-md");
    const stdinRes = execCli(
      ["render", "--from-markdown", "--out-dir", stdinDir, "--format", "svg"],
      "# Stdin\n```mermaid\nflowchart TD\n  X --> Y\n```\n",
    );
    expect(stdinRes.status).toBe(0);
    expect(fs.existsSync(path.join(stdinDir, "diagram-1.svg"))).toBe(true);
  });

  it("supports --css file and repeatable --var flags", () => {
    const cssFile = path.join(tmpDir, "custom.css");
    fs.writeFileSync(cssFile, ":root { --pele-bg: #123456; --pele-fg: #eeeeee; }", "utf8");
    const outSvg = path.join(tmpDir, "styled.svg");

    const res = execCli(
      ["render", "-o", outSvg, "--css", cssFile, "--var", "bg=#654321", "--var", "radius=10px"],
      "flowchart LR\n  A --> B\n",
    );
    expect(res.status).toBe(0);
    const svg = fs.readFileSync(outSvg, "utf8");
    expect(svg).toContain('fill="#654321"');
    expect(svg).toContain('fill="#eeeeee"');
    expect(svg).toContain('rx="10"');
  });

  it("exits 2 for --theme raw with PNG and missing Mermaid blocks", () => {
    const rawPng = execCli(
      ["render", "--theme", "raw", "--format", "png", "-o", path.join(tmpDir, "x.png")],
      "flowchart LR\n  A --> B\n",
    );
    expect(rawPng.status).toBe(2);

    const noBlocksMd = path.join(tmpDir, "empty.md");
    fs.writeFileSync(noBlocksMd, "# No diagrams here\n", "utf8");
    const noBlocks = execCli(["render", noBlocksMd, "--out-dir", tmpDir]);
    expect(noBlocks.status).toBe(2);
  });

  it("reports exact adjusted Markdown line number on PeleError, exits 1, and writes no partial files", () => {
    const badMd = path.join(tmpDir, "broken.md");
    fs.writeFileSync(
      badMd,
      [
        "# Broken Note",
        "",
        "Line 3",
        "Line 4",
        "```mermaid", // line 5
        "flowchart LR", // line 6 (diagram line 1)
        "  A --> --> B", // line 7 (diagram line 2 -> syntax error!)
        "```",
      ].join("\n"),
      "utf8",
    );

    const outDir = path.join(tmpDir, "broken-out");
    const res = execCli(["render", badMd, "--out-dir", outDir]);
    expect(res.status).toBe(1);
    const errText = res.stderr.toString("utf8");
    expect(errText).toContain(`${badMd}:7:`);
    expect(errText).toContain("on line 7");
    expect(fs.existsSync(outDir)).toBe(false);
  });
});
