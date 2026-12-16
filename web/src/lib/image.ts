/**
 * Logos print at most about 3.7" x 0.6" on a badge, so 1200 x 400 pixels is
 * well over 300 dpi. Larger images are scaled down to keep uploads small.
 */
const MAX_WIDTH = 1200
const MAX_HEIGHT = 400

/**
 * Converts an image file the browser can show (PNG, JPEG, SVG, WebP, GIF) to
 * a PNG no larger than needed for printing, keeping any transparency.
 */
export async function toPrintPng(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {
      throw new Error(`${file.name} isn't an image this browser can read.`)
    })
    // SVGs without a size report 0; give them a sensible one.
    const naturalWidth = img.naturalWidth || MAX_WIDTH
    const naturalHeight = img.naturalHeight || MAX_HEIGHT
    const scale = Math.min(1, MAX_WIDTH / naturalWidth, MAX_HEIGHT / naturalHeight)
    // Scale SVGs up to the full size; they're drawn crisp at any size.
    const vector = file.type === 'image/svg+xml'
    const fit = vector ? Math.min(MAX_WIDTH / naturalWidth, MAX_HEIGHT / naturalHeight) : scale
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(naturalWidth * fit))
    canvas.height = Math.max(1, Math.round(naturalHeight * fit))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot convert images.')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not convert the image.'))), 'image/png'),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** "MTU Logo 2027.png" -> "MTU Logo 2027" */
export function fileBaseName(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim() || name
}
