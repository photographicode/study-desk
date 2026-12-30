import { signal } from '@preact/signals'
import { useEffect, useState } from 'preact/hooks'
import { log, plan, settings, startLesson, stopLesson } from '../state'
import { hm } from './bits'

type Rest = { end: number; l?: string }
const KEY = 'study-desk/break'
const saved: Rest | null = JSON.parse(localStorage.getItem(KEY) ?? 'null')
export const rest = signal<Rest | null>(saved)
const keep = (r: Rest | null) => {
  rest.value = r
  if (r) localStorage.setItem(KEY, JSON.stringify(r))
  else localStorage.removeItem(KEY)
}

let sound: AudioContext | undefined
export async function takeBreak(min: number) {
  // Sound must be prepared inside the tap, or Safari keeps it silent.
  sound ??= new AudioContext()
  void sound.resume()
  const l = log.value.live?.l
  keep({ end: Date.now() + min * 60e3, l })
  if (l) await stopLesson()
}
function chime() {
  if (!sound) return
  for (const [i, hz] of [523, 659].entries()) {
    const o = sound.createOscillator()
    const g = sound.createGain()
    const t = sound.currentTime + i * 0.35
    o.frequency.value = hz
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.18, t + 0.03)
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2)
    o.connect(g).connect(sound.destination)
    o.start(t)
    o.stop(t + 1.3)
  }
}

/** The whole screen goes black until the break is over. */
export function BreakScreen() {
  const r = rest.value!
  const [left, setLeft] = useState(() => r.end - Date.now())
  useEffect(() => {
    let done = false
    let t = 0
    const run = () => {
      clearTimeout(t)
      const ms = r.end - Date.now()
      setLeft(ms)
      if (ms <= 0 && !done) {
        done = true
        chime()
      }
      if (!document.hidden) t = window.setTimeout(run, ms > 0 ? (ms % 1000) + 20 : 60e3)
    }
    run()
    document.addEventListener('visibilitychange', run)
    return () => {
      clearTimeout(t)
      document.removeEventListener('visibilitychange', run)
    }
  }, [r.end])
  const s = Math.max(0, Math.ceil(left / 1000))
  const lesson = r.l && plan.value.lessons[r.l]?.t
  const over = left <= 0
  const end = async () => {
    keep(null)
    if (r.l && plan.value.lessons[r.l]) await startLesson(r.l)
  }
  return (
    <dialog class="black" ref={(d) => { if (d && !d.open) d.showModal() }} aria-label="Break" onCancel={(e) => e.preventDefault()}>
      <p>{over ? 'Break is over' : 'Break'}</p>
      <div class="big" role="timer">{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</div>
      <p>{over ? 'Ready when you are.' : `Back at ${hm(r.end)}${lesson ? ` to ${lesson}` : ''}`}</p>
      <div class="row-btns">
        <button type="button" class="white" onClick={end}>{over && lesson ? 'Continue' : 'End break'}</button>
        <button type="button" onClick={() => keep({ ...r, end: Math.max(Date.now(), r.end) + 5 * 60e3 })}>Add 5 minutes</button>
      </div>
    </dialog>
  )
}

export function BreakStrip() {
  const b = settings.value.breaks
  return (
    <aside class="strip" aria-label="Breaks">
      <button type="button" class="word" onClick={() => takeBreak(b[0])}>Take a break</button>
      {b.map((m) => <button type="button" class="min" aria-label={`Break of ${m} minutes`} onClick={() => takeBreak(m)}>{m}</button>)}
    </aside>
  )
}
