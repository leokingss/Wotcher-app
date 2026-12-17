import { motion } from "framer-motion";
import wotcherLanding from "@/assets/wotcher-landing.png";

/** The pink wotcher logo with its breathing top half, as on the welcome page and the video end card. */
const WotcherMark = ({ className = "w-36" }: { className?: string }) => (
  <motion.div
    className={`relative mx-auto ${className}`}
    initial={{ opacity: 0, y: 12, scale: 0.96 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    transition={{ duration: 0.7, ease: "easeOut" }}
  >
    <img src={wotcherLanding} alt="Wotcher" className="w-full h-auto select-none" draggable={false} />
    <img
      src={wotcherLanding}
      aria-hidden="true"
      className="wotcher-pink-shimmer absolute inset-0 w-full h-auto select-none pointer-events-none"
      draggable={false}
      style={{ clipPath: "inset(0 0 50% 0)" }}
    />
  </motion.div>
);

export default WotcherMark;
