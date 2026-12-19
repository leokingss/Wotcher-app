import { SyntheticEvent, useCallback, useEffect, useRef } from "react";
import { isUuid, reportPlayTime } from "@/lib/feedActivity";
import { createPlayClock, PLAY_TIME_REPORT_MS } from "@/lib/playTime";

/** Times how long a video really plays and adds it to the member's private watch history. */
export const useVideoPlayTime = (videoId: string | null | undefined) => {
  const clock = useRef(createPlayClock());
  const length = useRef<number | null>(null);
  const idRef = useRef(videoId);
  idRef.current = videoId;

  const flush = useCallback(() => {
    const id = idRef.current;
    const seconds = clock.current.take(Date.now());
    if (id && isUuid(id)) void reportPlayTime({ kind: "watch", videoId: id, seconds, mediaSeconds: length.current });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => { if (clock.current.running()) flush(); }, PLAY_TIME_REPORT_MS);
    const onHide = () => { clock.current.stop(Date.now()); flush(); };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", onHide);
      clock.current.stop(Date.now());
      flush();
    };
  }, [flush, videoId]);

  const onPlaying = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const duration = event.currentTarget.duration;
    length.current = Number.isFinite(duration) && duration > 0 ? duration : null;
    clock.current.start(Date.now());
  }, []);
  const onStop = useCallback(() => { clock.current.stop(Date.now()); flush(); }, [flush]);

  return { onPlaying, onPause: onStop, onEnded: onStop, onWaiting: onStop };
};
