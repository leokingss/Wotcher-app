/**
 * Text posts.
 *
 * A member writes text; it is split into slides the way a photo carousel is
 * split into photos, and a post holds at most MAX_TEXT_SLIDES of them.
 *
 * The split is measured once, on a fixed reference card, and that card is then
 * scaled to fit whatever screen shows it. So a slide holds the same words on a
 * phone as on a desktop, and the text always looks the size it was written to
 * look.
 */

export const MAX_TEXT_SLIDES = 10;
export const MAX_TEXT_CHARS = 20000;

/** Reference card: 640 × 800, the same 4:5 shape the feed uses for photos. */
export const TEXT_SLIDE_WIDTH = 640;
export const TEXT_SLIDE_HEIGHT = 800;
export const TEXT_SLIDE_PADDING_X = 56;
export const TEXT_SLIDE_PADDING_TOP = 56;
/** Reserved strip along the bottom, so the dots and arrows never sit over the words. */
export const TEXT_SLIDE_PADDING_BOTTOM = 112;
export const TEXT_SLIDE_FONT_PX = 28;
export const TEXT_SLIDE_LINE_HEIGHT_PX = 42;
export const TEXT_SLIDE_FONT_STACK =
  "'Avenir', 'Avenir Next', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

export const TEXT_SLIDE_TEXT_WIDTH = TEXT_SLIDE_WIDTH - TEXT_SLIDE_PADDING_X * 2;

/** How many lines fit on one slide at the reference size. */
export const TEXT_SLIDE_LINES = Math.floor(
  (TEXT_SLIDE_HEIGHT - TEXT_SLIDE_PADDING_TOP - TEXT_SLIDE_PADDING_BOTTOM) / TEXT_SLIDE_LINE_HEIGHT_PX,
);

export type MeasureText = (text: string) => number;

/** Rough fallback for places with no canvas (tests, server rendering). */
const estimateWidth = (fontSize: number): MeasureText => (text) => text.length * fontSize * 0.5;

/** Measures text with the same font the slide is rendered in. */
export const createTextMeasurer = (
  fontStack: string = TEXT_SLIDE_FONT_STACK,
  fontSize: number = TEXT_SLIDE_FONT_PX,
): MeasureText => {
  if (typeof document === "undefined") return estimateWidth(fontSize);
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return estimateWidth(fontSize);
  ctx.font = `${fontSize}px ${fontStack}`;
  return (text) => ctx.measureText(text).width;
};

/** Breaks text into lines that fit the slide, keeping the author's blank lines. */
export const wrapTextToLines = (
  text: string,
  measure: MeasureText,
  maxWidth: number = TEXT_SLIDE_TEXT_WIDTH,
): string[] => {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n/g, "\n").split("\n")) {
    if (paragraph.trim() === "") {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of paragraph.split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && measure(candidate) > maxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
};

export interface TextLayout {
  /** Every line of the post, in order. */
  lines: string[];
  /** The post split into slides. Truncated to maxSlides when it overflows. */
  slides: string[];
  /** How many slides the text needs, even when that is more than the limit. */
  slideCount: number;
  /** True when the text needs more slides than a post may hold. */
  overflow: boolean;
}

/** Splits written text into slides, and says whether it fits. */
export const layoutText = (
  text: string,
  measure: MeasureText,
  maxSlides: number = MAX_TEXT_SLIDES,
): TextLayout => {
  const trimmed = text.trim();
  if (!trimmed) return { lines: [], slides: [], slideCount: 0, overflow: false };

  const lines = wrapTextToLines(trimmed, measure);
  const slides: string[] = [];
  for (let i = 0; i < lines.length; i += TEXT_SLIDE_LINES) {
    slides.push(lines.slice(i, i + TEXT_SLIDE_LINES).join("\n"));
  }

  return {
    lines,
    slides: slides.slice(0, maxSlides),
    slideCount: slides.length,
    overflow: slides.length > maxSlides,
  };
};

export const textSlidesLimitMessage = (slideCount: number): string =>
  `That's ${slideCount} slides. A text post holds at most ${MAX_TEXT_SLIDES} — shorten it a little.`;

export const textCharLimitMessage = (): string =>
  `A text post holds at most ${MAX_TEXT_CHARS.toLocaleString()} characters.`;
