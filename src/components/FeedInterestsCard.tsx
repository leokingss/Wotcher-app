import { useEffect, useState } from "react";
import { Sparkles, Pencil, Check, X, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useFeedInterests } from "@/hooks/useFeedInterests";
import { INTERESTS_MAX_LENGTH } from "@/lib/feedInterests";

const IDEAS = ["Vinyl & vintage synths", "Street photography", "Sneaker drops", "Indie live sessions", "Mid-century furniture"];

interface Props {
  /** Flat status line under the card, e.g. "Matching posts…" or an error. */
  status?: string | null;
}

/** Where a member tells Wotcher, in their own words, what the For You feed should surface. */
const FeedInterestsCard = ({ status }: Props) => {
  const { user } = useAuth();
  const { interests, loading, save } = useFeedInterests();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (!editing) setDraft(interests?.interests ?? "");
  }, [interests?.interests, editing]);

  if (!user || loading) return null;

  const showEditor = editing || !interests;

  const handleSave = async () => {
    try {
      await save.mutateAsync(draft);
      setEditing(false);
      toast.success(draft.trim() ? "Interests saved — matching your feed" : "Interests cleared");
    } catch {
      toast.error("Couldn't save your interests. Please try again.");
    }
  };

  const addIdea = (idea: string) => {
    const next = draft.trim() ? `${draft.trim()}, ${idea.toLowerCase()}` : idea;
    setDraft(next.slice(0, INTERESTS_MAX_LENGTH));
  };

  return (
    <section className="mx-4 mt-3 mb-4" aria-label="Train For You">
      {showEditor ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-primary mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold">Train For You</h2>
              <p className="text-[11px] text-muted-foreground leading-snug">
                Tell Wotcher what you enjoy. Your interests work alongside what you like, watch, listen to, save and comment on to shape this feed.
              </p>
            </div>
          </div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, INTERESTS_MAX_LENGTH))}
            rows={3}
            aria-label="Describe your interests"
            placeholder="e.g. analog synths, 90s hip-hop vinyl, film photography, rare sneakers…"
            className="neo-input w-full rounded-2xl px-4 py-3 text-sm resize-none bg-transparent outline-none placeholder:text-muted-foreground/60"
          />
          <div className="flex gap-2 overflow-x-auto -mx-2 px-2 py-2">
            {IDEAS.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => addIdea(idea)}
                className="neo-button-icon shrink-0 px-3 py-1.5 rounded-full text-xs text-muted-foreground"
              >
                + {idea}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">
              {draft.length}/{INTERESTS_MAX_LENGTH} · Only you can see this
            </span>
            <div className="flex items-center gap-2">
              {interests && (
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  aria-label="Cancel"
                  className="neo-button-icon p-2 rounded-full"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleSave}
                disabled={save.isPending || (!interests && !draft.trim())}
                className="neo-button-icon px-4 py-2 rounded-full text-sm font-medium text-primary flex items-center gap-1.5 disabled:opacity-50"
              >
                {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                Save interests
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <Sparkles className="w-4 h-4 text-primary mt-1 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">Your interests</p>
            <p className="text-sm leading-snug line-clamp-2">{interests.interests}</p>
            {status && <p className="text-[11px] text-muted-foreground mt-1">{status}</p>}
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="Edit interests"
            className="neo-button-icon p-2 rounded-full shrink-0"
          >
            <Pencil className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
};

export default FeedInterestsCard;
