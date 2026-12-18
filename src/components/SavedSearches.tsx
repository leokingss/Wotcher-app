import { useNavigate } from "react-router-dom";
import { Bell, BellOff, BookmarkPlus, Check, X } from "lucide-react";
import { toast } from "sonner";
import { useSavedSearches } from "@/hooks/useSavedSearches";
import {
  canSaveSearch, SAVED_SEARCH_LIMIT, sameSearch, searchLabel, searchToParams, type SavedSearchCriteria,
} from "@/lib/savedSearches";

interface Props {
  /** The filters chosen on the Marketplace right now. */
  current: SavedSearchCriteria;
  onApply: (changes: Record<string, string | null>) => void;
}

/** Save the current Marketplace filters, reopen a saved search, and switch its alerts on or off. */
const SavedSearches = ({ current, onApply }: Props) => {
  const navigate = useNavigate();
  const { signedIn, searches, isLoading, isError, refetch, add, setAlerts, remove } = useSavedSearches();
  const saveable = canSaveSearch(current);
  const alreadySaved = searches.some((s) => sameSearch(s, current));

  const save = async () => {
    if (!signedIn) { toast.error("Sign in to save searches and get alerts"); navigate("/auth"); return; }
    if (searches.length >= SAVED_SEARCH_LIMIT) { toast.error(`You can keep up to ${SAVED_SEARCH_LIMIT} saved searches. Remove one first.`); return; }
    try {
      await add.mutateAsync(current);
      toast.success("Search saved. We'll notify you when a matching item appears.");
    } catch (e) {
      toast.error((e as { code?: string })?.code === "P0001" ? `You can keep up to ${SAVED_SEARCH_LIMIT} saved searches. Remove one first.` : "Couldn't save this search. Please try again.");
    }
  };

  return (
    <section aria-labelledby="saved-searches-heading" className="mt-5" data-testid="saved-searches">
      <div className="flex items-center justify-between gap-3 mb-2">
        <h2 id="saved-searches-heading" className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Saved searches</h2>
        {saveable && (
          <button
            type="button" onClick={save} disabled={alreadySaved || add.isPending}
            className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 ${alreadySaved ? "neo-card-inset text-primary" : "neo-button text-foreground"}`}
          >
            {alreadySaved ? <><Check className="w-3.5 h-3.5" aria-hidden="true" /> Search saved</> : <><BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" /> {add.isPending ? "Saving…" : "Save this search"}</>}
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground" role="status">Loading your saved searches…</p>
      ) : isError ? (
        <p className="text-xs text-muted-foreground" role="alert">
          Your saved searches couldn't be loaded.{" "}
          <button type="button" onClick={() => refetch()} className="text-primary font-semibold underline">Try again</button>
        </p>
      ) : searches.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="saved-searches-empty">
          {saveable
            ? "Save this search to be notified when a matching item appears."
            : "Choose a category, price range or time left, then save the search to be notified when a matching item appears."}
        </p>
      ) : (
        <ul className="space-y-2">
          {searches.map((s) => {
            const label = searchLabel(s);
            const active = sameSearch(s, current);
            return (
              <li key={s.id} className="flex items-center gap-2" data-testid="saved-search">
                <button
                  type="button" onClick={() => onApply(searchToParams(s))} aria-pressed={active}
                  aria-label={`Show ${label}`}
                  className={`flex-1 min-w-0 text-left px-3 py-2.5 rounded-xl text-xs font-medium ${active ? "neo-card-inset text-primary" : "neo-button text-foreground"}`}
                >
                  <span className="block truncate">{label}</span>
                </button>
                <button
                  type="button" aria-pressed={s.alerts_enabled} disabled={setAlerts.isPending}
                  aria-label={`Alerts for ${label}`}
                  title={s.alerts_enabled ? "Alerts on" : "Alerts off"}
                  onClick={() => setAlerts.mutate({ id: s.id, on: !s.alerts_enabled }, {
                    onSuccess: () => toast.success(s.alerts_enabled ? "Alerts off for this search" : "Alerts on for this search"),
                    onError: () => toast.error("Couldn't change alerts. Please try again."),
                  })}
                  className={`neo-button-icon w-11 h-11 flex items-center justify-center shrink-0 ${s.alerts_enabled ? "!text-primary" : "text-muted-foreground"}`}
                >
                  {s.alerts_enabled ? <Bell className="w-4 h-4" aria-hidden="true" /> : <BellOff className="w-4 h-4" aria-hidden="true" />}
                </button>
                <button
                  type="button" aria-label={`Remove saved search ${label}`} disabled={remove.isPending}
                  onClick={() => remove.mutate(s.id, {
                    onSuccess: () => toast.success("Saved search removed"),
                    onError: () => toast.error("Couldn't remove it. Please try again."),
                  })}
                  className="neo-button-icon w-11 h-11 flex items-center justify-center shrink-0 text-muted-foreground"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default SavedSearches;
