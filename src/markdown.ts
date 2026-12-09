export interface MermaidBlock {
  /** 1-based block index in document order. */
  index: number;
  /** Raw Mermaid source inside the fenced block. */
  content: string;
  /** 1-based line number of the opening fence line. */
  fenceStartLine: number;
  /** 1-based line number of the first line inside the fence. */
  contentStartLine: number;
  /** 1-based line number of the closing fence (or last line if unclosed). */
  endLine: number;
}

/**
 * Extract fenced `mermaid` blocks (```mermaid or ~~~mermaid) from Markdown text,
 * accurately tracking 1-based line numbers and ignoring nested fences inside
 * non-mermaid fenced blocks.
 */
export function extractMermaidBlocks(markdown: string): MermaidBlock[] {
  const blocks: MermaidBlock[] = [];
  const lines = markdown.split(/\r?\n/);

  let inFence = false;
  let isMermaidFence = false;
  let fenceChar = "";
  let fenceLen = 0;
  let fenceStartLine = 0;
  let current: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const lineNum = i + 1;

    if (!inFence) {
      const openMatch = line.match(/^[ \t]*(`{3,}|~{3,})(.*)$/);
      if (openMatch?.[1]) {
        const marker = openMatch[1];
        const info = (openMatch[2] ?? "").trim();
        const ch = marker.charAt(0);

        // CommonMark: backtick fence info strings cannot contain backticks
        if (ch === "`" && info.includes("`")) {
          continue;
        }

        inFence = true;
        fenceChar = ch;
        fenceLen = marker.length;
        fenceStartLine = lineNum;

        const firstToken = info.split(/\s+/)[0]?.toLowerCase() ?? "";
        isMermaidFence = firstToken === "mermaid";
        current = [];
      }
    } else {
      const closeRe = new RegExp(`^[ \\t]*${fenceChar}{${fenceLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        if (isMermaidFence) {
          blocks.push({
            index: blocks.length + 1,
            content: current.join("\n"),
            fenceStartLine,
            contentStartLine: fenceStartLine + 1,
            endLine: lineNum,
          });
        }
        inFence = false;
        isMermaidFence = false;
        current = [];
      } else if (isMermaidFence) {
        current.push(line);
      }
    }
  }

  // Handle unclosed mermaid fence reaching EOF (per CommonMark §4.5)
  if (inFence && isMermaidFence) {
    blocks.push({
      index: blocks.length + 1,
      content: current.join("\n"),
      fenceStartLine,
      contentStartLine: fenceStartLine + 1,
      endLine: lines.length,
    });
  }

  return blocks;
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "diagram"
  );
}
