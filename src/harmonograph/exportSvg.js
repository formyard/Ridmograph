// Builds a print-ready SVG from accumulated harmonograph points.
// Kept independent of the canvas so the exported file is a clean vector
// path, not a rasterized trace, which is what a riso plate wants.

// SVG text content forbids raw &, <, > (and attribute values additionally
// forbid raw quotes) — title/artist come from ID3 tags or free-typed
// user input, so either could contain any of these.
function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// layers: [{ points, offsetX, offsetY, stroke, strokeWidth }] — one <path>
// per voice, each with its own screen-space offset and ink color.
// title/artist/length identify the source track this trace was drawn
// from; embedded as real SVG metadata (not just baked into the filename)
// so it survives being renamed, shared, or opened directly.
export function harmonographToSVG(
  layers,
  { width, height, background = null, title = '', artist = '', length = '' } = {},
) {
  const cx = width / 2
  const cy = height / 2

  const paths = layers
    .filter((layer) => layer.points.length)
    .map(({ points, offsetX = 0, offsetY = 0, stroke = '#353536', strokeWidth = 0.6 }) => {
      const ox = cx + offsetX
      const oy = cy + offsetY
      let d = `M ${(points[0].x + ox).toFixed(2)} ${(points[0].y + oy).toFixed(2)} `
      for (let i = 1; i < points.length; i++) {
        d += `L ${(points[i].x + ox).toFixed(2)} ${(points[i].y + oy).toFixed(2)} `
      }
      return `<path d="${d.trim()}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`
    })
    .join('\n')

  const bg = background
    ? `<rect x="0" y="0" width="${width}" height="${height}" fill="${background}" />`
    : ''

  const descParts = []
  if (artist) descParts.push(`Artist: ${artist}`)
  if (length) descParts.push(`Length: ${length}`)
  const meta = [
    title ? `<title>${escapeXml(title)}</title>` : '',
    descParts.length ? `<desc>${escapeXml(descParts.join(' · '))}</desc>` : '',
  ]
    .filter(Boolean)
    .join('\n')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
${meta}
${bg}
${paths}
</svg>`
}

export function downloadSVG(svgString, filename = 'ridmograph.svg') {
  const blob = new Blob([svgString], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
