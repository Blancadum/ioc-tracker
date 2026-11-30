export function attachPasswordToggle(input: HTMLInputElement | null): void {
  if (!input || input.dataset.eyeAttached === "1") return;
  input.dataset.eyeAttached = "1";

  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position:relative;display:flex;align-items:center;width:100%;";

  const parent = input.parentNode;
  if (!parent) return;
  parent.insertBefore(wrapper, input);
  wrapper.appendChild(input);

  input.style.paddingRight = "2.4rem";
  input.style.width = "100%";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "👁️";
  btn.title = "Mostrar / ocultar";
  btn.setAttribute("aria-label", "Mostrar u ocultar valor");
  btn.style.cssText =
    "position:absolute;right:0.45rem;background:transparent;border:none;cursor:pointer;font-size:1rem;line-height:1;padding:0.2rem 0.3rem;opacity:0.75;";

  const syncVisibility = () => {
    btn.style.display = input.style.display === "none" ? "none" : "inline-flex";
  };
  syncVisibility();

  const observer = new MutationObserver(syncVisibility);
  observer.observe(input, { attributes: true, attributeFilter: ["style"] });

  btn.addEventListener("click", () => {
    const showing = input.type === "text";
    input.type = showing ? "password" : "text";
    btn.textContent = showing ? "👁️" : "🙈";
  });

  wrapper.appendChild(btn);
}
