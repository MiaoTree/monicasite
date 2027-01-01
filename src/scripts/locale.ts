import {
  applyLocalePreference,
  buildLocaleToggleHref,
  LOCALE_STORAGE_KEY,
} from "@/utils/localePref.js";

function syncLocaleToggleLink(link: HTMLAnchorElement): void {
  const baseHref = link.dataset.baseHref ?? link.getAttribute("href") ?? "/";
  if (!link.dataset.baseHref) {
    link.dataset.baseHref = baseHref.split(/[?#]/)[0] || "/";
  }
  link.setAttribute(
    "href",
    buildLocaleToggleHref(
      link.dataset.baseHref,
      window.location.search,
      window.location.hash
    )
  );
}

function syncAllLocaleToggles(): void {
  const links = document.querySelectorAll<HTMLAnchorElement>(
    "[data-locale-toggle]"
  );
  for (const link of links) {
    syncLocaleToggleLink(link);
  }
}

function rememberNextLocale(event: Event): void {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>("[data-locale-toggle]");
  if (!link) return;
  syncLocaleToggleLink(link);
  const next = link.dataset.nextLocale;
  if (next !== "zh" && next !== "en") return;
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    // Ignore storage write errors.
  }
}

function syncHoveredLocaleToggle(event: Event): void {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>("[data-locale-toggle]");
  if (!link) return;
  syncLocaleToggleLink(link);
}

function bindLocale(): void {
  applyLocalePreference();
  syncAllLocaleToggles();
}

document.addEventListener("click", rememberNextLocale, true);
document.addEventListener("pointerenter", syncHoveredLocaleToggle, true);
document.addEventListener("focusin", syncHoveredLocaleToggle, true);
window.addEventListener("popstate", syncAllLocaleToggles);
bindLocale();
document.addEventListener("astro:after-swap", bindLocale);
