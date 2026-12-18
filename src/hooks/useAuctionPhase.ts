import { useEffect, useState } from "react";
import { auctionPhase, nextPhaseChange, type AuctionPhase } from "@/lib/auctionSchedule";

interface Timed { starts_at?: string | null; ends_at?: string | null; status?: string | null }

/** The auction's phase, switching by itself the moment bidding opens or closes. */
export const useAuctionPhase = (listing: Timed): AuctionPhase => {
  const [, bump] = useState(0);
  const { starts_at, ends_at, status } = listing;
  const phase = auctionPhase({ starts_at, ends_at, status });
  useEffect(() => {
    const at = nextPhaseChange({ starts_at, ends_at, status });
    if (at == null) return;
    // Long waits are re-armed in steps: browsers cap timer length.
    const wait = Math.min(Math.max(at - Date.now(), 0) + 50, 2_000_000_000);
    const t = setTimeout(() => bump((n) => n + 1), wait);
    return () => clearTimeout(t);
  }, [starts_at, ends_at, status, phase]);
  return phase;
};
