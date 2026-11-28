// ER Clock state machine: pure logic, no SDK and no DOM. Ported from the mockup prototype.
import { getTextWidth } from '@evenrealities/pretext'

export type Gesture = 'up' | 'down' | 'tap' | 'double'
export type Kind = 'alarm' | 'countdown' | 'pomodoro'

export interface Alarm { id: number; at: number }
export interface Countdown { id: number; end: number; total: number }
export interface Stopwatch { running: boolean; start: number; acc: number; laps: number[]; lastLap: number }
export interface Pomodoro { work: number; brk: number; cycles: number; cycle: number; phase: 'W' | 'B'; end: number }
export interface Notice { title: string; sub: string }
export interface Settings { work: number; brk: number; cycles: number; statusLevel: number; lapSeconds: number; invertSwipe: boolean }
export interface Picker { kind: Kind; step: number; vals: number[]; back: 'root' | 'idle' }

export interface Model {
  now: number
  screen: 'root' | 'picker' | 'idle'
  picker: Picker | null
  alarms: Alarm[]
  cds: Countdown[]
  sw: Stopwatch | null
  pomo: Pomodoro | null
  done: Notice[]
  lap: { text: string; until: number } | null
  anim: number
  id: number
  settings: Settings
}

/** One glasses container. `level` = SDK textColor 0–4, `bc` = borderColor 0–15. */
export interface Box {
  id: number; name: string; kind: 'text' | 'list'
  x: number; y: number; w: number; h: number
  text: string; level: number; bw: number; bc: number; br: number; pad: number; cap: boolean
  items?: string[]
}
export interface MenuItem { label: string; act: () => void }

export const DEFAULT_SETTINGS: Settings = { work: 25, brk: 5, cycles: 4, statusLevel: 2, lapSeconds: 3, invertSwipe: false }
export const ROOT_ITEMS = ['Alarm', 'Stopwatch', 'Countdown', 'Pomodoro']

export function fresh(now: number, settings: Settings = DEFAULT_SETTINGS): Model {
  return { now, screen: 'root', picker: null, alarms: [], cds: [], sw: null, pomo: null, done: [], lap: null, anim: 0, id: 1, settings: { ...settings } }
}

// ---------- formatting ----------
const p2 = (n: number) => String(n).padStart(2, '0')
export const hms = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return p2(Math.floor(s / 3600)) + ':' + p2(Math.floor(s % 3600 / 60)) + ':' + p2(s % 60) }
export const left = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 3600 ? hms(s * 1000) : p2(Math.floor(s / 60)) + ':' + p2(s % 60) }
export const hm = (t: number) => { const d = new Date(t); return p2(d.getHours()) + ':' + p2(d.getMinutes()) }

// G2 text has no alignment: pad with spaces measured against the firmware font.
const SPACE = getTextWidth(' ')
const center = (s: string, inner: number) => ' '.repeat(Math.max(0, Math.round((inner - getTextWidth(s)) / 2 / SPACE))) + s
// ponytail: right-align is only as precise as one space (~5 px); fine for a status column.
const right = (s: string, inner: number) => ' '.repeat(Math.max(0, Math.floor((inner - getTextWidth(s)) / SPACE))) + s

export const swElapsed = (m: Model) => m.sw ? m.sw.acc + (m.sw.running ? m.now - m.sw.start : 0) : 0

// ---------- time ----------
export function tick(m: Model, now: number) {
  m.now = now
  m.anim++
  m.alarms = m.alarms.filter(a => { if (a.at <= now) { m.done.push({ title: 'ALARM', sub: hm(a.at) }); return false } return true })
  m.cds = m.cds.filter(c => { if (c.end <= now) { m.done.push({ title: "TIME'S UP", sub: 'Countdown ' + left(c.total) }); return false } return true })
  const p = m.pomo
  if (p && p.end <= now) {
    if (p.phase === 'W' && p.cycle >= p.cycles) { m.done.push({ title: 'ALL DONE', sub: 'Pomodoro · ' + p.cycles + ' cycles' }); m.pomo = null }
    else if (p.phase === 'W') { p.phase = 'B'; p.end = now + p.brk * 60000; m.done.push({ title: 'BREAK', sub: p.brk + ' min · cycle ' + p.cycle + '/' + p.cycles + ' done' }) }
    else { p.cycle++; p.phase = 'W'; p.end = now + p.work * 60000; m.done.push({ title: 'FOCUS', sub: p.work + ' min · cycle ' + p.cycle + '/' + p.cycles }) }
  }
  if (m.lap && now > m.lap.until) m.lap = null
}

