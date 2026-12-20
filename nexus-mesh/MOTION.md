# Motion & interaction reference

Source inspected: **https://rea.tools/** (reverse-engineered with REA / in-app browser, 2026-12-20).
Only interaction behaviour and timing were taken. **No layout, copy, imagery or UI structure was copied.**

## Extracted patterns (implemented here)

| Reference behaviour | Exact value | Where it lives now |
|---|---|---|
| `prefers-reduced-motion` disables autoplay, progress rotation and smooth scroll | `matchMedia("(prefers-reduced-motion: reduce)")` checked at play time and on `change` | `App.tsx` progress effect, scroll-to-bottom, global CSS override |
| Auto-advancing progress bar | `scaleX(0) → scaleX(1)`, `linear`, Web Animations API, restart on finish | `App.tsx` `progress` effect (2 s, matched to poll interval) |
| Progress pauses on pointer enter, resumes on leave, stops on focus | `pointerenter` / `pointerleave` / `focusin` | same effect |
| rAF-throttled layout updates from many triggers | `scheduled` flag + `requestAnimationFrame` | `scheduleLoad()` |
| Live-region status text with a 2 s restore | `role="status"` / `role="alert"`, label restored after `2000ms` | toast stack in `App.tsx` + `styles.css` |
| Toasts stay readable while hovered | timers cleared on `pointerenter`, restarted on `pointerleave` | `pauseToasts` / `resumeToasts` |
| Focus moved without scrolling; Escape returns focus | `focus({ preventScroll: true })`, `tabindex="-1"` | QR/peer focus handlers and Escape handler |
| Terminal cursor blink | `terminal-blink 1s steps(1) infinite` | `.terminal-cursor` + footer |
| Image transform easing | `transform 0.5s cubic-bezier(0.16, 1, 0.3, 1)` | `.qr svg`, `.peer`, `.btn`, `.field` |
| Small border feedback | `border-color 150ms` | buttons/fields |
| Smooth scroll with instant fallback | `scrollTo({ behavior: reduced ? "auto" : "smooth" })` | thread scroll-to-bottom |

## Not present in the reference

`rea.tools` contains **no Web Audio, sound cues or `navigator.vibrate` calls** in its shipped assets
(`theme.js`, `main.js`, `home.js`, `dino-demo.js`, Cloudflare beacon). The short cue tones and
vibration patterns in `feedback.ts` are therefore **original additions**, not copied. They are
quiet (gain 0.028), mutable from the top bar, persisted in `localStorage`, and wrapped so a
blocked AudioContext can never interrupt a message send.

## Tone / identity

The NEXUS COMMAND identity is unchanged: graphite surfaces, single acid-lime accent, mono
telemetry, squared geometry, no gradients and no glass. Only the *behaviour* of motion was aligned.
