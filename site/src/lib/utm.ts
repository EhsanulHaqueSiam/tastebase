const SOURCE = "tastebase";

export function withUtm(url: string, content?: string) {
  if (!URL.canParse(url)) return url;
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol) || u.searchParams.has("utm_source")) return url;
  u.searchParams.set("utm_source", SOURCE);
  u.searchParams.set("utm_medium", "referral");
  if (content) u.searchParams.set("utm_content", content);
  return u.toString();
}

export async function sharePage(title: string, content: string): Promise<"shared" | "copied" | "cancelled"> {
  const u = new URL(location.href);
  u.search = "";
  u.searchParams.set("utm_source", "share");
  u.searchParams.set("utm_medium", "share-button");
  u.searchParams.set("utm_content", content);
  const url = u.toString();
  try {
    if (navigator.share) {
      await navigator.share({ title: `${title} · tastebase`, text: `${title}, on tastebase`, url });
      return "shared";
    }
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "cancelled";
  }
}
