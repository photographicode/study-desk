/** Stroke maths. No DOM here, so all of it runs in tests. Points are flat lists of x, y, f (f = width factor). */
export type Brush = 'pen' | 'fountain' | 'mono' | 'marker' | 'pencil' | 'crayon' | 'water'
/** As saved. `y` counts from the top of block `b`, so ink follows its paragraph when text above it changes. */
export type Stroke = { i: string; t: Brush; c: string; w: number; o: number; b?: string; x: number; y: number; d: string }
export type Pts = number[]

/** Width factor for one sample. Tilt is 0 upright, 1 lying flat. */
export function factor(t: Brush, pressure: number, tilt: number, angle: number): number {
  const p = pressure > 0 ? pressure : 0.5
  switch (t) {
    case 'pen': return 0.4 + 1.15 * p ** 0.9
    case 'fountain': return (0.3 + 0.95 * Math.abs(Math.sin(angle - Math.PI / 4))) * (0.65 + 0.75 * p)
    case 'pencil': return (0.6 + 0.7 * p) * (1 + Math.max(0, tilt - 0.52) * 11)
    case 'crayon': return 0.75 + 0.5 * p
    case 'water': return 0.7 + 0.65 * p
    default: return 1
  }
}
export const evenWidth = (t: Brush) => t === 'mono' || t === 'marker'

const KEEP = 8
const F = 64
export function encode(p: Pts): string {
  const a = new Int16Array(p.length)
  for (let i = 0; i < p.length; i += 3) {
    a[i] = Math.round(p[i] * KEEP)
    a[i + 1] = Math.round(p[i + 1] * KEEP)
    a[i + 2] = Math.round(p[i + 2] * F)
  }
  let s = ''
  for (const b of new Uint8Array(a.buffer)) s += String.fromCharCode(b)
  return btoa(s)
}
export function decode(d: string): Pts {
  const s = atob(d)
  const u = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
  return Array.from(new Int16Array(u.buffer), (v, i) => v / (i % 3 === 2 ? F : KEEP))
}

/** Drops samples that add nothing to the shape (Ramer-Douglas-Peucker, width included). */
export function simplify(p: Pts, eps = 0.15): Pts {
  const n = p.length / 3
  if (n < 3) return p
  const keep = new Uint8Array(n)
  keep[0] = keep[n - 1] = 1
  const todo = [[0, n - 1]]
  while (todo.length) {
    const [a, b] = todo.pop()!
    const ax = p[a * 3], ay = p[a * 3 + 1], af = p[a * 3 + 2]
    const dx = p[b * 3] - ax, dy = p[b * 3 + 1] - ay, df = p[b * 3 + 2] - af
    const len = dx * dx + dy * dy
    let far = 0, at = 0
    for (let i = a + 1; i < b; i++) {
      const x = p[i * 3] - ax, y = p[i * 3 + 1] - ay
      const t = len ? Math.max(0, Math.min(1, (x * dx + y * dy) / len)) : 0
      const d = Math.hypot(x - t * dx, y - t * dy) + Math.abs(p[i * 3 + 2] - af - t * df) * 0.8
      if (d > far) { far = d; at = i }
    }
    if (far > eps) {
      keep[at] = 1
      todo.push([a, at], [at, b])
    }
  }
  const out: Pts = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
  return out
}

/**
 * Smooth curve through the midpoints of the samples, as dense points.
 * `from` lets a live stroke continue where the last call stopped.
 */
