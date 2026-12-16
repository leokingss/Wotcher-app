import { useEffect, useState } from "react";

interface Props { endsAt?: string | null; startsAt?: string | null; compact?: boolean }

const span = (diff: number) => {
  const d = Math.floor(diff / 86_400_000);
  const h = Math.floor((diff % 86_400_000) / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m ${s}s`;
};

/** Counts down to the start while an auction is scheduled, then to its end. */
const TimeLeft = ({ endsAt, startsAt, compact }: Props) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!endsAt) return null;
  const untilStart = startsAt ? new Date(startsAt).getTime() - now : 0;
  if (untilStart > 0) {
    return (
      <span className="font-medium tabular-nums text-foreground">
        {compact ? `Starts ${span(untilStart)}` : `Starts in ${span(untilStart)}`}
      </span>
    );
  }
  const diff = new Date(endsAt).getTime() - now;
  if (diff <= 0) return <span className="text-destructive font-medium">Ended</span>;
  const urgent = diff < 3_600_000;
  const txt = span(diff);
  return (
    <span className={`font-medium tabular-nums ${urgent ? "text-destructive" : "text-foreground"}`}>
      {compact ? txt : `${txt} left`}
    </span>
  );
};

export default TimeLeft;
