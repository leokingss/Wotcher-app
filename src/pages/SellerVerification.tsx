import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Clock, ShieldCheck, Upload, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useBuyerProfile } from "@/hooks/useBuyerProfile";
import { useDefaultShippingAddress } from "@/hooks/useShippingAddress";
import { sellerAccessKey, useSellerAccess } from "@/hooks/useSellerAccess";
import { documentProblem, SELLER_VERIFICATION_COPY, sellerVerificationSchema, sellerVerificationState } from "@/lib/sellerVerification";

const input = "neo-card-inset rounded-xl px-3 py-2 w-full text-sm bg-transparent outline-none";
const EMPTY = { legal_name: "", date_of_birth: "", address_line1: "", address_line2: "", city: "", region: "", postal_code: "", country: "", phone: "" };
const FIELDS: { key: keyof typeof EMPTY; label: string; type?: string; half?: boolean; autoComplete?: string }[] = [
  { key: "legal_name", label: "Legal name", half: true, autoComplete: "name" },
  { key: "date_of_birth", label: "Date of birth", type: "date", half: true, autoComplete: "bday" },
  { key: "address_line1", label: "Address line 1", autoComplete: "address-line1" },
  { key: "address_line2", label: "Address line 2 (optional)", autoComplete: "address-line2" },
  { key: "city", label: "City", half: true, autoComplete: "address-level2" },
  { key: "region", label: "Region / State (optional)", half: true, autoComplete: "address-level1" },
  { key: "postal_code", label: "Postal code", half: true, autoComplete: "postal-code" },
  { key: "country", label: "Country", half: true, autoComplete: "country-name" },
  { key: "phone", label: "Phone", type: "tel", autoComplete: "tel" },
];

