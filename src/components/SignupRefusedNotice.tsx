import { useEffect } from "react";
import { toast } from "sonner";
import { SIGNUP_REFUSED_TEXT, isSignupRefused } from "@/lib/invitations";

/** A Google or Apple sign-in with no account comes back with an error in the address: explain it once. */
const SignupRefusedNotice = () => {
  useEffect(() => {
    const raw = `${window.location.search}&${window.location.hash.replace(/^#/, "")}`;
    const description = new URLSearchParams(raw).get("error_description");
    if (!isSignupRefused(description)) return;
    toast.error(SIGNUP_REFUSED_TEXT, { duration: 10000 });
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  return null;
};

export default SignupRefusedNotice;
