const errors = {
  UNAUTHORIZED: [401, "Sign in to continue."],
  ORIGIN: [403, "Invalid request origin."],
  INVALID_INPUT: [400, "Check the submitted fields."],
  INVALID_KEY: [400, "Check the key and its model access."],
  KEY_REQUIRED: [409, "Save a valid API key first."],
  HISTORY_CHANGED: [409, "Your history changed. Choose the entry to update."],
  INSIGHTS_CHANGED: [409, "This interpretation changed. Reload the page before editing again."],
  SETTINGS_CHANGED: [409, "Your AI settings changed. Check your selection and retry."],
  ENRICHMENT_PAUSED: [503, "New album insights are temporarily paused."],
  NOT_CONFIGURED: [409, "Check your AI and billing settings before trying again."],
  DUPLICATE_REQUEST: [409, "This request was already reserved."],
  NOT_FOUND: [404, "Record not found."],
  RATE_LIMIT: [429, "Too many attempts. Try again later."],
  QUOTA: [429, "You’ve reached your daily hosted scan limit. It resets at midnight UTC."],
  HOSTED_UNAVAILABLE: [429, "The hosted service is temporarily unavailable. Try again after midnight UTC."],
  TIMEOUT: [504, "The request timed out."],
  REFUSED: [502, "The request was declined."],
  INVALID_RESPONSE: [502, "We couldn’t read the response. Try again."],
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
