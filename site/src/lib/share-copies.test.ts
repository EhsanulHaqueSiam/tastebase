import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { shareCopies } from "../../build.ts";

test("a kept share card is reused only while its text and screenshot stay the same", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "share-")), keep = join(root, "keep");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  let n = 0;
  const build = async (title: string, colour: string) => {
    const dist = join(root, `dist-${n++}`);
    mkdirSync(join(dist, "shots"), { recursive: true });
    await sharp({ create: { width: 1200, height: 750, channels: 3, background: colour } }).webp().toFile(join(dist, "shots/x.webp"));
    writeFileSync(join(dist, "x.html"), `<meta property="og:title" content="${title}"><meta property="og:description" content="A drawer."><meta property="og:image" content="https://tastebase.design/og/x.jpg" data-shot="/shots/x.webp"><main></main>`);
    const done = shareCopies(keep).hooks["astro:build:done"];
    await done!({ dir: pathToFileURL(`${dist}/`), logger: { info() {} } } as unknown as Parameters<NonNullable<typeof done>>[0]);
    return readFileSync(join(dist, "og/x.jpg"));
  };
  const first = await build("Vaul", "#ff0000");
  const { data } = await sharp(first).extract({ left: 900, top: 300, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0]! > 200 && data[1]! < 60, "the card shows the page's screenshot, not the empty one it was laid out with");
  const kept = readdirSync(keep).length;
  assert.ok((await build("Vaul", "#ff0000")).equals(first));
  assert.equal(readdirSync(keep).length, kept, "an unchanged card is not made again");
  assert.ok(!(await build("Sonner", "#ff0000")).equals(first), "new text makes a new card");
  assert.ok(!(await build("Vaul", "#0000ff")).equals(first), "a new screenshot makes a new card");
});
