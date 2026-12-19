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
      className="neo-button-icon inline-flex min-h-10 items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium text-foreground whitespace-nowrap"
    >
      <UserPlus className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
      <span>Invite friends</span>
      {left !== undefined && (
        <span className="text-muted-foreground">
          <span aria-hidden="true">· </span>
          <span className="tabular-nums">{left}</span> left
        </span>
      )}
    </button>
  );
};

export default InviteButton;
