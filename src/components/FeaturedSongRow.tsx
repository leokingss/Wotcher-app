import { Play, Square } from "lucide-react";
import StrandWave from "./StrandWave";

interface FeaturedSongRowProps {
  id: string | number;
  title: string;
  artist: string;
  cover: string;
  audioUrl: string;
  isPlaying: boolean;
  onTogglePlay: (id: string | number) => void;
}

const FeaturedSongRow = ({ id, title, artist, cover, isPlaying, onTogglePlay }: FeaturedSongRowProps) => (
  <div className="flex items-center gap-2 py-1.5">
    <div className="neo-card p-0.5 rounded shrink-0">
      <img src={cover} alt={title} className="w-9 h-9 rounded-sm object-cover" />
    </div>
    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
      <div className="flex items-center gap-1.5">
        <p className="text-sm font-semibold truncate">{title}</p>
        <span className="text-muted-foreground text-xs">•</span>
        <p className="text-xs text-muted-foreground truncate">{artist}</p>
      </div>
      <StrandWave isPlaying={isPlaying} height={28} />
    </div>
    <button aria-label={isPlaying ? `Stop ${title}` : `Play ${title}`} onClick={() => onTogglePlay(id)} className={`neo-button-icon w-9 h-9 flex items-center justify-center shrink-0 transition-all duration-300 ${isPlaying ? "neo-card-inset" : ""}`}>
      {isPlaying ? <Square className="w-3.5 h-3.5 fill-primary text-primary" /> : <Play className="w-3.5 h-3.5 fill-foreground text-foreground" />}
    </button>
  </div>
);
export default FeaturedSongRow;
