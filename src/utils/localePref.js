export const LOCALE_STORAGE_KEY = "locale";

const CHINESE_PRIMARY = new Set(["zh", "zho", "chi", "cmn", "yue"]);

/**
 * @param {string | null | undefined} tag
 * @returns {boolean}
 */
export function isChineseLanguageTag(tag) {
  if (!tag) return false;
  const primary = String(tag).trim().toLowerCase().split(/[-_]/)[0];
  return CHINESE_PRIMARY.has(primary);
}

/**
 * Prefer the browser's first language. Any Chinese variant maps to zh.
 * Everything else, including an empty list, maps to en.
 * @param {readonly string[] | undefined} languages
 * @param {string} [fallbackLanguage]
 * @returns {"zh" | "en"}
 */
export function detectBrowserLocale(languages, fallbackLanguage = undefined) {
  const list =
    languages && languages.length > 0
      ? languages
      : fallbackLanguage
        ? [fallbackLanguage]
        : [];
  return isChineseLanguageTag(list[0]) ? "zh" : "en";
}

/**
 * @param {string} pathname
 * @returns {"zh" | "en"}
 */
export function localeFromPathname(pathname) {
  if (pathname === "/en" || pathname.startsWith("/en/")) return "en";
  return "zh";
}

/**
 * @param {string} pathname
 * @returns {string}
 */
export function stripLocalePrefix(pathname) {
  if (pathname === "/en" || pathname === "/en/") return "/";
  if (pathname.startsWith("/en/")) {
    const rest = pathname.slice(3);
    return rest.startsWith("/") ? rest : `/${rest}`;
  }
  if (!pathname) return "/";
  return pathname.startsWith("/") ? pathname : `/${pathname}`;
}

/**
 * @param {string} pathname
 * @param {"zh" | "en"} locale
 * @returns {string}
 */
export function pathnameForLocale(pathname, locale) {
  const bare = stripLocalePrefix(pathname || "/");
  if (locale === "zh") return bare || "/";
  if (bare === "/") return "/en/";
  return `/en${bare}`;
}

/**
 * Builds the locale-toggle navigation URL by combining the static base path
 * with the live browser query string and hash (preserving news filters across
 * language switches in static Astro builds).
 * @param {string} baseHref
 * @param {string} [search]
 * @param {string} [hash]
 * @returns {string}
 */
export function buildLocaleToggleHref(baseHref, search = "", hash = "") {
  const raw = String(baseHref || "/");
  const pathOnly = raw.split(/[?#]/)[0] || "/";
  const normalizedSearch = search
    ? search.startsWith("?")
      ? search
      : `?${search}`
    : "";
  const normalizedHash = hash ? (hash.startsWith("#") ? hash : `#${hash}`) : "";
  return `${pathOnly}${normalizedSearch}${normalizedHash}`;
}

/**
 * @param {{
 *   pathname: string;
 *   stored: string | null;
 *   languages?: readonly string[];
 *   fallbackLanguage?: string;
 * }} input
 * @returns {{ locale: "zh" | "en"; redirectTo: string | null; persist: "zh" | "en" | null }}
 */
export function resolveLocaleNavigation(input) {
  const pathname = input.pathname || "/";
  const urlLocale = localeFromPathname(pathname);
  const stored =
    input.stored === "zh" || input.stored === "en" ? input.stored : null;
  const preferred =
    stored ?? detectBrowserLocale(input.languages, input.fallbackLanguage);
  const persist = stored ? null : preferred;
  if (urlLocale === preferred) {
    return { locale: preferred, redirectTo: null, persist };
  }
  return {
    locale: preferred,
    redirectTo: pathnameForLocale(pathname, preferred),
    persist,
  };
}

export function applyLocalePreference() {
  let stored = null;
  try {
    stored = localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    stored = null;
  }
  const decision = resolveLocaleNavigation({
    pathname: location.pathname,
    stored,
    languages: navigator.languages,
    fallbackLanguage: navigator.language,
  });
  if (decision.persist) {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, decision.persist);
    } catch {
      // Ignore storage write errors (privacy mode).
    }
  }
  if (!decision.redirectTo) return;
  const next = decision.redirectTo + location.search + location.hash;
  const current = location.pathname + location.search + location.hash;
  if (next !== current) location.replace(next);
}
