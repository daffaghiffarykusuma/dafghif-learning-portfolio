import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  ARTIFACT_PREVIEW_ELEMENT_IDS,
  ARTIFACT_PREVIEW_SOURCE_ATTRIBUTES
} from '../../src/site/artifact-preview-policy.ts';
import { validatePortfolioItemSource } from '../../scripts/portfolio/portfolio-item-source-validator.ts';
import { checkDeployedSite } from '../../scripts/site/deployed-site-check.ts';
import { resolveVercelHeaders } from '../../scripts/site/hosting-headers.ts';
import { createShippedArtifactPolicy } from '../../scripts/site/shipped-artifact-policy.ts';
import { verifyProductionBuild } from '../../scripts/validation/production-build-verification.ts';
import { projectRoot } from '../helpers/dom.mjs';

const host = '127.0.0.1';
const port = 4178;
const baseUrl = `http://${host}:${port}`;
const portfolioSource = JSON.parse(readFileSync(path.join(projectRoot, 'assets/data/portfolio-source.json'), 'utf8'));
const proofSource = JSON.parse(readFileSync(path.join(projectRoot, 'assets/data/portfolio-proof-points.json'), 'utf8'));
const validatedSource = validatePortfolioItemSource({ portfolioSource, proofSource });
const expectedPortfolioItemCount = validatedSource.portfolioItems.length;
const expectedAdminCaseArtifactCount = validatedSource.caseStudyPublication.artifactMetadataByCaseStudyId
  .get('case-administrative-communication-learning-program').length;
const shippedArtifacts = createShippedArtifactPolicy({
  rootDir: projectRoot,
  routableCaseStudyPages: validatedSource.caseStudyPublication.pageIdentities.map((identity) => identity.pagePath)
});
// Routable Case Study pages include hand-written ones; these checks cover the generated ones.
const generatedCaseStudyPages = validatedSource.caseStudyPublication.pages
  .map((page) => `/${page.outputPath}`)
  .filter((pagePath) => pagePath !== '/case-studies.html');
const routableCaseStudyPages = shippedArtifacts.shippingManifest.routablePages.map((pagePath) => `/${pagePath}`);
const previewSourcePattern = new RegExp(`\\b(?:${ARTIFACT_PREVIEW_SOURCE_ATTRIBUTES.join('|')})="([^"]+)"`, 'g');
const previewIframeTagPattern = new RegExp(`<iframe\\b[^>]*\\bid="${ARTIFACT_PREVIEW_ELEMENT_IDS.frame}"[^>]*>`);
let server;

const run = async (command, args) => {
  const child = Bun.spawn([command, ...args], {
    cwd: projectRoot,
    stdout: 'pipe',
    stderr: 'pipe'
  });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text()
  ]);
  return { code, stdout, stderr };
};

