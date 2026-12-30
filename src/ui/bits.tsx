import type { ComponentChildren, JSX } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { fromKey } from '../schedule'

const P: Record<string, string> = {
  today: 'M5 4h14v16H5zM5 9h14M9 2v4M15 2v4M9 14l2 2 4-4',
  plan: 'M4 6h9M4 12h13M4 18h6M17 5l2 2 3-4',
  notes: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5',
  calendar: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4',
  brain: 'M6 8a2 2 0 100-4 2 2 0 000 4zM18 10a2 2 0 100-4 2 2 0 000 4zM9 20a2 2 0 100-4 2 2 0 000 4zM7.8 6.6l8.3 1M7 8l1.6 8M16.6 9.6l-6 6.8',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 100-4 2 2 0 000 4zM9 19a2 2 0 100-4 2 2 0 000 4z',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14M16 5v14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1',
  open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  edit: 'M4 20l1-5L16 4l4 4L9 19z',
  back: 'M14 5l-7 7 7 7',
  next: 'M10 5l7 7-7 7',
  up: 'M5 14l7-7 7 7',
  down: 'M5 10l7 7 7-7',
  undo: 'M9 6L4 11l5 5M4 11h9a6 6 0 016 6v1',
  redo: 'M15 6l5 5-5 5M20 11h-9a6 6 0 00-6 6v1',
  bullets: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  numbers: 'M10 6h10M10 12h10M10 18h10M4 4.5L5.5 4v4M4 14.2c0-1.6 2.4-1.6 2.4 0 0 1-2.4 1.8-2.4 2.8h2.6',
  tasks: 'M3.5 6l1.8 1.8L8.5 4M3.5 16l1.8 1.8L8.5 14M12 6h8M12 16.5h8',
  quote: 'M10 7H5v6h4v1c0 2-1 3-3 3M20 7h-5v6h4v1c0 2-1 3-3 3',
  table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  left: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  center: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  right: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  justify: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  indent: 'M4 5h16M11 10h9M11 14h9M4 19h16M4 9l3.5 3L4 15',
  outdent: 'M4 5h16M11 10h9M11 14h9M4 19h16M7.5 9L4 12l3.5 3',
  spacing: 'M11 6h9M11 12h9M11 18h9M5 5v14M3 7l2-2 2 2M3 17l2 2 2-2',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  box: 'M5 5h14v14H5zM8.5 12h7',
  line: 'M4 12h16',
  clear: 'M6 5h12M12 5l-2 14M15 15l5 5M20 15l-5 5',
  pencil: 'M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4',
  sketch: 'M4 5h16v14H4zM8 14c2-5 3-5 4-2s2 2 4-2',
  ruler: 'M3 9h18v6H3zM7 9v2.5M11 9v2.5M15 9v2.5M19 9v2.5',
  lasso: 'M7 16c-3-1-4-3-4-5 0-4 4-6 9-6s9 2 9 6-4 6-9 6c-2 0-3 0-4-.6M8 14a2 2 0 100 4 2 2 0 000-4zM8 18c0 2-1 3-3 3',
  eraser: 'M9 19l-5-5L14 4l6 6-9 9zM9 9l6 6M8 19h12',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5',
  cards: 'M4 8h13v11H4zM8 5h13v11',
  spark: 'M12 3v5M12 16v5M3 12h5M16 12h5',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  cloud: 'M7 18a4 4 0 010-8 5.5 5.5 0 0110.5-1A4.5 4.5 0 0117 18z',
  bell: 'M6 17V11a6 6 0 0112 0v6l2 1H4zM10 21h4',
  tidy: 'M12 6a2 2 0 100-4 2 2 0 000 4zM5 21a2 2 0 100-4 2 2 0 000 4zM19 21a2 2 0 100-4 2 2 0 000 4zM12 6v6M12 12H5v5M12 12h7v5',
}
export const Icon = ({ n, s = 20 }: { n: string; s?: number }) => (
  <svg class="ic" width={s} height={s} viewBox="0 0 24 24" aria-hidden="true"><path d={P[n]} /></svg>
)

type Btn = JSX.IntrinsicElements['button'] & { i?: string; strong?: boolean; label?: string; on?: boolean; disabled?: boolean }
export function Button({ i, strong, label, on, children, class: cls, ...rest }: Btn) {
  return (
    <button type="button" {...rest} aria-label={label} title={label} aria-pressed={on}
      class={`btn${strong ? ' strong' : ''}${children ? '' : ' bare'}${on ? ' on' : ''} ${cls ?? ''}`}>
      {i && <Icon n={i} />}{children}
    </button>
  )
}

