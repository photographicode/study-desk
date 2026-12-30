import type { Editor } from '@tiptap/core'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { inkOn } from '../ink/tools'
import { saveSettings, settings } from '../state'
import { TONES } from '../theme'
import { Button, Field, Icon, Menu, Pick, safeUrl, Sheet } from '../ui/bits'
import { addPictures, indent, LOOKS, setBox } from './kit'
import type { Open } from './open'

const FONTS: [string, string, string][] = [['', 'Sans', 'var(--sans)'], ['var(--serif)', 'Serif', 'var(--serif)'], ['var(--mono)', 'Mono', 'var(--mono)']]
const BLOCKS: [string, string, (e: Editor) => void][] = [
  ['p', 'Normal text', (e) => e.chain().focus().setParagraph().run()],
  ...[1, 2, 3, 4].map((l): [string, string, (e: Editor) => void] => [`h${l}`, `Heading ${l}`, (e) => e.chain().focus().setHeading({ level: l as 1 }).run()]),
]
const LISTS: [string, { type: string | null; mark: string | null }][] = [['1.  2.  3.', { type: null, mark: null }], ['1)  2)  3)', { type: null, mark: ')' }], ['a.  b.  c.', { type: 'a', mark: null }], ['A.  B.  C.', { type: 'A', mark: null }], ['i.  ii.  iii.', { type: 'i', mark: null }], ['I.  II.  III.', { type: 'I', mark: null }]]
const tones = Object.keys(TONES)

/** Redraws at most once per frame while the note changes. */
function useNote(ed: Editor) {
  const [, set] = useState(0)
  useEffect(() => {
    let f = 0
    const go = () => { f ||= requestAnimationFrame(() => { f = 0; set((n) => n + 1) }) }
    ed.on('transaction', go)
    ed.on('focus', go)
    return () => { cancelAnimationFrame(f); ed.off('transaction', go); ed.off('focus', go) }
  }, [ed])
}

const Swatches = ({ prefix, now, set, none }: { prefix: string; now?: string; set: (v: string) => void; none: string }) => (
  <div class="tones">
    <button type="button" class={`none${now ? '' : ' on'}`} onClick={() => set('')}>{none}</button>
    {tones.map((t) => <button type="button" aria-label={t} title={t} class={now === `var(--${prefix}-${t})` || now === t ? 'on' : ''} style={{ '--c': `var(--${prefix}-${t})` }} onClick={() => set(prefix === 'c' ? t : `var(--${prefix}-${t})`)} />)}
  </div>
)

function LinkForm({ ed, close }: { ed: Editor; close: () => void }) {
  const [url, setUrl] = useState<string>(ed.getAttributes('link').href ?? '')
  const full = /^(https?:|mailto:)/i.test(url) ? url : url && `https://${url}`
  const ok = !!safeUrl(full) || /^mailto:[^\s]+@/i.test(full)
  const save = () => {
    close()
    const c = ed.chain().focus().extendMarkRange('link')
    if (ed.state.selection.empty && !ed.isActive('link')) c.insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: full } }] }).run()
    else c.setLink({ href: full }).run()
  }
  return (
    <Sheet title="Link" close={close}>
      <form onSubmit={(e) => { e.preventDefault(); if (ok) save() }}>
        <Field name="Address"><input autofocus inputMode="url" placeholder="https://" value={url} onInput={(e) => setUrl(e.currentTarget.value.trim())} /></Field>
      </form>
      <div class="row-btns"><Button strong disabled={!ok} onClick={save}>Save link</Button></div>
    </Sheet>
  )
}

