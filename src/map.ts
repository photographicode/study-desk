// The knowledge map: which things may belong together, and one tidy layout. No code here runs in the background.
import type { Brain, Thing, Tie } from './state'

export const pair = (a: string, b: string) => (a < b ? `${a}_${b}` : `${b}_${a}`)
const COMMON = new Set('about after also because been before between both cannot could does doing done each every first from have into just like make more most much need never only other over same should some such than that their them then there these they thing things this those through under using very want were what when where which while will with without work works would your'.split(' '))
const words = (t: Thing) => new Set(((`${t.t} ${t.d ?? ''}`).toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []).map((w) => (w.length > 4 ? w.replace(/s$/, '') : w)).filter((w) => !COMMON.has(w)))

/** Pairs that share a word or a note and are not connected yet, best first. */
export function suggest(brain: Brain, max = 4): { a: string; b: string; why: string }[] {
  const all = Object.entries(brain.things).map(([id, t]) => ({ id, t, w: words(t) }))
  const tied = new Set([...Object.values(brain.ties).map((x) => pair(x.a, x.b)), ...Object.keys(brain.skip ?? {})])
  const out: { a: string; b: string; why: string; n: number }[] = []
  all.forEach((x, i) => all.slice(i + 1).forEach((y) => {
    if (tied.has(pair(x.id, y.id))) return
    const both = [...x.w].filter((w) => y.w.has(w))
    const near = !!x.t.n && x.t.n === y.t.n
    if (both.length || near) out.push({ a: x.id, b: y.id, why: both.length ? `Both mention ${both.slice(0, 2).join(' and ')}` : 'From the same note', n: both.length * 2 + Number(near) })
  }))
  return out.sort((p, q) => q.n - p.n).slice(0, max).map(({ n: _, ...rest }) => rest)
}

/** Spreads things out and pulls connected ones together. Runs once, on request. */
export function tidy(things: Record<string, Thing>, ties: Record<string, Tie>): Record<string, { x: number; y: number }> {
  const ids = Object.keys(things)
  const p = ids.map((id, i) => ({ x: things[id].x + i * 0.01, y: things[id].y + i * 0.017 }))
  const at = new Map(ids.map((id, i) => [id, i]))
  const links = Object.values(ties).map((t) => [at.get(t.a), at.get(t.b)]).filter((l): l is number[] => l[0] !== undefined && l[1] !== undefined)
  // Boxes are wider than tall, so sideways distance counts for less.
  const FLAT = 0.52, REST = 130, turns = 260
  for (let k = 0; k < turns; k++) {
    const heat = 60 * (1 - k / turns) + 1
    const f = p.map((a) => ({ x: -a.x * 0.012, y: -a.y * 0.02 }))
    for (let i = 0; i < p.length; i++)
      for (let j = i + 1; j < p.length; j++) {
        const dx = (p[i].x - p[j].x) * FLAT, dy = p[i].y - p[j].y, d2 = Math.max(dx * dx + dy * dy, 4), push = (REST * REST) / d2
        f[i].x += (dx * push) / 12; f[i].y += (dy * push) / 12; f[j].x -= (dx * push) / 12; f[j].y -= (dy * push) / 12
      }
    for (const [i, j] of links) {
      const dx = p[j].x - p[i].x, dy = p[j].y - p[i].y
      f[i].x += dx * 0.09; f[i].y += dy * 0.13; f[j].x -= dx * 0.09; f[j].y -= dy * 0.13
    }
    p.forEach((a, i) => { const n = Math.hypot(f[i].x, f[i].y) || 1, s = Math.min(n, heat) / n; a.x += f[i].x * s; a.y += f[i].y * s })
  }
  // Last, push apart whatever still overlaps.
  for (let k = 0; k < 120; k++) {
    let hit = false
    for (let i = 0; i < p.length; i++)
      for (let j = i + 1; j < p.length; j++) {
        const dx = p[i].x - p[j].x, dy = p[i].y - p[j].y, ox = 200 - Math.abs(dx), oy = 88 - Math.abs(dy)
        if (ox <= 0 || oy <= 0) continue
        hit = true
        if (ox < oy) { const m = ((dx < 0 ? -1 : 1) * (ox + 1)) / 2; p[i].x += m; p[j].x -= m } else { const m = ((dy < 0 ? -1 : 1) * (oy + 1)) / 2; p[i].y += m; p[j].y -= m }
      }
    if (!hit) break
  }
  return Object.fromEntries(ids.map((id, i) => [id, { x: Math.round(p[i].x), y: Math.round(p[i].y) }]))
}
