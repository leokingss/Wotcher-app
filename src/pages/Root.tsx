import { useAuth } from "@/hooks/useAuth";
import { needsWelcome } from "@/lib/appTour";
import Landing from "./Landing";
import Index from "./Index";
import Welcome from "./Welcome";

const Root = () => {
  const { user, profile, profileReady, loading } = useAuth();
  if (loading || (user && !profileReady)) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground text-sm">
        Loading…
      </div>
    );
  }
  if (!user) return <Landing />;
  // New members get the welcome and tour offer before their first feed.
  return needsWelcome(profile) ? <Welcome /> : <Index />;
};

export default Root;
