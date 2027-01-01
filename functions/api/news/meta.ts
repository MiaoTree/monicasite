import { queryNewsMeta } from "../../../src/utils/newsD1Query.ts";
import { handleNewsRequest, type NewsPagesContext } from "./_shared.ts";

export async function onRequestGet(
  context: NewsPagesContext
): Promise<Response> {
  return handleNewsRequest(context, db => queryNewsMeta(db));
}
