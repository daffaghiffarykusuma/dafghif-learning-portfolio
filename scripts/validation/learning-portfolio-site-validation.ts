import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ALLOWED_PUBLICATION_IMAGE_HOSTS, createPublicationSourceFacts } from '../../src/site/publication-source-facts.ts';
import { validatePortfolioEvidence } from './portfolio-evidence-validator.ts';
import { validateContactChannels, validateHomeSelectedWork, validateOwnedLinks } from './authored-page-contracts.ts';
import { validateHostingHeaderConfig } from '../site/hosting-headers.ts';
import { createShippedArtifactPolicy } from '../site/shipped-artifact-policy.ts';
import { createSourceSiteInventory, idsForSource, isInsideRoot } from '../site/site-inventory.ts';

export type LearningPortfolioSiteValidationCounts = {
  htmlFiles: number; cssFiles: number; blogPosts: number; portfolioItems: number; shippedArtifactProbes: number;
};
export type LearningPortfolioSiteValidationResult = { failures: string[]; counts: LearningPortfolioSiteValidationCounts };

const DEFAULT_ALLOWED_HOSTS = new Set([...ALLOWED_PUBLICATION_IMAGE_HOSTS, 'medium.com', 'www.linkedin.com', 'rumahsiapkerja.com', 'wa.link']);
const isExternal = (v: string) => /^[a-z][a-z\d+.-]*:/i.test(v) || v.startsWith('//');
const hasSafeRel = (tag: string) => {
  const rel = tag.match(/\brel=["']([^"']+)["']/i)?.[1];
  if (!rel) return false;
  const tokens = new Set(rel.toLowerCase().split(/\s+/));
  return tokens.has('noopener') && tokens.has('noreferrer');
};

