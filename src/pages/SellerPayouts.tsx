import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { Link } from "react-router-dom";
import { PayoutLedger } from "@/components/payouts/PayoutLedger";
import { useSellerAccess } from "@/hooks/useSellerAccess";
import { SELLER_VERIFICATION_COPY, sellerVerificationState } from "@/lib/sellerVerification";
import { getStripeEnvironment, paymentsConfigured, PAYOUTS_CLOSED_MESSAGE } from "@/lib/stripe";
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Camera,
  FileCheck2,
  Lock,
} from "lucide-react";

interface ConnectStatus {
  connected: boolean;
  charges_enabled?: boolean;
  payouts_enabled?: boolean;
  details_submitted?: boolean;
}

interface IdentityStatus {
  exists: boolean;
  status: string; // not_started | requires_input | processing | verified | canceled
  verified?: boolean;
  last_error?: string | null;
}

const SellerPayouts = () => {
  const { user } = useAuth();
  const [connect, setConnect] = useState<ConnectStatus | null>(null);
  const [identity, setIdentity] = useState<IdentityStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [bankUnavailable, setBankUnavailable] = useState(false);
  const [closed, setClosed] = useState(false);
  const access = useSellerAccess(user?.id);
  const verification = sellerVerificationState(access.data?.verification);

  const refresh = async () => {
    // Payments switched off: nothing to ask, just show the notice and earnings.
    if (!paymentsConfigured()) { setClosed(true); setLoading(false); return; }
    setLoading(true);
    const [{ data: c, error: cErr }, { data: i, error: iErr }] = await Promise.all([
      supabase.functions.invoke("connect-status", { body: { environment: getStripeEnvironment() } }),
      supabase.functions.invoke("identity-status", { body: { environment: getStripeEnvironment() } }),
    ]);
    if ((c as { unavailable?: boolean })?.unavailable || (i as { unavailable?: boolean })?.unavailable) {
      setClosed(true);
      setLoading(false);
      return;
    }
    setClosed(false);
    setUnavailable(!!(cErr || iErr));
    if (!cErr) setConnect(c as ConnectStatus);
    if (!iErr) setIdentity(i as IdentityStatus);
    setLoading(false);
  };

  useEffect(() => { if (user) refresh(); }, [user?.id]);

  const startIdentity = async () => {
    setVerifying(true);
    try {
      const { data, error } = await supabase.functions.invoke("identity-start", {
        body: {
          return_url: `${window.location.origin}/payouts?identity=done`,
          environment: getStripeEnvironment(),
        },
      });
      if (error) throw error;
      if (data?.unavailable) { setClosed(true); setVerifying(false); return; }
      if (data?.url) window.location.href = data.url as string;
    } catch (e) {
      toast({ title: "Couldn't start verification", description: (e as Error).message, variant: "destructive" });
      setVerifying(false);
    }
  };

  const startOnboarding = async () => {
    setStarting(true);
    try {
      const { data, error } = await supabase.functions.invoke("connect-onboarding", {
        body: {
          return_url: `${window.location.origin}/payouts?onboarded=1`,
          refresh_url: `${window.location.origin}/payouts?refresh=1`,
          environment: getStripeEnvironment(),
        },
      });
      if (error) throw error;
      if (data?.unavailable && data.reason === "payments_not_connected") {
        setClosed(true);
        setStarting(false);
        return;
      }
      if (data?.unavailable) {
        setBankUnavailable(true);
        setStarting(false);
        return;
      }
      if (data?.url) window.location.href = data.url as string;
    } catch (e) {
      toast({ title: "Couldn't start onboarding", description: (e as Error).message, variant: "destructive" });
      setStarting(false);
    }
  };

  const identityVerified = identity?.verified === true;
  const payoutsReady = !!(connect?.connected && connect.charges_enabled && connect.payouts_enabled);

  return (
    <div className="min-h-screen bg-background text-foreground p-6 max-w-2xl mx-auto pb-24">
      <Link to="/seller" className="text-sm text-primary font-semibold" data-testid="back-to-dashboard">← Seller dashboard</Link>
      <h1 className="text-2xl font-bold mb-2 mt-2">Seller payouts</h1>
      <p className="text-muted-foreground mb-6">
        Your balance, the payouts still to come and the ones already sent.
        Wotchers keeps 12% of each sale; the rest is sent to your bank account.
      </p>

      <div className="p-5 rounded-xl border bg-card mb-4 text-sm" data-testid="payouts-verification">
        <div className="font-semibold mb-1">Seller verification</div>
        <p className="text-muted-foreground">
          <span className="text-foreground font-medium" data-testid="payouts-verification-status">{SELLER_VERIFICATION_COPY[verification].label}</span>
          {" — "}{SELLER_VERIFICATION_COPY[verification].detail}
        </p>
        {SELLER_VERIFICATION_COPY[verification].action && (
          <Link to="/seller-verification" className="text-primary font-semibold inline-block mt-2">{SELLER_VERIFICATION_COPY[verification].action}</Link>
        )}
      </div>

      <h2 className="text-lg font-semibold mb-2">Bank account</h2>

      {unavailable && !loading && (
        <div className="flex items-start gap-2 text-sm text-yellow-500 mb-4" data-testid="payouts-unavailable">
          <AlertCircle className="size-4 mt-0.5 shrink-0" />
          <span>Payout setup isn't available right now. Please try again later.</span>
        </div>
      )}

      {closed ? (
        <div className="flex items-start gap-2 text-sm text-muted-foreground p-5 rounded-xl border bg-card" data-testid="payouts-closed">
          <AlertCircle className="size-4 text-yellow-500 mt-0.5 shrink-0" />
          <span>{PAYOUTS_CLOSED_MESSAGE}</span>
        </div>
      ) : loading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Checking status…
        </div>
      ) : (
        <div className="space-y-4">
          {/* STEP 1 — Identity */}
          <StepCard
            number={1}
            title="Verify your identity"
            done={identityVerified}
            inProgress={identity?.status === "processing"}
          >
            {identityVerified ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="size-4 text-primary" /> Identity verified
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2 my-3">
                  <Hint icon={<FileCheck2 className="size-4" />} label="Photo ID" />
                  <Hint icon={<Camera className="size-4" />} label="Live selfie" />
                  <Hint icon={<Lock className="size-4" />} label="Encrypted" />
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  You'll be taken to our secure verification partner to capture a
                  government ID and a live selfie. Your documents never touch
                  Wotchers' servers — we only receive a pass/fail result.
                </p>
                {identity?.status === "processing" && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
                    <Loader2 className="size-4 animate-spin" /> Stripe is reviewing your documents…
                  </div>
                )}
                {identity?.last_error && (
                  <div className="flex items-start gap-2 text-sm text-destructive mb-3">
                    <AlertCircle className="size-4 mt-0.5" />
                    <span>Last attempt: {identity.last_error.replace(/_/g, " ")}</span>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button onClick={startIdentity} disabled={verifying}>
                    <ShieldCheck className="size-4 mr-2" />
                    {verifying ? "Opening…" : identity?.exists ? "Continue verification" : "Start verification"}
                  </Button>
                  {identity?.exists && (
                    <Button variant="outline" onClick={refresh}>Refresh</Button>
                  )}
                </div>
              </>
            )}
          </StepCard>

          {/* STEP 2 — Payout account */}
          <StepCard
            number={2}
            title="Connect payout account"
            done={!!payoutsReady}
            locked={!identityVerified}
          >
            {!identityVerified ? (
              <p className="text-sm text-muted-foreground">
                Complete identity verification to unlock this step.
              </p>
            ) : payoutsReady ? (
              <>
                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
                  <CheckCircle2 className="size-4 text-primary" /> Payouts active — sales auto-split 88% / 12%.
                </div>
                <Button variant="outline" onClick={startOnboarding} disabled={starting}>
                  {starting ? "Opening…" : "Update payout details"}
                </Button>
              </>
            ) : connect?.connected ? (
              <>
                <div className="flex items-start gap-2 text-sm text-muted-foreground mb-3">
                  <AlertCircle className="size-4 text-yellow-500 mt-0.5" />
                  Finish bank verification to start receiving payouts.
                </div>
                <div className="flex gap-2">
                  <Button onClick={startOnboarding} disabled={starting}>
                    {starting ? "Opening…" : "Continue onboarding"}
                  </Button>
                  <Button variant="outline" onClick={refresh}>Refresh</Button>
                </div>
              </>
            ) : bankUnavailable ? (
              <div className="flex items-start gap-2 text-sm text-muted-foreground" data-testid="bank-unavailable">
                <AlertCircle className="size-4 text-yellow-500 mt-0.5 shrink-0" />
                <span>
                  Bank payouts aren't open yet. Your earnings below are kept safe and
                  will be sent once payouts open.
                </span>
              </div>
            ) : (
              <Button onClick={startOnboarding} disabled={starting}>
                {starting ? "Opening…" : "Connect payout account"}
              </Button>
            )}
          </StepCard>
        </div>
      )}

      {user && <div className="mt-8"><PayoutLedger userId={user.id} /></div>}
    </div>
  );
};

const StepCard = ({
  number,
  title,
  done,
  inProgress,
  locked,
  children,
}: {
  number: number;
  title: string;
  done: boolean;
  inProgress?: boolean;
  locked?: boolean;
  children: React.ReactNode;
}) => (
  <div className={`p-5 rounded-xl border bg-card ${locked ? "border-dashed" : ""}`}>
    <div className="flex items-center gap-3 mb-2">
      <div className={`size-7 rounded-full flex items-center justify-center text-xs font-semibold ${
        done ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
      }`}>
        {done ? <CheckCircle2 className="size-4" /> : number}
      </div>
      <div className="font-semibold">{title}</div>
      {inProgress && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      {locked && <Lock className="size-4 text-muted-foreground ml-auto" />}
    </div>
    <div className="ml-10">{children}</div>
  </div>
);

const Hint = ({ icon, label }: { icon: React.ReactNode; label: string }) => (
  <div className="flex items-center gap-2 text-xs text-muted-foreground p-2 rounded-lg bg-muted/50">
    {icon} {label}
  </div>
);

export default SellerPayouts;