export function curve(p: Pts, step: number, from = 0, close = true): Pts {
  const n = p.length / 3
  if (n === 1) return p.slice()
  const out: Pts = from ? [] : p.slice(0, 3)
  const add = (ax: number, ay: number, af: number, cx: number, cy: number, cf: number, bx: number, by: number, bf: number) => {
    const k = Math.max(1, Math.ceil((Math.hypot(cx - ax, cy - ay) + Math.hypot(bx - cx, by - cy)) / step))
    for (let i = 1; i <= k; i++) {
      const t = i / k, u = 1 - t
      out.push(u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by, u * u * af + 2 * u * t * cf + t * t * bf)
    }
  }
  for (let i = Math.max(1, from); i < n - 1; i++) {
    const a = (i - 1) * 3, c = i * 3, b = (i + 1) * 3
    const first = i === 1
    add(first ? p[a] : (p[a] + p[c]) / 2, first ? p[a + 1] : (p[a + 1] + p[c + 1]) / 2, first ? p[a + 2] : (p[a + 2] + p[c + 2]) / 2,
      p[c], p[c + 1], p[c + 2], (p[c] + p[b]) / 2, (p[c + 1] + p[b + 1]) / 2, (p[c + 2] + p[b + 2]) / 2)
  }
  if (close) {
    const a = (n - 2) * 3, b = (n - 1) * 3
    const sx = n > 2 ? (p[a] + p[b]) / 2 : p[a], sy = n > 2 ? (p[a + 1] + p[b + 1]) / 2 : p[a + 1], sf = n > 2 ? (p[a + 2] + p[b + 2]) / 2 : p[a + 2]
    add(sx, sy, sf, (sx + p[b]) / 2, (sy + p[b + 1]) / 2, (sf + p[b + 2]) / 2, p[b], p[b + 1], p[b + 2])
  }
  return out
}

type Sink = Pick<Path2D, 'moveTo' | 'lineTo' | 'arc' | 'closePath'>
/** Adds round-ended pieces between dense points. All pieces turn the same way, so overlaps never punch holes. */
export function ribbon(q: Pts, w: number, to: Sink, start = 0) {
  for (let i = start; i < q.length; i += 3) {
    const x = q[i], y = q[i + 1], r = Math.max(0.3, (q[i + 2] * w) / 2)
    to.moveTo(x + r, y)
    to.arc(x, y, r, 0, 6.2832)
    if (i < 3) continue
    const px = q[i - 3], py = q[i - 2], pr = Math.max(0.3, (q[i - 1] * w) / 2)
    const len = Math.hypot(x - px, y - py)
    if (len < 0.05) continue
    const nx = -(y - py) / len, ny = (x - px) / len
    to.moveTo(px - nx * pr, py - ny * pr)
    to.lineTo(x - nx * r, y - ny * r)
    to.lineTo(x + nx * r, y + ny * r)
    to.lineTo(px + nx * pr, py + ny * pr)
    to.closePath()
  }
}

export type Box = [number, number, number, number]
export function bounds(p: Pts, w: number): Box {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity
  for (let i = 0; i < p.length; i += 3) {
    const r = Math.max(0.5, (p[i + 2] * w) / 2) + 1
    a = Math.min(a, p[i] - r); b = Math.min(b, p[i + 1] - r)
    c = Math.max(c, p[i] + r); d = Math.max(d, p[i + 1] + r)
  }
  return [a, b, c, d]
}

/** Squared distance from a point to a segment. */
const gap = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2
}
export function touches(p: Pts, w: number, x: number, y: number, r: number): boolean {
  if (p.length === 3) return Math.hypot(p[0] - x, p[1] - y) < r + (p[2] * w) / 2
  for (let i = 3; i < p.length; i += 3) {
    const reach = r + (Math.max(p[i + 2], p[i - 1]) * w) / 2
    if (gap(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) < reach * reach) return true
  }
  return false
}

/**
 * Cuts the part under the eraser out and returns what is left, or undefined when nothing was touched.
 * shortcut: a cut goes through the full width of a stroke, upgrade to masks if thin nicks out of wide marker lines are wanted.
 */
