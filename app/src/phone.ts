// Phone-side UI shown inside the Even app WebView: live mirror of timers + settings.
import * as M from './model.ts'

type Tab = 'active' | 'settings'

export function mountPhone(root: HTMLElement, m: M.Model, changed: () => void) {
  let tab: Tab = 'active'
  let key = ''

  const structure = () => JSON.stringify([tab, m.settings, m.alarms.map(a => a.id), m.cds.map(c => c.id),
    m.sw && [m.sw.running, m.sw.laps.length], m.pomo && [m.pomo.phase, m.pomo.cycle]])

  const rings = (at: number) => {
    const min = Math.max(0, Math.round((at - m.now) / 60000))
    return 'Rings in ' + (min >= 60 ? Math.floor(min / 60) + ' h ' + (min % 60) + ' min' : min + ' min')
  }
  // Values that change every tick, keyed by data-live.
  const live = (k: string): string => {
    const [kind, id] = k.split(':'), n = Number(id)
    if (kind === 'cd') { const c = m.cds.find(x => x.id === n); return c ? M.left(c.end - m.now) : '' }
    if (kind === 'cdbar') { const c = m.cds.find(x => x.id === n); return c ? (100 * (1 - (c.end - m.now) / c.total)).toFixed(1) + '%' : '0%' }
    if (kind === 'al') { const a = m.alarms.find(x => x.id === n); return a ? rings(a.at) + ' · visual only' : '' }
    if (kind === 'sw') return M.hms(M.swElapsed(m))
    if (kind === 'po') return m.pomo ? M.left(m.pomo.end - m.now) : ''
    return ''
  }

  const btn = (act: string, label: string, primary = false, extra = '') =>
    `<button type="button" class="btn${primary ? ' primary' : ''}" data-act="${act}" ${extra}>${label}</button>`

  function active() {
    const cards: string[] = []
    for (const a of m.alarms) cards.push(`<section class="card row"><div class="grow">
      <span class="label">Alarm</span><span class="value">${M.hm(a.at)}</span><span class="sub" data-live="al:${a.id}"></span></div>
      ${btn('cancel-al', 'Cancel', false, `data-id="${a.id}"`)}</section>`)
    for (const c of m.cds) cards.push(`<section class="card"><div class="row"><div class="grow">
      <span class="label">Countdown</span><span class="value" data-live="cd:${c.id}"></span></div>
      ${btn('cancel-cd', 'Cancel', false, `data-id="${c.id}"`)}</div>
      <div class="bar"><div data-bar="cdbar:${c.id}"></div></div><span class="sub">of ${M.left(c.total)}</span></section>`)
    if (m.sw) {
      const laps = m.sw.laps.map((l, i) => `<li><span class="dim">Lap ${i + 1}</span><span>${M.hms(l)}</span></li>`).reverse().join('')
      cards.push(`<section class="card"><span class="label">Stopwatch · ${m.sw.running ? 'running' : 'paused'}</span>
        <span class="value" data-live="sw"></span>${laps ? `<ol class="laps">${laps}</ol>` : ''}
        <div class="buttons">${btn('sw-toggle', m.sw.running ? 'Pause' : 'Resume', true)}${btn('sw-lap', 'Lap')}${btn('sw-reset', 'Reset')}${btn('sw-stop', 'Stop')}</div></section>`)
    }
    if (m.pomo) {
      const p = m.pomo
      const dots = Array.from({ length: p.cycles }, (_, i) => `<span class="dot${i < p.cycle ? ' on' : ''}"></span>`).join('')
      cards.push(`<section class="card"><div class="row"><div class="grow">
        <span class="label">Pomodoro · ${p.phase === 'W' ? 'focus' : 'break'}</span><span class="value" data-live="po"></span></div>
        <div class="dots" role="img" aria-label="Cycle ${p.cycle} of ${p.cycles}">${dots}</div></div>
        <span class="sub">Cycle ${p.cycle} of ${p.cycles} · ${p.work} min work / ${p.brk} min break</span>
        <div class="buttons">${btn('po-skip', 'Skip phase')}${btn('po-stop', 'Stop')}</div></section>`)
    }
    const n = cards.length
    return `<h1>Active</h1><p class="caption">${n ? n + (n === 1 ? ' timer' : ' timers') + ' active · set them from your glasses or ring'
      : 'Nothing running. Open ER Clock on your glasses and pick Alarm, Stopwatch, Countdown or Pomodoro.'}</p>${cards.join('')}`
  }

  function settings() {
    const s = m.settings
    const stepper = (k: string, label: string, val: string) => `<div class="row line"><span class="grow">${label}</span>
      ${btn('set', '−', false, `data-k="${k}" data-d="-1" aria-label="Decrease ${label.toLowerCase()}"`)}
      <span class="num">${val}</span>${btn('set', '+', false, `data-k="${k}" data-d="1" aria-label="Increase ${label.toLowerCase()}"`)}</div>`
    const levels = [0, 1, 2, 3, 4].map(l => `<button type="button" role="radio" aria-checked="${l === s.statusLevel}" class="seg${l === s.statusLevel ? ' on' : ''}" data-act="level" data-v="${l}">${l}</button>`).join('')
    const gestures = [['Swipe ▲ ▼', 'Change a value'], ['Tap', 'Next step · pause stopwatch · dismiss alert'],
      ['Double tap', 'Back one step · main menu · exit'], ['Menu gesture', 'New countdown, lap, cancel and more']]
      .map(([k, v]) => `<div class="row line"><span class="gkey">${k}</span><span class="sub">${v}</span></div>`).join('')
    return `<h1>Settings</h1>
      <h2>Pomodoro defaults</h2><section class="card list">${stepper('work', 'Work', s.work + ' min')}${stepper('brk', 'Break', s.brk + ' min')}${stepper('cycles', 'Cycles', String(s.cycles))}</section>
      <h2>Glasses</h2><section class="card">
        <span>Corner status brightness</span><span class="sub">How bright the clock and timers are in the top-right corner.</span>
        <div class="segs" role="radiogroup" aria-label="Corner status brightness">${levels}</div>
        ${stepper('lapSeconds', 'Lap highlight', s.lapSeconds + ' s')}
        <div class="row line"><span class="grow">Invert swipe direction</span>
          <button type="button" class="switch" role="switch" aria-checked="${s.invertSwipe}" data-act="invert" aria-label="Invert swipe direction"><span></span></button></div>
      </section>
      <h2>Gestures</h2><section class="card list">${gestures}</section>
      <p class="sub">Alarms are visual only: the G2 has no speaker or vibration. Timers run in this app, so they keep going with your phone locked, but stop if you close ER Clock.</p>`
  }

  function render() {
    root.innerHTML = `<header class="row"><span class="appname grow">ER Clock</span></header>
      <main>${tab === 'active' ? active() : settings()}</main>
      <nav>${['active', 'settings'].map(t => `<button type="button" data-act="tab" data-v="${t}" ${t === tab ? 'aria-current="page"' : ''}>${t === 'active' ? 'Active' : 'Settings'}</button>`).join('')}</nav>`
  }

  const LIMITS: Record<string, [number, number]> = { work: [1, 90], brk: [1, 30], cycles: [1, 12], lapSeconds: [1, 10] }

  root.addEventListener('click', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if (!el) return
    const { act, id, k, d, v } = el.dataset
    const s = m.settings as unknown as Record<string, number>
    switch (act) {
      case 'tab': tab = v as Tab; break
      case 'cancel-al': M.cancelAlarm(m, Number(id)); break
      case 'cancel-cd': M.cancelCountdown(m, Number(id)); break
      case 'sw-toggle': M.toggleStopwatch(m); break
      case 'sw-lap': M.lap(m); break
      case 'sw-reset': M.resetStopwatch(m); break
      case 'sw-stop': M.stopStopwatch(m); break
      case 'po-skip': M.skipPhase(m); break
      case 'po-stop': M.stopPomodoro(m); break
      case 'set': { const [lo, hi] = LIMITS[k!]; s[k!] = Math.min(hi, Math.max(lo, s[k!] + Number(d))); break }
      case 'level': m.settings.statusLevel = Number(v); break
      case 'invert': m.settings.invertSwipe = !m.settings.invertSwipe; break
    }
    changed()
  })

  return {
    update() {
      const k = structure()
      if (k !== key) { key = k; render() }
      root.querySelectorAll<HTMLElement>('[data-live]').forEach(el => { el.textContent = live(el.dataset.live!) })
      root.querySelectorAll<HTMLElement>('[data-bar]').forEach(el => { el.style.width = live(el.dataset.bar!) })
    },
  }
}
