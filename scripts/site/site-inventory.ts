import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ARTIFACT_PREVIEW_SOURCE_ATTRIBUTES } from '../../src/site/artifact-preview-policy.ts';

const DEFAULT_IGNORED_DIRS = new Set(['.git', '.vscode', 'dist', 'node_modules', 'output', 'page-sources', 'tmp']);
const URL_ATTR_RE = new RegExp(`\\b(href|src|${ARTIFACT_PREVIEW_SOURCE_ATTRIBUTES.join('|')})=["']([^"']+)["']`, 'gi');

export type SourceUrlAttribute = { attr: string; value: string };
export type SourceHtmlPage = {
  filePath: string; relPath: string; source: string; ids: string[];
  urlAttributes: SourceUrlAttribute[]; blankTargetTags: string[];
  hasInlineScript: boolean; hasInlineEventHandler: boolean;
};
export type SourceCssFile = { filePath: string; relPath: string; source: string; urls: string[] };
export type SourceSiteInventory = { rootDir: string; htmlPages: SourceHtmlPage[]; cssFiles: SourceCssFile[] };

export const toPosixPath = (value: string) => value.split(path.sep).join('/');
export const isInsideRoot = (rootDir: string, targetPath: string) => {
  const rel = path.relative(rootDir, targetPath);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !rel.startsWith('../') && !path.isAbsolute(rel));
};

export const idsForSource = (source: string) => Array.from(source.matchAll(/\bid=["']([^"']+)["']/gi), (m) => m[1]);
export const urlAttributesForSource = (source: string): SourceUrlAttribute[] =>
  Array.from(source.matchAll(URL_ATTR_RE), (m) => ({ attr: m[1], value: m[2] }));
export const cssUrlsForSource = (source: string) =>
  Array.from(source.matchAll(/url\((["']?)([^"')]+)\1\)/gi), (m) => m[2].trim()).filter(Boolean);

// Prunes ignored directories before descending, avoiding node_modules/.git scans.
const collectFiles = (dir: string, ignored: ReadonlySet<string>, html: string[], css: string[]) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!ignored.has(e.name)) collectFiles(path.join(dir, e.name), ignored, html, css); }
    else if (e.isFile()) {
      if (e.name.endsWith('.html')) html.push(path.join(dir, e.name));
      else if (e.name.endsWith('.css')) css.push(path.join(dir, e.name));
    }
  }
};

export const createSourceSiteInventory = async ({
  rootDir = process.cwd(), ignoredDirs = DEFAULT_IGNORED_DIRS
}: { rootDir?: string; ignoredDirs?: ReadonlySet<string> } = {}): Promise<SourceSiteInventory> => {
  const htmlPaths: string[] = [], cssPaths: string[] = [];
  collectFiles(rootDir, ignoredDirs, htmlPaths, cssPaths);
  htmlPaths.sort(); cssPaths.sort();
  const rel = (p: string) => toPosixPath(path.relative(rootDir, p));

  return {
    rootDir,
    htmlPages: htmlPaths.map((filePath): SourceHtmlPage => {
      const source = readFileSync(filePath, 'utf8');
      return {
        filePath, relPath: rel(filePath), source,
        ids: idsForSource(source),
        urlAttributes: urlAttributesForSource(source),
        blankTargetTags: Array.from(source.matchAll(/<a\b[^>]*target=["']_blank["'][^>]*>/gi), (m) => m[0]),
        hasInlineScript: /<script(?![^>]*[\s/]src\s*=)[^>]*>/i.test(source),
        hasInlineEventHandler: /<[a-z][^>]*\son[a-z]+\s*=/i.test(source)
      };
    }),
    cssFiles: cssPaths.map((filePath): SourceCssFile => {
      const source = readFileSync(filePath, 'utf8');
      return { filePath, relPath: rel(filePath), source, urls: cssUrlsForSource(source) };
    })
  };
};
