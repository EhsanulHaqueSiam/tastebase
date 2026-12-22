import { useEffect, useState } from "react";

export type Sponsor = {
  id: string;
  name: string;
  description: string;
  image: string;
  url: string;
  priority: number;
  starts: string;
  ends: string;
  homepageOnly?: boolean;
  active: boolean;
  development?: true;
};

export const sponsors: Sponsor[] = [
  {
    id: "placeholder",
    name: "Your product here",
    description: "Reach people and their coding agents while they choose UI libraries.",
    image: "/sponsors/placeholder.svg",
    url: "/sponsor",
    priority: 0,
    starts: "2026-01-01",
    ends: "2099-01-01",
    active: true,
    development: true,
  },
];

const dev = !!import.meta.env?.DEV;

export const SPONSOR_EVERY = 8;

export const liveSponsors = (list: readonly Sponsor[], now = Date.now(), place: "grid" | "home" = "grid") =>
  list
    .filter((s) => s.active && (dev || !s.development) && Date.parse(s.starts) <= now && now < Date.parse(s.ends) && (place === "home" || !s.homepageOnly))
    .sort((a, b) => b.priority - a.priority);

export function useSponsors(place: "grid" | "home" = "grid") {
  const [live, setLive] = useState<Sponsor[]>([]);
  useEffect(() => setLive(liveSponsors(sponsors, Date.now(), place)), [place]);
  return live;
}

export type Slot<T> = { sponsor: Sponsor; key: string } | { item: T; key: string };

export function withSponsors<T extends { id: string }>(items: readonly T[], live: readonly Sponsor[]): Slot<T>[] {
  if (!live.length || !items.length) return items.map((item) => ({ item, key: item.id }));
  let n = 0;
  const ad = (): Slot<T> => ({ sponsor: live[n % live.length]!, key: `sponsor-${n++}` });
  return [ad(), ...items.flatMap((item, i) => ((i + 1) % SPONSOR_EVERY === 0 ? [{ item, key: item.id }, ad()] : [{ item, key: item.id }]))];
}
