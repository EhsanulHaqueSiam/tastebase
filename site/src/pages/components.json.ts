import type { APIRoute } from "astro";
import { componentGroups } from "../lib/component-groups.ts";

export const prerender = true;

export const GET: APIRoute = () => Response.json(componentGroups());
