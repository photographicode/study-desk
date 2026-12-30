import { useEffect, useRef, useState } from 'preact/hooks'
import { Button } from '../ui/bits'

const TESTS: [string, string][] = [
  ['pen', 'Pencil touches the screen'],
  ['pressure', 'Pressure: press lightly, then hard'],
  ['tilt', 'Tilt: lay the Pencil on its side'],
  ['hover', 'Hover: hold the tip just above the box'],
  ['roll', 'Roll: turn the Pencil in your fingers (Pencil Pro)'],
  ['squeeze', 'Squeeze or double tap: do it over the box'],
  ['palm', 'Palm: rest your hand on the box while you draw'],
]

/** Shows exactly what this browser tells a web page about the Pencil. */
export default function Check() {
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState<Record<string, string>>({})
  const [last, setLast] = useState<string[]>([])
  useEffect(() => {
    const el = box.current!
    let lo = 1, hi = 0, flat = 90, roll0: number | undefined, penAt = 0, frame = 0
    const got: Record<string, string> = {}
    const lines: string[] = []
    const note = (k: string, v: string) => { got[k] = v }
    const show = () => { frame ||= requestAnimationFrame(() => { frame = 0; setSeen({ ...got }); setLast([...lines]) }) }
    const f = (n?: number) => (n === undefined ? 'none' : Math.round(n * 100) / 100)
    const pointer = (e: PointerEvent) => {
      const roll = (e as any).twist as number | undefined
      if (e.type !== 'pointermove' || lines.length < 1) lines.unshift(`${e.type} ${e.pointerType} button ${e.button} pressure ${f(e.pressure)} altitude ${f((e as any).altitudeAngle)} twist ${f(roll)}`)
      lines.length = Math.min(lines.length, 12)
      if (e.pointerType === 'touch' && performance.now() - penAt < 300) note('palm', 'A touch arrived while the Pencil was down. Notes ignore it.')
      if (e.pointerType !== 'pen') return show()
      if (e.buttons || e.type === 'pointerdown') {
        penAt = performance.now()
        note('pen', 'Works')
        lo = Math.min(lo, e.pressure); hi = Math.max(hi, e.pressure)
        if (hi - lo > 0.2) note('pressure', `Works, from ${f(lo)} to ${f(hi)}`)
        const a = (e as any).altitudeAngle
        if (a !== undefined) { flat = Math.min(flat, (a * 180) / Math.PI); if (flat < 40) note('tilt', `Works, down to ${Math.round(flat)} degrees`) }
        if (e.button > 0) note('squeeze', `Arrived as button ${e.button}`)
      } else if (e.type === 'pointermove') note('hover', 'Works')
      if (roll) { roll0 ??= roll; if (Math.abs(roll - roll0) > 8) note('roll', 'Works') }
      show()
    }
    const other = (e: Event) => {
      if (performance.now() - penAt < 60_000 && !(e as any).pointerType) { note('squeeze', `Arrived as ${e.type}`); lines.unshift(e.type); show() }
    }
    const stop = (e: Event) => e.preventDefault()
    const moves = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const
    moves.forEach((n) => el.addEventListener(n, pointer))
    el.addEventListener('touchstart', stop, { passive: false })
    const odd = ['keydown', 'contextmenu', 'wheel', 'gesturestart', 'auxclick']
    odd.forEach((n) => addEventListener(n, other))
    return () => { cancelAnimationFrame(frame); odd.forEach((n) => removeEventListener(n, other)) }
  }, [])
  return (
    <main class="page">
      <header><div><h1>Pencil check</h1><p>Use the Pencil in the box. The list fills in with what this browser passes on to web pages.</p></div><Button i="back" onClick={() => history.back()}>Back</Button></header>
      <div ref={box} class="panel" style={{ height: '320px', marginTop: '20px', touchAction: 'none', userSelect: 'none', overflow: 'hidden', font: '450 13px/1.6 var(--mono)', boxShadow: 'inset 0 0 0 2px var(--ink)' }}>{last.map((l) => <div>{l}</div>)}</div>
      <ul class="rows" style={{ marginTop: '20px' }}>{TESTS.map(([k, t]) => <li><b>{t}</b><span class={seen[k] ? '' : 'soft'}>{seen[k] ?? 'Nothing yet'}</span></li>)}</ul>
    </main>
  )
}
