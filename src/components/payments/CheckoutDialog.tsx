import { useCallback, useRef } from "react";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { getStripe, getStripeEnvironment, PAYMENTS_CLOSED_MESSAGE } from "@/lib/stripe";
import { toast } from "sonner";
import { PaymentTestModeBanner } from "./PaymentTestModeBanner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listingId: string;
  title: string;
  shipping?: Record<string, unknown> | null;
}

// The server works out the price (the buy-now price or the winning bid);
// this only shows the payment form for it.
const CheckoutForm = ({ listingId, shipping, onClosed }: Pick<Props, "listingId" | "shipping"> & { onClosed: () => void }) => {
  const fetchClientSecret = useCallback(async (): Promise<string> => {
    const { data, error } = await supabase.functions.invoke("marketplace-checkout", {
      body: { listing_id: listingId, shipping: shipping ?? null, environment: getStripeEnvironment() },
    });
    if (data?.unavailable) {
      toast.error(PAYMENTS_CLOSED_MESSAGE);
      onClosed();
      throw new Error(PAYMENTS_CLOSED_MESSAGE);
    }
    if (error || !data?.clientSecret) {
      let message = data?.error || error?.message || "Payment could not be started";
      try {
        const detail = await (error as { context?: Response })?.context?.json();
        if (detail?.error) message = detail.error;
      } catch { /* keep the general message */ }
      toast.error(message);
      onClosed();
      throw new Error(message);
    }
    return data.clientSecret as string;
  }, [listingId, shipping, onClosed]);

  return (
    <div id="checkout" data-testid="checkout-form">
      <EmbeddedCheckoutProvider stripe={getStripe()} options={{ fetchClientSecret }}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  );
};

const CheckoutDialog = ({ open, onOpenChange, listingId, title, shipping }: Props) => {
  // Kept in a ref so the payment form is not rebuilt when the parent re-renders.
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const close = useCallback(() => onOpenChangeRef.current(false), []);
  return (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="neo-card border-0 max-w-lg w-[95vw] rounded-3xl max-h-[90vh] overflow-y-auto p-0">
      <DialogHeader className="px-6 pt-6">
        <DialogTitle>Pay for {title}</DialogTitle>
        <DialogDescription>Your card details go straight to our payment partner.</DialogDescription>
      </DialogHeader>
      <PaymentTestModeBanner />
      <div className="bg-white rounded-b-3xl overflow-hidden">
        {open && <CheckoutForm listingId={listingId} shipping={shipping} onClosed={close} />}
      </div>
    </DialogContent>
  </Dialog>
  );
};

export default CheckoutDialog;
