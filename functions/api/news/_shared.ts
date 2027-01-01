import {
  NewsApiError,
  type D1DatabaseLike,
} from "../../../src/utils/newsD1Query.ts";

export interface NewsPagesEnv {
  NEWS_DB?: D1DatabaseLike;
}

export interface NewsPagesContext {
  request: Request;
  env: NewsPagesEnv;
}

export const CACHE_CONTROL_PUBLIC = "public, max-age=30, s-maxage=60";
export const CACHE_CONTROL_NO_STORE = "no-store";

export function jsonResponse(
  data: unknown,
  status = 200,
  cacheControl?: string
): Response {
  const resolvedCache =
    cacheControl ??
    (status >= 200 && status < 300
      ? CACHE_CONTROL_PUBLIC
      : CACHE_CONTROL_NO_STORE);

  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": resolvedCache,
    },
  });
}

export function requireNewsDb(
  env: NewsPagesEnv | undefined
): D1DatabaseLike {
  if (!env?.NEWS_DB) {
    throw new NewsApiError(
      503,
      "DB_UNAVAILABLE",
      "NEWS_DB D1 binding is not configured"
    );
  }
  return env.NEWS_DB;
}

export async function handleNewsRequest(
  context: NewsPagesContext,
  handler: (db: D1DatabaseLike, url: URL) => Promise<unknown>
): Promise<Response> {
  try {
    const db = requireNewsDb(context.env);
    const url = new URL(context.request.url);
    const payload = await handler(db, url);
    return jsonResponse(payload, 200, CACHE_CONTROL_PUBLIC);
  } catch (err) {
    if (err instanceof NewsApiError) {
      return jsonResponse(
        { error: { code: err.code, message: err.message } },
        err.status,
        CACHE_CONTROL_NO_STORE
      );
    }
    return jsonResponse(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to query news database",
        },
      },
      500,
      CACHE_CONTROL_NO_STORE
    );
  }
}
