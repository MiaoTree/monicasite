export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const THEME_KEY = "theme";
const VALID_MODES: readonly ThemeMode[] = ["light", "dark", "system"];
const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

function isThemeMode(value: string | null | undefined): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

function readStoredMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (isThemeMode(stored)) return stored;
  } catch {
    // Ignore storage access errors (e.g. privacy mode).
  }
  return "system";
}

function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === "light" || mode === "dark") return mode;
  return mediaQuery.matches ? "dark" : "light";
}

let themeMode: ThemeMode =
  (window as unknown as { __theme?: { mode?: ThemeMode } }).__theme?.mode ??
  readStoredMode();

function applyTheme(targetDocument: Document = document): void {
  const resolved = resolveTheme(themeMode);
  const root = targetDocument.documentElement;
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-theme-mode", themeMode);
  root.classList.toggle("dark", resolved === "dark");

  const themeColor = resolved === "dark" ? "#0f0f0f" : "#fafafa";
  targetDocument
    .querySelector("meta[name='theme-color']")
    ?.setAttribute("content", themeColor);

  const buttons = targetDocument.querySelectorAll<HTMLButtonElement>(
    "[data-theme-option]"
  );
  buttons.forEach(btn => {
    const option = btn.dataset.themeOption;
    if (option === "appearance") {
      const isActive = themeMode === "light" || themeMode === "dark";
      btn.setAttribute("aria-pressed", String(isActive));
      btn.dataset.active = String(isActive);
      const label =
        resolved === "dark" ? btn.dataset.labelDark : btn.dataset.labelLight;
      if (label) {
        btn.setAttribute("aria-label", label);
        btn.title = label;
      }
      return;
    }
    const isActive = option === themeMode;
    btn.setAttribute("aria-pressed", String(isActive));
    btn.dataset.active = String(isActive);
  });
}

function setThemeMode(mode: ThemeMode): void {
  if (!VALID_MODES.includes(mode)) return;
  themeMode = mode;
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    // Ignore storage write errors.
  }
  (
    window as unknown as { __theme?: { mode: ThemeMode; value: ResolvedTheme } }
  ).__theme = {
    mode: themeMode,
    value: resolveTheme(themeMode),
  };
  applyTheme();
}

function bindThemeToggle(): void {
  applyTheme();
  const buttons = document.querySelectorAll<HTMLButtonElement>(
    "[data-theme-option]"
  );
  buttons.forEach(btn => {
    if (btn.dataset.themeBound === "true") return;
    btn.dataset.themeBound = "true";
    btn.addEventListener("click", () => {
      const option = btn.dataset.themeOption;
      if (option === "appearance") {
        const resolved = resolveTheme(themeMode);
        setThemeMode(resolved === "dark" ? "light" : "dark");
        return;
      }
      if (isThemeMode(option)) {
        setThemeMode(option);
      }
    });
  });
}

bindThemeToggle();

// Apply theme immediately to the incoming document during View Transitions.
document.addEventListener("astro:before-swap", event => {
  const newDoc = (event as unknown as { newDocument?: Document }).newDocument;
  if (newDoc) {
    applyTheme(newDoc);
  }
});

// Re-bind toggle buttons after View Transitions swap.
document.addEventListener("astro:after-swap", bindThemeToggle);

// React to OS color-scheme changes only when in "system" mode.
mediaQuery.addEventListener("change", () => {
  if (themeMode === "system") {
    applyTheme();
  }
});
