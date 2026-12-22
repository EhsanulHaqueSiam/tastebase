export function toggleNav() {
  if (!matchMedia("(min-width: 1024px)").matches) return void dispatchEvent(new Event("tb:more"));
  const hidden = document.documentElement.toggleAttribute("data-rail-hidden");
  try {
    hidden ? localStorage.setItem("tb-rail", "hidden") : localStorage.removeItem("tb-rail");
  } catch {}
}
