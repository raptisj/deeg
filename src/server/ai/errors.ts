const errors = {
  UNAUTHORIZED: [401, "Sign in to continue."],
  ORIGIN: [403, "Invalid request origin."],
  INVALID_INPUT: [400, "Check the submitted fields."],
  INVALID_KEY: [400, "Check the key and its model access."],
  KEY_REQUIRED: [409, "Save a valid key for this provider first."],
  INSIGHTS_CHANGED: [409, "This interpretation changed. Reload the page before editing again."],
  SETTINGS_CHANGED: [409, "Your provider settings changed. Check your selection and retry."],
  ENRICHMENT_PAUSED: [503, "New album insights are temporarily paused."],
  NOT_CONFIGURED: [409, "This provider or billing mode is unavailable."],
  DUPLICATE_REQUEST: [409, "This request was already reserved."],
  SCAN_REQUIRED: [409, "Scan this album again to generate insights."],
  NOT_FOUND: [404, "Record not found."],
  RATE_LIMIT: [429, "Too many attempts. Try again later."],
  QUOTA: [429, "You’ve reached your daily hosted scan limit. It resets at midnight UTC."],
  HOSTED_UNAVAILABLE: [429, "The hosted service is temporarily unavailable. Try again after midnight UTC."],
  TIMEOUT: [504, "The provider timed out."],
  REFUSED: [502, "The provider declined the request."],
  INVALID_RESPONSE: [502, "The provider returned an invalid response."],
  UNAVAILABLE: [503, "Service temporarily unavailable."],
} as const;

export type Usage = { inputTokens?: number; outputTokens?: number; estimatedCost?: string };
export class AIError extends Error {
  readonly code: keyof typeof errors;
  readonly usage: Usage;
  constructor(code: keyof typeof errors, usage: Usage = {}) {
    super(errors[code][1]);
    this.code = code;
    this.usage = usage;
  }
  get status() { return errors[this.code][0]; }
  get retryable() { return ["RATE_LIMIT", "TIMEOUT", "UNAVAILABLE"].includes(this.code); }
}

export function safeError(error: unknown) {
  return error instanceof AIError ? error : new AIError("UNAVAILABLE");
}
