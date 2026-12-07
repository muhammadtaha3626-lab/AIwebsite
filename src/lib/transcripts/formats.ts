/** Supported manual transcript formats (text, document, subtitle). */
export const TRANSCRIPT_MAX_BYTES = 25 * 1024 * 1024;

export const TRANSCRIPT_EXTENSIONS = [
  "txt",
  "md",
  "text",
  "vtt",
  "srt",
  "docx",
  "pdf",
] as const;

export type TranscriptExtension = (typeof TRANSCRIPT_EXTENSIONS)[number];

export const TRANSCRIPT_MIME_TYPES: Record<TranscriptExtension, string[]> = {
  txt: ["text/plain"],
  md: ["text/markdown", "text/plain"],
  text: ["text/plain"],
  vtt: ["text/vtt", "text/plain"],
  srt: ["application/x-subrip", "text/plain", "text/srt"],
  docx: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",
  ],
  pdf: ["application/pdf", "application/octet-stream"],
};

export function extensionOf(fileName: string): string {
  const parts = fileName.trim().toLowerCase().split(".");
  return parts.length > 1 ? (parts.at(-1) ?? "") : "";
}

export function isSupportedTranscriptFile(
  fileName: string,
  mimeType?: string | null,
): { ok: true; format: TranscriptExtension } | { ok: false; reason: string } {
  const ext = extensionOf(fileName);
  if (!TRANSCRIPT_EXTENSIONS.includes(ext as TranscriptExtension)) {
    return {
      ok: false,
      reason: `Unsupported format .${ext || "(none)"}. Allowed: ${TRANSCRIPT_EXTENSIONS.join(", ")}`,
    };
  }
  const format = ext as TranscriptExtension;
  if (mimeType) {
    const allowed = TRANSCRIPT_MIME_TYPES[format];
    const normalised = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
    if (normalised && !allowed.includes(normalised)) {
      // Allow generic octet-stream / empty for browser quirks; reject clearly wrong types
      if (
        normalised !== "application/octet-stream" &&
        !normalised.startsWith("text/") &&
        format !== "docx" &&
        format !== "pdf"
      ) {
        return {
          ok: false,
          reason: `MIME ${mimeType} does not match .${format}`,
        };
      }
    }
  }
  return { ok: true, format };
}

/** Text/subtitle content must be non-empty after trim; binary docs deferred to n8n. */
export function validateTranscriptContent(input: {
  format: TranscriptExtension;
  bytes: Uint8Array;
}): { ok: true; textPreview?: string } | { ok: false; reason: string } {
  if (input.bytes.byteLength === 0) {
    return { ok: false, reason: "File is empty." };
  }
  if (input.bytes.byteLength > TRANSCRIPT_MAX_BYTES) {
    return {
      ok: false,
      reason: `File exceeds ${TRANSCRIPT_MAX_BYTES} byte limit.`,
    };
  }

  if (input.format === "docx" || input.format === "pdf") {
    return { ok: true };
  }

  const text = new TextDecoder("utf-8", { fatal: false }).decode(input.bytes);
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    return { ok: false, reason: "Transcript text content is empty." };
  }
  if (input.format === "vtt" && !/WEBVTT/i.test(trimmed.slice(0, 64))) {
    return { ok: false, reason: "VTT file missing WEBVTT header." };
  }
  if (input.format === "srt") {
    const hasCue = /\d+\s*\r?\n\d{2}:\d{2}:\d{2}/.test(trimmed);
    if (!hasCue) {
      return { ok: false, reason: "SRT content does not look like subtitle cues." };
    }
  }

  return {
    ok: true,
    textPreview: trimmed.slice(0, 2000),
  };
}
