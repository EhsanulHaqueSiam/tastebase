import { BrowserClient, defaultStackParser, eventFiltersIntegration, linkedErrorsIntegration, makeFetchTransport, Scope, type ErrorEvent } from "@sentry/browser";

// Loaded with import() after something has failed (report.ts in the Worker, watch.ts in the browser), so a working page or
// request pays nothing for it. Sentry's own Worker wrapper costs a cold isolate's first request ~4ms of its 10ms of CPU.

/** Takes out what an error message or URL can carry about a person: query strings, private folder links, agent keys and email addresses. */
export const scrub = (s: string) =>
  s
    .replace(/(\bhttps?:\/\/[^\s"'?#)]+)[?#][^\s"')]*/g, "$1")
    .replace(/\/f\/[^\s"'/?#:)]+/g, "/f/[id]")
    .replace(/\btb_sk_\w+/g, "[key]")
    .replace(/[^\s"'<>()@:,;/]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/gi, "[email]")
    // V8 quotes the text it failed to parse, which can be someone's request.
    .replace(/, .* is not valid JSON/s, ", not valid JSON");

/** The whole event, field by field: what is not named here is never sent. */
const only = ({ event_id, timestamp, platform, level, environment, release, sdk, tags, exception }: ErrorEvent): ErrorEvent => ({
  type: undefined,
  event_id, timestamp, platform, level, environment, release, sdk, tags,
  exception: {
    values: exception?.values?.map(({ type, value, stacktrace }) => ({
      type,
      value: value && scrub(value),
      stacktrace: stacktrace && { frames: stacktrace.frames?.map(({ filename, function: fn, lineno, colno, in_app }) => ({ filename: filename && scrub(filename), function: fn, lineno, colno, in_app })) },
    })),
  },
});

export type Failure = { side: "browser" | "worker"; route: string; allowUrls?: string[] };

/** Only production's build has PUBLIC_SENTRY_DSN (.github/workflows/deploy.yml). Every other build sends nothing. */
export async function send(error: unknown, { side, route, allowUrls }: Failure, dsn: string | undefined = import.meta.env.PUBLIC_SENTRY_DSN) {
  if (!dsn) return;
  // One client per error: a Worker request may not wait on another request's connection, which a shared client would do.
  const client = new BrowserClient({
    dsn,
    release: typeof __BUILD__ === "string" ? __BUILD__ : undefined,
    environment: "production",
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    integrations: [eventFiltersIntegration({ allowUrls }), linkedErrorsIntegration()],
    dataCollection: { userInfo: false },
    sendClientReports: false,
    beforeSend: only,
  });
  client.init();
  const scope = new Scope();
  scope.setClient(client);
  scope.setTags({ side, route: scrub(route) });
  scope.captureException(error);
  await client.close(2000);
}
