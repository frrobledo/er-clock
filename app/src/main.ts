import './style.css'
import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import * as M from './model.ts'
import { createGlasses } from './glasses.ts'
import { mountPhone } from './phone.ts'

// ?speed=60 runs the clock 60× faster (simulator testing only).
const SPEED = Number(new URLSearchParams(location.search).get('speed')) || 1
const t0 = Date.now()
const now = () => t0 + (Date.now() - t0) * SPEED

// ---------- persistence: timers are absolute timestamps, so a reload resumes them ----------
const KEY = 'erclock.v1'
type Saved = Pick<M.Model, 'alarms' | 'cds' | 'sw' | 'pomo' | 'done' | 'id' | 'settings'>
function load(): M.Model {
  const m = M.fresh(now())
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    if (s) {
      Object.assign(m, { alarms: s.alarms ?? [], cds: s.cds ?? [], sw: s.sw ?? null, pomo: s.pomo ?? null, done: s.done ?? [], id: s.id ?? 1 })
      m.settings = { ...M.DEFAULT_SETTINGS, ...s.settings }
      if (m.alarms.length || m.cds.length || m.sw || m.pomo) m.screen = 'idle'
    }
  } catch { /* private mode or corrupt data: start fresh */ }
  return m
}
let saved = ''
function save() {
  const s = JSON.stringify({ alarms: m.alarms, cds: m.cds, sw: m.sw, pomo: m.pomo, done: m.done, id: m.id, settings: m.settings } satisfies Saved)
  if (s === saved) return
  saved = s
  try { localStorage.setItem(KEY, s) } catch { /* ignore */ }
}

const m = load()
let glasses: ReturnType<typeof createGlasses> | null = null
const phone = mountPhone(document.getElementById('app')!, m, () => update())

function update() {
  M.tick(m, now())
  glasses?.render(M.layout(m), M.menuItems(m))
  phone.update()
  save()
}
update()
setInterval(update, 500)

// ---------- glasses ----------
const GESTURES = ['tap', 'up', 'down', 'double'] as const
waitForEvenAppBridge().then(bridge => {
  glasses = createGlasses(bridge)
  bridge.onEvenHubEvent(e => {
    if (!e.audioEvent) glasses?.wake()
    if (e.menuItemClickEvent) { glasses!.menuAction(e.menuItemClickEvent.itemID ?? 0); return update() }
    if (e.listEvent) {
      const t = e.listEvent.eventType ?? 0
      if (t === 3) { if (M.gesture(m, 'double') === 'exit') void bridge.shutDownPageContainer(1) }
      else if (t === 0) M.selectRoot(m, e.listEvent.currentSelectItemIndex ?? 0)
      return update()
    }
    const ev = e.textEvent ?? e.sysEvent
    if (!ev) return
    const t = ev.eventType ?? 0
    // 4/5 (foreground enter/exit) also fire when the system menu opens/closes, so no forced rebuild here:
    // the renderer rebuilds by itself if a text update is rejected.
    if (t === 6 || t === 7) { glasses = null; return } // app closed on the glasses: stop drawing (state is already saved)
    if (t > 3) return update()
    if (M.gesture(m, GESTURES[t as 0 | 1 | 2 | 3]) === 'exit') void bridge.shutDownPageContainer(1)
    update()
  })
  update()
})
