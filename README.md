# ER Clock

Alarm, stopwatch, countdown and pomodoro for **Even Realities G2** smart glasses. You set everything from the glasses or the R1 ring, with no phone needed.

Other Even Hub timer apps make you type the exact time or duration on the phone. ER Clock lets you set it with swipes. Running timers sit small and right-aligned in the top-right corner, next to the clock. A timer only takes over the display when it finishes.

| Alarm picker | Status corner + lap | Alarm fired |
|---|---|---|
| ![Alarm picker](docs/alarm-picker.png) | ![Status corner](docs/status-lap.png) | ![Alarm alert](docs/alarm-alert.png) |

*Simulator screenshots. White is transparent on the lenses, green is lit.*

## Using it

| Gesture | In a picker | On the running screen | On an alert |
|---|---|---|---|
| Swipe ▲ / ▼ | change the value (wraps around) | — | — |
| Tap | next field → Start | pause / resume the stopwatch | dismiss |
| Double tap | previous field → main menu | main menu | dismiss |
| System menu (short + long press) | Stop … any open timer | Stop … any open timer, then Lap, Reset stopwatch, Skip pomodoro phase, New countdown, New alarm | Stop … any open timer |

- **Alarm**: HH:MM in 24 h format.
- **Countdown**: H / M / S. Several can run in parallel. Add more from the system menu.
- **Stopwatch**: HH:MM:SS. Laps come from the system menu.
- **Pomodoro**: work / break / cycles, 25 / 5 / 4 by default.
- **Phone screen** (inside the Even app): a live list of every timer with cancel, pause and lap buttons, plus settings for pomodoro defaults, corner brightness, how long a lap line stays visible, and inverting the swipe direction.

The G2 has no speaker or vibration, so alerts are visual only. Timers run in the Even app on your phone. They keep going while the phone is locked, but stop if you close ER Clock.

## Development

```bash
cd app
npm install
npm run dev      # Vite dev server (on your LAN)
npm run sim      # Even Hub simulator
npm run check    # state-machine + SDK-limit self-check
```

Load it on real glasses during development by scanning a QR from the Even Realities app. Your phone and computer must be on the same Wi-Fi:

```bash
npx evenhub qr --url http://<your-ip>:5173
```

Package and upload with `npm run build && npx evenhub pack app.json dist -o er-clock.ehpk`, then use `npx evenhub upload` or `create`.

### Code layout

| File | What it does |
|---|---|
| `app/src/model.ts` | The whole app as a pure state machine: screens, gestures, timers, and the container layout for every screen. No SDK, no DOM. |
| `app/src/glasses.ts` | Sends layouts to the G2. It rebuilds the page only when the layout changes. Otherwise it uses flicker-free `textContainerUpgrade`. |
| `app/src/phone.ts` | Phone-side UI in the Even app WebView. |
| `app/src/main.ts` | Wiring: SDK events, the 500 ms tick, `localStorage` persistence. |
| `mockups/` | Design-canvas mockups and an interactive prototype of every screen. |


## License

[MIT](LICENSE)
