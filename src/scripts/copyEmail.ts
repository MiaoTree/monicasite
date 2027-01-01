const COPY_CLEAR_MS = 4000;

export function bindCopyEmail(root: ParentNode = document): void {
  const button = root.querySelector<HTMLButtonElement>("[data-copy-email]");
  const notice = root.querySelector<HTMLElement>("[data-copy-notice]");
  if (!button || !notice || button.dataset.copyBound === "true") return;
  button.dataset.copyBound = "true";

  let timer = 0;

  const show = (message: string) => {
    window.clearTimeout(timer);
    notice.textContent = message;
    notice.classList.remove("hidden");
    timer = window.setTimeout(() => {
      notice.textContent = "";
      notice.classList.add("hidden");
    }, COPY_CLEAR_MS);
  };

  button.addEventListener("click", () => {
    const email = button.dataset.copyEmail ?? "";
    const success = button.dataset.copySuccess ?? "";
    const failure = button.dataset.copyFailure ?? "";
    const write = navigator.clipboard?.writeText(email);
    if (!email || !write) {
      show(failure);
      return;
    }
    write.then(() => show(success)).catch(() => show(failure));
  });
}
