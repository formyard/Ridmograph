// Shared soft-bounce for wandering-point generators (FlowTrail,
// ChladniField): mirrors heading off the canvas edge instead of
// wrapping/teleporting, which would draw a long stray line across the
// canvas. Mutates nothing — returns the clamped position and the
// (possibly reflected) heading to store back onto the generator.
export function bounceWithinBounds(x, y, heading, speed, dt, width, height) {
  const hw = width / 2
  const hh = height / 2
  let nx = x + Math.cos(heading) * speed * dt
  let ny = y + Math.sin(heading) * speed * dt

  if (nx > hw || nx < -hw) {
    heading = Math.PI - heading
    nx = x + Math.cos(heading) * speed * dt
  }
  if (ny > hh || ny < -hh) {
    heading = -heading
    ny = y + Math.sin(heading) * speed * dt
  }

  return {
    x: Math.min(hw, Math.max(-hw, nx)),
    y: Math.min(hh, Math.max(-hh, ny)),
    heading,
  }
}
