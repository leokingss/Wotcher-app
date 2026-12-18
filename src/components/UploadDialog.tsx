import { uploadSizeError } from "@/lib/uploadLimits";
import { useState, useRef, useEffect, useMemo } from "react";
import { guessCategory, MarketCategoryId } from "@/lib/marketplace";
import { SHOP_CATEGORIES } from "@/components/FeedFilter";
import AudiencePicker from "@/components/stories/AudiencePicker";
import type { FriendCircleEnum } from "@/hooks/useFriendCircles";
import { useNavigate } from "react-router-dom";
import { X, Image, Film, Plus, ChevronLeft, ChevronRight, Loader2, ShoppingBag, AlertCircle, Camera, Video, Radio } from "lucide-react";
import GoLiveDialog from "@/components/live/GoLiveDialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import TagAndLocationPicker, { TaggedPerson, LocationTag } from "@/components/TagAndLocationPicker";
import { LocationPicker } from "@/components/LocationPicker";
import { SavedLocation } from "@/lib/places";

interface UploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded?: () => void;
  /** Open with "List this item for sale" already switched on. */
  startForSale?: boolean;
}

interface MediaFile {
  id: string;
  file: File;
  preview: string;
  type: "image" | "video";
}

import { MAX_EXTRA_PHOTOS } from "@/lib/shopFeed";
import {
  MAX_TEXT_CHARS,
  MAX_TEXT_SLIDES,
  createTextMeasurer,
  layoutText,
  textCharLimitMessage,
  textSlidesLimitMessage,
  type MeasureText,
} from "@/lib/textSlides";
import { TextPostSlides } from "@/components/text/TextSlideCard";
import { resolveAuctionWindow, formatAuctionTime, type AuctionLength } from "@/lib/auctionSchedule";
type AuctionDuration = AuctionLength;

