import { useState } from "react";
import { DoorOpen } from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { parseGateStatus } from "@/lib/invitations";

interface Overview {
  members: number; member_cap: number | null; paused: boolean; invitations_required: boolean; status: string; reserved: number;
}

const STATUS_TEXT = {
  open: "Open: invited people can join.",
  paused: "Paused: nobody new can join. Invited people can save their place.",
  full: "Full: the member limit is reached. Invited people can save their place.",
} as const;

/** The owner's controls for how fast Wotcher grows: pause, a member limit, and whether an invitation is needed. */
const LaunchControls = () => {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [capDraft, setCapDraft] = useState<string | null>(null);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-signup-overview"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_signup_overview" as any);
      if (error) throw error;
      return (Array.isArray(data) ? data[0] : data) as unknown as Overview;
    },
  });

  if (isLoading) return <p className="text-sm text-muted-foreground mb-6">Loading launch controls…</p>;
  if (isError || !data) return <p className="text-sm text-destructive mb-6">Launch controls couldn't be loaded.</p>;

  const save = async (next: Partial<Pick<Overview, "paused" | "member_cap" | "invitations_required">>) => {
    setSaving(true);
    const merged = { ...data, ...next };
    const { error } = await supabase.rpc("set_signup_gate" as any, {
      _paused: merged.paused, _member_cap: merged.member_cap, _invitations_required: merged.invitations_required,
    });
    setSaving(false);
    if (error) { toast.error("That change couldn't be saved."); return; }
    setCapDraft(null);
    toast.success("Launch controls updated");
    queryClient.invalidateQueries({ queryKey: ["admin-signup-overview"] });
  };

  const cap = capDraft ?? (data.member_cap?.toString() ?? "");
  const capNumber = cap.trim() === "" ? null : Number(cap);
  const capValid = capNumber === null || (Number.isInteger(capNumber) && capNumber >= 1);
  const capChanged = capNumber !== data.member_cap;

  return (
    <section className="neo-card rounded-3xl p-5 mb-6 space-y-4" data-testid="launch-controls">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold flex items-center gap-2"><DoorOpen className="w-4 h-4" /> Launch controls</h2>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {data.members} members · {data.reserved} invitations waiting · {STATUS_TEXT[parseGateStatus(data.status)]}
        </p>
      </div>

      <label className="flex items-center justify-between gap-3 text-sm">
        <span>Pause new members</span>
        <Switch checked={data.paused} disabled={saving} onCheckedChange={(v) => save({ paused: v })} aria-label="Pause new members" />
      </label>

      <label className="flex items-center justify-between gap-3 text-sm">
        <span>Joining needs an invitation</span>
        <Switch checked={data.invitations_required} disabled={saving} onCheckedChange={(v) => save({ invitations_required: v })} aria-label="Joining needs an invitation" />
      </label>

      <div className="space-y-1.5">
        <label htmlFor="member-limit" className="text-sm">Member limit</label>
        <div className="flex gap-2">
          <input
            id="member-limit" type="number" min={1} inputMode="numeric" placeholder="No limit" value={cap}
            onChange={(e) => setCapDraft(e.target.value)}
            className="neo-card-inset flex-1 min-w-0 px-4 py-3 rounded-xl bg-transparent outline-none text-sm"
          />
          <button disabled={saving || !capValid || !capChanged} onClick={() => save({ member_cap: capNumber })}
            className="action-button action-button-primary px-5 disabled:opacity-50">Save</button>
        </div>
        <p className="text-xs text-muted-foreground">Leave empty for no limit. Once this many members have joined, new people wait until you raise it.</p>
      </div>
    </section>
  );
};

export default LaunchControls;