// ---------- actions (shared by glasses menu and phone UI) ----------
const FIELDS: Record<Kind, { lab: string; min: number; max: number }[]> = {
  alarm: [{ lab: 'hour', min: 0, max: 23 }, { lab: 'min', min: 0, max: 59 }],
  countdown: [{ lab: 'hours', min: 0, max: 23 }, { lab: 'min', min: 0, max: 59 }, { lab: 'sec', min: 0, max: 59 }],
  pomodoro: [{ lab: 'work min', min: 1, max: 90 }, { lab: 'break min', min: 1, max: 30 }, { lab: 'cycles', min: 1, max: 12 }],
}

export function openPicker(m: Model, kind: Kind, back: 'root' | 'idle') {
  const t = new Date(Math.ceil((m.now + 60000) / 300000) * 300000)
  const s = m.settings
  const vals = kind === 'alarm' ? [t.getHours(), t.getMinutes()] : kind === 'countdown' ? [0, 5, 0] : [s.work, s.brk, s.cycles]
  m.picker = { kind, step: 0, vals, back }
  m.screen = 'picker'
}

function startPicker(m: Model) {
  const p = m.picker!, v = p.vals
  if (p.kind === 'alarm') {
    const d = new Date(m.now); d.setHours(v[0], v[1], 0, 0)
    let t = d.getTime(); if (t <= m.now) t += 86400000
    m.alarms.push({ id: m.id++, at: t })
    m.alarms.sort((a, b) => a.at - b.at)
  } else if (p.kind === 'countdown') {
    const tot = (v[0] * 3600 + v[1] * 60 + v[2]) * 1000
    if (!tot) return
    m.cds.push({ id: m.id++, end: m.now + tot, total: tot })
    m.cds.sort((a, b) => a.end - b.end)
  } else {
    m.pomo = { work: v[0], brk: v[1], cycles: v[2], cycle: 1, phase: 'W', end: m.now + v[0] * 60000 }
  }
  m.picker = null
  m.screen = 'idle'
}

export function startStopwatch(m: Model) { if (!m.sw) m.sw = { running: true, start: m.now, acc: 0, laps: [], lastLap: 0 } }
export function toggleStopwatch(m: Model) {
  const s = m.sw; if (!s) return
  if (s.running) { s.acc += m.now - s.start; s.running = false } else { s.start = m.now; s.running = true }
}
export function lap(m: Model) {
  const s = m.sw; if (!s) return
  const el = swElapsed(m), lt = el - s.lastLap
  s.lastLap = el; s.laps.push(lt)
  m.lap = { text: 'Lap ' + s.laps.length + '  ' + hms(lt), until: m.now + m.settings.lapSeconds * 1000 }
}
export function resetStopwatch(m: Model) { const s = m.sw; if (s) { s.acc = 0; s.start = m.now; s.laps = []; s.lastLap = 0 } }
export function stopStopwatch(m: Model) { m.sw = null; m.lap = null }
export function cancelAlarm(m: Model, id: number) { m.alarms = m.alarms.filter(a => a.id !== id) }
export function cancelCountdown(m: Model, id: number) { m.cds = m.cds.filter(c => c.id !== id) }
export function skipPhase(m: Model) { if (m.pomo) { m.pomo.end = m.now; tick(m, m.now) } }
export function stopPomodoro(m: Model) { m.pomo = null }

/**
 * Contextual menu (SDK menuObject, max 10 items), on every screen.
 * First a "Stop …" entry per open timer, so anything running can always be closed;
 * then, on the running screen only, the lap/skip/new actions.
 * Labels must not change every second (a new label = page rebuild), so they show the set time, not the remaining one.
 */
