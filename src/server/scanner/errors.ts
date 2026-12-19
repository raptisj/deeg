import type { Provider } from "../../lib/ai-settings";
import { AIError } from "../ai/errors";
import { MetadataError } from "../metadata/contracts";

const errors = {
  UNAUTHORIZED: [401, "Sign in to scan a cover."],
  ORIGIN: [403, "Invalid request origin."],
  INVALID_INPUT: [400, "Check the scan request and try again."],
  INVALID_SHOP: [400, "This shop is unavailable. Choose another or scan without a shop."],
  INVALID_IMAGE: [400, "Choose a valid, still JPEG, PNG or WebP image."],
  TOO_LARGE: [413, "This image exceeds the size or pixel limit."],
  NOT_FOUND: [404, "Scan not found."],
  CONFLICT: [409, "This scan has changed. Check its current status."],
  NOT_A_COVER: [400, "Take a new photo of an album cover."],
  INVALID_CHOICE: [400, "Choose a result from this scan or search again."],
  RATE_LIMIT: [429, "Too many scan requests. Please wait a minute."],
  DISABLED: [503, "Scanning limits are not configured."],
  TIMEOUT: [504, "This scan timed out."],
  UNAVAILABLE: [503, "Scanning is temporarily unavailable."],
} as const;

export class ScanError extends Error {
  constructor(readonly code: keyof typeof errors) {
    super(errors[code][1]);
  }
  get status() {
    return errors[this.code][0];
  }
  get retryable() {
    return ["TIMEOUT", "RATE_LIMIT", "UNAVAILABLE"].includes(this.code);
  }
}

function errorCode(error: ScanError | AIError | MetadataError) {
  if (error instanceof AIError) return "AI_" + error.code;
  if (error instanceof MetadataError) return "METADATA_" + error.code;
  return error.code;
}

function scanMessage(error: ScanError | AIError | MetadataError, provider?: Provider) {
  if (error instanceof AIError) {
    const method = provider === "gemini" ? "Gemini" : provider === "openai" ? "OpenAI" : "your AI provider";
    switch (error.code) {
      case "UNAVAILABLE":
        return `Cover recognition with ${method} is temporarily unavailable. Try again later.`;
      case "TIMEOUT":
        return `Cover recognition with ${method} timed out. Try again.`;
      case "INVALID_RESPONSE":
        return `We couldn’t read the recognition result from ${method}. Try again.`;
    }
  }
  if (error instanceof MetadataError) {
    if (error.code === "UNAVAILABLE") return "MusicBrainz is temporarily unavailable. Try again later.";
    if (error.code === "TIMEOUT") return "MusicBrainz timed out. Try again.";
  }
  return error.message;
}

export function failure(error: unknown, provider?: Provider) {
  const safe =
    error instanceof ScanError ||
    error instanceof AIError ||
    error instanceof MetadataError
      ? error
      : new ScanError("UNAVAILABLE");
  return {
    status: safe.status,
    error: {
      code: errorCode(safe),
      message: scanMessage(safe, provider),
      retryable: safe.retryable,
    },
  };
}
