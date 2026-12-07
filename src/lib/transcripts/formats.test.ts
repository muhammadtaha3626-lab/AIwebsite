import { describe, expect, it } from "vitest";
import {
  isSupportedTranscriptFile,
  validateTranscriptContent,
} from "./formats";

describe("transcript format validation", () => {
  it("accepts supported extensions", () => {
    expect(isSupportedTranscriptFile("notes.txt").ok).toBe(true);
    expect(isSupportedTranscriptFile("captions.vtt").ok).toBe(true);
    expect(isSupportedTranscriptFile("subs.srt").ok).toBe(true);
    expect(isSupportedTranscriptFile("brief.docx").ok).toBe(true);
  });

  it("rejects unsupported types", () => {
    const result = isSupportedTranscriptFile("clip.mp4");
    expect(result.ok).toBe(false);
  });

  it("rejects empty text content", () => {
    const result = validateTranscriptContent({
      format: "txt",
      bytes: new TextEncoder().encode("   "),
    });
    expect(result.ok).toBe(false);
  });

  it("accepts WEBVTT content", () => {
    const result = validateTranscriptContent({
      format: "vtt",
      bytes: new TextEncoder().encode("WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHi"),
    });
    expect(result.ok).toBe(true);
  });
});
