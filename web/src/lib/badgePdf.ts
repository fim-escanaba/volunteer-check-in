import type { PDFFont, PDFImage, PDFPage } from 'pdf-lib'
import builtInLogoUrl from '@/assets/mtu-logo.png'
import { badgeTitle } from '@/lib/badgeRoles'
import {
  LABEL_RADIUS,
  LABELS_PER_SHEET,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  labelRect,
  type LabelRect,
  type Nudge,
} from '@/lib/avery5163'

/** What goes on one badge. */
export interface Badge {
  firstName: string
  lastName: string
  pronouns: string | null
  role: string | null
}

export interface SheetOptions {
  /** Label to start on, 0-9, to use up a partly used first sheet. */
  startAt: number
  nudge: Nudge
}

/**
 * The line above the sponsor's logo, with the year the badges are printed in;
 * the second part is in italics.
 */
function eventLine(now = new Date()): string {
  return `${now.getFullYear()} FIM Escanaba District Event `
}
const SPONSOR_LINE = 'Presented By'

// pdf-lib is large, so it's only loaded when a PDF is made.
async function loadPdfLib() {
  return import('pdf-lib')
}

type PdfLib = Awaited<ReturnType<typeof loadPdfLib>>

interface Fonts {
  regular: PDFFont
  bold: PDFFont
  italic: PDFFont
}

async function newDocument(lib: PdfLib, title: string) {
  const doc = await lib.PDFDocument.create()
  doc.setTitle(title)
  doc.setCreator('MIESC Volunteer Check-In')
  // Asks the PDF viewer to print at actual size rather than fit to page.
  doc.catalog.getOrCreateViewerPreferences().setPrintScaling(lib.PrintScaling.None)
  // Helvetica: the PDF built-in with the same letter widths as Arial, which the
  // badge layout was designed in.
  const fonts: Fonts = {
    regular: await doc.embedFont(lib.StandardFonts.Helvetica),
    bold: await doc.embedFont(lib.StandardFonts.HelveticaBold),
    italic: await doc.embedFont(lib.StandardFonts.HelveticaOblique),
  }
  return { doc, fonts }
}

/** Letters that don't break down into a plain letter and an accent. */
const PLAIN_LETTERS: Record<string, string> = {
  Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', Ħ: 'H', ħ: 'h', ı: 'i', Ŧ: 'T', ŧ: 't', Ŀ: 'L', ŀ: 'l',
}

/**
 * The built-in PDF fonts only cover Western European characters. Accents are
 * dropped from anything else (Ś becomes S), and what's left becomes "?".
 */
function printable(font: PDFFont, text: string): string {
  const supported = new Set(font.getCharacterSet())
  return Array.from(text.trim().replace(/\s+/g, ' '))
    .map((ch) => {
      if (supported.has(ch.codePointAt(0)!)) return ch
      const plain = PLAIN_LETTERS[ch] ?? ch.normalize('NFD').replace(/\p{M}/gu, '')
      return Array.from(plain).every((c) => supported.has(c.codePointAt(0)!)) ? plain : '?'
    })
    .join('')
}

/** The largest size, up to `max`, at which the text fits the width; never below `min`. */
function fitSize(font: PDFFont, text: string, maxWidth: number, max: number, min: number): number {
  const width = font.widthOfTextAtSize(text, max)
  return width <= maxWidth ? max : Math.max(min, Math.floor((max * maxWidth) / width))
}

/** Shortens text with an ellipsis until it fits the width. */
function truncate(font: PDFFont, text: string, size: number, maxWidth: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text
  let chars = Array.from(text)
  while (chars.length > 1 && font.widthOfTextAtSize(chars.join('') + '…', size) > maxWidth) {
    chars = chars.slice(0, -1)
  }
  return chars.join('').trimEnd() + '…'
}

/** "Cody Wellman" -> "CODY W." */
export function badgeName(firstName: string, lastName: string): string {
  const initial = Array.from(lastName.trim())[0]
  const name = initial ? `${firstName.trim()} ${initial}.` : firstName.trim()
  return name.toLocaleUpperCase()
}

/** Space kept clear at each side of a label. */
const PAD_X = 10

/**
 * The badge layout, centered on the label. Distances are from the label's top
 * edge to each line's baseline, in points, measured from the layout PDF.
 */
const LAYOUT = {
  name: { from: 39.7, size: 40, min: 14 },
  title: { from: 62.1, size: 16, min: 10 },
  pronouns: { from: 75.6, size: 10, min: 8 },
  event: { from: 88.4, size: 10 },
  /** The space for the logo; the built-in one fills its height at 134.35 wide. */
  logo: { from: 94.8, height: 44.48 },
}

/** Draws one centered line, shrunk from `size` toward `min` to fit, then shortened if it still doesn't. */
function centered(
  page: PDFPage,
  font: PDFFont,
  text: string,
  rect: LabelRect,
  from: number,
  size: number,
  min = size,
) {
  const width = rect.width - 2 * PAD_X
  const clean = printable(font, text)
  if (!clean) return
  const fitted = fitSize(font, clean, width, size, min)
  const line = truncate(font, clean, fitted, width)
  page.drawText(line, {
    x: rect.x + (rect.width - font.widthOfTextAtSize(line, fitted)) / 2,
    y: rect.y + rect.height - from,
    size: fitted,
    font,
  })
}