const upload = async (userId: string, slot: string, file: File) => {
  const ext = (file.name.split(".").pop() || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "bin";
  const path = `${userId}/seller-${slot}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("bidder-proofs").upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw error;
  return path;
};

const SellerVerification = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const access = useSellerAccess(user?.id);
  const { profile: buyer } = useBuyerProfile(user?.id);
  const { address } = useDefaultShippingAddress(user?.id);
  const [form, setForm] = useState(EMPTY);
  const [files, setFiles] = useState<{ id?: File; idBack?: File; address?: File }>({});
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(false);

  // Start from details the member has already saved; never overwrite what was typed.
  useEffect(() => {
    setForm((s) => ({
      ...s,
      legal_name: s.legal_name || buyer?.full_name || "",
      phone: s.phone || buyer?.phone || "",
      address_line1: s.address_line1 || address?.line1 || "",
      address_line2: s.address_line2 || address?.line2 || "",
      city: s.city || address?.city || "",
      region: s.region || address?.region || "",
      postal_code: s.postal_code || address?.postal_code || "",
      country: s.country || address?.country || "",
    }));
  }, [buyer, address]);

  const state = sellerVerificationState(access.data?.verification);
  const copy = SELLER_VERIFICATION_COPY[state];
  const Icon = state === "approved" ? CheckCircle2 : state === "pending" ? Clock : state === "none" ? ShieldCheck : XCircle;
  const showForm = state === "none" || state === "rejected" || state === "revoked" || again;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const parsed = sellerVerificationSchema.safeParse(form);
    if (!parsed.success) { toast.error(parsed.error.issues[0].message); return; }
    const problem = documentProblem(files.id, "ID", true) ?? documentProblem(files.idBack, "back of ID", false) ?? documentProblem(files.address, "proof of address", true);
    if (problem) { toast.error(problem); return; }
    setBusy(true);
    try {
      const [idPath, backPath, addressPath] = await Promise.all([
        upload(user.id, "id-front", files.id!),
        files.idBack ? upload(user.id, "id-back", files.idBack) : Promise.resolve(null),
        upload(user.id, "address", files.address!),
      ]);
      const d = parsed.data;
      const { error } = await supabase.rpc("submit_seller_verification", {
        _legal_name: d.legal_name, _date_of_birth: d.date_of_birth, _address_line1: d.address_line1,
        _address_line2: d.address_line2 || null, _city: d.city, _region: d.region || null,
        _postal_code: d.postal_code, _country: d.country, _phone: d.phone,
        _id_document_path: idPath, _id_document_back_path: backPath, _proof_of_address_path: addressPath,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);
      if (error) throw error;
      toast.success("Sent — our team will review your documents.");
      setAgain(false);
      setFiles({});
      await queryClient.invalidateQueries({ queryKey: sellerAccessKey(user.id) });
      queryClient.invalidateQueries({ queryKey: ["seller-dashboard"] });
    } catch (err) {
      toast.error((err as Error).message || "Your documents couldn't be sent. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto p-4 pb-28 space-y-4">
      <button onClick={() => navigate(-1)} className="neo-button-icon p-2 rounded-full" aria-label="Back">
        <ArrowLeft className="w-4 h-4" />
      </button>
      <header className="space-y-1">
        <h1 className="text-2xl font-bold flex items-center gap-2"><ShieldCheck className="w-6 h-6 text-primary" /> Seller verification</h1>
        <p className="text-sm text-muted-foreground">
          Send your ID and proof of address. Our team reviews every submission before you can list items. Only you and our review team can see them.
        </p>
      </header>

      <section className="neo-card rounded-3xl p-5 space-y-2 text-sm" data-testid="seller-verification-card">
        {access.isLoading ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : access.isError ? (
          <p className="text-muted-foreground">Your status couldn't be loaded. <button className="text-primary font-semibold" onClick={() => access.refetch()}>Try again</button></p>
        ) : (
          <>
            <p className="flex items-center gap-2 font-medium" data-testid="seller-verification-status">
              <Icon className={`w-4 h-4 ${state === "approved" ? "text-primary" : state === "pending" || state === "none" ? "text-muted-foreground" : "text-destructive"}`} />
              {copy.label}
            </p>
            <p className="text-muted-foreground">{copy.detail}</p>
            {access.data?.verification?.reviewer_notes && state !== "pending" && (
              <p className="text-muted-foreground" data-testid="seller-verification-note">Note from our team: {access.data.verification.reviewer_notes}</p>
            )}
            {state === "approved" && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Link to="/seller" className="action-button action-button-primary inline-block">Go to seller dashboard</Link>
                {!again && <button className="action-button action-button-outline" onClick={() => setAgain(true)}>Update my documents</button>}
              </div>
            )}
            {state === "approved" && again && (
              <p className="text-xs text-muted-foreground">Sending new documents pauses listing until our team has reviewed them.</p>
            )}
          </>
        )}
      </section>

      {showForm && !access.isLoading && (
        <form onSubmit={submit} className="space-y-3" data-testid="seller-verification-form">
          <div className="grid grid-cols-2 gap-3">
            {FIELDS.map((f) => (
              <label key={f.key} className={`block space-y-1 ${f.half ? "" : "col-span-2"}`}>
                <span className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">{f.label}</span>
                <input className={input} type={f.type ?? "text"} autoComplete={f.autoComplete} maxLength={120}
                  value={form[f.key]} onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))} />
              </label>
            ))}
          </div>
          <FileSlot label="Government-issued ID (front)" required file={files.id} onChange={(f) => setFiles((s) => ({ ...s, id: f }))} />
          <FileSlot label="Government-issued ID (back)" file={files.idBack} onChange={(f) => setFiles((s) => ({ ...s, idBack: f }))} />
          <FileSlot label="Proof of address (bill or bank statement, under 3 months old)" required file={files.address} onChange={(f) => setFiles((s) => ({ ...s, address: f }))} />
          <p className="text-[11px] text-muted-foreground">
            By sending these you confirm they are yours and allow us to check them. Wotchers keeps 12% of each sale.
          </p>
          <button type="submit" disabled={busy} className="action-button action-button-primary w-full">
            {busy ? "Sending…" : "Send for review"}
          </button>
        </form>
      )}
    </div>
  );
};

const FileSlot = ({ label, required, file, onChange }: { label: string; required?: boolean; file?: File; onChange: (f: File) => void }) => (
  <label className="block neo-card-inset rounded-2xl p-3 cursor-pointer">
    <div className="flex items-center gap-2">
      <Upload className="w-4 h-4 text-primary" />
      <div className="flex-1 min-w-0">
        <p className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">{label}{required && " *"}</p>
        <p className="text-sm truncate">{file ? file.name : "Tap to upload a photo or PDF"}</p>
      </div>
    </div>
    <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && onChange(e.target.files[0])} />
  </label>
);

export default SellerVerification;
