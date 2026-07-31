// Builds a print-ready SVG from accumulated harmonograph points.
// Kept independent of the canvas so the exported file is a clean vector
// path, not a rasterized trace, which is what a riso plate wants.

export function harmonographToSVG(
  points,
  { width, height, stroke = '#353536', strokeWidth = 0.6, background = null } = {},
) {
  const cx = width / 2
  const cy = height / 2

  if (!points.length) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"></svg>`
  }

  let d = `M ${(points[0].x + cx).toFixed(2)} ${(points[0].y + cy).toFixed(2)} `
  for (let i = 1; i < points.length; i++) {
    d += `L ${(points[i].x + cx).toFixed(2)} ${(points[i].y + cy).toFixed(2)} `
  }

  const bg = background
    ? `<rect x="0" y="0" width="${width}" height="${height}" fill="${background}" />`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
${bg}
<path d="${d.trim()}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />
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
