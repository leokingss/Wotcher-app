import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Music, Camera, Lock, Heart, Users, UsersRound, Radio } from "lucide-react";
import { type StoryItem } from "@/data/mockSocial";
import StoryViewer from "./StoryViewer";
import StoryComposer from "./StoryComposer";
import { useAuth } from "@/hooks/useAuth";
import { useStories } from "@/hooks/useStories";
import { useStoryViewers } from "@/hooks/useStoryViewers";
import { useLive } from "@/hooks/useLiveStore";
import { ringGradientFor, CIRCLE_THEMES } from "@/lib/circleTheme";
import type { FriendCircleEnum } from "@/hooks/useFriendCircles";

const CIRCLE_ICONS: Record<FriendCircleEnum, React.ComponentType<React.SVGProps<SVGSVGElement>>> = {
  private: Lock,
  family: Heart,
  friends: Users,
  groups: UsersRound,
};

const CircleBadge = ({ circle }: { circle: FriendCircleEnum }) => {
  const Icon = CIRCLE_ICONS[circle];
  const theme = CIRCLE_THEMES[circle];
  return (
    <span
      title={theme.label}
      aria-label={`${theme.label} circle`}
      className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full flex items-center justify-center border-2 border-background shadow-sm"
      style={{ backgroundImage: theme.ring }}
    >
      <Icon className="w-2.5 h-2.5" stroke="white" strokeWidth={3} />
    </span>
  );
};

const WATCHED_KEY = "watcher:watched-stories";
const loadWatched = (): string[] => {
  try { return JSON.parse(localStorage.getItem(WATCHED_KEY) ?? "[]"); } catch { return []; }
};
const saveWatched = (ids: string[]) => {
  try { localStorage.setItem(WATCHED_KEY, JSON.stringify(ids)); } catch {}
};

const MusicIconAnim = ({ muted = false }: { muted?: boolean }) => {
  const color = muted ? "hsl(var(--muted-foreground) / 0.55)" : "hsl(45, 100%, 50%)";
  return (
    <div className="relative h-7 mt-2 w-full flex items-center justify-center">
      <Music className={muted ? "" : "story-icon-jiggle"} style={{ color, width: 22, height: 22 }} />
    </div>
  );
};

const CameraIconAnim = ({ muted = false }: { muted?: boolean }) => {
  const color = muted ? "hsl(var(--muted-foreground) / 0.55)" : "hsl(45, 100%, 50%)";
  return (
    <div className="relative h-7 mt-2 w-full flex items-center justify-center">
      <Camera className={muted ? "" : "story-icon-flash"} style={{ color, width: 22, height: 22 }} />
    </div>
  );
};

const VideoIconAnim = ({ muted = false }: { muted?: boolean }) => {
  const color = muted ? "hsl(var(--muted-foreground) / 0.55)" : "hsl(45, 100%, 50%)";
  return (
    <div className="relative h-7 mt-2 w-full flex items-center justify-center">
      <div className="relative" style={{ width: 22, height: 22 }}>
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ color, position: "relative", zIndex: 1 }}>
          <rect x="1" y="5" width="13" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
          <path d="M14 8L20 5.5V16.5L14 14Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="5" y="2.5" width="5" height="2.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
          {!muted && <circle cx="16.5" cy="4" r="2" fill="#ef4444" className="video-rec-dot" />}
        </svg>
      </div>
    </div>
  );
};

const StoryMediaIndicator = ({ mediaType, muted }: { mediaType: "music" | "photo" | "video"; muted: boolean }) => {
  if (mediaType === "photo") return <CameraIconAnim muted={muted} />;
  if (mediaType === "video") return <VideoIconAnim muted={muted} />;
  return <MusicIconAnim muted={muted} />;
};

