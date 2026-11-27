// Pushes Box layouts to the G2. Rebuilds the page only when the layout changes;
// otherwise sends flicker-free textContainerUpgrade for the containers whose text or brightness changed.
import {
  CreateStartUpPageContainer, ListContainerProperty, ListItemContainerProperty, MenuContainerProperty, MenuItemProperty,
  RebuildPageContainer, TextContainerProperty, TextContainerUpgrade, type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import type { Box, MenuItem } from './model.ts'

const timeout = <T>(p: Promise<T>, ms = 5000) =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('BLE call timed out')), ms))])

export function createGlasses(bridge: EvenAppBridge) {
  let started = false
  let layoutKey = ''
  let shown = new Map<number, string>() // id -> text + level last sent
  let menu: MenuItem[] = []
  let want: { boxes: Box[]; items: MenuItem[] } | null = null
  let running = false
  let paused = false

  async function apply(boxes: Box[], items: MenuItem[]) {
    const key = JSON.stringify(boxes.map(({ text: _t, level: _l, ...rest }) => rest)) + '|' + items.map(i => i.label).join('|')
    if (key !== layoutKey) {
      const textObject = boxes.filter(b => b.kind === 'text').map(b => new TextContainerProperty({
        xPosition: b.x, yPosition: b.y, width: b.w, height: b.h,
        borderWidth: b.bw, borderColor: b.bc, borderRadius: b.br, paddingLength: b.pad,
        containerID: b.id, containerName: b.name, isEventCapture: b.cap ? 1 : 0,
        content: b.text, textColor: b.level,
      }))
      const listObject = boxes.filter(b => b.kind === 'list').map(b => new ListContainerProperty({
        xPosition: b.x, yPosition: b.y, width: b.w, height: b.h,
        borderWidth: 0, borderColor: 0, borderRadius: 0, paddingLength: 0,
        containerID: b.id, containerName: b.name, isEventCapture: b.cap ? 1 : 0,
        itemContainer: new ListItemContainerProperty({ itemCount: b.items!.length, itemWidth: 0, isItemSelectBorderEn: 1, itemName: b.items }),
      }))
      const page = {
        containerTotalNum: boxes.length, textObject, listObject,
        ...(items.length ? { menuObject: new MenuContainerProperty({ menuItems: items.map((it, i) => new MenuItemProperty({ itemName: it.label, itemID: i + 1 })) }) } : {}),
      }
      let ok: boolean
      if (!started) {
        ok = (await timeout(bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page)))) === 0
        started = true
        // A WebView reload keeps the glasses page alive, so startup is refused: rebuild it instead.
        if (!ok) ok = await timeout(bridge.rebuildPageContainer(new RebuildPageContainer(page)))
      } else {
        ok = await timeout(bridge.rebuildPageContainer(new RebuildPageContainer(page)))
      }
      // Rejected = our page is gone (app closed, or an OS dialog on top). Stop sending until the glasses talk to us again.
      if (!ok) { console.warn('[ER Clock] page rejected, pausing until next glasses event'); paused = true; return }
      layoutKey = key
      menu = items
      shown = new Map(boxes.map(b => [b.id, b.text + '#' + b.level]))
      return
    }
    for (const b of boxes) {
      if (b.kind !== 'text' || shown.get(b.id) === b.text + '#' + b.level) continue
      const ok = await timeout(bridge.textContainerUpgrade(new TextContainerUpgrade({
        containerID: b.id, containerName: b.name, content: b.text, contentOffset: 0, contentLength: 0, textColor: b.level,
      })))
      if (ok) shown.set(b.id, b.text + '#' + b.level)
      else { layoutKey = ''; return } // page gone (e.g. after background): rebuild on the next frame
    }
  }

  // All bridge calls are serialized; intermediate frames are dropped, only the latest state is sent.
  async function pump() {
    running = true
    try {
      while (want) {
        const w = want; want = null
        try { await apply(w.boxes, w.items) } catch (e) { console.warn('[ER Clock]', e); layoutKey = '' }
      }
    } finally { running = false }
  }

  return {
    render(boxes: Box[], items: MenuItem[]) { if (paused) return; want = { boxes, items }; if (!running) void pump() },
    /** Any event from the glasses means our page is live again: resume with a full rebuild. */
    wake() { if (paused) { paused = false; layoutKey = '' } },
    /** Runs the contextual-menu item the glasses reported (itemID = index + 1 of the menu that was sent). */
    menuAction(itemID: number) { menu[itemID - 1]?.act() },
  }
}
