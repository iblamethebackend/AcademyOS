# AcademyOS design system

The redesigned landing page (`src/components/landing/home/`) is the source of truth. Two token families implement one language:

- **Site** (`--mh-*`, public website): `src/components/site/site.css`, opted into with the `.site-page` wrapper that `MarketingShell` renders on every public page (the homepage adds `.academy-home` for its own sections in `landing/home/home.css`).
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

## App patterns (`src/components/ui/workspace-data.tsx`, styles in `ui/workspace-patterns.css`)
- `WorkspaceHeader` (application-shell): page title 26px, one muted line, actions on the right. One per page.
- `SummaryStrip` (alias `Metrics`): one grouped surface with hairline-separated cells (label, number, note). Cells take `href` (whole cell links) and `tone` (`warning`/`critical`/`good` tints the number only). No icon chips, no per-metric cards.
- `AppSection`: the one panel/section heading (17px / 650) with optional description and actions. `variant="card"` for a hairline surface, `variant="plain"` for open compositions. Legacy `.staff-card`, `.family-panel`, `.ws-panel`, `.tr-panel`, `.surface-card` headings are normalised to the same scale.
- `InsetList` + `InsetRow`: Settings-style grouped list (icon, title, detail, trailing value, chevron when it links).
- States: `AppEmpty` (icon, 17px title, one sentence, one action), `AppError` (with `onRetry`), `AppLoading` (macOS spinner after 300ms, or `variant="skeleton"`), `AppToast` (transient success confirmation). Do not hand-roll `<p role="status">Loading…</p>` lines.
- `.app-toolbar` for filter rows above lists and tables.

## Motion
- Easing `--mac-ease` = `cubic-bezier(.22,1,.36,1)`; spring `--mac-spring` for arrows and thumbs.
- Durations: 120ms hover, 200–260ms disclosure and sheets, 600ms reveals.
- Reveal on scroll once per section (`Reveal` in `site/primitives.tsx`); never animate body text per word. Everything respects `prefers-reduced-motion` and the site motion switch.

## Breakpoints
375 (phone), 768 (tablet), 1024 (small laptop), 1440 (desktop), 1920 (wide). Phones: 16px inputs, 40px+ touch targets, sidebars become drawers, no horizontal page overflow.

## Accessibility
AA contrast in both themes, visible `:focus-visible` rings (accent, 2–3px), semantic landmarks and headings in order, labels on every control, Escape closes every overlay, reduced-motion respected.

## Site implementation map (public website)

**Files** (`src/components/site/`)
- `site.css`: tokens (light, dark, and `.theme-pending[data-theme="dark"]` pre-hydration variant) scoped to `.site-page`; primitives; footer; states; inner-page intro and closing band.
- `primitives.tsx`: `Reveal`, `SectionHeading`, `ActionLink`, `TextLink`, `AppIcon`, `Wallpaper`, `ProductShot` (real light/dark dashboard captures), `Breadcrumbs`, `PageIntro`, `ClosingBand`, plus the `spring`/`softSpring`/`easeOut` motion constants.
- `states.tsx`: `SiteEmpty`, `SiteError`, `SiteLoading` (spinner after a 300ms delay).
- `footer.tsx`: `SiteFooter` (rendered by `MarketingShell` on every public page, the homepage included).
- `system-page.tsx` + `system-page.css`: `SystemPage` for `app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx`.
- `visuals.ts`: app icons, tints and dashboard captures per product module, workspace and trust topic.
- `resource-pages.tsx`, `catalog-pages.tsx`, `pages.css`: page templates (below). `landing/marketing-detail.tsx` only dispatches.

**Classes**
- Layout: `.mh-wrap`, `.mh-section`, `.mh-actions`. Type: `.mh-heading`, `.mh-lede`, `.mh-eyebrow`, `.mh-footnote`, `.sp-title` (`.sp-title-md`), `.sp-lede`, `.sp-h2`, `.sp-h3`.
- Controls: `.mh-btn[data-tone=primary|glass|plain][data-size=md]`, `.mh-text-link`, `.mh-switcher` / `.mh-switcher-tab` / `.mh-switcher-thumb` (segmented control; works with `aria-selected`, `aria-pressed` or `aria-current`), `.mh-input`, `.mh-search`, `.mh-field-label`.
- Surfaces: `.mh-group` + `.mh-group-row` / `.mh-group-link` / `.mh-group-value` (grouped inset list), `.mh-window-frame` + `.mh-window-bar` + `.mh-window-title` (only where content is a window), `.mh-shot`, `.mh-menu`, `.mh-chip[data-tone=ok|lock|info]` (real status only), `.mh-app-icon`, `.mh-wallpaper`.
- States: `.mh-state[data-tone=error]`, `.mh-spinner`.

**Page archetypes** (each has one composition; do not clone landing sections)
- Product module (`ProductPage`): split hero on the page's one wallpaper with app icon, copy and a real dashboard capture (campus services shows its app icons instead); sticky availability filter beside a ruled feature ledger with status chips; apps in this area; module switcher; closing band.
- Role workspace (`WorkspacePage`): segmented role switcher (links), centred intro with availability chip, dashboard capture, sticky side note beside a numbered vertical workflow; link to the live preview dashboard.
- Field guides: index is a numbered editorial list with search and empty state; articles use a 680px reading column, sticky "In this guide" contents, numbered h2 steps and previous/next pagers.
- Comparisons: index is a grouped list (contenders, question, summary); pages are real `<table>`s (AcademyOS column tinted) that stack into labelled cells on phones.
- Trust centre: index groups topics (Policies, Data protection, Security and assurance) in grouped lists beside "How access works"; topics use a docs layout with a sticky topic nav, an "On this page" rail at 1100px+, a contact callout and a next-topic pager.
- Resources: pricing (plans + a rollout-planner window + budget disclosure), how it works (five-stage timeline with record sheets), FAQ (sticky search and categories beside grouped accordions), contact (topic radios beside a compose window that opens a mail draft), about (essay columns + launchpad of every app with live availability counts), readiness checker (checklist + gauge) and school report (checklist + live paper preview of the download).
- System: `SystemPage` (code, h1, one sentence, one primary action, grouped list of useful pages). No root `loading.tsx`: `app/workspace/loading.tsx` owns its loader and a root one would flash on every public navigation.

**QA**: `node scripts/qa/site-check.mjs` (every public route, desktop + phone) and `node scripts/qa/site-shots.mjs <routes> <sizes> <themes>` for screenshots in `test-results/site/`.
