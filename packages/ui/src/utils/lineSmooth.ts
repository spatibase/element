/**
 * Chaikin corner cutting (the scheme and ratios of `@turf/polygon-smooth`, which knows closed 2D
 * rings only). Each pass replaces every segment with its ¼ and ¾ points. Altitude and any further
 * members are interpolated like x and y. Pure; used by the geometry worker for Smooth.
 */

/** The ¼ and ¾ points of every segment. */
function cutCorners(pts: number[][]): number[][] {
  const out: number[][] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const dims = Math.min(a.length, b.length)
    const q: number[] = []
    const r: number[] = []
    for (let d = 0; d < dims; d++) {
      q.push(0.75 * a[d] + 0.25 * b[d])
      r.push(0.25 * a[d] + 0.75 * b[d])
    }
    out.push(q, r)
  }
  return out
}

/** An open line: the first and last point stay where they are. */
export function smoothLine(coords: number[][], iterations: number): number[][] {
  let pts = coords
  for (let it = 0; it < iterations; it++) {
    if (pts.length < 3) return pts
    pts = [pts[0], ...cutCorners(pts), pts[pts.length - 1]]
  }
  return pts
}

/** A closed ring (first point repeated at the end), rounded at every corner. */
export function smoothRing(ring: number[][], iterations: number): number[][] {
  let pts = ring
  for (let it = 0; it < iterations; it++) {
    pts = cutCorners(pts)
    pts.push([...pts[0]])
  }
  return pts
}