function drawBadge(page: PDFPage, fonts: Fonts, logo: PDFImage, rect: LabelRect, badge: Badge) {
  const top = rect.y + rect.height
  const { name, title, pronouns, event } = LAYOUT

  centered(page, fonts.bold, badgeName(badge.firstName, badge.lastName), rect, name.from, name.size, name.min)
  const roleTitle = badgeTitle(badge.role)
  if (roleTitle) centered(page, fonts.regular, roleTitle, rect, title.from, title.size, title.min)
  if (badge.pronouns) {
    centered(page, fonts.regular, badge.pronouns, rect, pronouns.from, pronouns.size, pronouns.min)
  }

  // "FIM Escanaba District Event" then "Presented By" in italics, centered together.
  const line = eventLine()
  const eventWidth = fonts.regular.widthOfTextAtSize(line, event.size)
  const sponsorWidth = fonts.italic.widthOfTextAtSize(SPONSOR_LINE, event.size)
  const eventX = rect.x + (rect.width - eventWidth - sponsorWidth) / 2
  const eventY = top - event.from
  page.drawText(line, { x: eventX, y: eventY, size: event.size, font: fonts.regular })
  page.drawText(SPONSOR_LINE, {
    x: eventX + eventWidth,
    y: eventY,
    size: event.size,
    font: fonts.italic,
  })

  // Any logo shape fits the same space: as tall as the layout's logo, and as
  // wide as the label allows, keeping its proportions; centered.
  const { logo: box } = LAYOUT
  const scale = Math.min(box.height / logo.height, (rect.width - 2 * PAD_X) / logo.width)
  const width = logo.width * scale
  const height = logo.height * scale
  page.drawImage(logo, {
    x: rect.x + (rect.width - width) / 2,
    y: top - box.from - (box.height + height) / 2,
    width,
    height,
  })
}

/** The logo built into the app, used when no uploaded logo is selected. */
export const BUILT_IN_LOGO_URL = builtInLogoUrl

/** Fetches an image, e.g. a logo, for `badgesPdf`. */
export async function fetchImage(url: string): Promise<Uint8Array> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Could not load the sponsor logo (${res.status})`)
  return new Uint8Array(await res.arrayBuffer())
}

/**
 * Badges laid out on Avery 5163 sheets, starting at `startAt` on the first
 * sheet, with the given title sponsor logo (PNG or JPEG bytes).
 */
export async function badgesPdf(
  badges: Badge[],
  { startAt, nudge }: SheetOptions,
  logoImage: Uint8Array,
): Promise<Uint8Array> {
  const lib = await loadPdfLib()
  const { doc, fonts } = await newDocument(lib, 'Volunteer name badges')
  const isJpeg = logoImage[0] === 0xff && logoImage[1] === 0xd8
  const logo = await (isJpeg ? doc.embedJpg(logoImage) : doc.embedPng(logoImage))
  let page: PDFPage | null = null
  badges.forEach((badge, i) => {
    const slot = (startAt + i) % LABELS_PER_SHEET
    if (!page || slot === 0) page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    drawBadge(page, fonts, logo, labelRect(slot, nudge), badge)
  })
  return doc.save()
}

/**
 * One sheet with every label's outline, a cross at each center and its number,
 * for printing on plain paper and holding against a label sheet.
 */
export async function alignmentTestPdf(nudge: Nudge): Promise<Uint8Array> {
  const lib = await loadPdfLib()
  const { doc, fonts } = await newDocument(lib, 'Avery 5163 alignment test')
  const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  const black = lib.rgb(0, 0, 0)
  const gray = lib.rgb(0.45, 0.45, 0.45)

  const fmt = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}"`
  const lines = [
    'Avery 5163 alignment test. Print on plain paper at Actual size (100%), not Fit to page.',
    `Hold it against a label sheet in front of a light. Each box should measure exactly 4" x 2". Nudge: right ${fmt(nudge.right)}, down ${fmt(nudge.down)}.`,
  ]
  lines.forEach((text, i) => {
    page.drawText(text, { x: 24, y: PAGE_HEIGHT - 16 - i * 10, size: 7.5, font: fonts.regular, color: gray })
  })

  const r = LABEL_RADIUS
  for (let i = 0; i < LABELS_PER_SHEET; i++) {
    const { x, y, width: w, height: h } = labelRect(i, nudge)
    // drawSvgPath measures y downward from the given point, so start at the top-left corner.
    const outline =
      `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} ` +
      `H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`
    page.drawSvgPath(outline, { x, y: y + h, borderColor: black, borderWidth: 0.75 })

    const cx = x + w / 2
    const cy = y + h / 2
    page.drawLine({ start: { x: cx - 12, y: cy }, end: { x: cx + 12, y: cy }, thickness: 0.5, color: black })
    page.drawLine({ start: { x: cx, y: cy - 12 }, end: { x: cx, y: cy + 12 }, thickness: 0.5, color: black })

    const label = String(i + 1)
    page.drawText(label, {
      x: cx - fonts.bold.widthOfTextAtSize(label, 14) / 2,
      y: cy + 20,
      size: 14,
      font: fonts.bold,
      color: gray,
    })
  }
  return doc.save()
}

/**
 * Opens a PDF in a new tab, in the browser's PDF viewer, to print from there.
 * Call `openPdfTab` before any `await` in a click handler, or the browser
 * blocks the tab as a pop-up; then pass the tab to `showPdf`.
 */
export function openPdfTab(): Window | null {
  return window.open('', '_blank')
}

export function showPdf(tab: Window | null, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  if (tab) tab.location.href = url
  else window.location.href = url
  // The tab keeps its copy; free ours once it has had time to load.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
