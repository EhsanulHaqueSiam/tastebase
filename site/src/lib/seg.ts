function move(seg: HTMLElement, pill: HTMLElement, animate: boolean) {
  const on = seg.querySelector<HTMLElement>(':scope > button[aria-pressed="true"]');
  pill.style.opacity = on ? "1" : "0";
  if (!on) return;
  if (!animate) pill.style.transition = "none";
  Object.assign(pill.style, { transform: `translateX(${on.offsetLeft}px)`, width: `${on.offsetWidth}px` });
  if (!animate) void pill.offsetWidth, (pill.style.transition = "");
}

export function trackSeg(seg: HTMLElement, pill: HTMLElement) {
  seg.dataset.pill = "";
  const frame = requestAnimationFrame(() => move(seg, pill, false));
  const mo = new MutationObserver(() => move(seg, pill, true));
  mo.observe(seg, { subtree: true, attributeFilter: ["aria-pressed"] });
  const onResize = () => move(seg, pill, false);
  addEventListener("resize", onResize);
  return () => (cancelAnimationFrame(frame), mo.disconnect(), removeEventListener("resize", onResize));
}