export const Tick = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => (
  <button type="button" role="checkbox" aria-checked={on} aria-label={label} class={`tick${on ? ' on' : ''}`} onClick={() => set(!on)}><span>{on && <Icon n="check" s={17} />}</span></button>
)

export const Bar = ({ name, value, note }: { name: string; value: number; note: string }) => {
  const pct = Math.round(Math.min(1, value) * 100)
  return (
    <div class="bar">
      <b>{name}</b>
      <div class="track" role="progressbar" aria-label={name} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-valuetext={note}>
        <div class="fill" style={{ transform: `scaleX(${Math.min(1, value)})` }} />
        <span class={pct > 12 ? 'in' : ''} style={pct > 12 ? undefined : { left: `calc(${pct}% + 10px)` }}>{pct}%</span>
      </div>
      <i>{note}</i>
    </div>
  )
}

/** A native modal dialog, so focus, Escape and the backdrop come from the browser. */
export function Sheet({ title, close, children, wide }: { title: string; close: () => void; children: ComponentChildren; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current!.showModal()
  }, [])
  return (
    <dialog ref={ref} class={`sheet${wide ? ' wide' : ''}`} aria-label={title} onClose={close} onClick={(e) => e.target === ref.current && close()}>
      <div class="sheet-in">
        <header><h2>{title}</h2><Button i="close" label="Close" onClick={close} /></header>
        {children}
      </div>
    </dialog>
  )
}

/** Button with a panel under it. The panel is a native popover: it closes itself on a tap outside. */
export function Menu({ face, label, children, cls }: { face: ComponentChildren; label: string; children: (close: () => void) => ComponentChildren; cls?: string }) {
  const btn = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const place = () => {
    const b = btn.current!.getBoundingClientRect()
    const p = box.current!
    p.showPopover()
    const h = p.offsetHeight
    const below = b.bottom + 8 + h < innerHeight || b.top < h + 8
    p.style.left = `${Math.max(8, Math.min(b.left, innerWidth - p.offsetWidth - 8))}px`
    p.style.top = `${below ? Math.min(b.bottom + 8, Math.max(8, innerHeight - h - 8)) : b.top - h - 8}px`
  }
  return (
    <>
      <button type="button" ref={btn} class={`btn ${cls ?? ''}`} aria-label={label} title={label} aria-haspopup="true" onPointerDown={(e) => e.preventDefault()} onClick={place}>{face}</button>
      <div ref={box} popover="auto" class="pop glass" onPointerDown={(e) => (e.target as Element).closest('input,select,textarea') || e.preventDefault()}>{children(() => box.current?.hidePopover())}</div>
    </>
  )
}

export const Field = ({ name, hint, children }: { name: string; hint?: string; children: ComponentChildren }) => (
  <label class="field"><span>{name}</span>{children}{hint && <small>{hint}</small>}</label>
)
/** Like Field, for a group of buttons. A label around buttons would press the first one. */
export const Group = ({ name, hint, children }: { name: string; hint?: string; children: ComponentChildren }) => (
  <div class="field"><span>{name}</span>{children}{hint && <small>{hint}</small>}</div>
)
/** A choice among a few, shown as one row of buttons. */
export function Pick<T extends string | number>({ name, value, of, set }: { name: string; value: T; of: [T, ComponentChildren][]; set: (v: T) => void }) {
  return (
    <div class="pick" role="radiogroup" aria-label={name}>
      {of.map(([v, face]) => <button type="button" role="radio" aria-checked={v === value} class={v === value ? 'on' : ''} onClick={() => set(v)}>{face}</button>)}
    </div>
  )
}
export const Switch = ({ name, hint, on, set }: { name: string; hint?: string; on: boolean; set: (v: boolean) => void }) => (
  <label class="switch"><span>{name}{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.currentTarget.checked)} /></label>
)

const urlOk = /^https?:\/\//i
/** Only web links are ever made clickable. */
export const safeUrl = (u?: string) => (u && urlOk.test(u) ? u : undefined)
export const Out = ({ url, children }: { url?: string; children: ComponentChildren }) =>
  safeUrl(url) ? <a href={url} target="_blank" rel="noopener noreferrer">{children}</a> : null

const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
const short = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const longDay = (d: Date | number) => day.format(d)
export const shortDay = (d: Date | number) => short.format(d)
export const hm = (d: Date | number) => time.format(d)
export const fromDay = (key: string) => short.format(fromKey(key))
