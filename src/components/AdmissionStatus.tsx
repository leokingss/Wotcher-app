import { RefreshCw } from "lucide-react";
import { type GateStatus } from "@/lib/invitations";

interface Props {
  status?: GateStatus;
  failed: boolean;
  checking: boolean;
  refresh: () => void;
}

const AdmissionStatus = ({ status, failed, checking, refresh }: Props) => (
  <div className="space-y-3 text-center" data-testid="admission-status">
    <div aria-live="polite" role="status" className="space-y-2">
      <p className="font-semibold text-foreground">
        {failed ? "Status couldn't be checked" : !status ? "Checking the doors…" : status === "open" ? "The doors are open" : status === "full" ? "All member places are filled" : "New members are paused"}
      </p>
      <p className="text-xs text-muted-foreground">
        {failed ? "Try checking again. We can't confirm whether you can join yet." : status === "open" ? "You can continue with your invitation. It will be checked again when you join." : "No reopening date has been announced here. This screen checks every 30 seconds and when you return to it."}
      </p>
    </div>
    <button type="button" onClick={refresh} disabled={checking}
      className="neo-button-icon inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium disabled:opacity-50">
      <RefreshCw aria-hidden="true" className={`w-3.5 h-3.5 text-primary ${checking ? "animate-spin" : ""}`} />
      {checking ? "Checking status…" : "Check now"}
    </button>
  </div>
);

export default AdmissionStatus;