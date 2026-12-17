# NextAid brand ("Water over fuel")

Files the app uses live where Next.js expects them; the rest are kept here as masters.

| File | Use |
|---|---|
| `src/app/favicon.ico` | Fallback tab icon (16/32/48) |
| `src/app/icon.svg` | Browser tab icon. Thicker ridge, tuned for 16–32 px |
| `src/app/apple-icon.png` | iOS "Add to Home Screen", 180 px, square (iOS rounds the corners) |
| `src/app/manifest.webmanifest` | PWA manifest |
| `public/icons/icon-192.png`, `icon-512.png` | PWA / Android icons |
| `public/icons/icon-maskable-512.png` | Android adaptive icon (content inside the 80% safe zone) |
| `public/brand/logo-on-dark.svg` | Mark + wordmark, in the dark green nav bar |
| `brand/logo-on-light.svg` | Mark + wordmark for light backgrounds |
| `brand/mark.svg` | Drop alone, transparent |
| `brand/mark-mono.svg` | One-colour drop, for print / the crew sheet |
| `brand/app-icon.svg`, `app-icon-1024.png` | Master app icon (rounded tile) |

Next.js adds the `<head>` tags for the files in `src/app`; `theme-color` is set in `src/app/layout.tsx`.

The wordmark is Space Grotesk Bold, converted to outlines, so no font is needed. (Space Grotesk is under the SIL Open Font License.)

## Colours
| Token | Hex | Meaning |
|---|---|---|
| Forest | #1F3F2A | Tile / brand ground |
| Water blue | #2563A8 | Drinks |
| Fuel orange | #E8822A | Food / carbs |
| Ridge | #FFFFFF | Route profile |

## Usage
- Minimum sizes: icon 16 px (use `src/app/icon.svg`), lockup 20 px tall.
- Keep clear space of half the drop's width around the mark.
- Don't recolour the halves or put a circle above the ridge (that's what made it read as a sunset).
