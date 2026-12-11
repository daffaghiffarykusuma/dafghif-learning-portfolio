import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  ALLOWED_PUBLICATION_IMAGE_HOSTS,
  createPublicationSourceFacts
} from '../../src/site/publication-source-facts.ts';
import { validatePortfolioEvidence } from './portfolio-evidence-validator.ts';
import {
  validateContactChannels,
  validateHomeSelectedWork,
  validateOwnedLinks
} from './authored-page-contracts.ts';
import { validateHostingHeaderConfig } from '../site/hosting-headers.ts';
import { createShippedArtifactPolicy } from '../site/shipped-artifact-policy.ts';
import {
  createSourceSiteInventory,
  idsForSource
} from '../site/site-inventory.ts';

export type LearningPortfolioSiteValidationCounts = {
  htmlFiles: number;
  cssFiles: number;
  blogPosts: number;
  portfolioItems: number;
  shippedArtifactProbes: number;
};

export type LearningPortfolioSiteValidationResult = {
  failures: string[];
  counts: LearningPortfolioSiteValidationCounts;
};

type ValidateLearningPortfolioSiteOptions = {
  rootDir?: string;
  allowedExternalHosts?: ReadonlySet<string>;
};

const defaultAllowedExternalHosts = new Set([
  ...ALLOWED_PUBLICATION_IMAGE_HOSTS,
  'medium.com',
  'www.linkedin.com',
  'rumahsiapkerja.com',
  'wa.link'
]);

const pathExists = async (filePath: string) => {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
};

const isExternal = (value: string) =>
  /^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith('//');

const splitUrl = (value: string) => {
  const [withoutFragment, fragment = ''] = value.split('#');
  const [pathname] = withoutFragment.split('?');
  return { pathname, fragment };
};

const validateSecurityHeaders = async (rootDir: string): Promise<string[]> => {
  const failures: string[] = [];
  try {
    failures.push(...validateHostingHeaderConfig('headers', await readFile(path.join(rootDir, '_headers'), 'utf8')));
  } catch {
    failures.push('_headers: cannot read security header configuration');
  }
  try {
    failures.push(...validateHostingHeaderConfig('vercel', await readFile(path.join(rootDir, 'vercel.json'), 'utf8')));
  } catch {
    failures.push('vercel.json: cannot read or parse security header configuration');
  }
  return failures;
};

