# src: screen rules

- `App.tsx` owns the one `<main>` and `MotionConfig reducedMotion="user"`; pages use `div`, label icon-only controls, and show a failed load separately from an empty list. Why: accessibility holds on every screen.
- Pages are loaded with `lazy` in `App.tsx`; `PageTransition` holds the `Suspense` fallback and `index.html` shows a loading message before the app starts. Why: one large download left slow connections on a blank screen.
- Choice buttons carry `aria-pressed` inside a named `role="group"`; text that appears after an action sits in an `aria-live` container that is always rendered; a screen that replaces itself moves focus to its heading. Why: a screen reader must hear selections, changes and new steps.
