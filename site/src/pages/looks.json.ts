// Every look as the dashboard's picker draws it (components/account/Look.tsx), fetched when that tab opens.
import type { APIRoute } from "astro";
import type { LookOption } from "../components/account/Look.tsx";
import { aesthetics } from "../lib/server.ts";

export const prerender = true;

const names = new Map(aesthetics.map((a) => [a.id, a.name]));
export const GET: APIRoute = () => Response.json(aesthetics.map(({ id, name, family, swatch }): LookOption => ({ id, name, family: names.get(family ?? id) ?? name, swatch: { ...swatch, layout: undefined } })));
