# AcademyOS design system

The redesigned landing page (`src/components/landing/home/`) is the source of truth. Two token families implement one language:

- **Site** (`--mh-*`, public website): `src/components/landing/home/home.css` (to be promoted to `src/components/site/site.css`).
- **App** (`--app-*`, `--mac-*`, workspaces and account windows): `src/components/ui/application-shell.css` + `ui/macos-controls.css` + `ui/mac-chrome.*`.

Both share the same accent, typeface, motion and shape rules below. Never hard-code a colour that a token already covers.

## Brand and colour
- One accent: systemIndigo `#5856d6` (light), `#7d7aff` text / `#5e5ce6` fills (dark). Do not introduce other brand colours; status colours are semantic only (success, warning, danger, info inks).
- Canvas: `#f5f5f7` light / `#0e0e12` site dark / `#1e1e20` app dark. Text `#1d1d1f` / `#f5f5f7`; muted `#5f5f66`–`#6e6e73` / `#a1a1a6`.
- The wallpaper (drifting colour fields) appears **once per page at most**: hero or closing panel. Never behind body copy, never as a card fill. No glows, no gradient text, no gradient buttons.

## Typography
- `--mac-font` (SF Pro Text → Inter) for text; `--mac-font-display` for headings.
- Site scale: hero 42–88px / 700 / 1.02 / -0.04em; section h2 32–54px / 700 / 1.06; lede 17–21px muted, `max-width: 58ch`, `text-wrap: pretty`; eyebrow 15px / 650 accent; body 16px / 1.5; footnote 13px faint.
- App scale: page title 26px / 700 (23px phone); section 15–17px / 650; body 13.5–14px; captions 12px.
- Sentence case everywhere. No ALL-CAPS labels, no letter-spaced eyebrows.

## Space and layout
- Site container `.mh-wrap` (max 1200px, gutter `clamp(20px, 4vw, 48px)`); section rhythm `--mh-space` = `clamp(32px, 5.5vw, 80px)` between major sections. Small gaps; no empty bands.
- App content max 1320px, padding `clamp(18px, 2.2vw, 32px)`; card gap 16px; card padding 20px.
- 4/8px grid. Align to a shared left edge; prefer editorial asymmetric compositions (text column + supporting visual) over uniform card grids.

## Shape
- Interactive site controls: pill (999px). App controls: 8px (buttons, fields), 7px (sidebar rows), 9px segmented track / 7px thumb, 6px menu rows.
- Site cards and tiles 24px; app cards 12px; windows 14px; popovers 12px; sheets 14px.
- Do not pill-ify static labels. Use badges only for real status.

## Components
- Buttons: `.mh-btn[data-tone=primary|glass|plain][data-size=md]` (site); `.button`, `.button.primary`, `.text-button` (app). One primary action per view.
- Text links: `.mh-text-link` with a nudging arrow.
- Segmented controls for 2–5 mutually exclusive views (`.mh-switcher`, `.app-page-tabs`).
- macOS windows (`TrafficLights` from `ui/mac-chrome`) only where a page *is* a window (product shots, account windows, setup assistant), not as decoration on every block.
- Lists: grouped inset lists with hairline separators (Settings-style) before reaching for cards.
- States (loading, empty, error, success): one icon (no illustration), a 17px title, one sentence, at most one action. Loading = macOS spinner after 300ms delay or a skeleton that mirrors the final layout.

## Motion
- Easing `--mac-ease` = `cubic-bezier(.22,1,.36,1)`; spring `--mac-spring` for arrows and thumbs.
- Durations: 120ms hover, 200–260ms disclosure and sheets, 600ms reveals.
- Reveal on scroll once per section (`Reveal` in `home/primitives.tsx`); never animate body text per word. Everything respects `prefers-reduced-motion` and the site motion switch.

## Breakpoints
375 (phone), 768 (tablet), 1024 (small laptop), 1440 (desktop), 1920 (wide). Phones: 16px inputs, 40px+ touch targets, sidebars become drawers, no horizontal page overflow.

## Accessibility
AA contrast in both themes, visible `:focus-visible` rings (accent, 2–3px), semantic landmarks and headings in order, labels on every control, Escape closes every overlay, reduced-motion respected.