export function Bar({ note, extra }: { note: Open; extra: (ed: Editor, close: () => void) => ComponentChildren }) {
  const { ed } = note
  useNote(ed)
  const [link, setLink] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const run = () => ed.chain().focus()
  const is = (n: string, a?: object) => ed.isActive(n, a)
  const T = (p: { i?: string; n: string; on?: boolean; go: () => unknown; off?: boolean; children?: ComponentChildren }) => (
    <button type="button" class={`t${p.on ? ' on' : ''}`} aria-label={p.n} title={p.n} aria-pressed={p.on} disabled={p.off} onPointerDown={(e) => e.preventDefault()} onClick={() => p.go()}>{p.i ? <Icon n={p.i} /> : p.children}</button>
  )
  const block = [1, 2, 3, 4].find((l) => is('heading', { level: l }))
  const style = ed.getAttributes('textStyle')
  const size = parseInt(style.fontSize) || (block ? [0, 30, 24, 20, 17][block] : 17)
  const setSize = (n: number) => run().setFontSize(`${Math.max(9, Math.min(96, n))}px`).run()
  const align = ['center', 'right', 'justify'].find((a) => ed.isActive({ textAlign: a })) ?? 'left'
  const high = ed.getAttributes('highlight').color as string | undefined
  const spacing = (v: string | null) => run().updateAttributes('paragraph', { lineHeight: v }).updateAttributes('heading', { lineHeight: v }).run()
  return (
    <div class="docbar" role="toolbar" aria-label="Text formatting">
      <div class="docrow">
        <Menu cls="sel" label="Text style" face={<>{block ? `Heading ${block}` : 'Normal text'}<Icon n="down" s={14} /></>}>
          {(close) => BLOCKS.map(([k, n, go]) => <button type="button" class={`item prose-${k}${(block ? `h${block}` : 'p') === k ? ' on' : ''}`} onClick={() => { go(ed); close() }}>{n}</button>)}
        </Menu>
        <Menu cls="sel" label="Font" face={<>{FONTS.find((f) => f[0] === (style.fontFamily ?? ''))?.[1] ?? 'Font'}<Icon n="down" s={14} /></>}>
          {(close) => FONTS.map(([v, n, css]) => <button type="button" class="item" style={{ fontFamily: css }} onClick={() => { v ? run().setFontFamily(v).run() : run().unsetFontFamily().run(); close() }}>{n}</button>)}
        </Menu>
        <span class="stepper"><T n="Smaller text" i="minus" go={() => setSize(size - 1)} /><b aria-label={`Text size ${size}`}>{size}</b><T n="Larger text" i="plus" go={() => setSize(size + 1)} /></span>
        <hr />
        <T n="Bold" on={is('bold')} go={() => run().toggleBold().run()}><b>B</b></T>
        <T n="Italic" on={is('italic')} go={() => run().toggleItalic().run()}><i>I</i></T>
        <T n="Underline" on={is('underline')} go={() => run().toggleUnderline().run()}><u>U</u></T>
        <T n="Strikethrough" on={is('strike')} go={() => run().toggleStrike().run()}><s>S</s></T>
        <Menu cls="t" label="Text colour" face={<span class="a" style={{ '--c': style.color || 'var(--ink)' }}>A</span>}>
          {(close) => <Swatches prefix="t" now={style.color} none="Default" set={(v) => { v ? run().setColor(v).run() : run().unsetColor().run(); close() }} />}
        </Menu>
        <Menu cls="t" label="Highlight colour" face={<span class="a h" style={{ '--c': high || 'var(--h-ochre)' }}>A</span>}>
          {(close) => <Swatches prefix="h" now={high} none="None" set={(v) => { v ? run().setHighlight({ color: v }).run() : run().unsetHighlight().run(); close() }} />}
        </Menu>
        <T n="Link" i="link" on={is('link')} go={() => setLink(true)} />
        <hr />
        <T n="Bulleted list" i="bullets" on={is('bulletList')} go={() => run().toggleBulletList().run()} />
        <T n="Numbered list" i="numbers" on={is('orderedList')} go={() => run().toggleOrderedList().run()} />
        <Menu cls="t slim" label="Numbering style" face={<Icon n="down" s={12} />}>
          {(close) => LISTS.map(([n, a]) => { const now = is('orderedList') ? ed.getAttributes('orderedList') : null; return <button type="button" class={`item${now && (now.type ?? null) === a.type && (now.mark ?? null) === a.mark ? ' on' : ''}`} onClick={() => { (now ? run() : run().toggleOrderedList()).updateAttributes('orderedList', a).run(); close() }}>{n}</button> })}
        </Menu>
        <T n="Checklist" i="tasks" on={is('taskList')} go={() => run().toggleTaskList().run()} />
        <T n="Quote" i="quote" on={is('blockquote')} go={() => run().toggleBlockquote().run()} />
        <Menu cls="t" label="Align and spacing" face={<Icon n={align} />}>
          {() => <>
            <div class="docrow">{['left', 'center', 'right', 'justify'].map((a) => <T n={`Align ${a}`} i={a} on={align === a} go={() => run().setTextAlign(a).run()} />)}<hr /><T n="Less indent" i="outdent" go={() => indent(ed, -1)} /><T n="More indent" i="indent" go={() => indent(ed, 1)} /></div>
            <div class="docrow"><Icon n="spacing" />{[[null, 'Normal'], ['1.2', 'Tight'], ['2', 'Wide'], ['2.6', 'Extra']].map(([v, n]) => <button type="button" class="item" onClick={() => spacing(v)}>{n}</button>)}</div>
          </>}
        </Menu>
        <hr />
        <Menu cls="sel" label="Insert" face={<>Insert<Icon n="down" s={14} /></>}>
          {(close) => {
            const go = (f: () => unknown) => () => { close(); f() }
            return <>
              <button type="button" class="item" onClick={go(() => file.current!.click())}><Icon n="image" />Picture</button>
              <button type="button" class="item" onClick={go(() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}><Icon n="table" />Table</button>
              <button type="button" class="item" onClick={go(() => run().insertContent([{ type: 'sketch' }, { type: 'paragraph' }]).run())}><Icon n="sketch" />Drawing space</button>
              <button type="button" class="item" onClick={go(() => setBox(ed, {}))}><Icon n="box" />Box</button>
              <button type="button" class="item" onClick={go(() => run().toggleCodeBlock().run())}><Icon n="code" />Code</button>
              <button type="button" class="item" onClick={go(() => run().setHorizontalRule().run())}><Icon n="line" />Dividing line</button>
            </>
          }}
        </Menu>
        <Menu cls="t" label="More" face={<Icon n="more" />}>
          {(close) => <>
            <button type="button" class="item" onClick={() => { run().toggleSubscript().run(); close() }}><b>X<sub>2</sub></b>Subscript</button>
            <button type="button" class="item" onClick={() => { run().toggleSuperscript().run(); close() }}><b>X<sup>2</sup></b>Superscript</button>
            <button type="button" class="item" onClick={() => { run().toggleCode().run(); close() }}><Icon n="code" />Code in text</button>
            <button type="button" class="item" onClick={() => { run().unsetAllMarks().clearNodes().run(); close() }}><Icon n="clear" />Clear formatting</button>
            {extra(ed, close)}
            <div class="sub"><small>Paper</small>
              <Pick name="Paper" value={note.look.bg} of={[['plain', 'Plain'], ['lined', 'Lined'], ['grid', 'Grid'], ['dots', 'Dots']]} set={(bg) => { note.setLook({ bg }); close() }} />
              <Swatches prefix="c" now={note.look.tint} none="White" set={(tint) => { note.setLook({ tint }); close() }} />
              <small>Font for all notes</small>
              <Pick name="Font for all notes" value={settings.value.font} of={[['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']]} set={(font) => { void saveSettings({ font }); close() }} />
              <small>{ed.storage.characterCount.words()} words</small>
            </div>
          </>}
        </Menu>
        <T n="Undo typing" i="undo" off={!ed.can().undo()} go={() => run().undo().run()} />
        <T n="Redo typing" i="redo" off={!ed.can().redo()} go={() => run().redo().run()} />
        <Button class="draw" strong={inkOn.value} i="pencil" onClick={() => (inkOn.value = !inkOn.value)}>Draw</Button>
      </div>
      {is('table') && <div class="docrow second glass" aria-label="Table">
        <T n="Add row above" go={() => run().addRowBefore().run()}>Row above</T><T n="Add row below" go={() => run().addRowAfter().run()}>Row below</T>
        <T n="Add column left" go={() => run().addColumnBefore().run()}>Column left</T><T n="Add column right" go={() => run().addColumnAfter().run()}>Column right</T><hr />
        <T n="Delete row" go={() => run().deleteRow().run()}>Delete row</T><T n="Delete column" go={() => run().deleteColumn().run()}>Delete column</T><hr />
        <T n="Merge or split cells" go={() => run().mergeOrSplit().run()}>Merge or split</T><T n="Header row" go={() => run().toggleHeaderRow().run()}>Header row</T>
        <Menu cls="t" label="Cell colour" face="Cell colour">{(close) => <Swatches prefix="c" now={ed.getAttributes('tableCell').tone} none="None" set={(t) => { run().setCellAttribute('tone', t || null).run(); close() }} />}</Menu><hr />
        <T n="Delete table" i="trash" go={() => run().deleteTable().run()} />
      </div>}
      {is('box') && <div class="docrow second glass" aria-label="Box">
        {LOOKS.map(([k, n]) => <T n={n} on={is('box', { look: k })} go={() => setBox(ed, { look: k })}>{n}</T>)}<hr />
        <div class="tones">{tones.map((t) => <button type="button" aria-label={t} title={t} class={is('box', { tone: t }) ? 'on' : ''} style={{ '--c': `var(--${t})` }} onPointerDown={(e) => e.preventDefault()} onClick={() => setBox(ed, { tone: t })} />)}</div><hr />
        <T n="Remove box" i="trash" go={() => run().lift('box').run()} />
      </div>}
      {is('link') && <div class="docrow second glass" aria-label="Link">
        {safeUrl(ed.getAttributes('link').href) && <a class="t" href={ed.getAttributes('link').href} target="_blank" rel="noopener noreferrer"><Icon n="open" />Open link</a>}
        <T n="Edit link" go={() => setLink(true)}>Edit</T><T n="Remove link" go={() => run().extendMarkRange('link').unsetLink().run()}>Remove</T>
      </div>}
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPictures(ed, [...e.currentTarget.files!]); e.currentTarget.value = '' }} />
      {link && <LinkForm ed={ed} close={() => setLink(false)} />}
    </div>
  )
}
