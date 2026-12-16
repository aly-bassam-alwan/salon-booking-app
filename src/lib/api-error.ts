/**
 * An error from Supabase (PostgREST / RPC), kept as a real `Error` so it can
 * be thrown and caught by TanStack Query, while preserving the fields the
 * app needs: `message` holds the stable code raised by our SQL functions
 * (e.g. "SLOT_UNAVAILABLE"), `details` the JSON detail some of them attach.
 */
export class ApiError extends Error {
  readonly code: string | undefined;
  readonly details: string | undefined;

  constructor(error: { message: string; code?: string; details?: string | null }) {
    super(error.message);
    this.name = 'ApiError';
    this.code = error.code;
    this.details = error.details ?? undefined;
  }
}

type SupabaseErrorLike = { message: string; code?: string; details?: string | null };

/**
 * Throws an ApiError if a Supabase response has an error; returns its data
 * otherwise. (Supabase types `data` as nullable because it is null on error.)
 */
export function unwrap<R extends { data: unknown; error: SupabaseErrorLike | null }>(
  response: R,
): NonNullable<R['data']> {
  if (response.error) throw new ApiError(response.error);
  return response.data as NonNullable<R['data']>;
}
