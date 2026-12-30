import { expect, test } from 'vitest'
import { bounds, curve, cut, decode, encode, inside, ribbon, simplify, tidy, touches, type Pts } from '../src/ink/stroke'

const line = (n: number, dx: number, dy: number): Pts => Array.from({ length: n }, (_, i) => [i * dx, i * dy, 1]).flat()
const wobble = (i: number) => Math.sin(i * 2.4) * 1.2

test('points survive saving', () => {
  const p = [0, 0, 1, 12.125, -40.5, 0.5, 700, 3000.25, 2]
  expect(decode(encode(p))).toEqual(p)
})
test('straight samples shrink to two points, corners stay', () => {
  expect(simplify(line(50, 3, 1))).toHaveLength(6)
  expect(simplify([0, 0, 1, 10, 0, 1, 10, 10, 1])).toHaveLength(9)
})
test('a live curve built in parts equals the finished one', () => {
  const p = [0, 0, 1, 10, 4, 1, 22, 0, 0.8, 30, 9, 1.2, 44, 12, 1]
  let live: Pts = []
  for (let n = 3; n <= 5; n++) live = live.concat(curve(p.slice(0, n * 3), 2, n - 2 === 1 ? 0 : n - 2, false))
  const whole = curve(p, 2)
  expect(whole.slice(0, live.length)).toEqual(live)
})
test('ribbon pieces all turn the same way', () => {
  const areas: number[] = []
  let pts: number[][] = []
  const sink = { moveTo: (x: number, y: number) => { pts = [[x, y]] }, lineTo: (x: number, y: number) => { pts.push([x, y]) }, arc() {}, closePath() {
    areas.push(pts.reduce((s, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return s + x * v - u * y }, 0))
  } }
  ribbon([0, 0, 1, 10, 0, 1, 10, 10, 1, -5, 3, 1, 2, -9, 1], 4, sink as any)
  expect(areas).toHaveLength(4)
  expect(areas.every((a) => a > 0)).toBe(true)
})
test('eraser cuts a line in two and misses what it does not touch', () => {
  const p = line(2, 100, 0)
  expect(cut(p, 2, 50, 40, 8)).toBeUndefined()
  const left = cut(p, 2, 50, 0, 8)!
  expect(left).toHaveLength(2)
  expect(left[0].at(-3)!).toBeLessThan(43)
  expect(left[1][0]).toBeGreaterThan(57)
  expect(cut([0, 0, 1], 2, 1, 1, 8)).toEqual([])
  expect(touches(p, 2, 50, 5, 5)).toBe(true)
})
test('lasso knows inside from outside', () => {
  const sq = [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]
  expect(inside(sq, 5, 5)).toBe(true)
  expect(inside(sq, 15, 5)).toBe(false)
})
test('rough shapes become clean shapes', () => {
  const rough = tidy(Array.from({ length: 30 }, (_, i) => [i * 5, i * 0.2 + wobble(i) * 0.4, 1]).flat())!
  expect(rough).toHaveLength(6)
  expect(rough[1]).toBe(rough[4])
  const oval = tidy(Array.from({ length: 40 }, (_, i) => [100 + 60 * Math.cos(i / 6.4) + wobble(i), 80 + 35 * Math.sin(i / 6.4) + wobble(i + 3), 1]).flat())!
  expect(oval).toHaveLength(49 * 3)
  const side = (x0: number, y0: number, x1: number, y1: number) => Array.from({ length: 12 }, (_, i) => [x0 + ((x1 - x0) * i) / 12 + wobble(i), y0 + ((y1 - y0) * i) / 12 + wobble(i + 1), 1]).flat()
  const box = tidy([...side(0, 0, 120, 3), ...side(120, 3, 118, 70), ...side(118, 70, 2, 72), ...side(2, 72, 0, 4)])!
  expect(box).toHaveLength(5 * 6)
  expect(box[1]).toBe(box[7])
  expect(tidy([...side(0, 0, 60, 100), ...side(60, 100, -60, 100), ...side(-60, 100, 0, 4)])).toHaveLength(4 * 6)
  expect(tidy([...side(0, 0, 60, 100), ...side(60, 100, 120, 0)])).toBeUndefined()
})
test('bounds include line width', () => {
  expect(bounds([0, 0, 1, 10, 0, 1], 4)).toEqual([-3, -3, 13, 3])
})
