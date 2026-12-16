import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";

interface FollowRequestsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId?: string | null;
  /** Called after a request is approved or declined, with whether it was approved. */
  onResolved: (approved: boolean) => void;
}

interface Requester {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

const FALLBACK_AVATAR = "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&h=100&fit=crop";

/** The owner's inbox of people asking to follow their private profile. */
const FollowRequestsSheet = ({ open, onOpenChange, userId, onResolved }: FollowRequestsSheetProps) => {
  const navigate = useNavigate();
  const [requesters, setRequesters] = useState<Requester[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !userId) return;
    setLoading(true);
    (async () => {
      const { data: rows } = await supabase
        .from("follows")
        .select("follower_id")
        .eq("following_id", userId)
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      const ids = (rows ?? []).map((r) => r.follower_id);
      if (ids.length === 0) { setRequesters([]); setLoading(false); return; }
      const { data: profiles } = await supabase
        .from("profile_directory")
        .select("id, username, display_name, avatar_url")
        .in("id", ids);
      setRequesters(profiles ?? []);
      setLoading(false);
    })();
  }, [open, userId]);

  const resolve = async (requesterId: string, approve: boolean) => {
    if (!userId) return;
    const query = approve
      ? supabase.from("follows").update({ status: "accepted" })
      : supabase.from("follows").delete();
    const { error } = await query.eq("follower_id", requesterId).eq("following_id", userId);
    if (error) { toast.error(error.message); return; }
    setRequesters((list) => list.filter((r) => r.id !== requesterId));
    onResolved(approve);
    toast.success(approve ? "Request approved" : "Request declined");
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="neo-card border-0 rounded-t-3xl max-h-[80vh]">
        <SheetHeader>
          <SheetTitle className="text-center">Follow requests</SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-2 overflow-y-auto pb-8">
          {loading && <p className="text-center text-sm text-muted-foreground py-8">Loading…</p>}
          {!loading && requesters.length === 0 && (
            <p className="text-center text-sm text-muted-foreground py-8">No follow requests</p>
          )}
          {requesters.map((r) => (
            <div key={r.id} className="flex items-center gap-3 py-2">
              <button
                onClick={() => { onOpenChange(false); navigate(`/profile/${r.username}`); }}
                className="neo-card p-0.5 rounded-full"
                aria-label={`View ${r.username}'s profile`}
              >
                <img src={r.avatar_url ?? FALLBACK_AVATAR} alt={r.username} className="w-11 h-11 rounded-full object-cover" />
              </button>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{r.username}</p>
                <p className="text-xs text-muted-foreground truncate">{r.display_name ?? r.username}</p>
              </div>
              <button
                onClick={() => resolve(r.id, true)}
                aria-label={`Approve ${r.username}`}
                className="action-button action-button-primary px-4 py-1.5 text-xs"
              >
                Approve
              </button>
              <button
                onClick={() => resolve(r.id, false)}
                aria-label={`Decline ${r.username}`}
                className="neo-button px-4 py-1.5 rounded-full text-xs font-medium"
              >
                Decline
              </button>
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default FollowRequestsSheet;
