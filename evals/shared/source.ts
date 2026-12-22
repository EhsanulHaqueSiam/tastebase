import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "ts-compiler";
import { root } from "./agent.ts";

const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });
export const programText = (source: string) =>
  printer.printFile(ts.createSourceFile("runner.ts", source, ts.ScriptTarget.Latest));

export const runnerSource = (path: string) => programText(readFileSync(join(root, path), "utf8"));
export const sources = (...paths: string[]) => paths.map(runnerSource);