export const validateLearningPortfolioSite = async ({
  rootDir = process.cwd(),
  allowedExternalHosts = defaultAllowedExternalHosts
}: ValidateLearningPortfolioSiteOptions = {}): Promise<LearningPortfolioSiteValidationResult> => {
  const failures: string[] = [];
  const decodeUrlPart = (file: string, attr: string, value: string): string | null => {
    try {
      return decodeURIComponent(value);
    } catch {
      failures.push(`${file}: ${attr} uses invalid percent-encoding: ${value}`);
      return null;
    }
  };
  const isInsideRoot = (targetPath: string) => {
    const relativePath = path.relative(rootDir, targetPath);
    return relativePath === ''
      || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
  };
  const validateExternal = (file: string, attr: string, value: string) => {
    const url = value.startsWith('//') ? new URL(`https:${value}`) : new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'mailto:' && url.protocol !== 'tel:') {
      failures.push(`${file}: ${attr} uses non-HTTPS URL: ${value}`);
    }
    if (
      url.protocol === 'https:'
      && !allowedExternalHosts.has(url.hostname.toLowerCase())
    ) {
      failures.push(`${file}: ${attr} uses unreviewed external host: ${url.hostname}`);
    }
  };
  const validateUrl = async ({
    file,
    filePath,
    attr,
    rawValue,
    source,
    pageIds
  }: {
    file: string;
    filePath: string;
    attr: string;
    rawValue: string;
    source: string;
    pageIds: Set<string>;
  }) => {
    const value = rawValue.trim();
    if (
      !value
      || value.startsWith('mailto:')
      || value.startsWith('tel:')
      || value.startsWith('data:')
    ) {
      return;
    }
    if (isExternal(value)) {
      validateExternal(file, attr, value);
      return;
    }

    const { pathname, fragment } = splitUrl(value);
    const decodedPathname = pathname
      ? decodeUrlPart(file, attr, pathname)
      : '';
    if (decodedPathname === null) return;
    const targetPath = pathname
      ? path.resolve(path.dirname(filePath), decodedPathname)
      : filePath;

    if (!isInsideRoot(targetPath)) {
      failures.push(`${file}: local ${attr} escapes the project root: ${value}`);
      return;
    }
    if (pathname && !(await pathExists(targetPath))) {
      failures.push(`${file}: missing local ${attr} target: ${value}`);
      return;
    }
    if (!fragment) return;

    const decodedFragment = decodeUrlPart(file, attr, fragment);
    if (decodedFragment === null) return;
    const targetSource = targetPath === filePath
      ? source
      : await readFile(targetPath, 'utf8').catch(() => '');
    const targetIds = targetPath === filePath
      ? pageIds
      : new Set(idsForSource(targetSource));
    if (!targetIds.has(decodedFragment)) {
      failures.push(`${file}: broken fragment in ${attr}: ${value}`);
    }
  };

  const sourceInventory = await createSourceSiteInventory({
    rootDir
  });
  for (const page of sourceInventory.htmlPages) {
    const pageIds = new Set(page.ids);
    if (!page.relPath.includes('/') && /Publication (?:Title|Thumbnail) \d+|\[Brief description or abstract placeholder\]/i.test(page.source.replace(/<!--[\s\S]*?-->/g, ''))) {
      failures.push(`${page.relPath}: contains unfinished publication placeholder copy`);
    }
    if (page.hasInlineScript) {
      failures.push(
        `${page.relPath}: contains inline script; use an external JS file so CSP can block inline execution`
      );
    }
    if (page.hasInlineEventHandler) {
      failures.push(
        `${page.relPath}: contains inline event handler; use external JavaScript instead`
      );
    }
    // The not-found page declares <base href="/"> so it renders at any missing path.
    // That base is the site root itself, not a link to validate.
    const hasRootBase = /<base\s+href=["']\/["']\s*\/?>/i.test(page.source);
    for (const attribute of page.urlAttributes) {
      if (hasRootBase && attribute.attr.toLowerCase() === 'href' && attribute.value.trim() === '/') continue;
      await validateUrl({
        file: page.relPath,
        filePath: page.filePath,
        attr: attribute.attr,
        rawValue: attribute.value,
        source: page.source,
        pageIds
      });
    }
    failures.push(...validateOwnedLinks(page));
    for (const tag of page.blankTargetTags) {
      if (!/\brel=["'][^"']*\bnoopener\b[^"']*\bnoreferrer\b[^"']*["']/i.test(tag)) {
        failures.push(
          `${page.relPath}: target="_blank" link is missing rel="noopener noreferrer": ${tag}`
        );
      }
    }
  }

  for (const cssFile of sourceInventory.cssFiles) {
    for (const value of cssFile.urls) {
      if (!value || value.startsWith('data:') || value.startsWith('#')) continue;
      if (isExternal(value)) {
        validateExternal(cssFile.relPath, 'css url()', value);
        continue;
      }
      const { pathname } = splitUrl(value);
      const decodedPathname = decodeUrlPart(
        cssFile.relPath,
        'css url()',
        pathname
      );
      if (decodedPathname === null) continue;
      const targetPath = path.resolve(path.dirname(cssFile.filePath), decodedPathname);
      if (!isInsideRoot(targetPath)) {
        failures.push(
          `${cssFile.relPath}: CSS asset target escapes the project root: ${value}`
        );
        continue;
      }
      if (!(await pathExists(targetPath))) {
        failures.push(`${cssFile.relPath}: missing CSS asset target: ${value}`);
      }
    }
  }

  const rootPage = (relPath: string) => sourceInventory.htmlPages.find((page) => page.relPath === relPath);
  const contactPage = rootPage('contact.html');
  if (contactPage) failures.push(...validateContactChannels(contactPage.source));

  failures.push(...await validateSecurityHeaders(rootDir));

  const blogJson: unknown = JSON.parse(
    await readFile(path.join(rootDir, 'assets/blog.json'), 'utf8')
  );
  const publicationSource = createPublicationSourceFacts(blogJson, {
    sourceName: 'assets/blog.json'
  });
  failures.push(...publicationSource.failures);

  const portfolioEvidence = await validatePortfolioEvidence({
    root: rootDir
  });
  failures.push(...portfolioEvidence.failures);

  const { caseStudyPublication } = portfolioEvidence.validatedSource;
  const homePage = rootPage('index.html');
  if (homePage) {
    failures.push(...validateHomeSelectedWork(
      homePage.source,
      caseStudyPublication.featuredPagePaths
    ));
  }

  const productionProbeFacts = createShippedArtifactPolicy({
    rootDir,
    routableCaseStudyPages: caseStudyPublication.pageIdentities.map((identity) => identity.pagePath)
  }).productionProbeFacts();
  for (const probe of productionProbeFacts) {
    if (!probe.existsInSource) {
      failures.push(
        `Shipped Artifact Policy production probe missing from source: ${probe.path}`
      );
    }
  }

  return {
    failures,
    counts: {
      htmlFiles: sourceInventory.htmlPages.length,
      cssFiles: sourceInventory.cssFiles.length,
      blogPosts: publicationSource.publications.length,
      portfolioItems: portfolioEvidence.portfolioItemCount,
      shippedArtifactProbes: productionProbeFacts.length
    }
  };
};

export const formatLearningPortfolioSiteValidationSummary = ({
  counts
}: Pick<LearningPortfolioSiteValidationResult, 'counts'>) =>
  `Validated ${counts.htmlFiles} HTML files, ${counts.cssFiles} CSS files, ${counts.blogPosts} blog posts, ${counts.portfolioItems} portfolio items, ${counts.shippedArtifactProbes} shipped Artifact probes, local assets, fragments, external host allowlists, target=_blank rels, and CSP policies.`;
