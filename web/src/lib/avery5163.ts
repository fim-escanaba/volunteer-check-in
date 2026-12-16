/**
 * Avery 5163 label sheet: US Letter, 2 columns x 5 rows of 4" x 2" labels.
 * Measured from Avery's own PDF template. All values in PDF points (1/72").
 */

const INCH = 72

export const PAGE_WIDTH = 8.5 * INCH
export const PAGE_HEIGHT = 11 * INCH

export const LABEL_WIDTH = 4 * INCH
export const LABEL_HEIGHT = 2 * INCH
/** Corner radius of the die cut. */
export const LABEL_RADIUS = 0.2 * INCH

export const COLUMNS = 2
export const ROWS = 5
export const LABELS_PER_SHEET = COLUMNS * ROWS

const LEFT_MARGIN = 0.15625 * INCH
const TOP_MARGIN = 0.5 * INCH
/** Left edge of one column to the left edge of the next (4" label + 0.1875" gap). */
const COLUMN_PITCH = 4.1875 * INCH
/** Rows touch: no gap between them. */
const ROW_PITCH = LABEL_HEIGHT

/** Where to move everything on the page, in inches, to correct for a printer. */
export interface Nudge {
  /** Positive moves right. */
  right: number
  /** Positive moves down. */
  down: number
}

export interface LabelRect {
  /** Left edge, from the page's left. */
  x: number
  /** Bottom edge, from the page's bottom (PDF coordinates). */
  y: number
  width: number
  height: number
}

/**
 * Position of a label on the sheet. Labels are numbered 0-9 across then down:
 * 0 and 1 on the top row, 8 and 9 on the bottom.
 */
export function labelRect(index: number, nudge: Nudge = { right: 0, down: 0 }): LabelRect {
  const column = index % COLUMNS
  const row = Math.floor(index / COLUMNS)
  const top = TOP_MARGIN + row * ROW_PITCH + nudge.down * INCH
  return {
    x: LEFT_MARGIN + column * COLUMN_PITCH + nudge.right * INCH,
    y: PAGE_HEIGHT - top - LABEL_HEIGHT,
    width: LABEL_WIDTH,
    height: LABEL_HEIGHT,
  }
}
