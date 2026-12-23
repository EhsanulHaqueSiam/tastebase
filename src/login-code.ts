const CODE = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** A login attempt's handle: the SHA-256 of the terminal's secret, in hex. The browser approves it, and only the secret
 *  claims it, so seeing the link or the code claims nothing. */
export async function loginId(secret: string) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function loginCode(id: string) {
  const c = Array.from({ length: 8 }, (_, i) => CODE[parseInt(id.slice(i * 2, i * 2 + 2), 16) % CODE.length]).join("");
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

export const idFrom = (v: unknown) => (typeof v === "string" && /^[0-9a-f]{64}$/.test(v) ? v : undefined);
