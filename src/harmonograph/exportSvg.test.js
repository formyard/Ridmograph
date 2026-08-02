import { describe, it, expect } from 'vitest'
import { harmonographToSVG } from './exportSvg'

// downloadSVG isn't covered here — it's thin DOM glue (Blob/createObjectURL/
// anchor click) with no logic of its own; the e2e suite exercises the
// Export SVG button in a real browser instead.

describe('harmonographToSVG', () => {
  const layer = (points, extra = {}) => ({ points, offsetX: 0, offsetY: 0, stroke: '#111111', ...extra })

  it('emits one path per non-empty layer, in offset canvas coordinates', () => {
    const svg = harmonographToSVG(
      [layer([{ x: 0, y: 0 }, { x: 10, y: -5 }])],
      { width: 800, height: 600 },
    )
    expect(svg).toContain('<path')
    // cx=400, cy=300 — points are offset to canvas space
    expect(svg).toContain('M 400.00 300.00')
    expect(svg).toContain('L 410.00 295.00')
  })

  it('skips layers with no points entirely (graceful no-op, e.g. reactionDiffusion style)', () => {
    const svg = harmonographToSVG(
      [layer([]), layer([{ x: 0, y: 0 }])],
      { width: 800, height: 600 },
    )
    const pathCount = (svg.match(/<path/g) || []).length
    expect(pathCount).toBe(1)
  })

  it('produces a background-only document (no paths) when every layer is empty', () => {
    const svg = harmonographToSVG([layer([]), layer([])], { width: 800, height: 600, background: '#fff' })
    expect(svg).not.toContain('<path')
    expect(svg).toContain('<rect')
  })

  it('applies each layer\'s own offsetX/offsetY', () => {
    const svg = harmonographToSVG(
      [layer([{ x: 0, y: 0 }], { offsetX: 50, offsetY: -20 })],
      { width: 800, height: 600 },
    )
    expect(svg).toContain('M 450.00 280.00')
  })

  it('omits the background rect when no background color is given', () => {
    const svg = harmonographToSVG([layer([{ x: 0, y: 0 }])], { width: 800, height: 600 })
    expect(svg).not.toContain('<rect')
  })

  it('includes a <title> and <desc> when track metadata is provided', () => {
    const svg = harmonographToSVG([layer([{ x: 0, y: 0 }])], {
      width: 800,
      height: 600,
      title: 'My Song',
      artist: 'Some Artist',
      length: '3:45',
    })
    expect(svg).toContain('<title>My Song</title>')
    expect(svg).toContain('Artist: Some Artist')
    expect(svg).toContain('Length: 3:45')
  })

  it('omits <title>/<desc> entirely when no metadata is given', () => {
    const svg = harmonographToSVG([layer([{ x: 0, y: 0 }])], { width: 800, height: 600 })
    expect(svg).not.toContain('<title>')
    expect(svg).not.toContain('<desc>')
  })

  it('XML-escapes special characters in title/artist so the SVG stays well-formed', () => {
    const svg = harmonographToSVG([layer([{ x: 0, y: 0 }])], {
      width: 800,
      height: 600,
      title: 'Rock & Roll <Live> "Take 2"',
    })
    expect(svg).toContain('Rock &amp; Roll &lt;Live&gt; &quot;Take 2&quot;')
    expect(svg).not.toContain('<Live>')
  })

  it('produces a well-formed root <svg> element with matching width/height/viewBox', () => {
    const svg = harmonographToSVG([layer([{ x: 0, y: 0 }])], { width: 640, height: 480 })
    expect(svg).toContain('viewBox="0 0 640 480"')
    expect(svg).toContain('width="640"')
    expect(svg).toContain('height="480"')
  })
})
