import type { GridOptions, NukiRingCardConfig } from "./types";

/** The card's size in a sections view when the configuration gives none. */
export const GRID_OPTIONS: GridOptions = { columns: 6, rows: 4, min_columns: 3, min_rows: 3 };

/**
 * True when a sections view gives the card no height of its own
 * (`rows: auto`), so the card takes the height of its content. Otherwise the
 * view gives it a number of rows and the card fills them.
 */
export function hasAutoRows(config: NukiRingCardConfig): boolean {
  // `layout_options` is the name before Home Assistant 2024.11.
  const rows = config.grid_options?.rows ?? config.layout_options?.grid_rows ?? GRID_OPTIONS.rows;
  return rows === "auto";
}
