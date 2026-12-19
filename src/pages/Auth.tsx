import { useEffect, useRef, useState } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";
import { validateInviteCode, claimInviteForEmail, consumeInvite, consumeClaimedInvite, fetchGateStatus, useSignupGate } from "@/hooks/useInvites";
import { SIGNUP_REFUSED_TEXT, gateMessage, isSignupRefused, type GateStatus } from "@/lib/invitations";
import WotcherMark from "@/components/WotcherMark";
import AdmissionStatus from "@/components/AdmissionStatus";

const INVITE_STORAGE_KEY = "pending_invite_code";

/** `join` is the Join wotcher page: the same sign-up, opened ready to create an account. */
const Auth = ({ join = false }: { join?: boolean }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">(
    join || params.get("mode") === "signup" ? "signup" : "signin"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [username, setUsername] = useState("");
  const [dob, setDob] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [invite, setInvite] = useState(params.get("invite") ?? localStorage.getItem(INVITE_STORAGE_KEY) ?? "");
  const [inviteCheck, setInviteCheck] = useState<{ valid: boolean; reason?: string; inviter?: string | null } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [inviteSubmitted, setInviteSubmitted] = useState(false);
  // Whether new members are being admitted. While they are not, an invited person saves their place instead.
  const [gate, setGate] = useState<GateStatus>("paused");
  const gateQuery = useSignupGate(mode === "signup");
  const [placeSavedFor, setPlaceSavedFor] = useState<string | null>(null);
  const gateClosed = gate !== "open";

  useEffect(() => {
    if (gateQuery.data) setGate(gateQuery.data);
  }, [gateQuery.data]);

  // Each step replaces the whole screen, so move focus to its heading: a screen reader then reads the new step.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) { firstStep.current = false; return; }
    headingRef.current?.focus();
  }, [sentTo, mode, inviteSubmitted, placeSavedFor]);

  const MIN_AGE = 16;
  const getAge = (iso: string) => {
    if (!iso) return 0;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 0;
    const now = new Date();
    let age = now.getFullYear() - d.getFullYear();
    const m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
    return age;
  };
  const age = getAge(dob);
  const ageOk = age >= MIN_AGE;
  const today = new Date();
  const maxDob = new Date(today.getFullYear() - MIN_AGE, today.getMonth(), today.getDate())
    .toISOString().split("T")[0];

  // Auto-validate invite code with debounce
  useEffect(() => {
    if (mode !== "signup" || (join && !inviteSubmitted)) return;
    setInviteCheck(null);
    // Email-bound invitations cannot be checked until an email is entered.
    if (!invite || invite.length < 6 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const r = await validateInviteCode(invite.trim(), email.trim());
        if (cancelled) return;
        setInviteCheck({ valid: r.valid, reason: r.reason, inviter: r.inviter_username });
        if (r.valid) localStorage.setItem(INVITE_STORAGE_KEY, invite.trim().toUpperCase());
      } catch {
        if (!cancelled) setInviteCheck({ valid: false, reason: "error" });
      }
    }, 350);
    return () => { cancelled = true; clearTimeout(t); };
  }, [invite, email, mode, join, inviteSubmitted]);

  // After verified signin, try to consume any pending invite
  useEffect(() => {
    if (loading || !user) return;
    const code = localStorage.getItem(INVITE_STORAGE_KEY);
    (async () => {
      try {
        if (code) await consumeInvite(code);
        else await consumeClaimedInvite();
        toast.success("Invite redeemed");
      } catch (e: any) {
        if (code && !String(e.message).includes("already")) {
          toast.error(e.message ?? "Could not redeem invite");
        }
      } finally {
        localStorage.removeItem(INVITE_STORAGE_KEY);
      }
      navigate("/", { replace: true });
    })();
  }, [user, loading, navigate]);

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === "signup") {
        const code = invite.trim().toUpperCase();
        if (!code) throw new Error("This app is invite-only. Enter an invite code.");
        if (password.length < 6) throw new Error("Choose a password of at least 6 characters.");
        if (password !== confirmPassword) throw new Error("The two passwords don't match.");
        if (!dob) throw new Error("Please enter your date of birth.");
        if (!ageOk) throw new Error(`You must be at least ${MIN_AGE} years old to join.`);
        if (!ageConfirmed) throw new Error("Please confirm your age is correct.");
        const r = await validateInviteCode(code, email);
        if (!r.valid) throw new Error(`Invite ${r.reason.replace("_", " ")}`);
        await claimInviteForEmail(code, email);
        if ((await fetchGateStatus().catch(() => gate)) !== "open") { setPlaceSavedFor(email.trim()); return; }
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: {
              username: username || email.split("@")[0],
              invite_code: code,
              date_of_birth: dob,
              age_verified: true,
            },
          },
        });
        if (error) {
          if (isSignupRefused(error.message)) {
            const now = await fetchGateStatus().catch(() => "open" as GateStatus);
            setGate(now);
            if (now !== "open") { setPlaceSavedFor(email.trim()); return; }
            throw new Error("This invitation can't be used with that email. Check the link you were sent.");
          }
          throw error;
        }
        localStorage.setItem(INVITE_STORAGE_KEY, code);
        toast.success("Check your email to verify your account");
        setSentTo(email);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Signed in");
      }
    } catch (err: any) {
      toast.error(err.message ?? "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  };

  const oauth = async (provider: "google" | "apple") => {
    if (mode === "signup" && !invite.trim()) {
      toast.error("This app is invite-only. Enter an invite code first.");
      return;
    }
    if (mode === "signup") {
      if (!email.trim()) { toast.error(`Enter the email of your ${provider === "google" ? "Google" : "Apple"} account in the Email box first.`); return; }
      if (!dob) { toast.error("Please enter your date of birth."); return; }
      if (!ageOk) { toast.error(`You must be at least ${MIN_AGE} years old to join.`); return; }
      if (!ageConfirmed) { toast.error("Please confirm your age is correct."); return; }
      const r = await validateInviteCode(invite.trim(), email);
      if (!r.valid) { toast.error(`Invite ${r.reason}`); return; }
      try { await claimInviteForEmail(invite.trim(), email); }
      catch (error: any) { toast.error(error.message ?? "Could not claim this invite"); return; }
      localStorage.setItem(INVITE_STORAGE_KEY, invite.trim().toUpperCase());
      localStorage.setItem("pending_dob", dob);
    }
    const { error, redirected } = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: window.location.origin,
    });
    if (error) toast.error(isSignupRefused(error.message) ? SIGNUP_REFUSED_TEXT : error.message ?? "Sign-in failed");
    if (!redirected && !error) navigate("/", { replace: true });
  };

  const sendReset = async () => {
    if (!email) return toast.error("Enter your email above first");
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) toast.error(error.message);
    else toast.success("Check your email for a reset link");
  };

  const emailEntered = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const inviteRejected = mode === "signup" && inviteCheck?.valid === false;
  // What is still missing before any sign-up button can work, in the order shown on screen.
  const stillNeeded = mode !== "signup" ? [] : [
    !emailEntered && "your email",
    !dob && "your date of birth",
    !!dob && !ageOk && `to be ${MIN_AGE} or older`,
    !!dob && ageOk && !ageConfirmed && "to tick the age confirmation",
  ].filter(Boolean) as string[];
  const passwordsMatch = password === confirmPassword;

  const admissionStatus = <AdmissionStatus status={gateQuery.data} failed={gateQuery.isError}
    checking={gateQuery.isFetching} refresh={() => { void gateQuery.refetch(); }} />;

  if (mode === "signup" && !sentTo && (gateQuery.isPending || gateQuery.isError)) {
    return <div className="min-h-screen min-h-[100dvh] flex items-center justify-center px-4 py-6 sm:px-6 sm:py-10 bg-background">
      <div className="neo-card w-full max-w-sm rounded-3xl p-5 sm:p-7 space-y-5">
        <WotcherMark className="w-24" />
        <h1 className="text-2xl font-bold text-center">Joining Wotcher</h1>
        {admissionStatus}
        <button onClick={() => setMode("signin")} className="block mx-auto text-sm text-primary">Back to sign in</button>
      </div>
    </div>;
  }

  if (sentTo) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center px-4 py-6 sm:px-6 sm:py-10 bg-background">
        <div className="neo-card w-full max-w-sm rounded-3xl p-5 sm:p-7 space-y-5 text-center" data-testid="join-check-email">
          <WotcherMark className="w-24" />
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none">Check your email</h1>
          <p className="text-sm text-muted-foreground">
            We sent a link to <span className="font-semibold text-foreground break-all">{sentTo}</span>. Open it to confirm your
            account — you'll get a short tour of wotcher before your feed.
          </p>
          <button onClick={() => { setSentTo(null); setMode("signin"); }} className="text-sm text-primary font-medium">
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  const savePlace = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const code = invite.trim().toUpperCase();
      const r = await validateInviteCode(code, email);
      if (!r.valid) {
        throw new Error(r.reason === "email_mismatch"
          ? "Use the email address this invitation was issued to."
          : "That invitation code isn't valid any more. Ask your friend for a new one.");
      }
      await claimInviteForEmail(code, email);
      setPlaceSavedFor(email.trim());
    } catch (err: any) {
      toast.error(err.message ?? "Your place couldn't be saved. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (placeSavedFor) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center px-4 py-6 sm:px-6 sm:py-10 bg-background">
        <div className="neo-card w-full max-w-sm rounded-3xl p-5 sm:p-7 space-y-5 text-center" data-testid="join-place-saved">
          <WotcherMark className="w-24" />
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none">{gate === "open" ? "You're ready to join" : "You're on the waiting list"}</h1>
          <p className="text-sm text-muted-foreground">
            Your invitation was saved for{" "}
            <span className="font-semibold text-foreground break-all">{placeSavedFor}</span> for the next 30 days. Open the same
            invitation link again to check it and finish joining once the doors reopen. This isn't a numbered queue or a guaranteed admission.
          </p>
          {admissionStatus}
          {gate === "open" && <button onClick={() => { setPlaceSavedFor(null); setInviteSubmitted(true); }}
            className="action-button action-button-primary w-full">Continue joining</button>}
          <button onClick={() => { setPlaceSavedFor(null); setMode("signin"); }} className="text-sm text-primary font-medium">
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  if (mode === "signup" && gateClosed && (!join || inviteSubmitted)) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center px-4 py-6 sm:px-6 sm:py-10 bg-background">
        <div className="neo-card w-full max-w-sm rounded-3xl p-5 sm:p-7 space-y-6" data-testid="join-waiting">
          <div className="text-center space-y-2">
            <WotcherMark className="w-28 mb-2" />
            <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none">Keep your place</h1>
            <p className="text-sm text-muted-foreground">
              {gateMessage(gate)} Add your invitation code and email, and your place is kept for when the doors reopen.
            </p>
          </div>
          {admissionStatus}
          <form onSubmit={savePlace} className="space-y-3">
            <input
              type="text" required minLength={6} placeholder="Invitation code" aria-label="Invitation code" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              value={invite} onChange={(e) => setInvite(e.target.value.toUpperCase())}
              className="neo-card-inset w-full min-w-0 px-4 py-3 rounded-xl bg-transparent outline-none text-base sm:text-sm font-mono tracking-wider"
            />
            <input
              type="email" required placeholder="Email" aria-label="Email" autoComplete="email" autoCapitalize="none" value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="neo-card-inset w-full min-w-0 px-4 py-3 rounded-xl bg-transparent outline-none text-base sm:text-sm"
            />
            <button type="submit" disabled={submitting} aria-busy={submitting || undefined}
              className="action-button action-button-primary w-full flex items-center justify-center gap-2 disabled:opacity-40">
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Keep my place
            </button>
          </form>
          <p className="text-center text-sm text-muted-foreground">
            Already have an account? <button onClick={() => setMode("signin")} className="text-primary font-medium">Sign in</button>
          </p>
        </div>
      </div>
    );
  }

  if (join && mode === "signup" && !inviteSubmitted) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center px-4 py-6 sm:px-6 sm:py-10 bg-background">
        <div className="neo-card w-full max-w-sm rounded-3xl p-5 sm:p-7 space-y-7 text-center">
          <WotcherMark className="w-36" />
          <div className="space-y-3">
            <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold">Your invitation starts here</p>
            <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">Congratulations!<br />You’re invited.</h1>
            <p className="text-sm text-muted-foreground">Your feed. Your people. Your rules.</p>
            <p className="text-sm text-muted-foreground">Add your invitation code below and take your first step into wotcher.</p>
          </div>
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            if (invite.trim().length >= 6) {
              setInvite(invite.trim().toUpperCase());
              setInviteSubmitted(true);
            }
          }}>
            <label htmlFor="welcome-invite" className="block text-xs uppercase tracking-wider text-muted-foreground font-semibold">Invitation code</label>
            <input id="welcome-invite" type="text" required minLength={6} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} aria-describedby="welcome-invite-hint" placeholder="Enter your invitation code"
              value={invite} onChange={(e) => setInvite(e.target.value.toUpperCase())}
              className="neo-card-inset w-full px-4 py-4 rounded-xl bg-transparent outline-none text-center text-base sm:text-sm font-mono tracking-widest" />
            <button type="submit" disabled={invite.trim().length < 6} className="action-button action-button-primary w-full disabled:opacity-40">Let’s go <span aria-hidden="true">→</span></button>
            <p id="welcome-invite-hint" className="text-xs text-muted-foreground">We’ll check your code with your email on the next step.</p>
          </form>
          <p className="text-sm text-muted-foreground">Already part of wotcher? <button onClick={() => setMode("signin")} className="text-primary font-medium">Sign in</button></p>
          <Link to="/" className="block text-xs text-muted-foreground">Browse as guest</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen min-h-[100dvh] flex items-center justify-center px-4 py-6 sm:px-6 sm:py-10 bg-background">
      <div className={`neo-card w-full min-w-0 ${mode === "signup" ? "max-w-lg" : "max-w-sm"} rounded-3xl p-5 sm:p-7 space-y-6`}>
        <div className="text-center space-y-1">
          {join && <WotcherMark className="w-28 mb-4" />}
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none">
            {mode === "signin" ? "Welcome back" : "Create your account"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {mode === "signin" ? "Sign in to continue" : join ? "Others decide what you see. Here, you decide." : "This app is invite-only"}
          </p>
          {join && mode === "signup" && (
            <button onClick={() => { setInviteSubmitted(false); setInviteCheck(null); }} className="text-xs text-primary pt-1"><span aria-hidden="true">← </span>Change invitation code</button>
          )}
        </div>

        {mode === "signup" && (
          <div className="space-y-2">
            <label htmlFor="signup-invite" className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Invite code</label>
            <input
              id="signup-invite" type="text" required placeholder="ABCD123XYZ" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              aria-invalid={inviteRejected || undefined} aria-describedby="signup-invite-status"
              value={invite}
              onChange={(e) => setInvite(e.target.value.toUpperCase())}
              className="neo-card-inset w-full min-w-0 px-4 py-3 rounded-xl bg-transparent outline-none text-base sm:text-sm font-mono tracking-wider"
            />
            <div id="signup-invite-status" aria-live="polite" className="space-y-2">
            {inviteCheck && (
              <p className={`text-xs flex items-center gap-1 ${inviteCheck.valid ? "text-primary" : "text-destructive"}`}>
                <ShieldCheck className="w-3.5 h-3.5" />
                {inviteCheck.valid
                  ? <>Invited by @{inviteCheck.inviter ?? "a member"}</>
                  : inviteCheck.reason === "email_mismatch"
                    ? <>Use the email address this invitation was issued to.</>
                    : <>Invite {inviteCheck.reason?.replace("_", " ")}</>}
              </p>
            )}
            {!inviteCheck && invite.trim().length >= 6 && (
              <p className="text-xs text-muted-foreground">We’ll check this code against the email you enter below.</p>
            )}
            </div>
          </div>
        )}

        {mode === "signin" && (
          <>
        <div className="space-y-2">
          <button onClick={() => oauth("google")} type="button" disabled={inviteRejected} className="w-full h-11 rounded-full border border-[#747775] bg-white text-[#1F1F1F] dark:bg-[#131314] dark:text-[#E3E3E3] dark:border-[#8E918F] flex items-center justify-center gap-2.5 px-3 text-sm font-medium disabled:opacity-40">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
            Continue with Google
          </button>
          <button onClick={() => oauth("apple")} type="button" disabled={inviteRejected} className="w-full h-11 rounded-full bg-black text-white dark:bg-white dark:text-black px-4 text-[19px] font-medium disabled:opacity-40">
            Continue with Apple
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border" />
        </div>
          </>
        )}

        <form onSubmit={handleEmail} className={mode === "signup" ? "grid grid-cols-1 sm:grid-cols-2 gap-3 [&>*]:min-w-0 sm:[&>*]:col-span-2 sm:[&>input]:col-span-1" : "space-y-3"}>
          {mode === "signup" && (
            <input
              type="text" placeholder="Username" aria-label="Username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="neo-card-inset w-full min-w-0 px-4 py-3 rounded-xl bg-transparent outline-none text-base sm:text-sm"
            />
          )}
          <input
            type="email" required placeholder="Email" aria-label="Email" autoComplete="email" autoCapitalize="none" value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="neo-card-inset w-full min-w-0 px-4 py-3 rounded-xl bg-transparent outline-none text-base sm:text-sm"
          />
          <input
            type="password" required minLength={6} aria-label="Password"
            placeholder={mode === "signup" ? "Choose a password" : "Password"}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="neo-card-inset w-full min-w-0 px-4 py-3 rounded-xl bg-transparent outline-none text-base sm:text-sm"
          />
          {mode === "signup" && (
            <>
              <input
                type="password" required minLength={6} placeholder="Repeat password" aria-label="Repeat password"
                autoComplete="new-password" value={confirmPassword}
                aria-invalid={(!!confirmPassword && !passwordsMatch) || undefined} aria-describedby="signup-password-match"
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="neo-card-inset w-full min-w-0 px-4 py-3 rounded-xl bg-transparent outline-none text-base sm:text-sm"
              />
              <div id="signup-password-match" aria-live="polite">
              {confirmPassword && !passwordsMatch && (
                <p className="text-xs text-destructive">The two passwords don’t match.</p>
              )}
              </div>
            <div className="space-y-2">
              <label htmlFor="signup-dob" className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                Date of birth
              </label>
              <input
                id="signup-dob"
                type="date"
                autoComplete="bday"
                aria-invalid={(!!dob && !ageOk) || undefined}
                aria-describedby="signup-dob-status"
                required
                max={maxDob}
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="neo-card-inset w-full min-w-0 px-4 py-3 rounded-xl bg-transparent outline-none text-base sm:text-sm"
              />
              <div id="signup-dob-status" aria-live="polite">
              {!dob && (
                <p className="text-xs text-muted-foreground">Choose the day you were born — it isn’t filled in yet.</p>
              )}
              {dob && !ageOk && (
                <p className="text-xs text-destructive flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  You must be at least {MIN_AGE} years old to join.
                </p>
              )}
              </div>
              {dob && ageOk && (
                <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={ageConfirmed}
                    onChange={(e) => setAgeConfirmed(e.target.checked)}
                    className="mt-0.5 accent-primary"
                  />
                  <span>
                    I confirm I am {age} years old and meet the minimum age of {MIN_AGE}. Providing false information may result in account removal.
                  </span>
                </label>
              )}
            </div>
              <p className="text-xs text-muted-foreground">
                By joining you agree to our{" "}
                <Link to="/terms" className="text-primary underline underline-offset-2">Terms</Link>,{" "}
                <Link to="/guidelines" className="text-primary underline underline-offset-2">Community Guidelines</Link> and{" "}
                <Link to="/privacy" className="text-primary underline underline-offset-2">Privacy Policy</Link>.
              </p>
              {stillNeeded.length > 0 && (
                <p id="signup-still-needed" className="text-xs text-muted-foreground" data-testid="signup-still-needed">
                  Still needed: {stillNeeded.join(", ")}.
                </p>
              )}
            </>
          )}
          <button
            type="submit"
            disabled={submitting || inviteRejected}
            aria-busy={submitting || undefined}
            aria-describedby={stillNeeded.length > 0 ? "signup-still-needed" : undefined}
            className="action-button action-button-primary w-full flex items-center justify-center gap-2 disabled:opacity-40"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === "signin" ? "Sign in" : "Sign up with email"}
          </button>
          {mode === "signup" && (
            <p className="text-xs text-muted-foreground text-center">We’ll email you a link to confirm your account.</p>
          )}
          {mode === "signin" && (
            <button
              type="button" onClick={sendReset}
              className="block w-full text-center text-xs text-muted-foreground hover:text-foreground pt-1"
            >
              Forgot password?
            </button>
          )}
        </form>

        {mode === "signup" && (
          <>
        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border" />
        </div>

            <p className="text-xs text-muted-foreground text-center">
              Prefer Google or Apple? Fill in the email of that account and your date of birth above — no password needed.
            </p>
        <div className="space-y-2">
          <button onClick={() => oauth("google")} type="button" disabled={inviteRejected} className="w-full h-11 rounded-full border border-[#747775] bg-white text-[#1F1F1F] dark:bg-[#131314] dark:text-[#E3E3E3] dark:border-[#8E918F] flex items-center justify-center gap-2.5 px-3 text-sm font-medium disabled:opacity-40">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
            Continue with Google
          </button>
          <button onClick={() => oauth("apple")} type="button" disabled={inviteRejected} className="w-full h-11 rounded-full bg-black text-white dark:bg-white dark:text-black px-4 text-[19px] font-medium disabled:opacity-40">
            Continue with Apple
          </button>
        </div>
          </>
        )}

        <p className="text-center text-sm text-muted-foreground">
          {mode === "signin" ? "No account?" : "Already have one?"}{" "}
          <button
            onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
            className="text-primary font-medium"
          >
            {mode === "signin" ? "Sign up" : "Sign in"}
          </button>
        </p>

        <Link to="/" className="block text-center text-xs text-muted-foreground hover:text-foreground">
          Browse as guest
        </Link>
      </div>
    </div>
  );
};

export default Auth;
