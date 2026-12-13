import logoTile from '@/assets/first-in-michigan-tile.png'

/**
 * Grayscale FIRST in Michigan logo, tiled faintly in a staggered grid. Fills
 * its nearest positioned ancestor, behind that ancestor's content; give the
 * ancestor `relative isolate`.
 */
export function LogoBackground() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07] grayscale"
      style={{
        backgroundImage: `url(${logoTile}), url(${logoTile})`,
        backgroundSize: '260px 260px',
        // Second layer offset by half a tile for a staggered pattern.
        backgroundPosition: '0 0, 130px 130px',
      }}
    />
  )
}
