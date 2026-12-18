import { motion } from "framer-motion";
import { ReactNode, Suspense } from "react";

// Shown while a screen's code is still downloading.
export const ScreenLoading = () => (
  <div role="status" className="min-h-screen flex items-center justify-center text-muted-foreground text-sm">
    Loading…
  </div>
);

const PageTransition = ({ children }: { children: ReactNode }) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -8 }}
    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
  >
    <Suspense fallback={<ScreenLoading />}>{children}</Suspense>
  </motion.div>
);

export default PageTransition;
