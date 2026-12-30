import { Extension, InputRule, mergeAttributes, Node, wrappingInputRule, type Editor } from '@tiptap/core'
import Highlight from '@tiptap/extension-highlight'
import { OrderedList, TaskItem, TaskList } from '@tiptap/extension-list'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { TableCell, TableHeader, TableKit } from '@tiptap/extension-table'
import TextAlign from '@tiptap/extension-text-align'
import { BackgroundColor, Color, FontFamily, FontSize, LineHeight, TextStyle } from '@tiptap/extension-text-style'
import UniqueID from '@tiptap/extension-unique-id'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
import { uid } from '../state'
import { store } from '../store'

export const LOOKS: [string, string][] = [['fill', 'Filled'], ['line', 'Border'], ['shadow', 'Shadow'], ['fade', 'Gradient'], ['glass', 'Glass']]

/** Numbered lists that also start from `1)`, `a.`, `A.`, `i.` and `I.`, and keep that style on every next line. */
const Numbered = OrderedList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      mark: { default: null, parseHTML: (e) => e.getAttribute('data-mark'), renderHTML: (a) => (a.mark ? { 'data-mark': a.mark } : {}) },
    }
  },
  addInputRules() {
    return [
      wrappingInputRule({
        find: /^(\d+|[aAiI])([.)])\s$/,
        type: this.type,
        getAttributes: (m) => ({ start: /\d/.test(m[1]) ? Number(m[1]) : 1, type: /\d/.test(m[1]) ? null : m[1], mark: m[2] === ')' ? ')' : null }),
        joinPredicate: (m, node) => !node.attrs.type && node.childCount + node.attrs.start === Number(m[1]),
      }),
    ]
  },
})

/** Paragraph indent, for text outside lists. Tab and Shift+Tab work as in Google Docs. */
const Indent = Extension.create({
  name: 'indent',
  priority: 50,
  addGlobalAttributes() {
    return [{ types: ['paragraph', 'heading'], attributes: { indent: { default: 0, parseHTML: (e) => Number(e.getAttribute('data-indent')) || 0, renderHTML: (a) => (a.indent ? { 'data-indent': a.indent, style: `margin-left:${a.indent * 2}em` } : {}) } } }]
  },
  addKeyboardShortcuts() {
    return { Tab: () => indent(this.editor, 1), 'Shift-Tab': () => indent(this.editor, -1) }
  },
})
export function indent(e: Editor, by: 1 | -1): boolean {
  for (const item of ['listItem', 'taskItem'])
    if (e.isActive(item)) return by > 0 ? e.chain().focus().sinkListItem(item).run() : e.chain().focus().liftListItem(item).run()
  return e.chain().focus().command(({ tr, state }) => {
    state.doc.nodesBetween(state.selection.from, state.selection.to, (n, pos) => {
      if (n.type.name === 'paragraph' || n.type.name === 'heading') tr.setNodeAttribute(pos, 'indent', Math.max(0, Math.min(8, n.attrs.indent + by)))
    })
    return true
  }).run()
}

/** A framed area that can hold any other content. */
const Box = Node.create({
  name: 'box',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({
    tone: { default: 'stone', parseHTML: (e) => e.getAttribute('data-tone'), renderHTML: (a) => ({ 'data-tone': a.tone }) },
    look: { default: 'fill', parseHTML: (e) => e.getAttribute('data-look'), renderHTML: (a) => ({ 'data-look': a.look }) },
  }),
  parseHTML: () => [{ tag: 'div[data-box]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-box': '', class: 'box' }), 0],
})
export function setBox(e: Editor, part: { tone?: string; look?: string }) {
  if (e.isActive('box')) e.chain().focus().updateAttributes('box', part).run()
  else e.chain().focus().wrapIn('box', part).run()
}

/** Pulls the lower edge of a drawing space, or the side of a picture. Touches with `.no-ink` never draw. */
function grip(dom: HTMLElement, moved: (dx: number, dy: number, done: boolean) => void) {
  const g = document.createElement('div')
  g.className = 'grip no-ink'
  g.contentEditable = 'false'
  g.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    g.setPointerCapture(e.pointerId)
    const k = dom.getBoundingClientRect().width / dom.offsetWidth || 1
    const { clientX: x, clientY: y } = e
    const go = (m: PointerEvent) => moved((m.clientX - x) / k, (m.clientY - y) / k, false)
    g.addEventListener('pointermove', go)
    g.addEventListener('lostpointercapture', (m) => { g.removeEventListener('pointermove', go); moved((m.clientX - x) / k, (m.clientY - y) / k, true) }, { once: true })
  })
  dom.append(g)
}

