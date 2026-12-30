import { expect, test } from 'vitest'
import { readAnswer } from '../src/auth'
import { DEL, merge } from '../src/store'
import { calendarScope } from '../src/config'

test('merge keeps other fields, replaces lists and removes on request', () => {
  const base = { a: { x: 1, y: 2 }, list: [1, 2], z: 1 }
  expect(merge(base, { a: { y: 3 }, list: [9], z: DEL })).toEqual({ a: { x: 1, y: 3 }, list: [9] })
  expect(base.a.y).toBe(2)
})
test('a Google answer is taken only when this page asked for it', () => {
  const hash = `#state=s1&access_token=tok&expires_in=3600&scope=email%20${encodeURIComponent(calendarScope)}`
  expect(readAnswer(hash, 's1', 0)).toEqual({ t: 'tok', until: 3540e3, calendar: true })
  expect(readAnswer(hash, 'other', 0)).toMatch(/did not come/)
  expect(readAnswer(hash, null, 0)).toMatch(/did not come/)
  expect(readAnswer('#/today', 's1', 0)).toBeUndefined()
  expect(readAnswer('#error=access_denied&state=s1', 's1', 0)).toMatch(/cancelled/)
})
