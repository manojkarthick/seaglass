import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: { index: "src/index.ts" },
    format: ["esm"],
    platform: "node",
    target: "node20",
    dts: true,
    clean: true,
    fixedExtension: false,
    shims: false,
  },
  {
    entry: { bin: "src/bin.ts" },
    format: ["esm"],
    platform: "node",
    target: "node20",
    dts: false,
    clean: false,
    fixedExtension: false,
    shims: false,
  },
]);
