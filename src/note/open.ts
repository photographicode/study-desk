import { Editor } from '@tiptap/core'
import { PAGE } from '../ink/layer'
import { Pad } from '../ink/pad'
import type { Stroke } from '../ink/stroke'
import { noteTarget, uid } from '../state'
import { type Doc, store } from '../store'
import { addPictures, kit } from './kit'

/** Names this open copy of the app, so a change made on another device can be told apart from our own. */
const HERE = uid()
export type Look = { bg: string; tint: string }
export type Open = { ed: Editor; pad: Pad; look: Look; setLook(l: Partial<Look>): void; flush(): void; /** Forgets changes that were not saved yet. */ drop(): void; close(): void }
type Parts = { scroller: HTMLElement; stage: HTMLElement; host: HTMLElement; doc: HTMLElement }

export async function openNote(id: string, el: Parts, ui: { clash: () => void; stale: () => void; full: () => void }): Promise<Open> {
  const key = `note-${id}`
  const saved = await store().get(key)
  const ink = await Promise.all(Array.from({ length: saved?.n ?? 0 }, (_, n) => store().get(`ink-${id}-${n}`)))
  let look: Look = { bg: 'plain', tint: '', ...saved?.s }
  let last: number = saved?.u ?? 0
  let dirty = false
  let timer = 0
  let since = 0
  let gone = false
  let inkEnd = 0

  const save = () => {
    clearTimeout(timer)
    timer = since = 0
    if (!dirty) return
    dirty = false
    const c = JSON.stringify(ed.getJSON())
    if (c.length > 980_000) return ui.full()
    last = Date.now()
    // Errors are shown by the store itself. Offline these wait on the device and go out later.
    const quiet = (p: Promise<void>) => p.catch(() => {})
    for (const p of pad.takeDirty()) quiet(store().put(`ink-${id}-${p.n}`, { s: p.s }))
    quiet(store().put(key, { c, u: last, n: pad.parts, by: HERE, s: look }))
    const text = ed.getText({ blockSeparator: ' ' }).trim()
    quiet(store().patch('notes', { [id]: { t: noteTarget(id).title, p: text.slice(0, 160) || (pad.count ? 'Drawing' : ''), u: last } }))
  }
  const touch = () => {
    dirty = true
    since ||= Date.now()
    clearTimeout(timer)
    timer = window.setTimeout(save, Math.min(1200, Math.max(0, since + 10_000 - Date.now())))
  }

  const ed = new Editor({
    element: el.doc,
    extensions: kit('Type here, or draw with the Pencil'),
    content: saved?.c ? JSON.parse(saved.c) : undefined,
    onUpdate: ({ transaction }) => { if (transaction.getMeta('addToHistory') !== false) touch(); settle() },
    onBlur: () => setTimeout(() => !gone && !ed.isFocused && pad.guard(), 250),
    editorProps: {
      attributes: { class: 'prose', spellcheck: 'true', 'aria-label': 'Note text' },
      handlePaste: (_, e) => {
        const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
        if (files.length && !e.clipboardData?.types.includes('text/html')) return (void addPictures(ed, files), true)
        return false
      },
      handleDrop: (_, e) => {
        const files = [...((e as DragEvent).dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'))
        if (files.length) return (void addPictures(ed, files), true)
        return false
      },
    },
  })
  const pad = new Pad({
    host: el.host,
    scroller: el.scroller,
    blocks: () => {
      const r = el.host.getBoundingClientRect()
      const k = r.width / PAGE || 1
      return [...el.doc.querySelectorAll<HTMLElement>('[data-id]')].map((x) => {
        const b = x.getBoundingClientRect()
        return { id: x.dataset.id!, top: (b.top - r.top) / k, bottom: (b.bottom - r.top) / k, left: (b.left - r.left) / k, right: (b.right - r.left) / k }
      })
    },
    changed: touch,
    room: (y) => { inkEnd = y; size() },
    tapped: (x, y) => {
      const hit = document.elementFromPoint(x, y)
      const press = hit?.closest<HTMLElement>('input[type=checkbox], button')
      if (press) return press.click()
      const at = ed.view.posAtCoords({ left: x, top: y })
      ed.chain().focus(at ? at.pos : 'end').run()
    },
  })
  pad.load(ink.map((d): Stroke[] => JSON.parse(d?.s ?? '[]')))

  // The page keeps one width everywhere, so ink and text can never drift apart. Small screens show it scaled.
  function size() {
    const k = Math.max(0.6, Math.min(1, el.stage.clientWidth / PAGE))
    if (k !== pad.k) pad.fit(k)
    const h = Math.max(el.doc.offsetHeight, inkEnd + 360, el.scroller.clientHeight / k - 40)
    el.host.style.transform = k === 1 ? '' : `scale(${k})`
    el.host.style.height = `${h}px`
    el.stage.style.height = `${h * k}px`
    pad.layer.height(h)
  }
  let frame = 0
  function settle() {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => { pad.place(); size() })
  }
  const seen = new ResizeObserver(settle)
  seen.observe(el.doc)
  seen.observe(el.stage)
  settle()

  const hide = () => document.hidden && save()
  addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', hide)
  const unwatch = store().watch(key, (d: Doc | undefined) => {
    if (!d || d.by === HERE || d.u <= last || gone) return
    if (dirty) ui.clash()
    else ui.stale()
  })
  return {
    ed, pad,
    get look() { return look },
    setLook(l) { look = { ...look, ...l }; touch() },
    flush: save,
    drop() { clearTimeout(timer); dirty = false },
    close() {
      save()
      gone = true
      unwatch()
      cancelAnimationFrame(frame)
      seen.disconnect()
      removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', hide)
      pad.destroy()
      ed.destroy()
    },
  }
}

