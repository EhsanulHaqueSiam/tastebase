import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "./chromium.ts";

type Msg = { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string; result?: Record<string, unknown>; error?: { message: string } };
export type Send = (method: string, params?: object) => Promise<Record<string, any>>;
export type Tab = { send: Send; on: (method: string, fn: (params: Record<string, any>) => void) => void; close: () => Promise<void> };

export async function withChrome<T>(use: (openTab: () => Promise<Tab>) => Promise<T>): Promise<T> {
  const profile = mkdtempSync(join(tmpdir(), "tastebase-chrome-"));
  // GPU on, as visitors have it: without it headless Chrome composites in software, and a live, animating preview
  // iframe alone turns 40ms clicks into seconds. TB_CHROME_FLAGS adds flags for other machines.
  const gpu = process.platform === "darwin" ? ["--enable-gpu", "--use-angle=metal"] : ["--enable-gpu"];
  const extra = process.env.TB_CHROME_FLAGS?.split(" ").filter(Boolean) ?? [];
  // TB_HEADED=1 opens real windows: frames are produced as on a visitor's screen, which headless does not match when
  // a page holds a busy cross-origin iframe (the live preview).
  const mode = process.env.TB_HEADED ? ["--window-size=1440,1000"] : ["--headless=new"];
  const proc = spawn(chromium, [...mode, ...gpu, ...extra, "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
  const exited = new Promise<void>(resolve => proc.once("close", () => resolve()));
  try {
    const portFile = join(profile, "DevToolsActivePort");
    for (let i = 0; !existsSync(portFile) || readFileSync(portFile, "utf8").split("\n").length < 2; i++) {
      if (i > 150 || proc.exitCode !== null) throw new Error(`Chrome did not start: ${chromium}`);
      await new Promise((r) => setTimeout(r, 100));
    }
    const [port, path] = readFileSync(portFile, "utf8").split("\n");
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Chrome did not accept the DevTools connection")), 15_000);
      ws.onopen = () => { clearTimeout(timer); resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error("Chrome DevTools connection failed")); };
    });
    let id = 0;
    const waiting = new Map<number, { ok: (v: Record<string, any>) => void; fail: (e: Error) => void; timer: NodeJS.Timeout }>();
    const listeners = new Map<string, ((p: Record<string, any>) => void)[]>();
    ws.onclose = () => {
      for (const pending of waiting.values()) {
        clearTimeout(pending.timer);
        pending.fail(new Error("Chrome closed the DevTools connection"));
      }
      waiting.clear();
    };
    ws.onmessage = (m) => {
      const msg: Msg = JSON.parse(String(m.data));
      if (msg.id) {
        const w = waiting.get(msg.id);
        if (!w) return;
        clearTimeout(w.timer);
        waiting.delete(msg.id);
        msg.error ? w.fail(new Error(msg.error.message)) : w.ok(msg.result ?? {});
      } else if (msg.method) for (const fn of listeners.get(`${msg.sessionId}:${msg.method}`) ?? []) fn(msg.params ?? {});
    };
    const raw = (method: string, params: object = {}, sessionId?: string) =>
      new Promise<Record<string, any>>((ok, fail) => {
        if (ws.readyState !== WebSocket.OPEN) return fail(new Error("Chrome DevTools disconnected"));
        const call = ++id;
        ws.send(JSON.stringify({ id: call, method, params, sessionId }));
        const timer = setTimeout(() => {
          waiting.delete(call);
          fail(new Error(`Chrome did not answer ${method} within 60 seconds`));
          ws.close();
        }, 60_000);
        waiting.set(call, { ok, fail, timer });
      });
    const openTab = async (): Promise<Tab> => {
      const { browserContextId } = await raw("Target.createBrowserContext", { disposeOnDetach: true });
      const { targetId } = await raw("Target.createTarget", { url: "about:blank", browserContextId });
      const { sessionId } = await raw("Target.attachToTarget", { targetId, flatten: true });
      return {
        send: (method, params = {}) => raw(method, params, sessionId),
        on: (method, fn) => listeners.set(`${sessionId}:${method}`, [...(listeners.get(`${sessionId}:${method}`) ?? []), fn]),
        close: async () => {
          if (ws.readyState !== WebSocket.OPEN) return;
          await raw("Target.closeTarget", { targetId });
          await raw("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
        },
      };
    };
    const out = await use(openTab);
    ws.close();
    return out;
  } finally {
    proc.kill();
    const stop = setTimeout(() => proc.kill("SIGKILL"), 5_000);
    await exited;
    clearTimeout(stop);
    // Chrome's helper processes can still be writing the profile for a moment after the main one exits.
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
  }
}
