import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { getOrCreateDM } from "@/hooks/useInbox";
import { itemChatPath } from "@/lib/itemChat";

interface Props {
  /** The seller (or, from the seller's side, the buyer). */
  otherUserId: string;
  listingId: string;
  label?: string;
  className?: string;
}

/** Opens the private chat with the other person, with the item ready to attach to the first message. */
const MessageAboutItemButton = ({ otherUserId, listingId, label = "Message seller", className }: Props) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  // Demo items have no real seller to message.
  if (user?.id === otherUserId || !/^[0-9a-f-]{36}$/i.test(otherUserId)) return null;

  const open = async () => {
    if (!user) { toast.error("Sign in to send a message"); navigate("/auth"); return; }
    setBusy(true);
    try {
      const conversationId = await getOrCreateDM(otherUserId);
      navigate(itemChatPath(conversationId, listingId));
    } catch (error: any) {
      toast.error(error.message ?? "The chat couldn't be opened. Please try again.");
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={open} disabled={busy} data-testid="message-about-item"
      className={className ?? "action-button action-button-outline w-full flex items-center justify-center gap-2"}>
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />} {label}
    </button>
  );
};

export default MessageAboutItemButton;
