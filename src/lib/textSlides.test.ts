import { describe, expect, it } from "vitest";
import {
  MAX_TEXT_SLIDES,
  TEXT_SLIDE_LINES,
  layoutText,
  textSlidesLimitMessage,
  wrapTextToLines,
  type MeasureText,
} from "./textSlides";

/** Every character is 10px wide, so a 100px line holds 10 characters. */
const tenPxPerChar: MeasureText = (text) => text.length * 10;
const TEN_CHARS = "aaaaaaaaaa";

const linesOf = (count: number) =>
  Array.from({ length: count }, (_, i) => `${TEN_CHARS}${i}`).join("\n");

describe("wrapTextToLines", () => {
  it("breaks a long paragraph at the width the slide allows", () => {
    const lines = wrapTextToLines(`${TEN_CHARS} ${TEN_CHARS} ${TEN_CHARS}`, tenPxPerChar, 100);
    expect(lines).toEqual([TEN_CHARS, TEN_CHARS, TEN_CHARS]);
  });

  it("keeps short words together on one line", () => {
    expect(wrapTextToLines("hi there", tenPxPerChar, 100)).toEqual(["hi there"]);
  });

  it("keeps the blank line between two paragraphs", () => {
    expect(wrapTextToLines("first\n\nsecond", tenPxPerChar, 100)).toEqual(["first", "", "second"]);
  });

  it("treats a Windows line break as a new line", () => {
    expect(wrapTextToLines("first\r\nsecond", tenPxPerChar, 100)).toEqual(["first", "second"]);
  });
});

describe("layoutText", () => {
  it("returns nothing for empty text", () => {
    expect(layoutText("   ", tenPxPerChar)).toEqual({
      lines: [],
      slides: [],
      slideCount: 0,
      overflow: false,
    });
  });

  it("puts one short line on one slide", () => {
    const layout = layoutText("just this", tenPxPerChar);
    expect(layout.slideCount).toBe(1);
    expect(layout.slides).toEqual(["just this"]);
    expect(layout.overflow).toBe(false);
  });

  it("fills a slide with the lines that fit, then starts another", () => {
    const layout = layoutText(linesOf(TEXT_SLIDE_LINES + 1), tenPxPerChar);
    expect(layout.slideCount).toBe(2);
    expect(layout.slides[0].split("\n")).toHaveLength(TEXT_SLIDE_LINES);
    expect(layout.slides[1]).toBe(`${TEN_CHARS}${TEXT_SLIDE_LINES}`);
    expect(layout.overflow).toBe(false);
  });

  it("says when the text needs more slides than a post may hold", () => {
    const layout = layoutText(linesOf(TEXT_SLIDE_LINES * MAX_TEXT_SLIDES + 1), tenPxPerChar);
    expect(layout.slideCount).toBe(MAX_TEXT_SLIDES + 1);
    expect(layout.overflow).toBe(true);
    expect(layout.slides).toHaveLength(MAX_TEXT_SLIDES);
  });

  it("holds exactly the limit without complaining", () => {
    const layout = layoutText(linesOf(TEXT_SLIDE_LINES * MAX_TEXT_SLIDES), tenPxPerChar);
    expect(layout.slideCount).toBe(MAX_TEXT_SLIDES);
    expect(layout.overflow).toBe(false);
  });
});

describe("textSlidesLimitMessage", () => {
  it("names the real slide count and the real limit", () => {
    expect(textSlidesLimitMessage(13)).toBe(
      "That's 13 slides. A text post holds at most 10 — shorten it a little.",
    );
  });
});
