import { getRelativeLocaleUrl } from "astro:i18n";
import config from "@/config";

export function getToolSlug(id: string): string {
  const parts = id.split("/");
  return parts[parts.length - 1] ?? id;
}

export function getToolUrl(
  id: string,
  locale: string | undefined = config.site.lang
): string {
  return getRelativeLocaleUrl(locale, `tools/${getToolSlug(id)}`);
}
