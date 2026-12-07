import { describe, expect, it } from "vitest";
import {
  jpegBytesToPdf,
  pickPreviewImageUrl,
  safeDisplayText,
} from "./designShareDownloads";

describe("designShareDownloads", () => {
  it("coerces object titles so the UI never shows [object Object]", () => {
    expect(safeDisplayText({ text: "EV Bikes" })).toBe("EV Bikes");
    expect(safeDisplayText({ title: "Shop" })).toBe("Shop");
    expect(safeDisplayText({ headline: "Studio" })).toBe("Studio");
    expect(safeDisplayText(null)).toBe("Design concept");
    expect(safeDisplayText("  Welcome  ")).toBe("Welcome");
    expect(safeDisplayText("[object Object]")).toBe("Design concept");
    expect(safeDisplayText({})).toBe("Design concept");
  });

  it("builds a minimal PDF blob around JPEG bytes", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const blob = jpegBytesToPdf(jpeg, 100, 200);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(jpeg.length);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const header = String.fromCharCode(...bytes.slice(0, 8));
    expect(header.startsWith("%PDF-1.4")).toBe(true);
    const text = await blob.text();
    expect(text.includes("/Subtype /Image")).toBe(true);
    expect(text.includes("%%EOF")).toBe(true);
  });

  it("prefers any available image data URL for PDF/PNG export", () => {
    expect(
      pickPreviewImageUrl({
        current: null,
        desktop: "data:image/png;base64,aaa",
        mobile: "data:image/png;base64,bbb",
      }),
    ).toBe("data:image/png;base64,aaa");

    expect(
      pickPreviewImageUrl({
        current: "not-an-image",
        desktop: null,
        mobile: "data:image/jpeg;base64,ccc",
      }),
    ).toBe("data:image/jpeg;base64,ccc");

    expect(
      pickPreviewImageUrl({
        current: null,
        desktop: null,
        mobile: null,
      }),
    ).toBeNull();
  });

});
