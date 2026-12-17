import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import AdminShell from "@/components/admin/AdminShell";
import { useIsAdmin } from "@/hooks/useIsAdmin";

const COLUMNS =
  "id, user_id, status, legal_name, date_of_birth, address_line1, address_line2, city, region, postal_code, country, phone, id_document_path, id_document_back_path, proof_of_address_path, reviewer_notes, updated_at";
const FILTERS = ["pending", "approved", "rejected"] as const;

const openDocument = async (path: string) => {
  const { data, error } = await supabase.storage.from("bidder-proofs").createSignedUrl(path, 300);
  if (error || !data?.signedUrl) { toast.error("That document couldn't be opened"); return; }
  window.open(data.signedUrl, "_blank", "noopener,noreferrer");
};

const AdminSellerVerification = () => {
  const { isAdmin, loading: adminLoading } = useIsAdmin();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["admin-seller-verification", filter],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("seller_verifications").select(COLUMNS)
        .eq("status", filter).order("updated_at", { ascending: true }).order("id", { ascending: true }).limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  const review = async (id: string, approve: boolean) => {
    const note = (notes[id] ?? "").trim();
    if (!approve && !note) { toast.error("Add a note telling the member why"); return; }
    setBusy(id);
    const { error } = await supabase.rpc("review_seller_verification", { _verification_id: id, _approve: approve, _notes: note || null } as never);
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(approve ? "Approved" : "Rejected");
    queryClient.invalidateQueries({ queryKey: ["admin-seller-verification"] });
  };

  return (
    <AdminShell title="Seller verification">
      {adminLoading ? (
        <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>
      ) : !isAdmin ? (
        <p className="text-muted-foreground">Only admins can review seller verification.</p>
      ) : (
        <div className="space-y-4 max-w-3xl">
          <div className="flex gap-2">
            {FILTERS.map((f) => (
              <button key={f} onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize ${filter === f ? "neo-button-icon-active text-primary" : "neo-button text-muted-foreground"}`}>
                {f === "pending" ? "Waiting for review" : f}
              </button>
            ))}
          </div>
          {query.isLoading ? (
            <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>
          ) : query.isError ? (
            <p className="text-muted-foreground">Submissions couldn't be loaded. <button className="text-primary font-semibold" onClick={() => query.refetch()}>Try again</button></p>
          ) : (query.data ?? []).length === 0 ? (
            <p className="text-muted-foreground" data-testid="admin-sellers-empty">Nothing here.</p>
          ) : (
            (query.data ?? []).map((r) => (
              <article key={r.id} className="neo-card rounded-3xl p-5 space-y-3 text-sm" data-testid="admin-seller">
                <div>
                  <p className="font-semibold text-base">{r.legal_name}</p>
                  <p className="text-muted-foreground">Born {r.date_of_birth} · {r.phone}</p>
                  <p className="text-muted-foreground">
                    {[r.address_line1, r.address_line2, r.city, r.region, r.postal_code, r.country].filter(Boolean).join(", ")}
                  </p>
                  {r.reviewer_notes && <p className="text-muted-foreground">Note: {r.reviewer_notes}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {([["ID (front)", r.id_document_path], ["ID (back)", r.id_document_back_path], ["Proof of address", r.proof_of_address_path]] as const)
                    .filter(([, p]) => !!p).map(([label, p]) => (
                      <button key={label} onClick={() => openDocument(p!)} className="neo-button rounded-full px-3 py-1.5 text-xs flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-primary" /> {label}
                      </button>
                    ))}
                </div>
                {r.status === "pending" && (
                  <div className="space-y-2">
                    <input aria-label="Note to the member" placeholder="Note to the member (needed to reject)" maxLength={500}
                      className="neo-card-inset rounded-xl px-3 py-2 text-sm bg-transparent outline-none w-full"
                      value={notes[r.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} />
                    <div className="flex gap-2">
                      <button disabled={busy === r.id} onClick={() => review(r.id, true)} className="action-button action-button-primary">Approve</button>
                      <button disabled={busy === r.id} onClick={() => review(r.id, false)} className="action-button action-button-outline">Reject</button>
                    </div>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}
    </AdminShell>
  );
};

export default AdminSellerVerification;
