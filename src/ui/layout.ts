/** The largest whole-pixel cell size that fits a rows×cols board in the given space. */
export function fitCellSize(
  availWidth: number,
  availHeight: number,
  rows: number,
  cols: number,
  maxCell: number,
): number {
  const cell = Math.floor(Math.min(availWidth / cols, availHeight / rows, maxCell));
  return Math.max(cell, 1);
}
