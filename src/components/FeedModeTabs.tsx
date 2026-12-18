import { FEED_MODES, FeedModeId } from "@/lib/feedModes";

interface FeedModeTabsProps {
  activeTab: FeedModeId;
  onTabChange: (tab: FeedModeId) => void;
}

const FeedModeTabs = ({ activeTab, onTabChange }: FeedModeTabsProps) => (
  <div
    role="group"
    aria-label="Choose your feed algorithm"
    className="neo-card-inset rounded-full p-1 h-11 flex items-center w-full"
  >
    {FEED_MODES.map((mode) => {
      const isActive = activeTab === mode.id;
      return (
        <button
          key={mode.id}
          type="button"
          aria-label={mode.label}
          aria-pressed={isActive}
          title={mode.tagline}
          onClick={() => onTabChange(mode.id)}
          className={`flex-1 min-w-0 h-9 rounded-full px-1 flex items-center justify-center gap-1 text-[11px] sm:text-xs font-semibold transition-all ${
            isActive ? "neo-button-active text-primary" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <mode.Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{mode.label}</span>
        </button>
      );
    })}
  </div>
);

export default FeedModeTabs;