const waitForServer = async () => {
  const deadline = Date.now() + 15_000;
  let lastError;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/index.html`);
      if (response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw lastError || new Error('Preview server did not become ready.');
};

const request = async (path) => {
  const response = await fetch(`${baseUrl}${path}`);
  const body = await response.text();
  return { response, body };
};

beforeAll(async () => {
  const build = await run('bun', ['run', 'build']);
  expect(build.code, build.stderr || build.stdout).toBe(0);

  server = Bun.spawn(['bun', 'x', 'vite', 'preview', '--host', host, '--port', String(port), '--strictPort'], {
    cwd: projectRoot,
    stdout: 'ignore',
    stderr: 'ignore'
  });

  await waitForServer();
}, 180_000);

afterAll(() => {
  server?.kill();
});

describe('production site system checks', () => {
  test('streams the largest PDF preview with a small linearized first-page section', async () => {
    const response = await fetch(`${baseUrl}/assets/pdf/portfolio/bnsp4_materi_pelatihan.pdf`, {
      headers: { Range: 'bytes=0-1023' }
    });
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toMatch(/^bytes 0-1023\/\d+$/);
    const header = await response.text();
    expect(header).toMatch(/\/Linearized\s+1\b/);
    const firstPageEnd = Number(header.match(/\/E\s+(\d+)/)?.[1]);
    expect(firstPageEnd).toBeGreaterThan(0);
    expect(firstPageEnd).toBeLessThan(256 * 1024);
  });

  test('serves every top-level HTML page from the production preview', async () => {
    const pages = [
      '/index.html',
      '/portfolio.html',
      '/case-studies.html',
      ...routableCaseStudyPages,
      '/blog.html',
      '/contact.html'
    ];

    for (const page of pages) {
      const { response, body } = await request(page);
      expect(response.status, page).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/html');
      expect(body).toContain('<!DOCTYPE html>');
      expect(body).toContain('</html>');
    }
  });

  test('serves bundled styles on generated Case Study pages', async () => {
    const pages = generatedCaseStudyPages;

    for (const page of pages) {
      const { response, body } = await request(page);
      expect(response.status, page).toBe(200);
      expect(body, page).toContain('rel="stylesheet"');
      expect(body, page).toContain('/assets/');
      expect(body, page).not.toContain('href="src/styles/style.css"');
    }
  });

  test('serves core production assets referenced by pages', async () => {
    const probeRequestPaths = shippedArtifacts.productionProbeFacts()
      .filter((probe) => probe.existsInSource)
      .map((probe) => probe.requestPath);
    expect(probeRequestPaths.length).toBeGreaterThan(0);

    for (const asset of probeRequestPaths) {
      const { response, body } = await request(asset);
      expect(response.status, asset).toBe(200);
      expect(body.length, asset).toBeGreaterThan(0);
    }
  });

  test('passes Production Build Verification on the built dist output', async () => {
    const result = await verifyProductionBuild({
      rootDir: projectRoot,
      shippedArtifactPolicy: shippedArtifacts
    });
    expect(result.failures).toEqual([]);
    expect(result.metrics.deniedShippedFiles).toEqual([]);
  });

  test('delivers production blog data that matches the rendered blog page contract', async () => {
    const [{ response: pageResponse, body: pageBody }, { response: dataResponse, body: dataBody }] = await Promise.all([
      request('/blog.html'),
      request('/assets/blog.json')
    ]);

    expect(pageResponse.status).toBe(200);
    expect(dataResponse.status).toBe(200);
    expect(pageBody).toContain('id="blog-cards"');

    const blogData = JSON.parse(dataBody);
    const posts = Array.isArray(blogData) ? blogData : blogData.posts;
    expect(Array.isArray(posts)).toBe(true);
    expect(posts.length).toBeGreaterThan(0);

    for (const post of posts) {
      expect(post.title).toBeTruthy();
      expect(new URL(post.url).hostname.endsWith('medium.com')).toBe(true);
      expect(new URL(post.image).protocol).toBe('https:');
    }
  });

  test('keeps portfolio preview files reachable in the built site', async () => {
    const pages = [
      '/portfolio.html',
      ...generatedCaseStudyPages
    ];
    const bodies = [];

    for (const page of pages) {
      const { response, body } = await request(page);
      expect(response.status, page).toBe(200);
      bodies.push(body);
    }

    const previewPaths = bodies.flatMap((body) =>
      Array.from(body.matchAll(previewSourcePattern), (match) => `/${match[1]}`)
    );
    expect(previewPaths.length).toBeGreaterThan(0);

    for (const previewPath of previewPaths.slice(0, 20)) {
      const preview = await fetch(`${baseUrl}${previewPath}`);
      expect(preview.status, previewPath).toBe(200);
    }
  });

  test('keeps built Portfolio Item loading contract real and click-triggered', async () => {
    const { response, body } = await request('/portfolio.html');
    expect(response.status).toBe(200);

    const portfolioItemCount = [...body.matchAll(/<[^>]+\bclass="([^"]*\bcard\b[^"]*\bportfolio-item\b[^"]*)"[^>]*>/g)]
      .filter((match) => !match[1].includes('portfolio-item-placeholder')).length;
    const firstImage = body.match(/<img\b[^>]*>/)?.[0] || '';
    const previewIframe = body.match(previewIframeTagPattern)?.[0] || '';

    expect(portfolioItemCount).toBe(expectedPortfolioItemCount);
    expect(firstImage).toContain('loading="eager"');
    expect(firstImage).toContain('fetchpriority="high"');
    expect(firstImage).toContain('width="660"');
    expect(firstImage).toContain('height="400"');
    expect(body).toContain('loading="lazy"');
    expect(body).toContain('decoding="async"');
    expect(previewIframe).toContain('src=""');
    expect(body).not.toContain('data-portfolio-item-id=');
    expect(body).not.toContain('data-portfolio-item-url=');
  });

  test('keeps built Case Study Artifact loading contract real and click-triggered', async () => {
    const pages = generatedCaseStudyPages;

    for (const page of pages) {
      const { response, body } = await request(page);
      expect(response.status, page).toBe(200);

      const artifactSection = body.slice(body.indexOf('generated-case-artifacts'));
      const firstArtifactImage = artifactSection.match(/<img\b[^>]*>/)?.[0] || '';
      const previewIframe = body.match(previewIframeTagPattern)?.[0] || '';

      expect(body, page).toContain('case-artifact-card');
      expect(firstArtifactImage, page).toContain('loading="eager"');
      expect(firstArtifactImage, page).toContain('fetchpriority="high"');
      expect(firstArtifactImage, page).toContain('width="660"');
      expect(firstArtifactImage, page).toContain('height="400"');
      expect(body, page).toContain('loading="lazy"');
      expect(previewIframe, page).toContain('src=""');
      expect(body, page).not.toContain('data-portfolio-item-id=');
    }
  });

  test('keeps generated case-study artifact UI and AI metadata discoverable in production', async () => {
    const pages = generatedCaseStudyPages;

    for (const page of pages) {
      const { response, body } = await request(page);
      expect(response.status, page).toBe(200);
      expect(body, page).toContain('case-artifact-card');
      expect(body, page).toContain('Preview work sample');
      expect(body, page).toContain('rel="alternate"');
      const metadataHref = body.match(/<link href="([^"]+\.json)" rel="alternate" title="Portfolio AI Context" type="application\/json">/)?.[1];
      expect(metadataHref, page).toBeTruthy();
      expect(body, page).not.toContain('Open PDF artifact');
      expect(body, page).not.toContain('Open Artifact Preview');
    }

    const { body: firstPageBody } = await request(pages[0]);
    const metadataHref = firstPageBody.match(/<link href="([^"]+\.json)" rel="alternate" title="Portfolio AI Context" type="application\/json">/)?.[1];
    const metadataPath = `/${metadataHref.replace(/^\.\//, '')}`;
    const { response, body } = await request(metadataPath);
    expect(response.status).toBe(200);
    const aiContext = JSON.parse(body);
    expect(aiContext.portfolioItemCount).toBe(expectedPortfolioItemCount);
    expect(aiContext.caseStudyArtifactCount).toBeGreaterThan(0);
    expect(aiContext.portfolioItems.find((item) => item.id === 'case-administrative-communication-learning-program').caseStudyArtifacts)
      .toHaveLength(expectedAdminCaseArtifactCount);
  });

  // vite preview ignores vercel.json, so serve dist/ the way Vercel does: static
  // files, the not-found page for missing paths, and header rules in order.
  const serveLikeVercel = (vercelRules) => Bun.serve({
    hostname: host,
    port: 0,
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const file = Bun.file(path.join(projectRoot, 'dist', pathname === '/' ? 'index.html' : pathname));
      const found = !pathname.includes('..') && await file.exists();
      const headers = Object.fromEntries(resolveVercelHeaders(vercelRules, pathname));
      return found
        ? new Response(file, { headers })
        : new Response(Bun.file(path.join(projectRoot, 'dist/404.html')), {
          status: 404,
          headers: { ...headers, 'content-type': 'text/html;charset=utf-8' }
        });
    }
  });

  test('passes the deployed site check when the build is served with vercel.json', async () => {
    const { headers: vercelRules } = JSON.parse(readFileSync(path.join(projectRoot, 'vercel.json'), 'utf8'));
    const vercelLike = serveLikeVercel(vercelRules);
    try {
      const result = await checkDeployedSite({ baseUrl: vercelLike.url.href, rootDir: projectRoot });
      expect(result.failures).toEqual([]);
      expect(result.checkedPaths).toEqual(expect.arrayContaining([
        '/',
        '/portfolio.html',
        '/__deployed-site-check-missing__'
      ]));
      expect(result.checkedPaths.some((checked) => checked.startsWith('/assets/immutable/'))).toBe(true);
      expect(result.checkedPaths.some((checked) => checked.startsWith('/assets/portfolio-viewers/'))).toBe(true);

      const reordered = serveLikeVercel([
        ...vercelRules.filter((rule) => rule.source !== '/(.*)'),
        ...vercelRules.filter((rule) => rule.source === '/(.*)')
      ]);
      try {
        const misordered = await checkDeployedSite({ baseUrl: reordered.url.href, rootDir: projectRoot });
        expect(misordered.failures).toEqual(expect.arrayContaining([
          expect.stringMatching(/^\/assets\/portfolio-viewers\/.+: script-src must be 'none'$/)
        ]));
      } finally {
        reordered.stop(true);
      }
    } finally {
      vercelLike.stop(true);
    }
  });
});