const Stories = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { stories: grouped, markViewed } = useStories();
  const [watchedIds, setWatchedIds] = useState<string[]>(() => loadWatched());
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);

  useEffect(() => { saveWatched(watchedIds); }, [watchedIds]);

  // Convert grouped stories → StoryItem[] used by StoryViewer (numeric id = index)
  const viewerList: StoryItem[] = grouped.map((g, i) => ({
    id: i,
    username: g.username,
    avatar: g.avatar ?? "",
    isOwn: g.isOwn,
    hasStory: true,
    mediaType: g.mediaType,
    audienceCircle: g.audienceCircle,
    dbUserId: g.user_id,
    watched: watchedIds.includes(g.user_id),
    frames: g.frames.map((f) => ({
      url: f.media_url,
      caption: f.caption ?? undefined,
      trackTitle: f.track_title ?? undefined,
      trackArtist: f.track_artist ?? undefined,
      dbId: f.id,
      expiresAt: f.expires_at,
      audienceCircle: f.audience_circle ?? null,
      filterId: f.filter_id ?? null,
      filterIntensity: f.filter_intensity ?? 100,
      stickers: (f.stickers ?? []) as any,
    })),
  }));

  const own = grouped.find((g) => g.isOwn);
  const others = grouped.filter((g) => !g.isOwn);

  const { rooms } = useLive();
  const liveRooms = rooms.slice(0, 3);
  const showLive = liveRooms.length >= 2;

  // Live viewers for the signed-in user's own story frames.
  const ownFrameIds = useMemo(() => own?.frames.map((f) => f.id) ?? [], [own]);
  const { viewers: viewersByFrame } = useStoryViewers(ownFrameIds, !!own && openIdx !== null);
  const isOwnList = (idx: number) => !!grouped[idx]?.isOwn;

  const handleAddClick = () => {
    if (!user) { navigate("/auth"); return; }
    setComposerOpen(true);
  };

  const handleOpen = (groupIndex: number) => {
    setOpenIdx(groupIndex);
    const g = grouped[groupIndex];
    if (g) {
      setWatchedIds((prev) => (prev.includes(g.user_id) ? prev : [...prev, g.user_id]));
    }
  };

  return (
    <div className="pt-0 pb-2">
      <div className="max-w-lg mx-auto">
        <div className="flex gap-3 overflow-x-auto overflow-y-visible hide-scrollbar items-start px-4 pt-3 pb-2">
          {/* Add Story button — always the + Add tile, never a preview */}
          <div className="flex flex-col items-center gap-2 flex-shrink-0">
            <button
              onClick={handleAddClick}
              className="w-[72px] h-[112px] rounded-full flex flex-col items-center pt-2 transition-transform active:scale-95 neo-button-icon"
              aria-label="Add story"
            >
              <div className="w-full h-full flex flex-col items-center justify-center">
                <div className="neo-button-icon w-10 h-10 flex items-center justify-center">
                  <Plus className="w-5 h-5 text-primary" strokeWidth={2.5} />
                </div>
                <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider mt-2">
                  Add
                </span>
              </div>
            </button>
            <span className="text-xs text-foreground font-medium">My Story</span>
          </div>

          {/* Live previews — only when 2+ lives are active */}
          {showLive && liveRooms.map((room) => (
            <button
              key={room.id}
              onClick={() => navigate(`/live/${room.id}`)}
              className="flex flex-col items-center gap-2 flex-shrink-0 group"
              aria-label={`Watch live: ${room.title}`}
            >
              <div
                className="w-[72px] h-[112px] rounded-full flex flex-col items-center pt-2 transition-transform active:scale-95 neo-button-icon"
                style={{
                  backgroundColor: "hsl(45, 100%, 50%, 0.18)",
                  boxShadow:
                    "inset 0 0 0 1.5px hsl(45, 100%, 50%, 0.55), 6px 6px 12px hsl(0, 0%, 0%, 0.45), -6px -6px 12px hsl(0, 0%, 100%, 0.04)",
                }}
              >
                <div className="relative w-14 h-14">
                  <div
                    className="w-14 h-14 rounded-full p-[2px]"
                    style={{ backgroundImage: "linear-gradient(135deg, hsl(45, 100%, 50%), hsl(0, 84%, 55%))" }}
                  >
                    <div className="w-full h-full rounded-full overflow-hidden border-2 border-background">
                      <img src={room.cover} alt={room.title} className="w-full h-full object-cover" />
                    </div>
                  </div>
                  <span
                    className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-[4px] bg-destructive text-destructive-foreground text-[8px] font-extrabold tracking-wider uppercase flex items-center gap-0.5"
                  >
                    <span className="w-1 h-1 rounded-full bg-current animate-pulse" />
                    LIVE
                  </span>
                </div>
                <div className="relative h-7 mt-2 w-full flex items-center justify-center">
                  <Radio className="w-[18px] h-[18px] story-icon-pulse" style={{ color: "hsl(45, 100%, 50%)" }} />
                </div>
              </div>
              <span className="text-xs text-foreground font-medium truncate max-w-[72px]">
                {room.host.name.split(" ")[0]}
              </span>
            </button>
          ))}

          {/* My own story preview (shown next to + Add when I have a story) */}
          {own && (
            <button
              onClick={() => handleOpen(grouped.indexOf(own))}
              aria-label="View your story"
              className="flex flex-col items-center gap-2 flex-shrink-0 group"
            >
              <div className="w-[72px] h-[112px] rounded-full flex flex-col items-center pt-2 transition-transform active:scale-95 neo-button-icon">
                <div className="relative w-14 h-14">
                  <div
                    className="w-14 h-14 rounded-full p-[2px]"
                    style={{ backgroundImage: ringGradientFor(own.audienceCircle) }}
                  >
                    <div className="w-full h-full rounded-full overflow-hidden border-2 border-background">
                      <img src={own.avatar ?? ""} alt="" className="w-full h-full object-cover" />
                    </div>
                  </div>
                  {own.audienceCircle && <CircleBadge circle={own.audienceCircle} />}
                </div>
                <StoryMediaIndicator mediaType={own.mediaType} muted={false} />
              </div>
              <span className="text-xs text-foreground font-medium">You</span>
            </button>
          )}


          {/* Other people's stories */}
          {others.map((story) => {
            const groupIndex = grouped.indexOf(story);
            const watched = watchedIds.includes(story.user_id);
            return (
              <button
                key={story.user_id}
                onClick={() => handleOpen(groupIndex)}
                aria-label={`View ${story.username}'s story`}
                className="flex flex-col items-center gap-2 flex-shrink-0 group"
              >
                <div
                  className={`w-[72px] h-[112px] rounded-full flex flex-col items-center pt-2 transition-transform active:scale-95 ${
                    watched ? "neo-card-inset opacity-60" : "neo-button-icon"
                  }`}
                >
                  <div className="relative w-14 h-14">
                    <div
                      className={`w-14 h-14 rounded-full p-[2px] ${watched ? "bg-muted-foreground/30" : ""}`}
                      style={
                        watched
                          ? undefined
                          : { backgroundImage: ringGradientFor(story.audienceCircle) }
                      }
                    >
                      <div className="w-full h-full rounded-full overflow-hidden border-2 border-background">
                        <img
                          src={story.avatar ?? ""}
                          alt=""
                          className={`w-full h-full object-cover ${watched ? "grayscale" : ""}`}
                        />
                      </div>
                    </div>
                    {story.audienceCircle && !watched && (
                      <CircleBadge circle={story.audienceCircle} />
                    )}
                  </div>
                  <StoryMediaIndicator mediaType={story.mediaType} muted={watched} />
                </div>
                <span className={`text-xs font-medium ${watched ? "text-muted-foreground" : "text-foreground"}`}>
                  {story.username}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <StoryViewer
        list={viewerList}
        startId={openIdx ?? 0}
        open={openIdx !== null}
        onClose={() => setOpenIdx(null)}
        onFrameView={(dbId) => markViewed(dbId)}
        isOwnList={isOwnList}
        viewersByFrame={viewersByFrame}
      />

      <StoryComposer open={composerOpen} onOpenChange={setComposerOpen} />
    </div>
  );
};

export default Stories;
