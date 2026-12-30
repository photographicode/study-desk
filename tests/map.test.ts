import { expect, test } from 'vitest'
import { suggest, tidy } from '../src/map'
import type { Brain } from '../src/state'

const thing = (t: string, n?: string) => ({ t, x: 0, y: 0, at: 0, ...(n ? { n } : {}) })
test('suggests pairs that share a word or a note, never connected or skipped ones', () => {
  const b: Brain = { things: { a: thing('Webhooks need signatures'), b: thing('A webhook is a request'), c: thing('Rows and keys', 'l-1'), d: thing('Joins', 'l-1') }, ties: {} }
  expect(suggest(b)).toEqual([{ a: 'a', b: 'b', why: 'Both mention webhook' }, { a: 'c', b: 'd', why: 'From the same note' }])
  expect(suggest({ ...b, ties: { a_b: { a: 'a', b: 'b' } }, skip: { c_d: 1 } })).toEqual([])
})
test('tidy leaves no two boxes on top of each other and keeps connected ones closer', () => {
  const things = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`t${i}`, thing(`T${i}`)]))
  const ties = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, { a: `t${i}`, b: `t${Math.floor(i / 3) + 31 > 39 ? 39 : Math.floor(i / 3) + 31}` }]).filter(([, t]: any) => t.a !== t.b)) as Brain['ties']
  const at = tidy(things, ties)
  const p = Object.values(at)
  expect(p.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))).toBe(true)
  let hits = 0
  p.forEach((a, i) => p.slice(i + 1).forEach((b) => { if (Math.abs(a.x - b.x) < 180 && Math.abs(a.y - b.y) < 70) hits++ }))
  expect(hits).toBe(0)
  const far = (a: string, b: string) => Math.hypot(at[a].x - at[b].x, at[a].y - at[b].y)
  const tied = Object.values(ties).reduce((n, t) => n + far(t.a, t.b), 0) / Object.keys(ties).length
  const any = p.reduce((n, a) => n + p.reduce((m, b) => m + Math.hypot(a.x - b.x, a.y - b.y), 0), 0) / (p.length * (p.length - 1))
  expect(tied).toBeLessThan(any)
})
