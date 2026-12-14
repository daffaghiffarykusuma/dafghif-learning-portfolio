import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPortfolioEvidenceWorkflow, type PortfolioEvidenceWorkflowSummary } from './portfolio/portfolio-evidence-workflow.ts';
import type { ValidatedPortfolioItemSource } from './portfolio/portfolio-item-source-validator.ts';

type Paths = {
  portfolioHtml: string; sitePageSources: string; portfolioSource: string;
  proofPoints: string; publicationSource: string; catalogOutput: string; aiContextOutput: string;
};
type Options = { rootDir?: string; paths?: Partial<Paths>; generatedAt?: string; validatedSource?: ValidatedPortfolioItemSource; [k: string]: unknown };
export type PortfolioEvidenceOutputFile = { path: string; contents: string };
export type PortfolioEvidenceOutputSet = { files: PortfolioEvidenceOutputFile[]; summary: PortfolioEvidenceWorkflowSummary };

const defaultPaths: Readonly<Paths> = Object.freeze({
  portfolioHtml: 'portfolio.html', sitePageSources: 'page-sources',
  portfolioSource: 'assets/data/portfolio-source.json', proofPoints: 'assets/data/portfolio-proof-points.json',
  publicationSource: 'assets/blog.json', catalogOutput: 'assets/data/portfolio-items.json',
  aiContextOutput: 'assets/data/portfolio-ai-context.json'
});

const readJson = async (rootDir: string, rel: string): Promise<unknown> => JSON.parse(await readFile(path.join(rootDir, rel), 'utf8'));
const normEol = (v: string) => v.replace(/\r\n/g, '\n');

const resolveOptions = (options: Options) => {
  const { rootDir = process.cwd(), paths = {}, generatedAt = new Date().toISOString(), validatedSource, ...rest } = options;
  const unsupported = Object.keys(rest);
  if (unsupported.length) throw new TypeError(`Unsupported Portfolio Evidence Workflow option(s): ${unsupported.join(', ')}. Generation always writes the complete output set.`);
  return { rootDir, paths: { ...defaultPaths, ...paths }, generatedAt, validatedSource };
};

const readSitePageSources = async (rootDir: string, sourceDir: string) => {
  let names: string[];
  try { names = (await readdir(path.join(rootDir, sourceDir))).filter((n) => n.endsWith('.html')).sort(); }
  catch { throw new Error(`${sourceDir}: cannot read the Site Page Source folder`); }
  return Promise.all(names.map(async (pagePath) => ({ pagePath, source: await readFile(path.join(rootDir, sourceDir, pagePath), 'utf8') })));
};

export const createPortfolioEvidenceOutputSet = async (options: Options = {}): Promise<PortfolioEvidenceOutputSet> => {
  const { rootDir, paths, generatedAt, validatedSource } = resolveOptions(options);
  const [pageSources, portfolioSource, proofSource, publicationSource] = await Promise.all([
    readSitePageSources(rootDir, paths.sitePageSources),
    validatedSource ? Promise.resolve(undefined) : readJson(rootDir, paths.portfolioSource),
    validatedSource ? Promise.resolve(undefined) : readJson(rootDir, paths.proofPoints),
    readJson(rootDir, paths.publicationSource).catch((e: NodeJS.ErrnoException) => { if (e?.code === 'ENOENT') return { posts: [] }; throw e; })
  ]);
  const portfolioPage = pageSources.find((p) => p.pagePath === path.basename(paths.portfolioHtml));
  if (!portfolioPage) throw new Error(`${paths.sitePageSources}: missing the ${path.basename(paths.portfolioHtml)} Site Page Source`);

  const workflow = createPortfolioEvidenceWorkflow({
    portfolioPageSource: portfolioPage.source,
    sitePageSources: pageSources.filter((p) => p !== portfolioPage),
    portfolioSource, proofSource, validatedSource, publicationSource,
    generatedFrom: paths.portfolioSource, catalogGeneratedFrom: paths.catalogOutput, generatedAt
  });
  return {
    files: workflow.outputs.map((o) => ({ path: 'outputPath' in o ? o.outputPath : paths[o.pathKey], contents: o.contents })),
    summary: workflow.summary
  };
};

export const runPortfolioEvidenceWorkflow = async (options: Options = {}): Promise<PortfolioEvidenceWorkflowSummary> => {
  const { rootDir } = resolveOptions(options);
  const outputSet = await createPortfolioEvidenceOutputSet(options);
  await Promise.all(outputSet.files.map(async (f) => {
    const out = path.join(rootDir, f.path);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, f.contents, 'utf8');
  }));
  return outputSet.summary;
};

export const findStalePortfolioEvidenceOutputs = async (options: Omit<Options, 'generatedAt'> = {}): Promise<string[]> => {
  const { rootDir, paths } = resolveOptions(options);
  const generatedAt = await readJson(rootDir, paths.catalogOutput)
    .then((c) => (c && typeof c === 'object' && 'generatedAt' in c && typeof c.generatedAt === 'string' ? c.generatedAt : undefined))
    .catch(() => undefined);
  const outputSet = await createPortfolioEvidenceOutputSet({ ...options, generatedAt });
  const results = await Promise.all(outputSet.files.map(async (f) => {
    const committed = await readFile(path.join(rootDir, f.path), 'utf8').catch(() => null);
    return committed === null || normEol(committed) !== normEol(f.contents) ? f.path : null;
  }));
  return results.filter((p): p is string => p !== null);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await runPortfolioEvidenceWorkflow();
  console.log(`Rendered ${r.renderedPortfolioItemCount} portfolio item cards in ${defaultPaths.portfolioHtml}`);
  console.log(`Generated ${r.catalogPortfolioItemCount} portfolio item records at ${defaultPaths.catalogOutput}`);
  console.log(`Generated ${r.aiContextPortfolioItemCount} portfolio item records at ${defaultPaths.aiContextOutput}`);
  console.log(`Generated ${r.caseStudyPageCount} case study pages`);
  console.log(`Rendered ${r.sitePageCount} authored pages from ${defaultPaths.sitePageSources}/`);
}
