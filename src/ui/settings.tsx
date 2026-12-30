import { useRef, useState } from 'preact/hooks'
import { signOutNow } from '../auth'
import { LOCAL } from '../config'
import { clock, layWeek, span, toMin } from '../schedule'
import { plan, saveBlocks, saveSettings, say, settings, shownWeek } from '../state'
import { type Doc, saving, store } from '../store'
import { BACKS, TONES } from '../theme'
import type { Settings } from '../types'
import { Button, Field, Group, Pick, Sheet, Switch } from './bits'
import { WIDGETS } from './today'

const DAYS: [number, string][] = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']]
const IDS = /^(settings|plan|log|notes|brain|cards|cal|(note|ink|img)-[\w-]+)$/

/** Reads a backup or plan file. Anything that is not one of the app's own documents stops the import. */
export function readBackup(text: string): Record<string, Doc> {
  const j = JSON.parse(text)
  if (j?.v !== 1 || !j.docs || typeof j.docs !== 'object') throw new Error('This is not a study desk file.')
  for (const [id, d] of Object.entries(j.docs)) if (!IDS.test(id) || !d || typeof d !== 'object' || Array.isArray(d)) throw new Error(`Unknown part in the file: ${id}`)
  return j.docs
}

function Backup() {
  const file = useRef<HTMLInputElement>(null)
  const [ask, setAsk] = useState<Record<string, Doc> | null>(null)
  const [busy, setBusy] = useState(false)
  const download = async () => {
    setBusy(true)
    try {
      const docs = await store().all()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ v: 1, at: new Date().toISOString(), docs })], { type: 'application/json' }))
      a.download = `study-desk-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60e3)
    } catch (e: any) { say(`No backup made: ${e.message}`) }
    setBusy(false)
  }
  const load = async (f?: File) => {
    if (!f) return
    try { setAsk(readBackup(await f.text())) } catch (e: any) { say(e instanceof SyntaxError ? 'This file cannot be read.' : e.message) }
  }
  const restore = async () => {
    const docs = Object.entries(ask!)
    setAsk(null)
    setBusy(true)
    try {
      for (let i = 0; i < docs.length; i += 10) await Promise.all(docs.slice(i, i + 10).map(([id, d]) => store().put(id, d)))
      say('Restored')
    } catch (e: any) { say(`Restore stopped: ${e.message}`) }
    setBusy(false)
  }
  const names = ask && Object.keys(ask)
  return (
    <section class="panel set">
      <h2>Backup</h2>
      <p class="soft">Your work is saved to your private database as you go. A backup file is a second copy that you keep yourself.</p>
      <div class="row-btns"><Button disabled={busy} onClick={download}>Download backup</Button><Button disabled={busy} onClick={() => file.current!.click()}>Restore from file</Button></div>
      <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={(e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
      {names && <Sheet title="Restore this file?" close={() => setAsk(null)}>
        <p>It replaces {[names.includes('plan') && 'the plan', names.includes('settings') && 'settings', names.includes('log') && 'study time', names.includes('brain') && 'the Brain map', names.some((n) => n.startsWith('note-')) && `${names.filter((n) => n.startsWith('note-')).length} notes`].filter(Boolean).join(', ') || 'parts of your data'}. What is not in the file stays as it is. This cannot be undone, so download a backup first if you are not sure.</p>
        <div class="row-btns"><Button strong onClick={restore}>Restore</Button><Button onClick={() => setAsk(null)}>Cancel</Button></div>
      </Sheet>}
    </section>
  )
}

export default function SettingsPage() {
  const s = settings.value
  const set = (part: Partial<Settings>) => void saveSettings(part)
  const block = (i: number, part: Partial<Settings['blocks'][0]>) => void saveBlocks(s.blocks.map((b, j) => (j === i ? { ...b, ...part } : b)))
  const day = s.blocks.reduce((n, b) => n + b.m, 0)
  const spare = layWeek(plan.value, s, shownWeek.value).over.reduce((n, x) => n + x.m, 0)
  const shift = (i: number, by: number) => { const l = [...s.widgets]; [l[i], l[i + by]] = [l[i + by], l[i]]; set({ widgets: l }) }
  return (
    <main class="page">
      <header><div><h1>Settings</h1><p>Changes are saved at once, on every device.</p></div></header>
      <div class="cols sets">
        <section class="panel set">
          <h2>Look</h2>
          <Group name="Light or dark"><Pick name="Light or dark" value={s.theme} of={[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]} set={(theme) => set({ theme })} /></Group>
          <Group name="Accent"><div class="tones" role="radiogroup" aria-label="Accent">{['ink', ...Object.keys(TONES)].map((c) => <button type="button" role="radio" aria-checked={s.accent === c} aria-label={c === 'ink' ? 'Black and white' : c} data-tone={c === 'ink' ? undefined : c} class={`${s.accent === c ? 'on' : ''}${c === 'ink' ? ' ink' : ''}`} onClick={() => set({ accent: c })} />)}</div></Group>
          <Group name="Background"><div class="backs" role="radiogroup" aria-label="Background">{BACKS.map(([id, t]) => <button type="button" role="radio" aria-checked={s.back === id} class={s.back === id ? 'on' : ''} onClick={() => set({ back: id })}><i data-face={id} />{t}</button>)}</div></Group>
          <Group name="Panels"><Pick name="Panels" value={s.look} of={[['flat', 'Flat'], ['line', 'Border'], ['shadow', 'Shadow'], ['glass', 'Liquid glass']]} set={(look) => set({ look })} /></Group>
          <Field name={`Corners, ${s.round}`}><input type="range" min={0} max={28} value={s.round} onChange={(e) => set({ round: Number(e.currentTarget.value) })} /></Field>
          <Field name={`Text size, ${s.size}`}><input type="range" min={14} max={21} value={s.size} onChange={(e) => set({ size: Number(e.currentTarget.value) })} /></Field>
          <Group name="Break strip"><Pick name="Break strip" value={s.strip} of={[['left', 'Left side'], ['right', 'Right side']]} set={(strip) => set({ strip })} /></Group>
          <Switch name="Cool mode" hint="No glass blur, no party animation. Least power." on={s.cool} set={(cool) => set({ cool })} />
          <Switch name="Party when a goal is reached" on={s.party} set={(party) => set({ party })} />
        </section>
        <section class="panel set">
          <h2>Study time</h2>
          <Field name="First day of the plan"><input type="date" value={s.start} onChange={(e) => e.currentTarget.value && set({ start: e.currentTarget.value })} /></Field>
          <Group name="Study days"><div class="pick" role="group" aria-label="Study days">{DAYS.map(([d, t]) => <button type="button" aria-pressed={s.days.includes(d)} class={s.days.includes(d) ? 'on' : ''} onClick={() => set({ days: s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d] })}>{t}</button>)}</div></Group>
          <div class="field"><span>Time blocks on a study day</span>
            {s.blocks.map((b, i) => <div class="block" key={i}>
              <input type="time" aria-label="Starts" value={b.s} onChange={(e) => e.currentTarget.value && block(i, { s: e.currentTarget.value })} />
              <input type="number" aria-label="Minutes" min={5} max={600} step={5} value={b.m} onChange={(e) => block(i, { m: Math.min(600, Math.max(5, Number(e.currentTarget.value) || 5)) })} />
              <select aria-label="Used for" value={b.q} onChange={(e) => block(i, { q: e.currentTarget.value as 'learn' | 'make' })}><option value="learn">Learning</option><option value="make">Building</option></select>
              <Button i="trash" label={`Remove the block at ${b.s}`} onClick={() => { const old = s.blocks; void saveBlocks(old.filter((_, j) => j !== i)); say('Block removed', () => saveBlocks(old)) }} />
            </div>)}
            <small>{span(day)} a day, {span(day * s.days.length)} a week. {spare ? `${span(spare)} of week ${shownWeek.value} does not fit.` : `Everything in week ${shownWeek.value} fits.`}</small>
          </div>
          <Button i="plus" onClick={() => { const end = Math.max(420, ...s.blocks.map((b) => toMin(b.s) + b.m + 10)); void saveBlocks([...s.blocks, { s: clock(Math.min(end, 1380)), m: 45, q: 'learn' }]) }}>Add block</Button>
          <Group name="Break lengths, in minutes"><div class="three">{[0, 1, 2].map((i) => <input type="number" aria-label={`Break ${i + 1}`} min={1} max={120} value={s.breaks[i]} onChange={(e) => set({ breaks: s.breaks.map((b, j) => (j === i ? Math.min(120, Math.max(1, Number(e.currentTarget.value) || 5)) : b)) })} />)}</div></Group>
          <Field name="Your goal, shown on Today"><input value={s.goal} onChange={(e) => set({ goal: e.currentTarget.value.trim() })} /></Field>
        </section>
        <section class="panel set">
          <h2>Reminders</h2>
          <Field name="Morning email with the plan of the day"><input type="time" value={s.mail} onChange={(e) => e.currentTarget.value && set({ mail: e.currentTarget.value })} /></Field>
          <Switch name="Email before each block" hint="10 minutes before, next to the notification from Google Calendar." on={s.mailBlocks} set={(mailBlocks) => set({ mailBlocks })} />
          <p class="soft">Google Calendar sends these. After a change here, open Calendar and send the plan again.</p>
          <a class="btn" href="#/calendar">Open Calendar</a>
        </section>
        <section class="panel set">
          <h2>Today page</h2>
          <ul class="rows plainrows">{s.widgets.filter((k) => WIDGETS[k]).map((k, i, all) => <li><Switch name={WIDGETS[k][0]} on={!s.hidden.includes(k)} set={(on) => set({ hidden: on ? s.hidden.filter((x) => x !== k) : [...s.hidden, k] })} /><Button i="up" label={`Move ${WIDGETS[k][0]} up`} disabled={!i} onClick={() => shift(i, -1)} /><Button i="down" label={`Move ${WIDGETS[k][0]} down`} disabled={i === all.length - 1} onClick={() => shift(i, 1)} /></li>)}</ul>
        </section>
        <section class="panel set">
          <h2>Pencil</h2>
          <Switch name="Hold the Pencil still to open the tools" on={s.holdTools} set={(holdTools) => set({ holdTools })} />
          <Switch name="Draw with a finger" hint="Off: a finger scrolls and selects, only the Pencil draws." on={s.finger} set={(finger) => set({ finger })} />
          <Switch name="Handwriting to text" hint="Leaves the Pencil to iPadOS Scribble while you are typing in a note." on={s.scribble} set={(scribble) => set({ scribble })} />
          <a class="btn" href="#/pencil">Check my Pencil</a>
        </section>
        <Backup />
        {!LOCAL && <section class="panel set"><h2>Account</h2><p class="soft">{saving.value ? 'Some changes are still on their way to your database. Stay signed in until everything is saved.' : 'Signing out also removes the copy kept on this device for offline use.'}</p><Button disabled={saving.value > 0} onClick={signOutNow}>Sign out</Button></section>}
      </div>
    </main>
  )
}
