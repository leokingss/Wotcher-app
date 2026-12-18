import { useEffect, useRef, useState } from "react";
import { X, Image as ImageIcon, Film, Music, Camera, Plus, Trash2, Loader2, ChevronLeft, ChevronRight, Radio, Globe2, Lock, Users, Heart, UsersRound, Maximize2, Minimize2, Wand2, Sticker as StickerIcon, Type as TypeIcon, ImagePlus, Video as VideoIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import type { StoryMediaType } from "@/data/mockSocial";
import LiveStreamMode from "@/components/LiveStreamMode";
import TagAndLocationPicker, { TaggedPerson, LocationTag } from "@/components/TagAndLocationPicker";
import { LocationPicker } from "@/components/LocationPicker";
import { SavedLocation } from "@/lib/places";
import type { FriendCircleEnum } from "@/hooks/useFriendCircles";
import { CIRCLE_THEMES } from "@/lib/circleTheme";
import StoryCamera from "@/components/stories/StoryCamera";
import FilterCarousel from "@/components/stories/FilterCarousel";
import IntensitySlider from "@/components/stories/IntensitySlider";
import StoryParticles from "@/components/stories/StoryParticles";
import BeautyPanel from "@/components/stories/BeautyPanel";
import BeautyPhotoCanvas, { BeautyPhotoCanvasHandle } from "@/components/stories/BeautyPhotoCanvas";
import AREffectCarousel from "@/components/stories/AREffectCarousel";
import StickerPicker from "@/components/stories/StickerPicker";
import StickerLayer from "@/components/stories/StickerLayer";
import AudiencePicker from "@/components/stories/AudiencePicker";
import TextStoryEditor from "@/components/stories/TextStoryEditor";
import type { Sticker } from "@/lib/stickers";
import { BEAUTY_OFF, BeautyParams, isBeautyActive } from "@/lib/beauty/BeautyEngine";
import { isAREffectActive } from "@/lib/ar/arEffects";
import { Sparkle, Glasses } from "lucide-react";
import { FILTER_NONE, FilterPreset, getFilterById, cssFilterAt, overlayStrength } from "@/lib/storyFilters";
import { useFavoriteFilters } from "@/hooks/useFavoriteFilters";

interface DraftFrame {
  id: string;
  file: File;
  preview: string;
  fileType: "image" | "video";
  caption: string;
  /** Per-frame filter so the user can vary the look across slides. */
  filterId: string;
  filterIntensity: number;
  /** Per-frame beauty parameters (photos only). */
  beauty: BeautyParams;
  /** Per-frame AR face effect (photos only — videos bake at capture time). */
  arEffectId: string;
  /** Phase 4 — interactive sticker overlays. */
  stickers: Sticker[];
}

interface StoryComposerProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onPublished?: () => void;
}

