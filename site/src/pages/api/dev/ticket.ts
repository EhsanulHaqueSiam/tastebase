import type { APIRoute } from "astro";
import { json, testTicket } from "../../../lib/auth.ts";

export const POST: APIRoute = async () => {
  const ticket = import.meta.env.DEV ? await testTicket() : undefined;
  return ticket ? json({ ticket }) : new Response("Not found", { status: 404 });
};