export const validateLearningPortfolioSite = async ({
  rootDir = process.cwd(), allowedExternalHosts = DEFAULT_ALLOWED_HOSTS
}: { rootDir?: string; allowedExternalHosts?: ReadonlySet<string> } = {}): Promise<LearningPortfolioSiteValidationResult> => {
  const failures: string[] = [];
  const statCache = new Map<string, Promise<boolean>>();
  const exists = (p: string) => statCache.get(p) ?? (statCache.set(p, stat(p).then(() => true, () => false)), statCache.get(p)!);
  const decodePart = (file: string, attr: string, value: string): string | null => {
    try { return decodeURIComponent(value); }
    catch { failures.push(`${file}: ${attr} uses invalid percent-encoding: ${value}`); return null; }
  };
  const checkExternal = (file: string, attr: string, value: string) => {
    let url: URL;
    try { url = value.startsWith('//') ? new URL(`https:${value}`) : new URL(value); }
    catch { failures.push(`${file}: ${attr} uses malformed URL: ${value}`); return; }
    if (url.protocol !== 'https:' && url.protocol !== 'mailto:' && url.protocol !== 'tel:')
      failures.push(`${file}: ${attr} uses non-HTTPS URL: ${value}`);
    if (url.protocol === 'https:' && !allowedExternalHosts.has(url.hostname.toLowerCase()))
      failures.push(`${file}: ${attr} uses unreviewed external host: ${url.hostname}`);
  };

  const [sourceInventory, headersFailures, vercelFailures, blogJson, portfolioEvidence] = await Promise.all([
    createSourceSiteInventory({ rootDir }),
    readFile(path.join(rootDir, '_headers'), 'utf8').then((s) => validateHostingHeaderConfig('headers', s), () => ['_headers: cannot read security header configuration']),
    readFile(path.join(rootDir, 'vercel.json'), 'utf8').then((s) => validateHostingHeaderConfig('vercel', s), () => ['vercel.json: cannot read or parse security header configuration']),
    readFile(path.join(rootDir, 'assets/blog.json'), 'utf8').then(JSON.parse),
    validatePortfolioEvidence({ root: rootDir })
  ]);

  const idsByFile = new Map<string, Set<string>>(sourceInventory.htmlPages.map((p) => [p.filePath, new Set(p.ids)]));
  const extraIds = new Map<string, Promise<Set<string>>>();
  const getTargetIds = (p: string) => idsByFile.get(p) ?? (extraIds.get(p) ?? (extraIds.set(p, readFile(p, 'utf8').then((s) => new Set(idsForSource(s)), () => new Set())), extraIds.get(p)!));

  const urlChecks: Promise<void>[] = [];
  for (const page of sourceInventory.htmlPages) {
    if (!page.relPath.includes('/') && /Publication (?:Title|Thumbnail) \d+|\[Brief description or abstract placeholder\]/i.test(page.source.replace(/<!--[\s\S]*?-->/g, '')))
      failures.push(`${page.relPath}: contains unfinished publication placeholder copy`);
    if (page.hasInlineScript) failures.push(`${page.relPath}: contains inline script; use an external JS file so CSP can block inline execution`);
    if (page.hasInlineEventHandler) failures.push(`${page.relPath}: contains inline event handler; use external JavaScript instead`);
    const hasRootBase = /<base\s+href=["']\/["']\s*\/?>/i.test(page.source);

    for (const { attr, value: raw } of page.urlAttributes) {
      const value = raw.trim();
      if (!value || value.startsWith('mailto:') || value.startsWith('tel:') || value.startsWith('data:')) continue;
      if (hasRootBase && attr.toLowerCase() === 'href' && value === '/') continue;
      if (isExternal(value)) { checkExternal(page.relPath, attr, value); continue; }
      const [withoutFrag, fragment = ''] = value.split('#'), [pathname] = withoutFrag.split('?');
      const decodedPath = pathname ? decodePart(page.relPath, attr, pathname) : '';
      if (decodedPath === null) continue;
      const target = pathname ? path.resolve(path.dirname(page.filePath), decodedPath) : page.filePath;
      if (!isInsideRoot(rootDir, target)) { failures.push(`${page.relPath}: local ${attr} escapes the project root: ${value}`); continue; }
      urlChecks.push((async () => {
        if (pathname && !(await exists(target))) { failures.push(`${page.relPath}: missing local ${attr} target: ${value}`); return; }
        if (!fragment) return;
        const decodedFrag = decodePart(page.relPath, attr, fragment);
        if (decodedFrag === null) return;
        if (!(await getTargetIds(target)).has(decodedFrag)) failures.push(`${page.relPath}: broken fragment in ${attr}: ${value}`);
      })());
    }
    failures.push(...validateOwnedLinks(page));
    for (const tag of page.blankTargetTags) {
      if (!hasSafeRel(tag)) failures.push(`${page.relPath}: target="_blank" link is missing rel="noopener noreferrer": ${tag}`);
    }
  }

  for (const css of sourceInventory.cssFiles) {
    for (const value of css.urls) {
      if (!value || value.startsWith('data:') || value.startsWith('#')) continue;
      if (isExternal(value)) { checkExternal(css.relPath, 'css url()', value); continue; }
      const [pathname] = value.split('#')[0].split('?');
      const decoded = decodePart(css.relPath, 'css url()', pathname);
      if (decoded === null) continue;
      const target = path.resolve(path.dirname(css.filePath), decoded);
      if (!isInsideRoot(rootDir, target)) { failures.push(`${css.relPath}: CSS asset target escapes the project root: ${value}`); continue; }
      urlChecks.push(exists(target).then((ok) => { if (!ok) failures.push(`${css.relPath}: missing CSS asset target: ${value}`); }));
    }
  }
  await Promise.all(urlChecks);

  const rootPage = (rel: string) => sourceInventory.htmlPages.find((p) => p.relPath === rel);
  const contactPage = rootPage('contact.html');
  if (contactPage) failures.push(...validateContactChannels(contactPage.source));
  failures.push(...headersFailures, ...vercelFailures);

  const publicationSource = createPublicationSourceFacts(blogJson, { sourceName: 'assets/blog.json' });
  failures.push(...publicationSource.failures, ...portfolioEvidence.failures);

  const { caseStudyPublication } = portfolioEvidence.validatedSource;
  const homePage = rootPage('index.html');
  if (homePage) failures.push(...validateHomeSelectedWork(homePage.source, caseStudyPublication.featuredPagePaths));

  const probes = createShippedArtifactPolicy({
    rootDir, routableCaseStudyPages: caseStudyPublication.pageIdentities.map((id) => id.pagePath)
  }).productionProbeFacts();
  for (const probe of probes) if (!probe.existsInSource) failures.push(`Shipped Artifact Policy production probe missing from source: ${probe.path}`);

  return {
    failures,
    counts: {
      htmlFiles: sourceInventory.htmlPages.length, cssFiles: sourceInventory.cssFiles.length,
      blogPosts: publicationSource.publications.length, portfolioItems: portfolioEvidence.portfolioItemCount,
      shippedArtifactProbes: probes.length
    }
  };
};

export const formatLearningPortfolioSiteValidationSummary = ({ counts }: Pick<LearningPortfolioSiteValidationResult, 'counts'>) =>
  `Validated ${counts.htmlFiles} HTML files, ${counts.cssFiles} CSS files, ${counts.blogPosts} blog posts, ${counts.portfolioItems} portfolio items, ${counts.shippedArtifactProbes} shipped Artifact probes, local assets, fragments, external host allowlists, target=_blank rels, and CSP policies.`;
