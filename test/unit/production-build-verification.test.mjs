import { afterEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { renderArtifactPreviewModal } from '../../src/site/artifact-preview-policy.ts';
import { createShippedArtifactPolicy } from '../../scripts/site/shipped-artifact-policy.ts';
import { verifyProductionBuild } from '../../scripts/validation/production-build-verification.ts';

let tempRoot = null;

afterEach(async () => {
  if (tempRoot) {
    await rm(tempRoot, { recursive: true, force: true });
    tempRoot = null;
  }
});

const writeDistFiles = async (distDir, files) => {
  for (const [relPath, contents] of Object.entries(files)) {
    const target = path.join(distDir, relPath);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
};

const createPassingFixture = async () => {
  tempRoot = await mkdtemp(path.join(os.tmpdir(), 'prod-build-verify-'));
  const distDir = path.join(tempRoot, 'dist');
  const policy = createShippedArtifactPolicy({
    rootDir: tempRoot,
    routableCaseStudyPages: ['case-sample.html']
  });
  const probes = Object.fromEntries(
    policy.productionProbeFacts().map((probe) => [probe.path, 'ok'])
  );

  await writeDistFiles(distDir, {
    ...probes,
    'portfolio.html': `<!doctype html><html><body>${renderArtifactPreviewModal()}</body></html>`,
    'case-sample.html': `<!doctype html><html><body>${renderArtifactPreviewModal()}</body></html>`,
    'assets/immutable/site-abc.js': 'console.log("site");',
    'assets/immutable/pdf-renderer-abc.js': 'export const render = () => {};',
    'assets/immutable/site-abc.css': 'body{color:#fff}',
    'assets/images/cover.webp': Buffer.alloc(512),
    'assets/pdf/portfolio/large.pdf': Buffer.concat([
      Buffer.from('%PDF-1.7\n<< /Linearized 1 /E 65536 >>\n'),
      Buffer.alloc(2048)
    ])
  });

  return { rootDir: tempRoot, distDir, policy };
};

describe('Production Build Verification', () => {
  test('passes a conforming production build and keeps optional PDF renderer out of ordinary JS budget', async () => {
    const { rootDir, distDir, policy } = await createPassingFixture();
    const result = await verifyProductionBuild({
      rootDir,
      distDir,
      shippedArtifactPolicy: policy,
      limits: { largePdfThresholdBytes: 1024 }
    });

    expect(result.failures).toEqual([]);
    expect(result.metrics.largePreviewPdfs).toMatchObject({ count: 1, largestFirstPageKB: 64 });
    expect(result.metrics.deniedShippedFiles).toEqual([]);
    expect(result.metrics.previewIframeInitialLoad.every((page) => page.sources.every((src) => src === ''))).toBe(true);
    expect(result.metrics.caseStudyHtml.map((page) => page.path)).toEqual(['case-sample.html']);
    expect(result.metrics.pdfRendererGzipKB).toBeGreaterThan(0);
  });

  test('reports budget overruns, unlinearized large PDFs, eager preview iframes, denied Office files, and missing probes', async () => {
    const { rootDir, distDir, policy } = await createPassingFixture();
    await rm(path.join(distDir, 'cv/Profile.pdf'));
    await writeDistFiles(distDir, {
      'portfolio.html': '<!doctype html><iframe id="pdf-iframe" src="assets/pdf/portfolio/eager.pdf"></iframe>',
      'assets/pdf/portfolio/unlinearized.pdf': Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(2048)]),
      'assets/spreadsheets/private.xlsx': 'editable office file',
      'assets/images/huge.webp': Buffer.alloc(4096)
    });

    const result = await verifyProductionBuild({
      rootDir,
      distDir,
      shippedArtifactPolicy: policy,
      limits: {
        totalDistBytes: 100,
        jsGzipBytes: 1,
        pdfRendererGzipBytes: 1,
        cssGzipBytes: 1,
        largestImageBytes: 1000,
        portfolioHtmlGzipBaselineBytes: 1,
        caseStudyHtmlGzipBytes: 1,
        largePdfThresholdBytes: 1024,
        pdfFirstPageBytes: 32 * 1024
      }
    });

    expect(result.failures).toEqual(expect.arrayContaining([
      expect.stringContaining('dist total'),
      expect.stringContaining('JS gzip'),
      expect.stringContaining('CSS gzip'),
      expect.stringContaining('portfolio.html gzip'),
      expect.stringContaining('case-sample.html gzip'),
      expect.stringContaining('largest image assets/images/huge.webp'),
      'assets/pdf/portfolio/large.pdf needs a linearized first-page section under 32 KB',
      'assets/pdf/portfolio/unlinearized.pdf needs a linearized first-page section under 32 KB',
      expect.stringContaining('On-demand PDF renderer gzip'),
      'Shipped Artifact Policy denies editable Office file in dist: assets/spreadsheets/private.xlsx',
      'Shipped Artifact Policy probe missing from dist: cv/Profile.pdf',
      'portfolio.html loads preview iframe before click: assets/pdf/portfolio/eager.pdf'
    ]));
    expect(result.metrics.deniedShippedFiles).toEqual(['assets/spreadsheets/private.xlsx']);
  });

  test('reports a missing portfolio.html in dist', async () => {
    const { rootDir, distDir, policy } = await createPassingFixture();
    await rm(path.join(distDir, 'portfolio.html'));

    const result = await verifyProductionBuild({ rootDir, distDir, shippedArtifactPolicy: policy });
    expect(result.failures).toContain('portfolio.html missing from dist');
  });
});
