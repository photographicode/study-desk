import { expect, test } from 'vitest'
import note from '../src/note/note.css?raw'
import main from '../src/style.css?raw'

// The note style sheet loads later than the main one, so a shared class name would change pages that already look right.
const names = (css: string) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}').matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]))
test('the two style sheets share only the building blocks they are meant to share', () => {
  const inNote = names(note)
  expect([...names(main)].filter((n) => inNote.has(n)).sort()).toEqual(['a', 'bare', 'btn', 'ic', 'item', 'on', 'pop'])
})
