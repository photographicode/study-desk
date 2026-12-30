import { expect, test } from 'vitest'
import { addDays, answer, at, clock, dayKey, layWeek, plannedIn, planShare, span, streak, studied, weekOf } from '../src/schedule'
import { defaults, emptyPlan, type Lesson, type Plan } from '../src/types'

const lesson = (o: number, k: Lesson['k'], m: number, w = 1): Lesson => ({ w, o, t: 'x', k, m })
const plan: Plan = { ...emptyPlan, lessons: { a: lesson(1, 'course', 120), b: lesson(2, 'exercise', 30), c: lesson(1, 'build', 100), z: lesson(1, 'course', 60, 2) } }

test('a week fills learn and make blocks in order and splits long lessons', () => {
  const { slots, over } = layWeek(plan, defaults, 1)
  const mon = slots.filter((x) => x.day === '2027-01-04').map((x) => [clock(x.from), clock(x.to), x.l, x.part, x.parts])
  expect(mon).toEqual([
    ['07:00', '08:00', 'a', 1, 3],
    ['08:10', '09:00', 'a', 2, 3],
    ['19:00', '20:20', 'c', 1, 2],
    ['20:30', '20:50', 'c', 2, 2],
    ['20:50', '21:00', undefined, undefined, undefined],
  ])
  expect(slots.find((x) => x.day === '2027-01-05')).toMatchObject({ from: 420, to: 430, l: 'a', part: 3 })
  expect(slots.some((x) => x.l === 'z')).toBe(false)
  expect(over).toEqual([])
  expect(plannedIn(slots, '2027-01-04')).toBe(220)
  expect(plannedIn(slots, '2027-01-10')).toBe(0)
})
test('work that does not fit is reported, not lost', () => {
  const big = { ...plan, lessons: { a: lesson(1, 'course', 800) } }
  expect(layWeek(big, defaults, 1).over).toEqual([{ l: 'a', m: 800 - 6 * 110 }])
})
test('weeks start on the chosen day', () => {
  expect(weekOf(defaults, '2027-01-04')).toBe(1)
  expect(weekOf(defaults, '2027-01-10')).toBe(1)
  expect(weekOf(defaults, '2027-01-11')).toBe(2)
  expect(weekOf(defaults, '2027-01-03')).toBe(0)
  expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
})
test('time is counted per hour and overlaps count once', () => {
  const d = '2027-01-04'
  const rs = [
    { l: 'a', s: at(d, 410), e: at(d, 450) },
    { l: 'b', s: at(d, 440), e: at(d, 470) },
  ]
  expect(studied(rs, at(d, 360), at(d, 420))).toBe(10)
  expect(studied(rs, at(d, 420), at(d, 480))).toBe(50)
  expect(studied(rs, at(d, 0), at(d, 1440))).toBe(60)
})
test('progress is weighted by time', () => {
  expect(planShare([{ ...lesson(1, 'course', 90), done: 1 }, lesson(2, 'course', 30)])).toBe(0.75)
  expect(planShare([])).toBe(0)
})
test('streak skips the rest day and does not punish today', () => {
  const work = (d: string) => ({ l: 'a', s: at(d, 420), e: at(d, 460) })
  const rs = ['2027-01-08', '2027-01-09', '2027-01-11'].map(work) // 10 Jan is a Sunday
  expect(streak(rs, defaults, at('2027-01-12', 300))).toBe(3)
  expect(streak(rs, defaults, at('2027-01-13', 300))).toBe(0)
})
test('cards come back later when right and tomorrow when wrong', () => {
  const c = { q: 'q', a: 'a', due: '2027-01-04', n: 1 }
  expect(answer(c, true, '2027-01-04')).toMatchObject({ n: 2, due: '2027-01-07' })
  expect(answer(c, false, '2027-01-04')).toMatchObject({ n: 0, due: '2027-01-05' })
})
test('labels', () => {
  expect(span(149)).toBe('2 h 29')
  expect(span(60)).toBe('1 h')
  expect(span(24)).toBe('24 min')
  expect(dayKey(new Date(2027, 0, 4, 23, 59))).toBe('2027-01-04')
})
