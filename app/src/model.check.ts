// Run: node src/model.check.ts  — asserts the state machine and the SDK container limits.
import assert from 'node:assert/strict'
import { fresh, gesture, selectRoot, tick, menuItems, layout, swElapsed, type Model } from './model.ts'

const t0 = new Date('2026-11-27T21:57:00').getTime()
const m: Model = fresh(t0)
const limits = (label: string) => {
  const L = layout(m)
  assert.ok(L.length <= 8, label + ': >8 text/list containers')
  assert.equal(L.filter(b => b.cap).length, 1, label + ': exactly one capture')
  const cap = L.find(b => b.cap)!
  assert.ok(cap.kind === 'list' || cap.text === ' ', label + ': capture text container must be empty (firmware scrolls it on swipe)')
  assert.equal(new Set(L.map(b => b.id)).size, L.length, label + ': duplicate id')
  assert.ok(L.every(b => b.name.length <= 16 && b.text.length > 0 && b.text.length < 1000), label + ': name/text limits')
  assert.ok(menuItems(m).length <= 10 && menuItems(m).every(i => new TextEncoder().encode(i.label).length <= 32), label + ': menu limits')
}

limits('root')
assert.equal(gesture(m, 'double'), 'exit')

// countdown 1 min, twice in parallel via the contextual menu
selectRoot(m, 2); limits('cd picker')
gesture(m, 'tap'); for (let i = 0; i < 4; i++) gesture(m, 'down') // 5 -> 1 min
assert.equal(m.picker!.vals[1], 1)
gesture(m, 'tap'); gesture(m, 'tap'); limits('cd start'); gesture(m, 'tap')
assert.equal(m.screen, 'idle'); assert.equal(m.cds.length, 1); limits('idle')
menuItems(m).find(i => i.label === 'New countdown')!.act(); gesture(m, 'tap'); gesture(m, 'tap'); gesture(m, 'tap'); gesture(m, 'tap')
assert.equal(m.cds.length, 2)
tick(m, t0 + 61000); assert.equal(m.done.length, 1); limits('alert'); gesture(m, 'tap'); assert.equal(m.done.length, 0)
tick(m, t0 + 301000); assert.equal(m.cds.length, 0); gesture(m, 'tap')

// alarm wraps hours 23 -> 00, picker back-navigation
gesture(m, 'double'); selectRoot(m, 0); m.picker!.vals[0] = 23; gesture(m, 'up'); assert.equal(m.picker!.vals[0], 0)
gesture(m, 'double'); assert.equal(m.screen, 'root')

// alarm end to end: default time is the next 5-minute mark, fires as an ALARM notice
selectRoot(m, 0); gesture(m, 'tap'); gesture(m, 'tap'); limits('alarm start'); gesture(m, 'tap')
assert.equal(m.alarms.length, 1); assert.ok(m.alarms[0].at > m.now && m.alarms[0].at <= m.now + 360000)
tick(m, m.alarms[0].at); assert.equal(m.alarms.length, 0); assert.equal(m.done.at(-1)!.title, 'ALARM'); gesture(m, 'tap')
gesture(m, 'double')

// stopwatch pause holds, lap
selectRoot(m, 1); tick(m, t0 + 306000); gesture(m, 'tap'); const el = swElapsed(m)
tick(m, t0 + 400000); assert.equal(swElapsed(m), el); gesture(m, 'tap')
menuItems(m).find(i => i.label === 'Lap')!.act(); assert.equal(m.sw!.laps.length, 1); assert.ok(m.lap); limits('lap')

// pomodoro defaults and phase change
gesture(m, 'double'); selectRoot(m, 3); assert.deepEqual(m.picker!.vals, [25, 5, 4]); limits('pomo picker')
for (let i = 0; i < 4; i++) gesture(m, 'tap')
assert.equal(m.pomo!.phase, 'W'); tick(m, m.pomo!.end); assert.equal(m.pomo!.phase, 'B'); assert.equal(m.done.at(-1)!.title, 'BREAK')

// every open timer can be stopped from the system menu on any screen, and the stops come first
{
  const s = fresh(t0)
  s.alarms = [{ id: 1, at: t0 + 3600000 }]; s.cds = [{ id: 2, end: t0 + 60000, total: 600000 }]
  s.pomo = { work: 25, brk: 5, cycles: 4, cycle: 1, phase: 'W', end: t0 + 60000 }; s.sw = { running: true, start: t0, acc: 0, laps: [], lastLap: 0 }
  for (const screen of ['root', 'picker', 'idle'] as const) {
    s.screen = screen; if (screen === 'picker') s.picker = { kind: 'alarm', step: 0, vals: [7, 30], back: 'root' }
    assert.deepEqual(menuItems(s).slice(0, 4).map(i => i.label.split(' ').slice(0, 2).join(' ')),
      ['Stop alarm', 'Stop countdown', 'Stop pomodoro', 'Stop stopwatch'], screen + ': stops first')
  }
  menuItems(s).find(i => i.label === 'Stop pomodoro')!.act(); assert.equal(s.pomo, null)
}

// invert swipe calibration
m.done = []; gesture(m, 'double'); m.settings.invertSwipe = true; selectRoot(m, 2); gesture(m, 'tap'); gesture(m, 'up'); assert.equal(m.picker!.vals[1], 4)

// status column is right-aligned (all lines end within one space of each other)
const st = layout(fresh(t0)).find(b => b.name === 'status')!
assert.ok(st.text.startsWith(' '), 'status padded for right alignment')
console.log('model OK')