/** Empty room inside the text for a drawing. The drawing itself lives in the ink layer and moves with this block. */
const Sketch = Node.create({
  name: 'sketch',
  group: 'block',
  atom: true,
  addAttributes: () => ({ h: { default: 320, parseHTML: (e) => Number(e.getAttribute('data-h')) || 320, renderHTML: (a) => ({ 'data-h': a.h }) } }),
  parseHTML: () => [{ tag: 'div[data-sketch]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-sketch': '' })],
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('div')
      dom.className = 'sketch'
      let h = node.attrs.h
      const show = (n: typeof node) => { dom.dataset.id = n.attrs.id; h = n.attrs.h; dom.style.height = `${h}px` }
      show(node)
      grip(dom, (_, dy, done) => {
        const v = Math.round(Math.max(90, Math.min(2400, h + dy)))
        dom.style.height = `${v}px`
        if (done) editor.commands.command(({ tr }) => { tr.setNodeAttribute(getPos()!, 'h', v); return true })
      })
      return { dom, update: (n) => n.type.name === 'sketch' && (show(n), true), ignoreMutation: () => true }
    }
  },
})

/** Pictures are kept in their own records, so a note stays small. `src` is `img:<id>`. */
const Picture = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    src: { default: '' },
    alt: { default: '' },
    w: { default: 100, parseHTML: (e) => Number(e.getAttribute('data-w')) || 100, renderHTML: (a) => ({ 'data-w': a.w }) },
  }),
  parseHTML: () => [{ tag: 'img[src^="img:"]' }],
  renderHTML: ({ HTMLAttributes }) => ['img', HTMLAttributes],
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('figure')
      dom.className = 'picture'
      const img = document.createElement('img')
      dom.append(img)
      let w = node.attrs.w
      const show = (n: typeof node) => { dom.dataset.id = n.attrs.id; w = n.attrs.w; dom.style.width = `${w}%`; img.alt = n.attrs.alt }
      show(node)
      store().get(node.attrs.src.replace(':', '-')).then((d) => {
        if (d?.d) img.src = d.d
        else dom.classList.add('gone')
      }, () => dom.classList.add('gone'))
      grip(dom, (dx, _, done) => {
        const v = Math.round(Math.max(15, Math.min(100, w + (dx / (dom.parentElement?.offsetWidth || 700)) * 100)))
        dom.style.width = `${v}%`
        if (done) editor.commands.command(({ tr }) => { tr.setNodeAttribute(getPos()!, 'w', v); return true })
      })
      return { dom, update: (n) => n.type.name === 'image' && n.attrs.src === node.attrs.src && (show(n), true), ignoreMutation: () => true }
    }
  },
})

/** Shrinks a picture until it fits one database record, saves it and returns its address. */
export async function keepPicture(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file)
  let side = Math.min(1800, Math.max(bmp.width, bmp.height))
  for (;;) {
    const f = side / Math.max(bmp.width, bmp.height)
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * f)
    c.height = Math.round(bmp.height * f)
    const g = c.getContext('2d')!
    g.drawImage(bmp, 0, 0, c.width, c.height)
    let d = c.toDataURL('image/webp', 0.82)
    if (!d.startsWith('data:image/webp')) {
      // Safari cannot write WebP. JPEG has no transparency, so put white behind it.
      g.globalCompositeOperation = 'destination-over'
      g.fillStyle = '#fff'
      g.fillRect(0, 0, c.width, c.height)
      d = c.toDataURL('image/jpeg', 0.82)
    }
    if (d.length < 900_000) {
      const id = uid()
      // Not awaited: offline the write finishes later, but the picture is already kept on this device.
      store().put(`img-${id}`, { d }).catch(() => {})
      return `img:${id}`
    }
    side = Math.round(side * 0.8)
  }
}
export async function addPictures(e: Editor, files: Iterable<File>) {
  for (const f of files) if (f.type.startsWith('image/')) {
    const src = await keepPicture(f)
    e.chain().focus().insertContent([{ type: 'image', attrs: { src, alt: f.name.replace(/\.\w+$/, '') } }, { type: 'paragraph' }]).run()
  }
}

const toneAttr = { tone: { default: null, parseHTML: (e: HTMLElement) => e.getAttribute('data-tone'), renderHTML: (a: Record<string, any>) => (a.tone ? { 'data-tone': a.tone } : {}) } }

/** `"` and a space at the start of a line also begins a quote, next to the usual `>`. */
const Quick = Extension.create({
  name: 'quick',
  addInputRules() {
    return [new InputRule({ find: /^["“]\s$/, handler: ({ range, chain }) => { chain().deleteRange(range).setBlockquote().run() } })]
  },
})

export const kit = (hint: string) => [
  StarterKit.configure({
    orderedList: false,
    link: { openOnClick: false, autolink: true, defaultProtocol: 'https', protocols: ['http', 'https', 'mailto'], HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } },
  }),
  Numbered, TaskList, TaskItem.configure({ nested: true }),
  TextStyle, Color, BackgroundColor, FontFamily, FontSize, LineHeight.configure({ types: ['paragraph', 'heading'] }),
  Highlight.configure({ multicolor: true }), Subscript, Superscript,
  TextAlign.configure({ types: ['paragraph', 'heading'] }),
  TableKit.configure({ table: { resizable: true, cellMinWidth: 60 }, tableCell: false, tableHeader: false }),
  TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...toneAttr } } }),
  TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...toneAttr } } }),
  Box, Sketch, Picture, Indent, Quick,
  UniqueID.configure({ types: ['paragraph', 'heading', 'codeBlock', 'image', 'sketch'], generateID: () => uid() }),
  Placeholder.configure({ placeholder: hint }),
  CharacterCount,
]
