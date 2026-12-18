import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  TEXT_SLIDE_WIDTH,
  TEXT_SLIDE_HEIGHT,
  TEXT_SLIDE_PADDING_X,
  TEXT_SLIDE_PADDING_TOP,
  TEXT_SLIDE_PADDING_BOTTOM,
  TEXT_SLIDE_FONT_PX,
  TEXT_SLIDE_LINE_HEIGHT_PX,
  TEXT_SLIDE_FONT_STACK,
} from "@/lib/textSlides";

/**
 * A text post is laid out on a fixed 640 × 800 card and then scaled to fit
 * whatever box shows it, so the words stay the same size relative to the card
 * on a phone and on a desktop.
 */
const useElementWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, width };
};

interface SlideProps {
  text: string;
  className?: string;
}

/** One slide of a text post, scaled to the width it is given. */
export const TextSlide = ({ text, className = "" }: SlideProps) => {
  const { ref, width } = useElementWidth();
  const scale = width > 0 ? width / TEXT_SLIDE_WIDTH : 0;

  return (
    <div
      ref={ref}
      className={`relative w-full overflow-hidden bg-card ${className}`}
      style={{ aspectRatio: `${TEXT_SLIDE_WIDTH} / ${TEXT_SLIDE_HEIGHT}` }}
    >
      {scale > 0 && (
        <div
          style={{
            width: TEXT_SLIDE_WIDTH,
            height: TEXT_SLIDE_HEIGHT,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            padding: `${TEXT_SLIDE_PADDING_TOP}px ${TEXT_SLIDE_PADDING_X}px ${TEXT_SLIDE_PADDING_BOTTOM}px`,
            fontFamily: TEXT_SLIDE_FONT_STACK,
            fontSize: TEXT_SLIDE_FONT_PX,
            lineHeight: `${TEXT_SLIDE_LINE_HEIGHT_PX}px`,
            color: "hsl(var(--foreground))",
            whiteSpace: "pre-wrap",
            overflowWrap: "break-word",
          }}
        >
          {text}
        </div>
      )}
    </div>
  );
};

interface SlidesProps {
  slides: string[];
  className?: string;
}

/** The slides of a text post, with arrows, dots and a swipe. */
export const TextPostSlides = ({ slides, className = "" }: SlidesProps) => {
  const [index, setIndex] = useState(0);
  const startX = useRef<number | null>(null);
  const safeIndex = Math.min(Math.max(index, 0), Math.max(slides.length - 1, 0));

  const show = (i: number) => setIndex(Math.min(Math.max(i, 0), slides.length - 1));
  const next = () => show(safeIndex + 1);
  const prev = () => show(safeIndex - 1);

  if (slides.length === 0) return null;

  return (
    <div
      className={`relative ${className}`}
      role="group"
      aria-roledescription="carousel"
      aria-label={`Text post, slide ${safeIndex + 1} of ${slides.length}`}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") { e.preventDefault(); next(); }
        if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
      }}
      onPointerDown={(e) => { startX.current = e.clientX; }}
      onPointerUp={(e) => {
        if (startX.current === null) return;
        const dx = e.clientX - startX.current;
        startX.current = null;
        if (Math.abs(dx) < 40) return;
        if (dx < 0) next();
        else prev();
      }}
    >
      <TextSlide text={slides[safeIndex]} className="rounded-2xl" />

      {slides.length > 1 && (
        <div
          className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-3"
          style={{ height: `${(TEXT_SLIDE_PADDING_BOTTOM / TEXT_SLIDE_HEIGHT) * 100}%` }}
        >
          {safeIndex > 0 && (
            <button
              type="button"
              onClick={prev}
              aria-label="Previous slide"
              className="neo-button-icon p-1.5"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}

          <div className="flex gap-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => show(i)}
                aria-label={`Show slide ${i + 1} of ${slides.length}`}
                aria-current={i === safeIndex || undefined}
                className={`h-2 rounded-full transition-all ${
                  i === safeIndex ? "w-4 bg-primary" : "w-2 bg-muted-foreground/40"
                }`}
              />
            ))}
          </div>

          {safeIndex < slides.length - 1 && (
            <button
              type="button"
              onClick={next}
              aria-label="Next slide"
              className="neo-button-icon p-1.5"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
