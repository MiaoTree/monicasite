import { isValidNewsProfile, type NewsProfile } from "./newsClient.ts";

export interface NewsSearchFormState {
  q: string;
  profile: NewsProfile | "";
  tag: string;
  from: string;
  to: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses URL search parameters for `/news/search` into normalized form state.
 */
export function parseNewsSearchParams(
  search: string | URLSearchParams
): NewsSearchFormState {
  const params =
    typeof search === "string" ? new URLSearchParams(search) : search;
  const rawProfile = params.get("profile") ?? "";
  const rawFrom = (params.get("from") ?? "").trim();
  const rawTo = (params.get("to") ?? "").trim();

  return {
    q: (params.get("q") ?? "").trim(),
    profile: isValidNewsProfile(rawProfile) ? rawProfile : "",
    tag: (params.get("tag") ?? "").trim(),
    from: ISO_DATE_RE.test(rawFrom) ? rawFrom : "",
    to: ISO_DATE_RE.test(rawTo) ? rawTo : "",
  };
}

/**
 * Builds a clean URL query string for `/news/search`, preserving optional
 * deterministic test params (`tz`, `now`).
 */
export function serializeNewsSearchParams(
  state: NewsSearchFormState,
  currentSearch: string | URLSearchParams = ""
): string {
  const current =
    typeof currentSearch === "string"
      ? new URLSearchParams(currentSearch)
      : currentSearch;
  const next = new URLSearchParams();
  if (current.has("tz")) next.set("tz", current.get("tz")!);
  if (current.has("now")) next.set("now", current.get("now")!);
  if (state.q) next.set("q", state.q);
  if (state.profile) next.set("profile", state.profile);
  if (state.tag) next.set("tag", state.tag);
  if (state.from) next.set("from", state.from);
  if (state.to) next.set("to", state.to);
  return next.toString();
}