export function menuItems(m: Model): MenuItem[] {
  const it: MenuItem[] = []
  m.alarms.forEach(a => it.push({ label: 'Stop alarm ' + hm(a.at), act: () => cancelAlarm(m, a.id) }))
  m.cds.forEach(c => it.push({ label: 'Stop countdown ' + left(c.total), act: () => cancelCountdown(m, c.id) }))
  if (m.pomo) it.push({ label: 'Stop pomodoro', act: () => stopPomodoro(m) })
  if (m.sw) it.push({ label: 'Stop stopwatch', act: () => stopStopwatch(m) })
  if (m.screen === 'idle' && !m.done.length) {
    if (m.sw) it.push({ label: 'Lap', act: () => lap(m) }, { label: 'Reset stopwatch', act: () => resetStopwatch(m) })
    if (m.pomo) it.push({ label: 'Skip pomodoro phase', act: () => skipPhase(m) })
    it.push({ label: 'New countdown', act: () => openPicker(m, 'countdown', 'idle') }, { label: 'New alarm', act: () => openPicker(m, 'alarm', 'idle') })
    if (!m.sw) it.push({ label: 'Start stopwatch', act: () => startStopwatch(m) })
  }
  return it.slice(0, 10) // ponytail: firmware cap; past 10 open timers the extra ones can only be stopped from the phone
}

// ---------- input ----------
/** Returns 'exit' when the system exit dialog should open. */
export function gesture(m: Model, g: Gesture): 'exit' | void {
  if (m.done.length) { if (g === 'tap' || g === 'double') m.done.shift(); return }
  if (m.screen === 'root') { if (g === 'double') return 'exit'; return }
  if (m.screen === 'picker') {
    const p = m.picker!, F = FIELDS[p.kind]
    if (p.step < F.length && (g === 'up' || g === 'down')) {
      const f = F[p.step], span = f.max - f.min + 1
      const dir = (g === 'up') !== m.settings.invertSwipe ? 1 : -1
      p.vals[p.step] = f.min + ((p.vals[p.step] - f.min + dir + span) % span)
    } else if (g === 'tap') {
      if (p.step === F.length) startPicker(m); else p.step++
    } else if (g === 'double') {
      if (p.step === 0) { m.screen = p.back; m.picker = null } else p.step--
    }
    return
  }
  if (g === 'tap') toggleStopwatch(m)
  else if (g === 'double') m.screen = 'root'
}

/** Root list selection (the firmware list scrolls by itself and reports the index). */
export function selectRoot(m: Model, idx: number) {
  if (m.done.length) { m.done.shift(); return }
  if (idx === 0) openPicker(m, 'alarm', 'root')
  else if (idx === 1) { startStopwatch(m); m.screen = 'idle' }
  else if (idx === 2) openPicker(m, 'countdown', 'root')
  else openPicker(m, 'pomodoro', 'root')
}

// ---------- layout ----------
const mk = (o: Partial<Box> & Pick<Box, 'id' | 'name' | 'x' | 'y' | 'w' | 'h'>): Box =>
  ({ kind: 'text', text: ' ', level: 4, bw: 0, bc: 0, br: 0, pad: 0, cap: false, ...o })

function status(m: Model): Box {
  const T: string[] = []
  m.alarms.forEach(a => T.push('AL ' + hm(a.at)))
  m.cds.forEach(c => T.push('CD ' + left(c.end - m.now)))
  if (m.sw) T.push('SW ' + (m.sw.running ? '' : '|| ') + hms(swElapsed(m)))
  if (m.pomo) T.push('PO ' + m.pomo.phase + ' ' + left(m.pomo.end - m.now) + ' ' + m.pomo.cycle + '/' + m.pomo.cycles)
  // Pickers fill the centre of the screen, so there the corner only shows the clock.
  const L = m.screen === 'picker' && !m.done.length ? [hm(m.now)] : [hm(m.now), ...(T.length > 3 ? [T[0], T[1], '+' + (T.length - 2) + ' more'] : T)]
  // Fixed height (clock + 3 lines) so a new timer never changes the layout and forces a rebuild.
  // ponytail: 12 px safety margin, the simulator measures a little wider than pretext and would wrap the line.
  return mk({ id: 2, name: 'status', x: 392, y: 0, w: 184, h: 116, pad: 4, level: m.settings.statusLevel, text: L.map(s => right(s, 164)).join('\n') })
}

