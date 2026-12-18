# src: screen rules

- `App.tsx` owns the one `<main>` and `MotionConfig reducedMotion="user"`; pages use `div`, label icon-only controls, and show a failed load separately from an empty list. Why: accessibility holds on every screen.
