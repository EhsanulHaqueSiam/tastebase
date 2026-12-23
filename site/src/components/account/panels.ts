export const tabs = {
  activity: () => import("./Activity.tsx"),
  reviews: () => import("./Reviews.tsx"),
  look: () => import("./Look.tsx"),
  folders: () => import("./Folders.tsx"),
  settings: () => import("./Settings.tsx"),
};
export const PANELS = [["stack", "Stack"], ["activity", "Activity"], ["reviews", "Reviews"], ["look", "Look"], ["folders", "Folders"], ["settings", "Settings"]] as const;
export type Panel = (typeof PANELS)[number][0];
// Hashes that open a tab under another name. Old ones stay forever: the published CLI prints /account#key.
const ALIAS = new Map<string, Panel>([
  ["agents", "settings"], ["requests", "settings"], ["data", "settings"], ["key", "settings"], ["connect", "settings"],
  ["dislikes", "reviews"], ["hidden", "reviews"], ["off-look", "reviews"], ["hearts", "folders"], ["try", "look"],
]);
export const panelOf = (hash: string) => {
  const h = hash.slice(1);
  return PANELS.find(([id]) => id === h)?.[0] ?? ALIAS.get(h);
};
