# src: screen rules

- `App.tsx` owns the one `<main>` and `MotionConfig reducedMotion="user"`; pages use `div`, label icon-only controls, and show a failed load separately from an empty list. Why: accessibility holds on every screen.
- Pages are loaded with `lazy` in `App.tsx`; `PageTransition` holds the `Suspense` fallback and `index.html` shows a loading message before the app starts. Why: one large download left slow connections on a blank screen.
- Choice buttons carry `aria-pressed` inside a named `role="group"`; text that appears after an action sits in an `aria-live` container that is always rendered; a screen that replaces itself moves focus to its heading. Why: a screen reader must hear selections, changes and new steps.
- Play time: `useVideoPlayTime` and `usePlayer` add seconds through `record_feed_media_progress` (clock in `lib/playTime.ts`); its For You weight is decided only in `lib/forYouPersonalization.ts` (tested). Why: one place decides what a play is worth.
- A live event is a broadcast `live_rooms` row with a `post_id` (`scheduled` until its host starts it) plus `live_room_items`; rules in `lib/liveEvents.ts` (tested), data in `hooks/useLiveEvents.ts`. Why: events reuse the broadcast's seats, chat and privacy.
- Playlist contributors change only through `add_playlist_contributor` / `remove_playlist_contributor`; rules in `lib/sharedPlaylists.ts` (tested). A broadcast's `playlist_id` makes the playlist readable by its audience and plays through `set_listening_playback`. Why: sharing must hold for direct requests.
