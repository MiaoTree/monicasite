import { queryNewsSearch } from "../../../src/utils/newsD1Query.ts";
import { handleNewsRequest, type NewsPagesContext } from "./_shared.ts";

export async function onRequestGet(
  context: NewsPagesContext
): Promise<Response> {
  return handleNewsRequest(context, (db, url) =>
    queryNewsSearch(db, {
      q: url.searchParams.get("q"),
      start: url.searchParams.get("start"),
      end: url.searchParams.get("end"),
      profile: url.searchParams.get("profile"),
      tag: url.searchParams.get("tag"),
      cursor: url.searchParams.get("cursor"),
      limit: url.searchParams.get("limit"),
    })
  );
}
