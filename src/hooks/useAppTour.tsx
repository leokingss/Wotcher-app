import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { APP_TOUR_STEPS, clampTourIndex, type AppTourStep } from "@/lib/appTour";
import { useAuth } from "@/hooks/useAuth";

interface AppTourContextValue {
  activeStep: AppTourStep | null;
  stepIndex: number | null;
  startTour: () => void;
  stopTour: () => void;
  nextStep: () => void;
  previousStep: () => void;
}

const AppTourContext = createContext<AppTourContextValue | null>(null);

export const AppTourProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [stepIndex, setStepIndex] = useState<number | null>(null);

  const stopTour = useCallback(() => setStepIndex(null), []);

  const goToStep = useCallback((index: number) => {
    const nextIndex = clampTourIndex(index);
    const step = APP_TOUR_STEPS[nextIndex];
    setStepIndex(nextIndex);
    if (`${location.pathname}${location.search}` !== step.route) navigate(step.route);
  }, [location.pathname, location.search, navigate]);

  const startTour = useCallback(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    goToStep(0);
  }, [user, navigate, goToStep]);

  const nextStep = useCallback(() => {
    if (stepIndex === null) return;
    if (stepIndex === APP_TOUR_STEPS.length - 1) stopTour();
    else goToStep(stepIndex + 1);
  }, [stepIndex, stopTour, goToStep]);

  const previousStep = useCallback(() => {
    if (stepIndex !== null) goToStep(stepIndex - 1);
  }, [stepIndex, goToStep]);

  useEffect(() => {
    if (!user) setStepIndex(null);
  }, [user]);

  const value = useMemo<AppTourContextValue>(() => ({
    activeStep: stepIndex === null ? null : APP_TOUR_STEPS[stepIndex],
    stepIndex,
    startTour,
    stopTour,
    nextStep,
    previousStep,
  }), [stepIndex, startTour, stopTour, nextStep, previousStep]);

  return <AppTourContext.Provider value={value}>{children}</AppTourContext.Provider>;
};

export const useAppTour = () => {
  const context = useContext(AppTourContext);
  if (!context) throw new Error("useAppTour must be used inside AppTourProvider");
  return context;
};
