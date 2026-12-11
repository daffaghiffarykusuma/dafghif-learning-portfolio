import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ARTIFACT_PREVIEW_SOURCE_ATTRIBUTES } from '../../src/site/artifact-preview-policy.ts';

// page-sources/ holds Site Page Sources; their generated root pages are what ships and gets validated.
const DEFAULT_IGNORED_DIRS = new Set(['.git', '.vscode', 'dist', 'node_modules', 'output', 'page-sources', 'tmp']);
const URL_ATTRIBUTE_PATTERN = new RegExp(
  `\\b(href|src|${ARTIFACT_PREVIEW_SOURCE_ATTRIBUTES.join('|')})=["']([^"']+)["']`,
  'gi'
);

type SourceUrlAttribute = { attr: string; value: string };
type SourceHtmlPage = {
  filePath: string;
  relPath: string;
  source: string;
  ids: string[];
  urlAttributes: SourceUrlAttribute[];
  blankTargetTags: string[];
  hasInlineScript: boolean;
  hasInlineEventHandler: boolean;
};
type SourceCssFile = {
  filePath: string;
  relPath: string;
  source: string;
  urls: string[];
};
export type SourceSiteInventory = {
  rootDir: string;
  htmlPages: SourceHtmlPage[];
  cssFiles: SourceCssFile[];
};

export const toPosixPath = (value: string) => value.split(path.sep).join('/');

const globFiles = (dir: string, pattern: string): Promise<string[]> => Array.fromAsync(
  new Bun.Glob(pattern).scan({ cwd: dir, absolute: true, onlyFiles: true })
);

export const idsForSource = (source: string) =>
  Array.from(source.matchAll(/\bid=["']([^"']+)["']/gi), (match) => match[1]);

export const urlAttributesForSource = (source: string): SourceUrlAttribute[] =>
  Array.from(source.matchAll(URL_ATTRIBUTE_PATTERN), (match) => ({
    attr: match[1],
    value: match[2]
  }));

export const cssUrlsForSource = (source: string) =>
  Array.from(source.matchAll(/url\((["']?)([^"')]+)\1\)/gi), (match) => match[2].trim())
    .filter(Boolean);

export const createSourceSiteInventory = async ({
  rootDir = process.cwd(),
  ignoredDirs = DEFAULT_IGNORED_DIRS
}: { rootDir?: string; ignoredDirs?: ReadonlySet<string> } = {}): Promise<SourceSiteInventory> => {
  const rel = (absolutePath: string) => toPosixPath(path.relative(rootDir, absolutePath));
  const isIgnored = (absolutePath: string) => rel(absolutePath).split('/').some((part) => ignoredDirs.has(part));
  const htmlPaths = (await globFiles(rootDir, '**/*.html')).filter((file) => !isIgnored(file)).sort();
  const cssPaths = (await globFiles(rootDir, '**/*.css')).filter((file) => !isIgnored(file)).sort();

  const htmlPages = await Promise.all(htmlPaths.map(async (filePath) => {
    const source = await readFile(filePath, 'utf8');
    return {
      filePath,
      relPath: rel(filePath),
      source,
      ids: idsForSource(source),
      urlAttributes: urlAttributesForSource(source),
      blankTargetTags: Array.from(source.matchAll(/<a\b[^>]*target=["']_blank["'][^>]*>/gi), (match) => match[0]),
      hasInlineScript: /<script(?![^>]*\bsrc=)[^>]*>/i.test(source),
      hasInlineEventHandler: /\son\w+=["']/i.test(source)
    };
  }));

  const cssFiles = await Promise.all(cssPaths.map(async (filePath) => {
    const source = await readFile(filePath, 'utf8');
    return {
      filePath,
      relPath: rel(filePath),
      source,
      urls: cssUrlsForSource(source)
    };
  }));

  return { rootDir, htmlPages, cssFiles };
};