const UploadDialog = ({ open, onOpenChange, onUploaded, startForSale }: UploadDialogProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [mediaFiles, setMediaFiles] = useState<MediaFile[]>([]);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [caption, setCaption] = useState("");
  const [posting, setPosting] = useState(false);
  const [audience, setAudience] = useState<FriendCircleEnum | null>(null);
  const [mode, setMode] = useState<"photo" | "text">("photo");
  const [text, setText] = useState("");
  // Measured once and kept: the slide layout must not shift while typing.
  const measurerRef = useRef<MeasureText | null>(null);
  const layout = useMemo(
    () => layoutText(text, measurerRef.current ??= createTextMeasurer()),
    [text],
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraPhotoRef = useRef<HTMLInputElement>(null);
  const cameraVideoRef = useRef<HTMLInputElement>(null);
  const [tagged, setTagged] = useState<TaggedPerson[]>([]);
  const [location, setLocation] = useState<LocationTag | null>(null);
  const [geoLocation, setGeoLocation] = useState<SavedLocation | null>(null);
  const [payoutReady, setPayoutReady] = useState<boolean | null>(null);
  const [goLiveOpen, setGoLiveOpen] = useState(false);
  // Where focus was when the form opened, so closing it puts a screen reader back there.
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      openerRef.current = document.activeElement;
    }
  }, [open]);

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;
    (async () => {
      // The database decides who may list: approved sellers, not suspended.
      const { data } = await supabase.rpc("can_list_items", { _user_id: user.id });
      if (!cancelled) setPayoutReady(data === true);
    })();
    return () => { cancelled = true; };
  }, [open, user?.id]);

  // Marketplace state
  const [forSale, setForSale] = useState(false);
  const [saleType, setSaleType] = useState<"fixed" | "auction">("fixed");
  useEffect(() => { if (open && startForSale) setForSale(true); }, [open, startForSale]);
  const [itemTitle, setItemTitle] = useState("");
  const [price, setPrice] = useState("");
  // null until the seller picks one; until then it follows the title.
  const [itemCategory, setItemCategory] = useState<MarketCategoryId | null>(null);
  const [startingBid, setStartingBid] = useState("");
  const [duration, setDuration] = useState<AuctionDuration>("3d");
  const [customEnd, setCustomEnd] = useState("");
  const [startNow, setStartNow] = useState(true);
  const [startAt, setStartAt] = useState("");
  const [fulfillment, setFulfillment] = useState<"shipping" | "pickup">("shipping");
  const [returnPolicy, setReturnPolicy] = useState<"none" | "15_days" | "30_days">("none");

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    const newMediaFiles: MediaFile[] = [];
    Array.from(files).forEach((file) => {
      const isVideo = file.type.startsWith("video/");
      const isImage = file.type.startsWith("image/");
      const problem = uploadSizeError(file);
      if (problem) { toast.error(problem); return; }

      if (isImage || isVideo) {
        newMediaFiles.push({
          id: Math.random().toString(36).substr(2, 9),
          file,
          preview: URL.createObjectURL(file),
          type: isVideo ? "video" : "image",
        });
      }
    });

    setMediaFiles((prev) => [...prev, ...newMediaFiles]);
  };

  const removeMedia = (id: string) => {
    setMediaFiles((prev) => {
      const updated = prev.filter((m) => m.id !== id);
      if (currentSlide >= updated.length && updated.length > 0) {
        setCurrentSlide(updated.length - 1);
      }
      return updated;
    });
  };

  const auctionWindow = () => resolveAuctionWindow({ startNow, startAt, length: duration, customEnd });

  const resetForm = () => {
    setMediaFiles([]);
    setCaption("");
    setAudience(null);
    setCurrentSlide(0);
    setForSale(false);
    setItemTitle("");
    setPrice("");
    setItemCategory(null);
    setStartingBid("");
    setCustomEnd("");
    setStartNow(true);
    setStartAt("");
    setTagged([]);
    setLocation(null);
    setText("");
    setMode("photo");
  };

  const handlePost = async () => {
    if (!user) {
      toast.error("Please sign in");
      return;
    }
    if (mode === "text") {
      if (!text.trim()) { toast.error("Write something first"); return; }
      if (text.length > MAX_TEXT_CHARS) { toast.error(textCharLimitMessage()); return; }
      if (layout.overflow) { toast.error(textSlidesLimitMessage(layout.slideCount)); return; }
    } else if (mediaFiles.length === 0) return;
    if (forSale && mode === "photo") {
      if (!payoutReady) {
        toast.error("Get verified as a seller to list items for sale");
        onOpenChange(false);
        navigate("/seller-verification");
        return;
      }
      if (!itemTitle.trim()) { toast.error("Add an item title"); return; }
      if (saleType === "fixed" && !(parseFloat(price) > 0)) { toast.error("Set a price"); return; }
      if (saleType === "auction" && !(parseFloat(startingBid) > 0)) { toast.error("Set a starting bid above zero"); return; }
      if (saleType === "auction") {
        const w = auctionWindow();
        if (w.ok === false) { toast.error(w.error); return; }
      }
    }
    setPosting(true);
    try {
      if (mode === "text") {
        const tagSuffix = tagged.length ? "\n" + tagged.map((t) => `@${t.handle}`).join(" ") : "";
        const finalCaption = (caption.trim() + tagSuffix).trim() || null;
        const { error: insErr } = await supabase.from("posts").insert({
          user_id: user.id,
          caption: finalCaption,
          image_url: null,
          text_content: text.trim(),
          text_slides: layout.slides,
          media_type: "text",
          location: location?.name ?? geoLocation?.name ?? null,
          location_id: geoLocation?.id ?? null,
          audience_circle: audience,
        });
        if (insErr) throw insErr;
        toast.success("Posted!");
        resetForm();
        onOpenChange(false);
        onUploaded?.();
        return;
      }
      const first = mediaFiles[0];
      const ext = first.file.name.split(".").pop() || "jpg";
      const path = `${user.id}/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("media").upload(path, first.file, {
        contentType: first.file.type,
        upsert: false,
      });
      if (upErr) throw upErr;
      const { data: urlData } = supabase.storage.from("media").getPublicUrl(path);
      // Any further photos are kept with the post, after the main one.
      const extraImages: string[] = [];
      const extras = mediaFiles.slice(1).filter((m) => m.type !== "video").slice(0, MAX_EXTRA_PHOTOS);
      for (let i = 0; i < extras.length; i++) {
        const f = extras[i].file;
        const extraPath = `${user.id}/${Date.now()}-${i + 1}.${f.name.split(".").pop() || "jpg"}`;
        const { error: exErr } = await supabase.storage.from("media").upload(extraPath, f, { contentType: f.type, upsert: false });
        if (exErr) throw exErr;
        extraImages.push(supabase.storage.from("media").getPublicUrl(extraPath).data.publicUrl);
      }
      const tagSuffix = tagged.length ? "\n" + tagged.map((t) => `@${t.handle}`).join(" ") : "";
      const finalCaption = (caption.trim() + tagSuffix).trim() || null;
      const { data: postRow, error: insErr } = await supabase.from("posts").insert({
        user_id: user.id,
        caption: finalCaption,
        image_url: urlData.publicUrl,
        extra_images: extraImages,
        media_type: first.type,
        location: location?.name ?? geoLocation?.name ?? null,
        location_id: geoLocation?.id ?? null,
        audience_circle: audience,
      }).select("id").single();
      if (insErr) throw insErr;

      if (forSale && postRow) {
        const w = saleType === "auction" ? auctionWindow() : null;
        if (w && w.ok === false) throw new Error(w.error);
        const { error: lErr } = await supabase.from("listings").insert({
          post_id: postRow.id,
          seller_id: user.id,
          type: saleType,
          title: itemTitle.trim(),
          description: caption.trim() || null,
          price: saleType === "fixed" ? parseFloat(price) : null,
          starting_bid: saleType === "auction" ? parseFloat(startingBid) : null,
          starts_at: w && w.ok ? w.startsAt : null,
          ends_at: w && w.ok ? w.endsAt : null,
          category: itemCategory ?? guessCategory(itemTitle),
          fulfillment,
          shipping_required: fulfillment === "shipping",
          return_policy: returnPolicy,
          location_id: geoLocation?.id ?? null,
        });
        if (lErr) throw lErr;
      }

      toast.success(forSale ? "Posted & listed for sale!" : "Posted!");
      resetForm();
      onOpenChange(false);
      onUploaded?.();
    } catch (err: any) {
      toast.error(err.message ?? "Upload failed");
    } finally {
      setPosting(false);
    }
  };

  const handleClose = () => {
    resetForm();
    onOpenChange(false);
  };

  const nextSlide = () => {
    if (currentSlide < mediaFiles.length - 1) {
      setCurrentSlide((prev) => prev + 1);
    }
  };

  const prevSlide = () => {
    if (currentSlide > 0) {
      setCurrentSlide((prev) => prev - 1);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="neo-card border-0 max-w-md w-[95vw] p-0 rounded-3xl overflow-hidden max-h-[90vh] flex flex-col [&>button.absolute]:hidden"
        onCloseAutoFocus={(e) => {
          const opener = openerRef.current;
          if (opener?.isConnected) { e.preventDefault(); opener.focus(); }
        }}>
        {/* Header */}
        <DialogHeader className="px-4 py-3 border-b border-border/50 flex-shrink-0">
          <div className="flex items-center justify-between">
            <button onClick={handleClose} className="neo-button-icon p-2" aria-label="Close">
              <X className="w-5 h-5" />
            </button>
            <DialogTitle className="font-semibold">Create Post</DialogTitle>
            <button
              onClick={handlePost}
              disabled={(mode === "photo" ? mediaFiles.length === 0 : layout.slides.length === 0 || layout.overflow) || posting}
              className="action-button action-button-primary py-1.5 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {posting && <Loader2 className="w-4 h-4 animate-spin" />}
              Post
            </button>
          </div>
        </DialogHeader>

        <div className="p-4 space-y-4 overflow-y-auto">

          {/* What kind of post */}
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="What to post">
            <button type="button" onClick={() => setMode("photo")} aria-pressed={mode === "photo"}
              className={`py-2 rounded-lg text-xs font-medium ${mode === "photo" ? "neo-card-inset text-primary" : "neo-button"}`}>
              Photo or video
            </button>
            <button type="button" onClick={() => setMode("text")} aria-pressed={mode === "text"}
              className={`py-2 rounded-lg text-xs font-medium ${mode === "text" ? "neo-card-inset text-primary" : "neo-button"}`}>
              Text
            </button>
          </div>

          {mode === "text" && (
            <div className="space-y-3">
              <div className="neo-card-inset rounded-2xl p-3">
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Write your post..."
                  aria-label="Text post"
                  aria-describedby="text-post-slides"
                  className="w-full bg-transparent resize-none outline-none text-sm min-h-[120px]"
                  rows={5}
                />
              </div>
              <p id="text-post-slides" aria-live="polite" className="text-[11px] text-muted-foreground">
                {layout.slideCount === 0
                  ? "Your text becomes slides as you write."
                  : layout.overflow
                    ? textSlidesLimitMessage(layout.slideCount)
                    : `${layout.slideCount} ${layout.slideCount === 1 ? "slide" : "slides"} of ${MAX_TEXT_SLIDES}`}
              </p>
              {layout.slides.length > 0 && (
                <TextPostSlides slides={layout.slides} className="neo-card-inset rounded-2xl overflow-hidden" />
              )}
            </div>
          )}

          {/* Media Preview Area */}
          {mode === "photo" && (mediaFiles.length > 0 ? (
            <div className="relative neo-card-inset rounded-2xl overflow-hidden">
              <div className="aspect-square relative">
                {mediaFiles[currentSlide]?.type === "video" ? (
                  <video
                    src={mediaFiles[currentSlide].preview}
                    className="w-full h-full object-cover"
                    aria-label={`Video ${currentSlide + 1} of ${mediaFiles.length}`}
                    controls
                  />
                ) : (
                  <img
                    src={mediaFiles[currentSlide]?.preview}
                    alt={`Photo ${currentSlide + 1} of ${mediaFiles.length}`}
                    className="w-full h-full object-cover"
                  />
                )}

                {/* Navigation Arrows */}
                {mediaFiles.length > 1 && (
                  <>
                    {currentSlide > 0 && (
                      <button
                        onClick={prevSlide}
                        aria-label="Previous photo or video"
                        className="absolute left-2 top-1/2 -translate-y-1/2 neo-button-icon p-2 bg-background/80 backdrop-blur-sm"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                    )}
                    {currentSlide < mediaFiles.length - 1 && (
                      <button
                        onClick={nextSlide}
                        aria-label="Next photo or video"
                        className="absolute right-2 top-1/2 -translate-y-1/2 neo-button-icon p-2 bg-background/80 backdrop-blur-sm"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    )}
                  </>
                )}

                {/* Slide Indicators */}
                {mediaFiles.length > 1 && (
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5" aria-hidden="true">
                    {mediaFiles.map((_, index) => (
                      <button
                        key={index}
                        tabIndex={-1}
                        onClick={() => setCurrentSlide(index)}
                        className={`w-2 h-2 rounded-full transition-all ${
                          index === currentSlide
                            ? "bg-primary w-4"
                            : "bg-white/50"
                        }`}
                      />
                    ))}
                  </div>
                )}

                {/* Remove Button */}
                <button
                  onClick={() => removeMedia(mediaFiles[currentSlide].id)}
                  aria-label={`Remove this ${mediaFiles[currentSlide]?.type === "video" ? "video" : "photo"}`}
                  className="absolute top-2 right-2 neo-button-icon p-1.5 bg-background/80 backdrop-blur-sm"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Thumbnail Strip */}
              {mediaFiles.length > 1 && (
                <div className="flex gap-2 p-2 overflow-x-auto">
                  {mediaFiles.map((media, index) => (
                    <button
                      key={media.id}
                      onClick={() => setCurrentSlide(index)}
                      aria-label={`Show ${media.type === "video" ? "video" : "photo"} ${index + 1}`}
                      aria-current={index === currentSlide || undefined}
                      className={`relative flex-shrink-0 w-14 h-14 rounded-lg overflow-hidden ${
                        index === currentSlide ? "ring-2 ring-primary" : ""
                      }`}
                    >
                      {media.type === "video" ? (
                        <div className="w-full h-full bg-muted flex items-center justify-center">
                          <Film className="w-5 h-5 text-muted-foreground" />
                        </div>
                      ) : (
                        <img
                          src={media.preview}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      )}
                    </button>
                  ))}
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Add more photos or videos"
                    className="flex-shrink-0 w-14 h-14 neo-button-icon rounded-lg flex items-center justify-center"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Upload Area */
            <div className="neo-card-inset w-full aspect-square rounded-2xl flex flex-col items-center justify-center gap-5 p-6">
              <div className="text-center">
                <p className="font-semibold">Add Photos or Videos</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Capture with camera or pick from your device
                </p>
              </div>
              <div className="grid grid-cols-3 gap-3 w-full max-w-xs">
                <button
                  onClick={() => cameraPhotoRef.current?.click()}
                  aria-label="Take a photo"
                  className="neo-button-icon flex flex-col items-center justify-center gap-2 py-4 rounded-xl"
                >
                  <Camera className="w-7 h-7 text-primary" />
                  <span className="text-[11px] font-semibold">Photo</span>
                </button>
                <button
                  onClick={() => cameraVideoRef.current?.click()}
                  aria-label="Record a video"
                  className="neo-button-icon flex flex-col items-center justify-center gap-2 py-4 rounded-xl"
                >
                  <Video className="w-7 h-7 text-primary" />
                  <span className="text-[11px] font-semibold">Video</span>
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Choose from gallery"
                  className="neo-button-icon flex flex-col items-center justify-center gap-2 py-4 rounded-xl"
                >
                  <Image className="w-7 h-7 text-primary" />
                  <span className="text-[11px] font-semibold">Gallery</span>
                </button>
              </div>
            </div>
          ))}

          {/* Go Live entry */}
          <button
            type="button"
            onClick={() => { onOpenChange(false); setGoLiveOpen(true); }}
            className="neo-card-inset rounded-xl p-3 w-full flex items-center gap-3 text-left"
          >
            <div className="neo-button-icon w-10 h-10 flex items-center justify-center">
              <Radio className="w-5 h-5 text-destructive" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">Go Live</p>
              <p className="text-[11px] text-muted-foreground">Stream a live auction with chat &amp; real-time bids</p>
            </div>
            <span className="text-xs text-primary font-semibold">Start</span>
          </button>

          {/* Caption Input */}
          <div className="neo-card-inset rounded-xl p-3">
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write a caption..."
              aria-label="Caption"
              className="w-full bg-transparent resize-none outline-none text-sm min-h-[60px]"
              rows={2}
            />
          </div>

          <AudiencePicker value={audience} onChange={setAudience} noun="post" />

          {/* Tag people + location */}
          <TagAndLocationPicker
            tagged={tagged}
            setTagged={setTagged}
            location={location}
            setLocation={setLocation}
          />
          <LocationPicker value={geoLocation} onChange={setGeoLocation} triggerLabel="Add location" />
          {/* For Sale toggle + form */}
          {mode === "photo" && (
          <div className="neo-card-inset rounded-xl p-3 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium">List this item for sale</span>
              </div>
              <input
                type="checkbox"
                checked={forSale}
                onChange={(e) => setForSale(e.target.checked)}
                className="accent-primary w-5 h-5"
              />
            </label>

            {forSale && payoutReady === false && (
              <button
                type="button"
                onClick={() => { onOpenChange(false); navigate("/seller-verification"); }}
                className="w-full neo-card-inset rounded-xl p-3 flex items-start gap-2 text-left"
              >
                <AlertCircle className="w-4 h-4 text-yellow-500 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold">Get verified to sell</p>
                  <p className="text-[11px] text-muted-foreground">
                    Sellers send their ID for review before listing. Tap to start.
                  </p>
                </div>
                <span className="text-xs text-primary font-semibold">Connect</span>
              </button>
            )}

            {forSale && payoutReady !== false && (
              <div className="space-y-3 pt-1">
                <div className="flex gap-2" role="group" aria-label="Kind of sale">
                  <button type="button" onClick={() => setSaleType("fixed")} aria-pressed={saleType === "fixed"}
                    className={`flex-1 py-2 rounded-lg text-xs font-medium ${saleType === "fixed" ? "neo-card-inset text-primary" : "neo-button"}`}>
                    Fixed price
                  </button>
                  <button type="button" onClick={() => setSaleType("auction")} aria-pressed={saleType === "auction"}
                    className={`flex-1 py-2 rounded-lg text-xs font-medium ${saleType === "auction" ? "neo-card-inset text-primary" : "neo-button"}`}>
                    Auction
                  </button>
                </div>

                <input type="text" value={itemTitle} onChange={(e) => setItemTitle(e.target.value)}
                  placeholder="Item title (e.g. Vintage vinyl)" aria-label="Item title"
                  className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm" />

                <select value={itemCategory ?? guessCategory(itemTitle)} aria-label="Category"
                  onChange={(e) => setItemCategory(e.target.value as MarketCategoryId)}
                  className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm">
                  {SHOP_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id} className="bg-background text-foreground">{c.label}</option>
                  ))}
                </select>

                {saleType === "fixed" ? (
                  <input type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)}
                    placeholder="Price (USD)" aria-label="Price in US dollars" inputMode="decimal"
                    className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm" />
                ) : (
                  <>
                    <input type="number" min="0" step="0.01" value={startingBid} onChange={(e) => setStartingBid(e.target.value)}
                      placeholder="Starting bid (USD)" aria-label="Starting bid in US dollars" inputMode="decimal"
                      className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm" />
                    <p aria-hidden="true" className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Bidding starts</p>
                    <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Bidding starts">
                      <button type="button" onClick={() => setStartNow(true)} aria-pressed={startNow}
                        className={`py-1.5 rounded-lg text-[11px] font-medium ${startNow ? "neo-card-inset text-primary" : "neo-button"}`}>
                        Now
                      </button>
                      <button type="button" onClick={() => setStartNow(false)} aria-pressed={!startNow}
                        className={`py-1.5 rounded-lg text-[11px] font-medium ${!startNow ? "neo-card-inset text-primary" : "neo-button"}`}>
                        Schedule
                      </button>
                    </div>
                    {!startNow && (
                      <input type="datetime-local" aria-label="Start date and time" value={startAt} onChange={(e) => setStartAt(e.target.value)}
                        className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm" />
                    )}
                    <p aria-hidden="true" className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Bidding ends</p>
                    <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Bidding ends">
                      {(["1d", "3d", "7d", "custom"] as AuctionDuration[]).map((d) => (
                        <button key={d} type="button" onClick={() => setDuration(d)} aria-pressed={duration === d}
                          aria-label={d === "1d" ? "After 24 hours" : d === "3d" ? "After 3 days" : d === "7d" ? "After 7 days" : "At a date and time I choose"}
                          className={`py-1.5 rounded-lg text-[11px] font-medium ${duration === d ? "neo-card-inset text-primary" : "neo-button"}`}>
                          {d === "1d" ? "24h" : d === "custom" ? "Custom" : d}
                        </button>
                      ))}
                    </div>
                    {duration === "custom" && (
                      <input type="datetime-local" aria-label="End date and time" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)}
                        className="w-full neo-card-inset rounded-lg px-3 py-2 bg-transparent outline-none text-sm" />
                    )}
                    <div aria-live="polite">
                    {(() => {
                      const w = auctionWindow();
                      if (w.ok === false) return (startNow && duration !== "custom") ? null : (
                        <p data-testid="auction-window" className="text-[11px] text-muted-foreground">{w.error}</p>
                      );
                      return (
                        <p data-testid="auction-window" className="text-[11px] text-muted-foreground">
                          Opens {w.startsAt ? formatAuctionTime(w.startsAt) : "as soon as you post"} · closes {formatAuctionTime(w.endsAt)}
                        </p>
                      );
                    })()}
                    </div>
                  </>
                )}

                {/* Fulfillment */}
                <div className="space-y-1.5">
                  <p aria-hidden="true" className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Delivery</p>
                  <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Delivery">
                    <button type="button" onClick={() => setFulfillment("shipping")} aria-pressed={fulfillment === "shipping"}
                      className={`py-1.5 rounded-lg text-[11px] font-medium ${fulfillment === "shipping" ? "neo-card-inset text-primary" : "neo-button"}`}>
                      Ship to buyer
                    </button>
                    <button type="button" onClick={() => setFulfillment("pickup")} aria-pressed={fulfillment === "pickup"}
                      className={`py-1.5 rounded-lg text-[11px] font-medium ${fulfillment === "pickup" ? "neo-card-inset text-primary" : "neo-button"}`}>
                      Local pickup
                    </button>
                  </div>
                </div>

                {/* Return policy */}
                <div className="space-y-1.5">
                  <p aria-hidden="true" className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Returns</p>
                  <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Returns">
                    {([
                      ["none", "No returns"],
                      ["15_days", "15 days"],
                      ["30_days", "30 days"],
                    ] as const).map(([val, label]) => (
                      <button key={val} type="button" onClick={() => setReturnPolicy(val)} aria-pressed={returnPolicy === val}
                        className={`py-1.5 rounded-lg text-[11px] font-medium ${returnPolicy === val ? "neo-card-inset text-primary" : "neo-button"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
          )}

          {/* Hidden File Inputs */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            onChange={handleFileSelect}
            className="hidden"
          />
          <input
            ref={cameraPhotoRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileSelect}
            className="hidden"
          />
          <input
            ref={cameraVideoRef}
            type="file"
            accept="video/*"
            capture="environment"
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>
      </DialogContent>
      <GoLiveDialog open={goLiveOpen} onOpenChange={setGoLiveOpen} />
    </Dialog>
  );
};

export default UploadDialog;
