import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useFriends } from "@/hooks/useFriends";
import { MusicPlaylist, useMusicPlaylists } from "@/hooks/useMusicPlaylists";
import { MAX_PLAYLIST_CONTRIBUTORS } from "@/lib/sharedPlaylists";

interface Props {
  playlist: MusicPlaylist | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The owner chooses which friends may add songs to one playlist. */
const PlaylistContributorsDialog = ({ playlist, open, onOpenChange }: Props) => {
  const { user } = useAuth();
  const friends = useFriends(user?.id, open);
  const { addContributor, removeContributor, sharing } = useMusicPlaylists();
  const [search, setSearch] = useState("");

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = friends.data ?? [];
    const matches = q ? all.filter((f) => f.username.toLowerCase().includes(q) || (f.display_name ?? "").toLowerCase().includes(q)) : all;
    const allowed = new Set(playlist?.contributorIds ?? []);
    // Friends who already contribute come first.
    return [...matches].sort((a, b) => Number(allowed.has(b.id)) - Number(allowed.has(a.id)));
  }, [friends.data, search, playlist?.contributorIds]);

  if (!playlist) return null;
  const count = playlist.contributorIds.length;
  const full = count >= MAX_PLAYLIST_CONTRIBUTORS;

  const change = async (friendId: string, username: string, allowed: boolean) => {
    try {
      if (allowed) {
        await removeContributor({ playlistId: playlist.id, userId: friendId });
        toast.success(`@${username} can no longer add songs`);
      } else {
        await addContributor({ playlistId: playlist.id, userId: friendId });
        toast.success(`@${username} can now add songs`);
      }
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn’t change who contributes");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="neo-card border-0 max-w-md w-[95vw] rounded-3xl p-4">
        <DialogHeader>
          <DialogTitle>Who can add songs</DialogTitle>
          <DialogDescription>
            Friends you allow can see “{playlist.name}”, add songs and remove the ones they added. {count} of {MAX_PLAYLIST_CONTRIBUTORS} chosen.
          </DialogDescription>
        </DialogHeader>
        <label className="neo-card-inset rounded-full px-3 py-2 flex items-center gap-2">
          <Search className="w-4 h-4 text-muted-foreground" aria-hidden />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search your friends"
            aria-label="Search your friends"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent outline-none text-sm"
          />
        </label>
        <div className="max-h-72 overflow-y-auto space-y-1" data-testid="playlist-friends" aria-live="polite">
          {friends.isLoading ? (
            <p className="text-xs text-muted-foreground py-4 text-center" role="status">Loading your friends…</p>
          ) : friends.isError ? (
            <div className="py-4 text-center space-y-2" role="alert">
              <p className="text-xs text-muted-foreground">Your friends couldn’t be loaded.</p>
              <button onClick={() => friends.refetch()} className="action-button px-3 py-1.5 text-xs">Try again</button>
            </div>
          ) : shown.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              {friends.data?.length ? "No friend matches that search." : "You can add people you follow or who follow you. Follow someone to share a playlist with them."}
            </p>
          ) : (
            shown.map((f) => {
              const allowed = playlist.contributorIds.includes(f.id);
              return (
                <div key={f.id} className="flex items-center gap-3 py-1.5">
                  <img
                    src={f.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${f.username}`}
                    alt=""
                    className="w-9 h-9 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">@{f.username}</p>
                    {f.display_name && <p className="text-[11px] text-muted-foreground truncate">{f.display_name}</p>}
                  </div>
                  <button
                    disabled={sharing || (!allowed && full)}
                    onClick={() => change(f.id, f.username, allowed)}
                    aria-pressed={allowed}
                    aria-label={allowed ? `Stop ${f.username} adding songs` : `Let ${f.username} add songs`}
                    className={`action-button px-3 py-1.5 text-xs disabled:opacity-50 ${allowed ? "" : "action-button-primary"}`}
                  >
                    {allowed ? "Remove" : "Add"}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PlaylistContributorsDialog;
