export type Kind = 'course' | 'exercise' | 'build' | 'review' | 'business'
export type Lesson = {
  /** Week 1-24. */ w: number
  /** Order inside the week. */ o: number
  /** Title. */ t: string
  k: Kind
  /** Planned minutes. */ m: number
  /** Lecturer or source. */ by?: string
  url?: string
  /** What to do or cover. */ about?: string
  /** Finished at (ms). */ done?: number
  /** Proof link for builds. */ ev?: string
  /** How sure, 1-3, asked on finishing. */ conf?: number
}
export type Check = { t: string; d?: string; w?: number; done?: number }
export type Plan = {
  title: string
  months: { t: string; d?: string; from: number; to: number }[]
  weeks: Record<string, { t: string; d?: string }>
  lessons: Record<string, Lesson>
  gates: Record<string, Check>
  checks: Record<string, Check & { g: string }>
}
/** One stretch of focused work. `e` is missing while it runs. */
export type Session = { l: string; s: number; e?: number }
export type Log = { sessions: Record<string, Session>; live?: { id: string; l: string; s: number } }

export type Block = { s: string; m: number; q: 'learn' | 'make' }
export type Settings = {
  start: string
  days: number[]
  blocks: Block[]
  breaks: number[]
  theme: 'auto' | 'light' | 'dark'
  accent: string
  back: string
  look: 'flat' | 'line' | 'shadow' | 'glass'
  round: number
  size: number
  font: string
  strip: 'right' | 'left'
  cool: boolean
  party: boolean
  widgets: string[]
  hidden: string[]
  finger: boolean
  scribble: boolean
  holdTools: boolean
  goal: string
  /** Time of the morning message. */ mail: string
  /** Also send an email 10 minutes before every block. */ mailBlocks: boolean
  won: Record<string, number>
}

export const defaults: Settings = {
  start: '2027-01-04',
  days: [1, 2, 3, 4, 5, 6],
  blocks: [
    { s: '07:00', m: 60, q: 'learn' },
    { s: '08:10', m: 50, q: 'learn' },
    { s: '19:00', m: 80, q: 'make' },
    { s: '20:30', m: 30, q: 'make' },
  ],
  breaks: [5, 10, 20],
  theme: 'auto',
  accent: 'ink',
  back: 'plain',
  look: 'line',
  round: 14,
  size: 16,
  font: 'sans',
  strip: 'right',
  cool: false,
  party: true,
  widgets: ['bars', 'hours', 'work', 'week', 'recall'],
  hidden: [],
  finger: false,
  scribble: false,
  holdTools: true,
  goal: '',
  mail: '06:30',
  mailBlocks: true,
  won: {},
}
export const emptyPlan: Plan = { title: 'My plan', months: [], weeks: {}, lessons: {}, gates: {}, checks: {} }
