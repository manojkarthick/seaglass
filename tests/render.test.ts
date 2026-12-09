import { describe, expect, it } from "vitest";
import { renderDiagram, UsageError } from "../src/render.js";
import { PRESET_THEME_NAMES } from "../src/themes.js";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const DIAGRAMS = {
  flowchart: `flowchart LR
  subgraph Outer [Platform]
    subgraph Inner [Ingestion]
      A[Kafka] -->|events| B[Snowflake]
    end
    B --> C[(Warehouse)]
  end`,
  sequence: `sequenceDiagram
  participant U as User
  participant API as Service
  U->>API: POST /render
  API-->>U: 200 OK`,
  pie: `pie title Storage Breakdown
  "Parquet" : 65
  "JSON" : 25
  "CSV" : 10`,
  er: `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE_ITEM : contains`,
  state: `stateDiagram-v2
  [*] --> Idle
  Idle --> Running : start
  Running --> Done : complete
  Done --> [*]`,
} as const;

describe("renderDiagram integration", () => {
  for (const [name, source] of Object.entries(DIAGRAMS)) {
    it(`renders ${name} diagram to standalone SVG and high-DPI PNG`, () => {
      const result = renderDiagram(source, { format: "both", theme: "atlassian", scale: 2 });

      expect(result.svg.startsWith("<svg ")).toBe(true);
      expect(result.svg).not.toContain("var(");
      expect(result.svg).not.toContain("color-mix(");
      expect(result.svg).toContain('font-family="Inter, sans-serif"');
      expect(result.svg).toContain('<rect width="100%" height="100%" fill="#ffffff"/>');

      expect(result.png).toBeDefined();
      expect(result.png?.buffer.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
      expect(result.png?.width).toBe(Math.round(result.svgWidth * 2));
      expect(result.png?.height).toBe(Math.round(result.svgHeight * 2));
    });
  }

  it("resolves all built-in concrete themes with zero remaining var() or color-mix()", () => {
    for (const theme of PRESET_THEME_NAMES) {
      const result = renderDiagram(DIAGRAMS.flowchart, { theme, format: "svg" });
      expect(result.svg).not.toContain("var(");
      expect(result.svg).not.toContain("color-mix(");
    }
  });

  it("preserves native CSS variables in --theme raw and rejects PNG format", () => {
    const rawResult = renderDiagram(DIAGRAMS.flowchart, { theme: "raw", format: "svg" });
    expect(rawResult.svg).toContain("var(--");

    expect(() => renderDiagram(DIAGRAMS.flowchart, { theme: "raw", format: "png" })).toThrow(
      UsageError,
    );
    expect(() => renderDiagram(DIAGRAMS.flowchart, { theme: "raw", format: "both" })).toThrow(
      UsageError,
    );
  });

  it("respects --scale 1, --scale 2, and --width pixel dimensions", () => {
    const scale1 = renderDiagram(DIAGRAMS.flowchart, { format: "png", scale: 1 });
    const scale2 = renderDiagram(DIAGRAMS.flowchart, { format: "png", scale: 2 });
    const width800 = renderDiagram(DIAGRAMS.flowchart, { format: "png", width: 800 });

    expect(scale1.png?.width).toBe(scale1.svgWidth);
    expect(scale1.png?.height).toBe(scale1.svgHeight);
    expect(scale2.png?.width).toBe(scale2.svgWidth * 2);
    expect(scale2.png?.height).toBe(scale2.svgHeight * 2);
    expect(width800.png?.width).toBe(800);
  });

  it("omits background rect when transparent is enabled", () => {
    const res = renderDiagram(DIAGRAMS.sequence, { format: "both", transparent: true });
    expect(res.svg).not.toContain('<rect width="100%" height="100%"');
    expect(res.png?.buffer.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
  });

  it("applies cssVars, vars, and font overrides in precedence order", () => {
    const res = renderDiagram(DIAGRAMS.flowchart, {
      theme: "light",
      cssVars: { "--pele-bg": "#fefefe", "--pele-accent": "#aa0000" },
      vars: { accent: "#00aa00" },
      font: "Arial, sans-serif",
      format: "svg",
    });

    expect(res.svg).toContain('<rect width="100%" height="100%" fill="#fefefe"/>');
    expect(res.svg).toContain('font-family="Arial, sans-serif"');
  });
});
