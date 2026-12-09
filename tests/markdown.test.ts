import { describe, expect, it } from "vitest";
import { extractMermaidBlocks, slugify } from "../src/markdown.js";

describe("extractMermaidBlocks", () => {
  it("extracts backtick and tilde fences with accurate 1-based line numbers", () => {
    const md = [
      "# Proposal",
      "",
      "```mermaid",
      "flowchart LR",
      "  A --> B",
      "```",
      "",
      "Some text.",
      "",
      '~~~MERMAID title="Second"',
      "sequenceDiagram",
      "  Alice->>Bob: Hi",
      "~~~",
    ].join("\n");

    const blocks = extractMermaidBlocks(md);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({
      index: 1,
      content: "flowchart LR\n  A --> B",
      fenceStartLine: 3,
      contentStartLine: 4,
      endLine: 6,
    });
    expect(blocks[1]).toEqual({
      index: 2,
      content: "sequenceDiagram\n  Alice->>Bob: Hi",
      fenceStartLine: 10,
      contentStartLine: 11,
      endLine: 13,
    });
  });

  it("ignores nested mermaid fences inside non-mermaid fenced blocks", () => {
    const md = [
      "````markdown",
      "```mermaid",
      "flowchart LR",
      "  Fake --> Block",
      "```",
      "````",
      "",
      "~~~~md",
      "~~~mermaid",
      "flowchart TD",
      "  Also --> Fake",
      "~~~",
      "~~~~",
      "",
      "```mermaid",
      "flowchart LR",
      "  Real --> Block",
      "```",
    ].join("\n");

    const blocks = extractMermaidBlocks(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.content).toBe("flowchart LR\n  Real --> Block");
    expect(blocks[0]?.contentStartLine).toBe(16);
  });

  it("supports 4+ backtick mermaid fences containing triple backticks", () => {
    const md = ["````mermaid", "flowchart LR", '  A["```code```"] --> B', "````"].join("\n");

    const blocks = extractMermaidBlocks(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.content).toBe('flowchart LR\n  A["```code```"] --> B');
  });

  it("ignores inline triple backticks on a single line", () => {
    const md = "Use ```mermaid``` inline in prose.\n\n```mermaid\nflowchart LR\n  A --> B\n```";
    const blocks = extractMermaidBlocks(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.contentStartLine).toBe(4);
  });

  it("handles CRLF line endings and unclosed fences at EOF", () => {
    const md = "Intro\r\n```mermaid\r\nflowchart LR\r\n  A --> B";
    const blocks = extractMermaidBlocks(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      index: 1,
      content: "flowchart LR\n  A --> B",
      fenceStartLine: 2,
      contentStartLine: 3,
      endLine: 4,
    });
  });
});

describe("slugify", () => {
  it("normalizes filenames into safe lowercase slugs", () => {
    expect(slugify("My Architecture Note (v2)")).toBe("my-architecture-note-v2");
    expect(slugify("___")).toBe("diagram");
  });
});