// Gestures go to an empty full-screen layer: the firmware scrolls (and bounces) the text of whichever
// text container captures events, so the capture container must have nothing to scroll.
const eventLayer = () => mk({ id: 1, name: 'eventLayer', x: 0, y: 0, w: 576, h: 288, cap: true })

export function layout(m: Model): Box[] {
  const st = status(m)
  if (m.done.length) {
    const d = m.done[0], inner = 270, k = (m.anim % 8) + 1, on = m.anim % 2 === 0
    const text = ['', center(d.title.split('').join(' '), inner), center(d.sub, inner), center('━'.repeat(k), inner), '',
      center(m.done.length > 1 ? 'tap to dismiss  ·  +' + (m.done.length - 1) + ' more' : 'tap to dismiss', inner)].join('\n')
    return [eventLayer(), mk({ id: 4, name: 'alert', x: 100, y: 46, w: 300, h: 196, bw: 3, bc: 15, br: 10, pad: 12, level: on ? 4 : 1, text }), st]
  }
  if (m.screen === 'root') {
    return [
      mk({ id: 3, name: 'title', x: 24, y: 4, w: 200, h: 35, pad: 4, level: 2, text: 'ER CLOCK' }),
      mk({ id: 1, name: 'mainMenu', kind: 'list', x: 24, y: 44, w: 300, h: 168, cap: true, items: ROOT_ITEMS }),
      st,
    ]
  }
  if (m.screen === 'picker') {
    const p = m.picker!, F = FIELDS[p.kind], n = F.length, pomo = p.kind === 'pomodoro'
    const fw = pomo ? 120 : 104, gap = pomo ? 20 : 24, W = n * fw + (n - 1) * gap, x0 = Math.round((576 - W) / 2), y = 54
    const onGo = p.step === n
    const title = { alarm: 'ALARM', countdown: 'COUNTDOWN', pomodoro: 'POMODORO' }[p.kind] + '  ·  ' + (onGo ? 'ready' : 'set ' + F[p.step].lab)
    const hint = onGo ? 'tap to start   ·   2× tap back' : 'swipe ±   ·   tap next   ·   2× tap back'
    // 8 text containers max: layer, title, hint, status, ≤3 fields, start (+1 colon for the 2-field alarm).
    const cs = [
      eventLayer(),
      mk({ id: 5, name: 'title', x: 0, y: 0, w: 380, h: 35, pad: 4, level: 3, text: title }),
      mk({ id: 6, name: 'hint', x: 0, y: 250, w: 576, h: 35, pad: 4, level: 2, text: hint }),
    ]
    F.forEach((f, i) => {
      const on = i === p.step, val = pomo ? String(p.vals[i]) : p2(p.vals[i])
      const lines = [f.lab, on ? '▲' : '', val, on ? '▼' : ''].map(s => s ? center(s, fw - 16) : '')
      cs.push(mk({ id: 10 + i, name: 'field_' + f.lab.split(' ')[0], x: x0 + i * (fw + gap), y, w: fw, h: 124, pad: 6, bw: on ? 2 : 1, bc: on ? 15 : 4, br: 8, level: on ? 4 : 2, text: lines.join('\n') }))
      if (i < n - 1 && p.kind === 'alarm') cs.push(mk({ id: 20 + i, name: 'colon' + i, x: x0 + i * (fw + gap) + fw + Math.round((gap - 4) / 2), y: y + 62, w: 12, h: 27, level: 2, text: ':' }))
    })
    const zero = p.kind === 'countdown' && !(p.vals[0] || p.vals[1] || p.vals[2])
    cs.push(mk({ id: 30, name: 'start', x: 228, y: 196, w: 120, h: 44, pad: 6, bw: onGo ? 2 : 1, bc: onGo ? 15 : 3, br: 8, level: onGo ? 4 : 1, text: center(zero ? 'set a time' : 'Start', 104) }))
    cs.push(st)
    return cs
  }
  return [
    eventLayer(),
    st,
    mk({ id: 3, name: 'lapFlash', x: 392, y: st.text.split('\n').length * 27, w: 184, h: 35, pad: 4, level: 4, text: m.lap ? right(m.lap.text, 164) : ' ' }),
  ]
}
