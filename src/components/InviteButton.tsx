import { UserPlus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useInvitesLeft } from "@/hooks/useInvites";

/** The top-of-app shortcut to invitations, showing how many the member has left. */
const InviteButton = () => {
  const navigate = useNavigate();
  const { data: left } = useInvitesLeft();
  const label = left === undefined ? "Invite friends" : `Invite friends, ${left} left`;
  return (
    <button
      onClick={() => navigate("/invite")}
      aria-label={label}
      title={label}
      data-testid="invite-button"
      className="neo-button-icon flex items-center gap-1 px-2 py-1.5 rounded-full text-xs font-bold"
    >
      <UserPlus className="w-3.5 h-3.5 text-primary" />
      {left !== undefined && <span className="tabular-nums">{left}</span>}
    </button>
  );
};

export default InviteButton;
