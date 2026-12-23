export const resourceKinds = {
  references: "References",
  inspiration: "Inspiration",
  finds: "Finds",
  portfolios: "Portfolios",
  parts: "Part galleries",
  fonts: "Fonts",
  colour: "Colour",
  icons: "Icons",
  illustrations: "Illustrations",
  mockups: "Mockups",
  assets: "Assets",
  "agent-tools": "Agent tools",
  tools: "Tools",
  directories: "Component directories",
  reading: "Reading",
  reviewed: "Reviewed, not picked",
} as const;
export type ResourceKind = keyof typeof resourceKinds;