export function cut(p: Pts, w: number, x: number, y: number, r: number): Pts[] | undefined {
  if (!touches(p, w, x, y, r)) return
  const q = p.length > 3 ? curve(p, 1.5) : p
  const out: Pts[] = []
  let run: Pts = []
  for (let i = 0; i < q.length; i += 3) {
    if (Math.hypot(q[i] - x, q[i + 1] - y) < r + (q[i + 2] * w) / 4) {
      if (run.length) out.push(run)
      run = []
    } else run.push(q[i], q[i + 1], q[i + 2])
  }
  if (run.length) out.push(run)
  if (out.length === 1 && out[0].length === q.length) return
  return out.filter((o) => o.length > 6 || p.length <= 6).map((o) => simplify(o, 0.12))
}

export function inside(poly: Pts, x: number, y: number): boolean {
  let hit = false
  for (let i = 0, j = poly.length - 3; i < poly.length; j = i, i += 3) {
    const yi = poly[i + 1], yj = poly[j + 1]
    if (yi > y !== yj > y && x < ((poly[j] - poly[i]) * (y - yi)) / (yj - yi) + poly[i]) hit = !hit
  }
  return hit
}

const turn = (a: number) => Math.abs(((((a % 90) + 90) % 90) + 45) % 90 - 45)
/** Turns a rough line, oval, triangle or four-sided shape into a clean one. Returns undefined when it is none of these. */
export function tidy(p: Pts): Pts | undefined {
  const n = p.length / 3
  if (n < 4) return
  let len = 0, f = p[2]
  for (let i = 3; i < p.length; i += 3) { len += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]); f += p[i + 2] }
  f /= n
  const [ax, ay] = p, bx = p[p.length - 3], by = p[p.length - 2]
  const chord = Math.hypot(bx - ax, by - ay)
  if (len < 24) return
  if (chord / len > 0.94) {
    const flat = turn((Math.atan2(by - ay, bx - ax) * 180) / Math.PI) < 4
    const level = Math.abs(bx - ax) > Math.abs(by - ay)
    return [ax, ay, f, flat && !level ? ax : bx, flat && level ? ay : by, f]
  }
  if (chord > Math.max(26, len * 0.17)) return
  const [x0, y0, x1, y1] = bounds(p.map((v, i) => (i % 3 === 2 ? 0 : v)), 0)
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.max(4, (x1 - x0) / 2 - 1.5), ry = Math.max(4, (y1 - y0) / 2 - 1.5)
  let off = 0
  for (let i = 0; i < p.length; i += 3) off += Math.abs(Math.hypot((p[i] - cx) / rx, (p[i + 1] - cy) / ry) - 1)
  off /= n
  // Start the corner search at the point farthest from the middle: that one is a corner.
  let s = 0, best = 0
  for (let i = 0; i < p.length; i += 3) { const d = Math.hypot(p[i] - cx, p[i + 1] - cy); if (d > best) { best = d; s = i } }
  const loop = [...p.slice(s), ...p.slice(0, s + 3)].map((v, i) => (i % 3 === 2 ? 0 : v))
  const c = simplify(loop, Math.hypot(rx, ry) * 0.2).slice(0, -3)
  const sides = c.length / 3
  if (off > 0.075 && (sides === 3 || sides === 4)) {
    const pts = Array.from({ length: sides }, (_, i) => [c[i * 3], c[i * 3 + 1]])
    const square = sides === 4 && pts.every(([x, y], i) => { const [u, v] = pts[(i + 1) % 4]; return turn((Math.atan2(v - y, u - x) * 180) / Math.PI) < 13 })
    const z = square ? [[cx - rx, cy - ry], [cx + rx, cy - ry], [cx + rx, cy + ry], [cx - rx, cy + ry]] : pts
    // Corners are doubled so that smoothing leaves them sharp.
    return [...z, z[0]].flatMap(([x, y]) => [x, y, f, x, y, f])
  }
  if (off < 0.2) {
    const round = Math.abs(rx - ry) < 0.12 * Math.max(rx, ry)
    const [a, b] = round ? [(rx + ry) / 2, (rx + ry) / 2] : [rx, ry]
    return Array.from({ length: 49 }, (_, i) => [cx + a * Math.cos((i / 48) * 6.28319), cy + b * Math.sin((i / 48) * 6.28319), f]).flat()
  }
}
