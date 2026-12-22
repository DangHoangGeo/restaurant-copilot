// Test support: walks imports from a route group and lists the translation
// namespaces its components can use in the browser. Not imported by the app.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const EXTENSIONS = ["", ".tsx", ".ts", "/index.tsx", "/index.ts"];
const IMPORT = /(?:from\s*|import\s*\(\s*|import\s+)["']([^"']+)["']/g;
const NAMESPACED = /useTranslations\(\s*["'`]([\w./-]+)["'`]\s*\)/g;
const UNSCOPED = /useTranslations\(\s*\)/;
const DYNAMIC = /useTranslations\(\s*(?!["'`)])/;

function resolveImport(
  root: string,
  from: string,
  specifier: string,
): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(root, specifier.slice(2))
    : specifier.startsWith(".")
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (!base) return null;
  for (const extension of EXTENSIONS) {
    const file = base + extension;
    if (/\.tsx?$/.test(file) && existsSync(file) && statSync(file).isFile())
      return file;
  }
  return null;
}

function routeFiles(entry: string): string[] {
  if (statSync(entry).isFile()) return [entry];
  return readdirSync(entry, { withFileTypes: true }).flatMap((item) => {
    const file = path.join(entry, item.name);
    if (item.isDirectory()) return routeFiles(file);
    return /^(page|layout|loading|error|not-found|template|default)\.tsx$/.test(
      item.name,
    )
      ? [file]
      : [];
  });
}

export interface NamespaceUsage {
  namespaces: Map<string, string>;
  /** Files whose namespace cannot be read statically. */
  unresolved: string[];
}

export function namespaceUsage(
  root: string,
  entries: string[],
): NamespaceUsage {
  const namespaces = new Map<string, string>();
  const unresolved: string[] = [];
  const queue = entries.flatMap((entry) => routeFiles(path.join(root, entry)));
  const seen = new Set(queue);
  while (queue.length > 0) {
    const file = queue.pop() as string;
    const source = readFileSync(file, "utf8");
    const name = path.relative(root, file);
    for (const match of source.matchAll(NAMESPACED))
      if (!namespaces.has(match[1])) namespaces.set(match[1], name);
    if (UNSCOPED.test(source) || DYNAMIC.test(source)) unresolved.push(name);
    for (const match of source.matchAll(IMPORT)) {
      const next = resolveImport(root, file, match[1]);
      if (
        next &&
        !seen.has(next) &&
        !next.includes(`${path.sep}api${path.sep}v1`)
      ) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return { namespaces, unresolved };
}
