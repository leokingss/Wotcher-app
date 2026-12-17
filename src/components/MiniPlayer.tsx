import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { usePlayer } from "@/hooks/usePlayer";
import { formatClock } from "@/lib/playerQueue";
import StrandWave from "./StrandWave";

const MiniPlayer = () => {
  const { track, stop, isPlaying, hasAudio, hasNext, pause, resume, next, previous, getAudio } = usePlayer();
  const [time, setTime] = useState({ current: 0, total: 0 });

  useEffect(() => {
    const audio = getAudio();
    const update = () => setTime({ current: audio.currentTime || 0, total: audio.duration || 0 });
    update();
    const events = ["timeupdate", "durationchange", "emptied", "seeked"];
    events.forEach((e) => audio.addEventListener(e, update));
    return () => events.forEach((e) => audio.removeEventListener(e, update));
  }, [getAudio, track?.id]);

  const fraction = hasAudio && time.total > 0 ? Math.min(1, time.current / time.total) : 0;

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!hasAudio || !time.total) return;
    const rect = e.currentTarget.getBoundingClientRect();
    getAudio().currentTime = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * time.total;
  };

  return (
    <AnimatePresence>
      {track && (
        <motion.div
          key="mini-player"
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 30 }}
          className="fixed bottom-[88px] left-4 right-4 z-40 pointer-events-none"
          aria-live="polite"
        >
          <div data-testid="mini-player" className="neo-card max-w-lg mx-auto px-3 py-2 rounded-2xl pointer-events-auto">
            <div className="flex items-center gap-3">
              <div className="neo-card-inset p-0.5 rounded-lg shrink-0">
                <img src={track.cover} alt={track.title} className="w-9 h-9 rounded-md object-cover" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{track.title}</p>
                <div className="flex items-center gap-2 min-w-0">
                  <p className="text-xs text-muted-foreground truncate shrink-0 max-w-[40%]">{track.artist}</p>
                  <div className="flex-1 min-w-0">
                    <StrandWave isPlaying={isPlaying} height={16} />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {hasAudio && (
                  <button
                    onClick={previous}
                    aria-label="Previous song"
                    className="neo-button-icon w-9 h-9 flex items-center justify-center"
                  >
                    <SkipBack className="w-4 h-4 fill-foreground" />
                  </button>
                )}
                <button
                  onClick={hasAudio ? (isPlaying ? pause : resume) : stop}
                  aria-label={isPlaying ? "Pause" : "Play"}
                  className="neo-button-icon w-9 h-9 flex items-center justify-center"
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-foreground" /> : <Play className="w-4 h-4 fill-foreground" />}
                </button>
                {hasNext && (
                  <button
                    onClick={next}
                    aria-label="Next song"
                    className="neo-button-icon w-9 h-9 flex items-center justify-center"
                  >
                    <SkipForward className="w-4 h-4 fill-foreground" />
                  </button>
                )}
                <button
                  onClick={stop}
                  aria-label="Close player"
                  className="neo-button-icon w-9 h-9 flex items-center justify-center text-muted-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {hasAudio && (
              <div className="flex items-center gap-2 mt-1.5">
                <span data-testid="player-time" className="text-[10px] text-muted-foreground tabular-nums w-8">{formatClock(time.current)}</span>
                <div
                  onClick={seek}
                  role="slider"
                  aria-label="Song position"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(time.total)}
                  aria-valuenow={Math.round(time.current)}
                  className="flex-1 h-3 flex items-center cursor-pointer"
                >
                  <div className="w-full h-1 rounded-full bg-foreground/10 overflow-hidden">
                    <div className="h-full bg-primary rounded-full" style={{ width: `${fraction * 100}%` }} />
                  </div>
                </div>
                <span className="text-[10px] text-muted-foreground tabular-nums w-8 text-right">{formatClock(time.total)}</span>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default MiniPlayer;
