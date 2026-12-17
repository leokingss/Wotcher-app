import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";
import { useAppTour } from "@/hooks/useAppTour";
import { APP_TOUR_STEPS } from "@/lib/appTour";

interface SpotlightRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

const measure = (element: Element): SpotlightRect | null => {
  const raw = element.getBoundingClientRect();
  const top = Math.max(8, raw.top - 8);
  const left = Math.max(8, raw.left - 8);
  const right = Math.min(window.innerWidth - 8, raw.right + 8);
  const bottom = Math.min(window.innerHeight - 8, raw.bottom + 8);
  if (right <= left || bottom <= top) return null;
  return { top, left, right, bottom, width: right - left, height: bottom - top };
};

const hasOpenFeatureDialog = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]:not([data-app-tour-card]), [data-tour-floating="open"]'))
    .some((element) => element.getClientRects().length > 0 && element.getAttribute("data-state") !== "closed");

const AppTourOverlay = () => {
  const { activeStep, stepIndex, stopTour, nextStep, previousStep } = useAppTour();
  const location = useLocation();
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [suspended, setSuspended] = useState(false);

  useEffect(() => {
    if (!activeStep) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !hasOpenFeatureDialog()) stopTour();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeStep, stopTour]);

  useEffect(() => {
    if (!activeStep) {
      setSuspended(false);
      return;
    }
    const check = () => setSuspended(hasOpenFeatureDialog());
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state", "data-tour-floating"] });
    return () => observer.disconnect();
  }, [activeStep]);

  useEffect(() => {
    if (!activeStep) {
      setRect(null);
      return;
    }

    setRect(null);
    let cancelled = false;
    let attempts = 0;
    let retry: number | undefined;
    let settle: number | undefined;

    const update = () => {
      if (cancelled) return;
      if (!activeStep.target) {
        setRect(null);
        return;
      }
      const element = document.querySelector(`[data-tour="${activeStep.target}"]`);
      setRect(element ? measure(element) : null);
    };

    const locate = () => {
      if (cancelled) return;
      if (!activeStep.target) {
        setRect(null);
        return;
      }
      const element = document.querySelector(`[data-tour="${activeStep.target}"]`);
      if (!element) {
        if (attempts < 20) {
          attempts += 1;
          retry = window.setTimeout(locate, 100);
        } else {
          setRect(null);
        }
        return;
      }

      const bounds = element.getBoundingClientRect();
      const outsideComfortZone = bounds.top < 64 || bounds.top > window.innerHeight * 0.55 || bounds.bottom > window.innerHeight - 120;
      if (outsideComfortZone) {
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        element.scrollIntoView({
          behavior: reducedMotion ? "auto" : "smooth",
          block: bounds.height > window.innerHeight * 0.55 ? "start" : "center",
        });
      }
      update();
      settle = window.setTimeout(update, 400);
    };

    locate();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
      window.clearTimeout(settle);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [activeStep, location.pathname, location.search]);

  if (!activeStep || stepIndex === null || suspended) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === APP_TOUR_STEPS.length - 1;

  return (
    <div className="pointer-events-none fixed inset-0 z-[80]" data-testid="app-tour">
      {rect ? (
        <>
          <div className="absolute left-0 right-0 top-0 bg-black/55" style={{ height: rect.top }} />
          <div className="absolute bottom-0 left-0 right-0 bg-black/55" style={{ top: rect.bottom }} />
          <div className="absolute left-0 bg-black/55" style={{ top: rect.top, width: rect.left, height: rect.height }} />
          <div className="absolute right-0 bg-black/55" style={{ top: rect.top, left: rect.right, height: rect.height }} />
          <div
            className="absolute rounded-2xl border-2 border-primary shadow-[0_0_0_5px_hsl(var(--primary)/0.16)]"
            style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
            data-testid="tour-spotlight"
            data-tour-target={activeStep.target}
          />
        </>
      ) : (
        <div className="absolute inset-0 bg-black/55" />
      )}

      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby="app-tour-title"
        data-app-tour-card
        className="neo-card pointer-events-auto absolute inset-x-4 mx-auto max-w-md rounded-3xl border border-primary/20 p-5 shadow-2xl"
        style={{ bottom: "calc(5.75rem + env(safe-area-inset-bottom))" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            <Compass className="h-4 w-4" />
            Guided tour
          </div>
          <button onClick={stopTour} className="neo-button-icon -mr-1 -mt-1 flex h-9 w-9 items-center justify-center rounded-full" aria-label="Exit tour" data-testid="tour-exit">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div aria-live="polite">
          <h2 id="app-tour-title" className="mt-3 text-xl font-bold" data-testid="tour-title">{activeStep.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{activeStep.description}</p>
        </div>

        <div className="mt-4 flex gap-1.5" aria-hidden="true">
          {APP_TOUR_STEPS.map((step, index) => (
            <span key={step.id} className={`h-1 flex-1 rounded-full ${index <= stepIndex ? "bg-primary" : "bg-muted"}`} />
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground" data-testid="tour-progress">Step {stepIndex + 1} of {APP_TOUR_STEPS.length}</span>
          <div className="flex items-center gap-2">
            <button onClick={previousStep} disabled={isFirst} className="neo-button flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium disabled:opacity-40" data-testid="tour-back">
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
            <button onClick={nextStep} className="action-button action-button-primary flex items-center gap-1.5 py-2 text-sm" data-testid="tour-next">
              {isLast ? "Finish tour" : "Next"}
              {!isLast && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

export default AppTourOverlay;