const StoryComposer = ({ open, onOpenChange, onPublished }: StoryComposerProps) => {
  const { user } = useAuth();
  const [frames, setFrames] = useState<DraftFrame[]>([]);
  const [current, setCurrent] = useState(0);
  const [storyType, setStoryType] = useState<StoryMediaType>("photo");
  const [trackTitle, setTrackTitle] = useState("");
  const [trackArtist, setTrackArtist] = useState("");
  const [posting, setPosting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  /** Active capture mode while the composer is empty. */
  const [entryMode, setEntryMode] = useState<"photo" | "video" | "text" | "live">("photo");
  const [liveMode, setLiveMode] = useState(false);
  const [tagged, setTagged] = useState<TaggedPerson[]>([]);
  const [location, setLocation] = useState<LocationTag | null>(null);
  const [geoLocation, setGeoLocation] = useState<SavedLocation | null>(null);
  /** null = public; otherwise scoped to the chosen friend circle. */
  const [audience, setAudience] = useState<FriendCircleEnum | null>(null);
  /** Toggles between the inline preview and a full-screen "maximised" view. */
  const [maximized, setMaximized] = useState(false);
  /** Open the in-app capture camera with live filters. */
  const [cameraOpen, setCameraOpen] = useState(false);
  /** Filter UI panel (carousel + intensity) toggle for uploaded media. */
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  /** Beauty pack panel toggle (photos only). */
  const [beautyOpen, setBeautyOpen] = useState(false);
  /** AR face effects panel toggle (photos only). */
  const [arOpen, setArOpen] = useState(false);
  /** Sticker picker sheet (polls / music / emoji / mention). */
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);
  /** Refs to per-frame BeautyPhotoCanvas so we can bake the beauty render into the uploaded blob. */
  const beautyCanvasRefs = useRef<Map<string, BeautyPhotoCanvasHandle | null>>(new Map());
  const { favorites, toggleFavorite } = useFavoriteFilters();

  const reset = () => {
    frames.forEach((f) => URL.revokeObjectURL(f.preview));
    setFrames([]);
    setCurrent(0);
    setStoryType("photo");
    setEntryMode("photo");
    setTrackTitle("");
    setTrackArtist("");
    setTagged([]);
    setLocation(null);
    setAudience(null);
  };

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      frames.forEach((f) => URL.revokeObjectURL(f.preview));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClose = () => {
    if (posting) return;
    reset();
    setLiveMode(false);
    onOpenChange(false);
  };

  const handlePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const next: DraftFrame[] = [];
    Array.from(files).forEach((file) => {
      const isVid = file.type.startsWith("video/");
      const isImg = file.type.startsWith("image/");
      if (!isVid && !isImg) return;
      next.push({
        id: Math.random().toString(36).slice(2, 9),
        file,
        preview: URL.createObjectURL(file),
        fileType: isVid ? "video" : "image",
        caption: "",
        filterId: "none",
        filterIntensity: 100,
        beauty: BEAUTY_OFF,
        arEffectId: "none",
        stickers: [],
      });
    });
    if (next.length === 0) return;
    setFrames((prev) => {
      const merged = [...prev, ...next];
      // Auto-detect story type from first frame
      if (prev.length === 0) {
        setStoryType(next[0].fileType === "video" ? "video" : "photo");
      }
      return merged;
    });
    e.target.value = "";
  };

  const removeFrame = (id: string) => {
    setFrames((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.preview);
      const next = prev.filter((f) => f.id !== id);
      if (current >= next.length && next.length > 0) setCurrent(next.length - 1);
      if (next.length === 0) setCurrent(0);
      return next;
    });
  };

  const updateCaption = (id: string, caption: string) => {
    setFrames((prev) => prev.map((f) => (f.id === id ? { ...f, caption } : f)));
  };

  const publish = async () => {
    if (!user) {
      toast.error("Please sign in");
      return;
    }
    if (frames.length === 0) return;

    setPosting(true);
    try {
      // Make sure we have a fresh access token before uploading — without it,
      // supabase-js falls back to the anon key and storage RLS rejects the upload.
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !sessionData.session) {
        toast.error("Your session expired. Please sign in again.");
        setPosting(false);
        return;
      }
      // Upload each frame to media storage, then insert one stories row per frame
      const rows: any[] = [];
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        // Bake beauty + AR pack into the upload for photo frames so what the
        // user saw in the preview matches what gets stored.
        let uploadFile: Blob = f.file;
        let uploadType = f.file.type;
        let ext = f.file.name.split(".").pop() || (f.fileType === "video" ? "mp4" : "jpg");
        const photoFaceFx =
          f.fileType === "image" &&
          (isBeautyActive(f.beauty) || isAREffectActive(f.arEffectId));
        if (photoFaceFx) {
          const handle = beautyCanvasRefs.current.get(f.id);
          const baked = await handle?.toBlob(0.92);
          if (baked) {
            uploadFile = baked;
            uploadType = "image/jpeg";
            ext = "jpg";
          }
        }
        const path = `${user.id}/stories/${Date.now()}-${i}.${ext}`;
        const { error: upErr } = await supabase.storage.from("media").upload(path, uploadFile, {
          contentType: uploadType,
          upsert: false,
        });
        if (upErr) throw upErr;
        const { data: urlData } = supabase.storage.from("media").getPublicUrl(path);
        const tagSuffix = i === 0 && tagged.length ? " " + tagged.map((t) => `@${t.handle}`).join(" ") : "";
        const locPrefix = i === 0 && location ? `📍 ${location.name} · ` : "";
        const caption = ((locPrefix + (f.caption.trim() || "")) + tagSuffix).trim() || null;
        // When face FX were baked into the upload we also burned in the CSS
        // colour grade, so we mustn't apply it a second time at view-time.
        const fxBaked = photoFaceFx && uploadFile !== f.file;
        rows.push({
          user_id: user.id,
          media_type: storyType,
          media_url: urlData.publicUrl,
          caption,
          audience_circle: audience,
          location_id: i === 0 ? geoLocation?.id ?? null : null,
          filter_id: fxBaked || f.filterId === "none" ? null : f.filterId,
          filter_intensity: fxBaked ? 0 : f.filterIntensity,
          ar_effect_id: isAREffectActive(f.arEffectId) ? f.arEffectId : null,
          stickers: f.stickers as any,
          track_title:
            i === 0 && storyType === "music" && trackTitle.trim() ? trackTitle.trim() : null,
          track_artist:
            i === 0 && storyType === "music" && trackArtist.trim() ? trackArtist.trim() : null,
        });
      }

      const { error: insErr } = await supabase.from("stories").insert(rows);
      if (insErr) throw insErr;

      toast.success("Story published");
      reset();
      onOpenChange(false);
      onPublished?.();
    } catch (err: any) {
      toast.error(err?.message ?? "Could not publish story");
    } finally {
      setPosting(false);
    }
  };

  const active = frames[current];

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      {/* Full-screen maximised preview — overlays the dialog without disrupting form state. */}
      {maximized && active && (
        <div
          className="fixed inset-0 z-[60] bg-black/95 flex items-center justify-center"
          onClick={() => setMaximized(false)}
        >
          <button
            onClick={(e) => { e.stopPropagation(); setMaximized(false); }}
            className="absolute top-4 right-4 neo-button-icon p-2 bg-background/20 backdrop-blur-sm text-white"
            aria-label="Minimise preview"
          >
            <Minimize2 className="w-5 h-5" />
          </button>
          {active.fileType === "video" ? (
            <video
              src={active.preview}
              className="max-w-full max-h-full object-contain"
              controls
              autoPlay
              playsInline
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <img
              src={active.preview}
              alt=""
              className="max-w-full max-h-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          )}
        </div>
      )}
      <DialogContent className="neo-card border-0 max-w-md w-[95vw] p-0 rounded-3xl overflow-hidden max-h-[92vh] flex flex-col [&>button.absolute]:hidden">
        <DialogHeader className="px-4 py-3 border-b border-border/50 flex-shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button onClick={handleClose} className="neo-button-icon p-2" aria-label="Close">
              <X className="w-5 h-5" />
            </button>
            <DialogTitle className="font-semibold flex-1 text-center">
              {liveMode ? "Live Co-share" : "New Story"}
            </DialogTitle>
            {liveMode ? (
              <span className="w-9" />
            ) : (
              <button
                onClick={publish}
                disabled={frames.length === 0 || posting}
                className="action-button action-button-primary py-1.5 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {posting && <Loader2 className="w-4 h-4 animate-spin" />}
                Share
              </button>
            )}
          </div>
        </DialogHeader>

        <div className="p-4 space-y-4 overflow-y-auto">
          {liveMode ? (
            <LiveStreamMode onClose={() => { setLiveMode(false); setEntryMode("photo"); }} />
          ) : (<>

          {/* Frame preview area */}
          {active ? (
            <div className="relative neo-card-inset rounded-2xl overflow-hidden">
              <div className="relative aspect-[9/14] bg-black">
                {(() => {
                  const preset = getFilterById(active.filterId);
                  const t = overlayStrength(active.filterIntensity);
                  const fStyle = { filter: cssFilterAt(preset, active.filterIntensity) } as const;
                  const beautyOn = active.fileType === "image" && isBeautyActive(active.beauty);
                  const arOn = active.fileType === "image" && isAREffectActive(active.arEffectId);
                  const useFaceCanvas = beautyOn || arOn;
                  return (
                    <>
                      {active.fileType === "video" ? (
                        <video
                          key={active.id}
                          src={active.preview}
                          className="w-full h-full object-cover"
                          style={fStyle}
                          controls
                          playsInline
                        />
                      ) : useFaceCanvas ? (
                        <BeautyPhotoCanvas
                          key={active.id}
                          ref={(h) => beautyCanvasRefs.current.set(active.id, h)}
                          src={active.preview}
                          preset={preset}
                          intensity={active.filterIntensity}
                          beauty={active.beauty}
                          arEffectId={active.arEffectId}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img src={active.preview} alt="" className="w-full h-full object-cover" style={fStyle} />
                      )}
                      {!useFaceCanvas && preset.tint && (
                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            backgroundColor: preset.tint.color,
                            opacity: preset.tint.opacity * t,
                            mixBlendMode: preset.tint.blend ?? "soft-light",
                          }}
                        />
                      )}
                      {!useFaceCanvas && preset.vignette && (
                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            boxShadow: `inset 0 0 ${80 + preset.vignette * t * 120}px ${20 + preset.vignette * t * 80}px rgba(0,0,0,${preset.vignette * t * 0.85})`,
                          }}
                        />
                      )}
                      {preset.particles && (
                        <StoryParticles kind={preset.particles} intensity={t} />
                      )}
                      <StickerLayer
                        stickers={active.stickers}
                        editable
                        onChange={(next) =>
                          setFrames((prev) =>
                            prev.map((f) => (f.id === active.id ? { ...f, stickers: next } : f)),
                          )
                        }
                      />
                    </>
                  );
                })()}

                {/* Frame nav */}
                {frames.length > 1 && (
                  <>
                    {current > 0 && (
                      <button
                        onClick={() => setCurrent((c) => c - 1)}
                        className="absolute left-2 top-1/2 -translate-y-1/2 neo-button-icon p-2 bg-background/80 backdrop-blur-sm"
                        aria-label="Previous frame"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                    )}
                    {current < frames.length - 1 && (
                      <button
                        onClick={() => setCurrent((c) => c + 1)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 neo-button-icon p-2 bg-background/80 backdrop-blur-sm"
                        aria-label="Next frame"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    )}
                  </>
                )}

                {/* Per-frame progress dots */}
                <div className="absolute top-2 left-2 right-2 flex gap-1">
                  {frames.map((_, i) => (
                    <div
                      key={i}
                      className={`flex-1 h-1 rounded-full ${
                        i === current ? "bg-white" : "bg-white/40"
                      }`}
                    />
                  ))}
                </div>

                <button
                  onClick={() => setMaximized(true)}
                  className="absolute top-3 left-3 neo-button-icon p-1.5 bg-background/80 backdrop-blur-sm"
                  aria-label="Maximise preview"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>

                {active.fileType === "image" && (
                  <button
                    onClick={() => { setBeautyOpen((v) => !v); setArOpen(false); }}
                    className={`absolute top-3 right-[7.75rem] neo-button-icon p-1.5 bg-background/80 backdrop-blur-sm ${
                      isBeautyActive(active.beauty) ? "text-primary" : ""
                    }`}
                    aria-label="Beauty"
                    aria-pressed={beautyOpen}
                  >
                    <Sparkle className="w-4 h-4" />
                  </button>
                )}

                {active.fileType === "image" && (
                  <button
                    onClick={() => { setArOpen((v) => !v); setBeautyOpen(false); }}
                    className={`absolute top-3 right-[5.25rem] neo-button-icon p-1.5 bg-background/80 backdrop-blur-sm ${
                      isAREffectActive(active.arEffectId) ? "text-primary" : ""
                    }`}
                    aria-label="AR effects"
                    aria-pressed={arOpen}
                  >
                    <Glasses className="w-4 h-4" />
                  </button>
                )}

                <button
                  onClick={() => setStickerPickerOpen(true)}
                  className={`absolute top-3 right-[10.25rem] neo-button-icon p-1.5 bg-background/80 backdrop-blur-sm ${
                    active.stickers.length > 0 ? "text-primary" : ""
                  }`}
                  aria-label="Add sticker"
                >
                  <StickerIcon className="w-4 h-4" />
                </button>

                <button
                  onClick={() => setFilterPanelOpen((v) => !v)}
                  className={`absolute top-3 right-12 neo-button-icon p-1.5 bg-background/80 backdrop-blur-sm ${
                    active.filterId !== "none" ? "text-primary" : ""
                  }`}
                  aria-label="Filters"
                  aria-pressed={filterPanelOpen}
                >
                  <Wand2 className="w-4 h-4" />
                </button>


                <button
                  onClick={() => removeFrame(active.id)}
                  className="absolute top-3 right-3 neo-button-icon p-1.5 bg-background/80 backdrop-blur-sm"
                  aria-label="Remove frame"
                >
                  <Trash2 className="w-4 h-4 text-destructive" />
                </button>

                {active.filterId !== "none" && (
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/50 backdrop-blur-md text-white text-xs font-semibold pointer-events-none">
                    {getFilterById(active.filterId).name}
                  </div>
                )}
              </div>

              {/* Filter panel */}
              {filterPanelOpen && (
                <div className="bg-background/95 border-t border-border/50 animate-fade-in">
                  {active.filterId !== "none" && (
                    <div className="px-3 pt-3">
                      <IntensitySlider
                        value={active.filterIntensity}
                        onChange={(v) =>
                          setFrames((prev) =>
                            prev.map((f) =>
                              f.id === active.id ? { ...f, filterIntensity: v } : f,
                            ),
                          )
                        }
                      />
                    </div>
                  )}
                  <FilterCarousel
                    previewSrc={active.fileType === "image" ? active.preview : undefined}
                    selectedId={active.filterId}
                    onSelect={(p: FilterPreset) =>
                      setFrames((prev) =>
                        prev.map((f) =>
                          f.id === active.id ? { ...f, filterId: p.id } : f,
                        ),
                      )
                    }
                    favorites={favorites}
                    onToggleFavorite={toggleFavorite}
                  />
                </div>
              )}

              {/* Beauty panel (photos only) */}
              {beautyOpen && active.fileType === "image" && (
                <div className="bg-background/95 border-t border-border/50 animate-fade-in">
                  <BeautyPanel
                    params={active.beauty}
                    onChange={(b) =>
                      setFrames((prev) =>
                        prev.map((f) => (f.id === active.id ? { ...f, beauty: b } : f)),
                      )
                    }
                    onReset={() =>
                      setFrames((prev) =>
                        prev.map((f) =>
                          f.id === active.id ? { ...f, beauty: BEAUTY_OFF } : f,
                        ),
                      )
                    }
                  />
                </div>
              )}

              {/* AR effect carousel (photos only) */}
              {arOpen && active.fileType === "image" && (
                <div className="bg-background/95 border-t border-border/50 animate-fade-in">
                  <AREffectCarousel
                    selectedId={active.arEffectId}
                    onSelect={(e) =>
                      setFrames((prev) =>
                        prev.map((f) =>
                          f.id === active.id ? { ...f, arEffectId: e.id } : f,
                        ),
                      )
                    }
                  />
                </div>
              )}

              {/* Caption per frame */}
              <div className="p-3">
                <input
                  type="text"
                  value={active.caption}
                  onChange={(e) => updateCaption(active.id, e.target.value)}
                  placeholder="Add a caption to this frame…"
                  maxLength={140}
                  className="w-full bg-transparent outline-none text-sm placeholder:text-muted-foreground"
                />
              </div>

              {/* Thumbnail strip */}
              <div className="flex gap-2 p-2 pt-0 overflow-x-auto">
                {frames.map((f, i) => (
                  <button
                    key={f.id}
                    onClick={() => setCurrent(i)}
                    className={`relative flex-shrink-0 w-12 h-16 rounded-lg overflow-hidden ${
                      i === current ? "ring-2 ring-primary" : "opacity-70"
                    }`}
                  >
                    {f.fileType === "video" ? (
                      <div className="w-full h-full bg-muted flex items-center justify-center">
                        <Film className="w-4 h-4 text-muted-foreground" />
                      </div>
                    ) : (
                      <img src={f.preview} alt="" className="w-full h-full object-cover" />
                    )}
                  </button>
                ))}
                <button
                  onClick={() => inputRef.current?.click()}
                  className="flex-shrink-0 w-12 h-16 neo-button-icon rounded-lg flex items-center justify-center"
                  aria-label="Add another frame"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Premium mode switcher — Photo · Video · Text · Live */}
              <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl neo-card-inset">
                {([
                  { key: "photo", label: "Photo", icon: Camera },
                  { key: "video", label: "Video", icon: VideoIcon },
                  { key: "text", label: "Text", icon: TypeIcon },
                  { key: "live", label: "Live", icon: Radio },
                ] as const).map((m) => {
                  const Icon = m.icon;
                  const isActive = entryMode === m.key;
                  const isLive = m.key === "live";
                  return (
                    <button
                      key={m.key}
                      onClick={() => {
                        if (m.key === "live") { setLiveMode(true); return; }
                        setEntryMode(m.key as typeof entryMode);
                      }}
                      className={`relative flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl text-[11px] font-bold uppercase tracking-wider transition-all ${
                        isActive
                          ? "bg-gradient-to-br from-primary to-primary/70 text-primary-foreground shadow-lg"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${isLive && !isActive ? "text-red-500" : ""}`} />
                      {m.label}
                      {isLive && (
                        <span className="absolute top-1.5 right-2 flex h-1.5 w-1.5">
                          <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 animate-ping" />
                          <span className="relative inline-flex rounded-full h-full w-full bg-red-500" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {entryMode === "text" ? (
                <TextStoryEditor
                  onDone={(blob, previewUrl) => {
                    const file = new File([blob], `text-${Date.now()}.jpg`, { type: "image/jpeg" });
                    setFrames([{
                      id: Math.random().toString(36).slice(2, 9),
                      file,
                      preview: previewUrl,
                      fileType: "image",
                      caption: "",
                      filterId: "none",
                      filterIntensity: 100,
                      beauty: BEAUTY_OFF,
                      arEffectId: "none",
                      stickers: [],
                    }]);
                    setStoryType("photo");
                  }}
                />
              ) : (
                <div className="relative w-full aspect-[9/14] rounded-2xl overflow-hidden neo-card-inset flex flex-col grain-overlay">
                  {/* Decorative signature glow */}
                  <div className="absolute inset-0 pointer-events-none opacity-50">
                    <div className="absolute -top-20 -left-20 w-72 h-72 rounded-full blur-3xl bg-primary/25" />
                    <div className="absolute bottom-0 right-0 w-72 h-72 rounded-full blur-3xl bg-accent/20" />
                  </div>

                  {/* Hero CTA — top half */}
                  <div className="relative flex-1 flex flex-col items-center justify-center gap-6 px-6">
                    <button
                      onClick={() => setCameraOpen(true)}
                      className="group relative w-28 h-28 rounded-full neo-button-icon active:scale-95 transition-transform"
                      aria-label={entryMode === "video" ? "Record video" : "Open camera"}
                    >
                      <span className="absolute inset-2 rounded-full bg-signature opacity-95" />
                      <span className="absolute inset-0 flex items-center justify-center">
                        {entryMode === "video" ? (
                          <span className="w-7 h-7 rounded-md bg-destructive" />
                        ) : (
                          <Camera className="w-10 h-10 text-primary-foreground relative" strokeWidth={2.2} />
                        )}
                      </span>
                    </button>
                    <div className="text-center">
                      <p className="font-display font-semibold text-lg tracking-tight text-foreground">
                        {entryMode === "video" ? "Record a video" : "Capture a moment"}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {entryMode === "video"
                          ? "Up to 20 seconds · live filters"
                          : "Live filters · beauty · AR effects"}
                      </p>
                    </div>
                  </div>

                  {/* Gallery shortcut — sits midway between capture CTA and bottom */}
                  <div className="relative flex-1 flex items-center justify-center px-6">
                    <button
                      onClick={() => (entryMode === "video" ? videoInputRef.current : photoInputRef.current)?.click()}
                      className="w-full flex items-center justify-center gap-2 py-3 rounded-xl neo-button text-foreground text-sm font-semibold"
                    >
                      <ImagePlus className="w-4 h-4 text-primary" />
                      Choose from gallery
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Story type selector */}
          {frames.length > 0 && (
            <div className="neo-card-inset rounded-xl p-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2 mb-1.5">
                Story type
              </p>
              <div className="flex gap-1.5">
                {([
                  { key: "photo", label: "Photo", icon: ImageIcon },
                  { key: "video", label: "Video", icon: Film },
                  { key: "music", label: "Music", icon: Music },
                ] as { key: StoryMediaType; label: string; icon: any }[]).map((t) => {
                  const Icon = t.icon;
                  const active = storyType === t.key;
                  return (
                    <button
                      key={t.key}
                      onClick={() => setStoryType(t.key)}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                        active ? "neo-card-inset text-primary" : "neo-button text-muted-foreground"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Audience / circle picker */}
          {frames.length > 0 && (
            <AudiencePicker value={audience} onChange={setAudience} />
          )}

          {/* Music metadata */}
          {frames.length > 0 && storyType === "music" && (
            <div className="neo-card-inset rounded-xl p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <Music className="w-3.5 h-3.5 text-primary" /> Now playing
              </div>
              <input
                type="text"
                value={trackTitle}
                onChange={(e) => setTrackTitle(e.target.value)}
                placeholder="Track title"
                maxLength={60}
                className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm"
              />
              <input
                type="text"
                value={trackArtist}
                onChange={(e) => setTrackArtist(e.target.value)}
                placeholder="Artist"
                maxLength={60}
                className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm"
              />
            </div>
          )}

          {/* Tag people + location (photo & video stories) */}
          {frames.length > 0 && storyType !== "music" && (
            <>
              <TagAndLocationPicker
                tagged={tagged}
                setTagged={setTagged}
                location={location}
                setLocation={setLocation}
              />
              <LocationPicker value={geoLocation} onChange={setGeoLocation} />
            </>
          )}

          <input
            ref={inputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            onChange={handlePick}
            className="hidden"
          />
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handlePick}
            className="hidden"
          />
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            multiple
            onChange={handlePick}
            className="hidden"
          />
          </>)}
        </div>
      </DialogContent>
      <StickerPicker
        open={stickerPickerOpen}
        onClose={() => setStickerPickerOpen(false)}
        onAdd={(s) => {
          if (!active) return;
          setFrames((prev) =>
            prev.map((f) => (f.id === active.id ? { ...f, stickers: [...f.stickers, s] } : f)),
          );
        }}
      />
      <StoryCamera
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(blob, opts) => {
          const ext = opts.fileType === "video" ? "webm" : "jpg";
          const file = new File([blob], `cap-${Date.now()}.${ext}`, { type: blob.type });
          setFrames((prev) => {
            const merged = [
              ...prev,
              {
                id: Math.random().toString(36).slice(2, 9),
                file,
                preview: opts.previewUrl,
                fileType: opts.fileType,
                caption: "",
                filterId: opts.filterId,
                filterIntensity: opts.intensity,
                beauty: BEAUTY_OFF,
                arEffectId: opts.arEffectId,
                stickers: [],
              },
            ];
            if (prev.length === 0) {
              setStoryType(opts.fileType === "video" ? "video" : "photo");
            }
            return merged;
          });
          setCameraOpen(false);
        }}
      />
    </Dialog>
  );
};

export default StoryComposer;
