import { z } from "zod";
import { problem } from "./scans";

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export class UnexpectedResponse extends Error {
  constructor(readonly status: number) {
    super("Unexpected API response");
  }
}

const failure = z.object({ error: problem });

// Only validated data and safe API errors reach the query client.
export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestInit = {},
  acceptFailureData = false,
): Promise<T> {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    mode: "same-origin",
    redirect: "error",
  });
  // JSON parser diagnostics may include raw response fragments.
  const body: unknown = response.status === 204
    ? undefined
    : await response.json().catch(() => {
        throw new UnexpectedResponse(response.status);
      });
  if (response.ok || acceptFailureData) {
    const result = schema.safeParse(body);
    if (result.success) return result.data;
  }
  const error = failure.safeParse(body).data?.error;
  if (!response.ok && error) throw new ApiError(error.code, error.message);
  throw new UnexpectedResponse(response.status);
}

export function jsonBody(data: object, key?: string): RequestInit {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (key) headers.set("Idempotency-Key", key);
  return { headers, body: JSON.stringify(data) };
}

export async function removeEntry(path: string, headers?: HeadersInit) {
  try {
    await request(path, z.undefined(), { method: "DELETE", headers });
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "NOT_FOUND")) throw error;
  }
}
