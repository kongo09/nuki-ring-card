import { describe, expect, it } from "vitest";
import { GRID_OPTIONS, hasAutoRows } from "../src/grid";
import type { NukiRingCardConfig } from "../src/types";

const base = { type: "custom:nuki-ring-card", entity: "lock.wohnung" };

describe("hasAutoRows", () => {
  it("is false without a size: the default is a number of rows", () => {
    expect(GRID_OPTIONS.rows).toBe(4);
    expect(hasAutoRows(base)).toBe(false);
    expect(hasAutoRows({ ...base, grid_options: { columns: 6 } })).toBe(false);
  });

  it("follows grid_options.rows", () => {
    expect(hasAutoRows({ ...base, grid_options: { rows: "auto" } })).toBe(true);
    expect(hasAutoRows({ ...base, grid_options: { rows: 4 } })).toBe(false);
  });

  it("reads layout_options from before Home Assistant 2024.11", () => {
    expect(hasAutoRows({ ...base, layout_options: { grid_rows: "auto" } })).toBe(true);
    expect(hasAutoRows({ ...base, layout_options: { grid_rows: 2 } })).toBe(false);
  });

  it("prefers grid_options over layout_options", () => {
    const config: NukiRingCardConfig = {
      ...base,
      grid_options: { rows: 3 },
      layout_options: { grid_rows: "auto" },
    };
    expect(hasAutoRows(config)).toBe(false);
  });
});
