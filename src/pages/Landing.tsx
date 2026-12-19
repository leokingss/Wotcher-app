import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Radio, Music2, Users, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import wotcherLanding from "@/assets/wotcher-landing.png";

const Landing = () => {
  const reducedMotion = useReducedMotion();
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [trap, setTrap] = useState("");
  const [pending, setPending] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError("");
    try {
      const { data, error: failure } = await supabase.functions.invoke("join-launch-waitlist", { body: { email, consent, trap } });
      if (failure || !data?.ok) throw new Error(data?.error || "Your place couldn't be saved. Please try again.");
      setJoined(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Please try again."); }
    finally { setPending(false); }
  };
  return (
    <div className="min-h-screen min-h-[100dvh] bg-background text-foreground px-4 sm:px-10 flex flex-col">
      <header className="w-full max-w-5xl mx-auto flex items-center justify-between py-6 gap-4">
        <span className="text-xs tracking-[0.2em] uppercase text-muted-foreground">A little more together.</span>
        <Link to="/auth?mode=signin" className="neo-button-icon rounded-full px-5 py-2.5 text-sm font-semibold shrink-0">Log in</Link>
      </header>
      <section className="w-full max-w-5xl mx-auto flex-1 grid md:grid-cols-2 items-center gap-8 md:gap-14 py-6 sm:py-10 md:py-16">
        <motion.div initial={reducedMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="text-center md:text-left">
          <div className="relative w-36 sm:w-64 mx-auto md:mx-0 mb-6 sm:mb-10">
            <img src={wotcherLanding} alt="Wotcher" className="w-full h-auto select-none" draggable={false} />
            <img src={wotcherLanding} alt="" aria-hidden="true" className={`${reducedMotion ? "" : "wotcher-pink-shimmer"} absolute inset-0 w-full h-auto pointer-events-none`} style={{ clipPath: "inset(0 0 50% 0)" }} />
          </div>
          <p className="text-xs uppercase tracking-[0.24em] text-primary font-semibold mb-5">Invitation-only. Coming together soon.</p>
          <h1 className="text-[2rem] sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08]">Your people.<br />Your place.<br /><span className="text-primary">Your first invitation.</span></h1>
          <p className="mt-6 text-base sm:text-lg text-muted-foreground leading-relaxed max-w-md mx-auto md:mx-0">Go live with friends. Find your next favourite song. Discover something worth sharing. This is Wotcher.</p>
        </motion.div>
        <div className="w-full max-w-md mx-auto md:pt-12">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Be first. Be Wotcher.</h2>
          <p className="mt-3 text-muted-foreground leading-relaxed">Join the waiting list to be among the first invited when we open. A new place for your people starts with you.</p>
          <div aria-live="polite" className="mt-7">
            {joined ? <div role="status" className="space-y-3 py-5"><Check className="w-8 h-8 text-primary" /><h3 className="text-xl font-semibold">You're on the list.</h3><p className="text-muted-foreground">Your interest is saved. Invitations will open gradually; joining the list doesn't create an account or guarantee an opening date.</p></div> : <form onSubmit={submit} className="space-y-4">
              <label htmlFor="waitlist-email" className="block text-sm font-medium">Email address</label>
              <input id="waitlist-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" className="neo-input w-full min-w-0 text-base rounded-2xl px-5 py-4 bg-background text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary" />
              <div className="hidden" aria-hidden="true"><input tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} aria-label="Leave empty" /></div>
              <label className="flex gap-3 items-start text-xs text-muted-foreground leading-relaxed"><input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-1 accent-primary" /><span>I agree to receive Wotcher launch and invitation emails. Read our <Link to="/privacy" className="underline text-foreground">Privacy Policy</Link>.</span></label>
              <button disabled={pending || !consent} type="submit" className="neo-button-icon w-full rounded-full py-4 px-5 font-semibold text-primary flex justify-center items-center gap-3 disabled:opacity-50">{pending ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving your place…</> : <>Get my first invitation <ArrowRight className="w-4 h-4" /></>}</button>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <p className="text-xs text-muted-foreground leading-relaxed">Early interest. Gradual invitations. No account needed yet.</p>
            </form>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-8 text-sm"><span className="text-muted-foreground">Already invited?</span><Link to="/join" className="font-semibold text-primary inline-flex items-center gap-2">Use your invitation <ArrowRight className="w-4 h-4" /></Link></div>
        </div>
      </section>
      <footer className="w-full max-w-5xl mx-auto border-t border-border py-7 flex flex-col sm:flex-row items-center justify-between gap-6 text-xs text-muted-foreground">
        <div className="flex flex-wrap justify-center gap-x-6 gap-y-3"><span className="inline-flex gap-2 items-center"><Users className="w-4 h-4" /> Your circles</span><span className="inline-flex gap-2 items-center"><Radio className="w-4 h-4" /> Live together</span><span className="inline-flex gap-2 items-center"><Music2 className="w-4 h-4" /> Shared discoveries</span></div>
        <Link to="/policies" className="underline">Policies & privacy</Link>
      </footer>
    </div>
  );
};
export default Landing;
