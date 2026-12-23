import type { ClientDirective } from "astro";

const shell: ClientDirective = async (load, { value }) => {
  if (location.pathname === "/account" && document.readyState !== "complete") {
    await new Promise<void>(resolve => window.addEventListener("load", () => resolve(), { once: true }));
  } else if (value === "idle" && "requestIdleCallback" in window) {
    await new Promise<void>(resolve => requestIdleCallback(() => resolve()));
  }
  const hydrate = await load();
  await hydrate();
};

export default shell;
