import type { ClientDirective } from "astro";

const start = async (load: Parameters<ClientDirective>[0], value: string) => {
  if (location.pathname === "/account" && document.readyState !== "complete") {
    await new Promise<void>(resolve => window.addEventListener("load", () => resolve(), { once: true }));
  } else if (value === "idle" && "requestIdleCallback" in window) {
    await new Promise<void>(resolve => requestIdleCallback(() => resolve()));
  }
  const hydrate = await load();
  await hydrate();
};
const shell: ClientDirective = (load, { value }) => void start(load, value);

export default shell;
