import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { ARTIFACT_PREVIEW_ELEMENT_IDS } from '../../src/site/artifact-preview-policy.ts';
import {
  createShippedArtifactPolicy,
  type CreatedShippedArtifactPolicy
} from '../site/shipped-artifact-policy.ts';

// Production Build Verification: inspects the built dist/ tree once and checks
// compressed asset budgets, PDF first-page linearization, empty initial preview
// iframes, denied editable Office files, and Shipped Artifact Policy probes.

export type ProductionBuildLimits = {
  totalDistBytes: number;
  jsGzipBytes: number;
  pdfRendererGzipBytes: number;
  cssGzipBytes: number;
  largestImageBytes: number;
  portfolioHtmlGzipBaselineBytes: number;
  portfolioHtmlGzipStretchBytes: number;
  caseStudyHtmlGzipBytes: number;
  largePdfThresholdBytes: number;
  pdfFirstPageBytes: number;
};

export const DEFAULT_PRODUCTION_BUILD_LIMITS: Readonly<ProductionBuildLimits> = Object.freeze({
  // Includes ~5 MB of responsive image renditions; each visitor downloads only one size per image.
  totalDistBytes: 125 * 1024 * 1024,
  jsGzipBytes: 24 * 1024,
  pdfRendererGzipBytes: 550 * 1024,
  cssGzipBytes: 28 * 1024,
  largestImageBytes: 1024 * 1024,
  // 16.5 KB before responsive images. srcset for thumbnails adds ~1.7 KB gzip and
  // saves far more in image bytes, so the guard allows that and little else.
  portfolioHtmlGzipBaselineBytes: 19.5 * 1024,
  portfolioHtmlGzipStretchBytes: 16.5 * 1024,
  caseStudyHtmlGzipBytes: 5 * 1024,
  largePdfThresholdBytes: 1_000_000,
  pdfFirstPageBytes: 256 * 1024,
});

export type VerifyProductionBuildOptions = {
  rootDir?: string;
  distDir?: string;
  limits?: Partial<ProductionBuildLimits>;
  shippedArtifactPolicy?: CreatedShippedArtifactPolicy;
};

export type ProductionBuildMetrics = {
  totalDistMB: number;
  jsGzipKB: number;
  pdfRendererGzipKB: number;
  cssGzipKB: number;
  largePreviewPdfs: {
    count: number;
    largestFirstPageKB: number;
    firstPageLimitKB: number;
  };
  portfolioHtml: {
    gzipKB: number;
    baselineGuardKB: number;
    stretchTargetKB: number;
    stretchTargetMet: boolean;
  };
  caseStudyHtml: { path: string; gzipKB: number; limitKB: number }[];
  previewIframeInitialLoad: { path: string; sources: string[] }[];
  largestImage: { path: string; KB: number } | null;
  deniedShippedFiles: string[];
};

export type ProductionBuildVerificationResult = {
  failures: string[];
  metrics: ProductionBuildMetrics;
};

const toPosixPath = (value: string) => value.split(path.sep).join('/');
const sum = (items: readonly { size: number }[]) => items.reduce((total, item) => total + item.size, 0);
const toKB = (bytes: number) => Number((bytes / 1024).toFixed(2));
const previewIframePattern = new RegExp(
  `<iframe\\b[^>]*\\bid="${ARTIFACT_PREVIEW_ELEMENT_IDS.frame}"[^>]*\\bsrc="([^"]*)"`,
  'g'
);

export const verifyProductionBuild = async ({
  rootDir = process.cwd(),
  distDir = path.join(rootDir, 'dist'),
  limits: customLimits = {},
  shippedArtifactPolicy = createShippedArtifactPolicy({ rootDir })
}: VerifyProductionBuildOptions = {}): Promise<ProductionBuildVerificationResult> => {
  const limits: ProductionBuildLimits = { ...DEFAULT_PRODUCTION_BUILD_LIMITS, ...customLimits };
  const failures: string[] = [];

  const files = await Array.fromAsync(
    new Bun.Glob('**/*').scan({ cwd: distDir, absolute: true, onlyFiles: true })
  );
  const contents = new Map<string, Buffer>();
  const records = await Promise.all(files.sort().map(async (file) => {
    const size = (await stat(file)).size;
    const ext = path.extname(file).toLowerCase();
    const rel = toPosixPath(path.relative(distDir, file));
    if (['.html', '.js', '.mjs', '.css'].includes(ext)) {
      contents.set(rel, await readFile(file));
    }
    // Inspect the header without loading large documents into memory.
    const pdfHeader = ext === '.pdf' && rel.startsWith('assets/pdf/portfolio/')
      ? await Bun.file(file).slice(0, 1024).text()
      : '';
    const pdfFirstPageEnd = /\/Linearized\s+1\b/.test(pdfHeader)
      ? Number(pdfHeader.match(/\/E\s+(\d+)/)?.[1]) || 0
      : 0;
    return {
      file,
      rel,
      size,
      ext,
      ...(ext === '.pdf' ? { pdfFirstPageEnd } : {})
    };
  }));

  const gzipBytesForExtensions = (extensions: readonly string[], excludedPaths: ReadonlySet<string> = new Set()) =>
    gzipSync(Buffer.concat(
      records
        .filter((record) => extensions.includes(record.ext) && !excludedPaths.has(record.rel))
        .flatMap((record) => {
          const content = contents.get(record.rel);
          return content ? [content] : [];
        })
    )).length;
  const gzipBytesForPath = (rel: string) => {
    const content = contents.get(rel);
    return content ? gzipSync(content).length : 0;
  };
  const previewIframeSources = records
    .filter((record) => record.ext === '.html')
    .map((record) => {
      const content = contents.get(record.rel);
      return {
        path: record.rel,
        sources: content ? [...content.toString('utf8').matchAll(previewIframePattern)].map((match) => match[1]) : []
      };
    })
    .filter((page) => page.sources.length);

  const caseStudyPagePaths = new Set(shippedArtifactPolicy.shippingManifest.routablePages);
  const totalDistBytes = sum(records);
  // The PDF renderer and worker load only after opening a mobile PDF preview.
  // Keep the site's ordinary JavaScript budget separate from that optional download.
  const pdfRendererRecords = records.filter((item) => /^assets\/immutable\/(?:pdf-renderer-|pdf\.worker\.min-)/.test(item.rel));
  const pdfRendererPaths = new Set(pdfRendererRecords.map((item) => item.rel));
  const jsGzipBytes = gzipBytesForExtensions(['.js', '.mjs'], pdfRendererPaths);
  const pdfRendererGzipBytes = sum(pdfRendererRecords.map((item) => ({ size: gzipBytesForPath(item.rel) })));
  const cssGzipBytes = gzipBytesForExtensions(['.css']);
  const imageRecords = records.filter((item) => ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(item.ext));
  const largestImage = [...imageRecords].sort((a, b) => b.size - a.size)[0];
  const shippedRecordPaths = new Set(records.map((item) => item.rel));
  const htmlRecords = records.filter((item) => item.ext === '.html');
  const largePreviewPdfs = records.filter((item) =>
    item.rel.startsWith('assets/pdf/portfolio/') && item.ext === '.pdf' && item.size >= limits.largePdfThresholdBytes);
  const deniedShippedFiles = records
    .map((item) => item.rel)
    .filter(shippedArtifactPolicy.isDeniedPath);
  const portfolioHtmlGzipBytes = shippedRecordPaths.has('portfolio.html')
    ? gzipBytesForPath('portfolio.html')
    : 0;
  const caseStudyHtmlGzip = htmlRecords
    // Case Study Page Identities, not filenames, decide which pages get the Case Study budget.
    .filter((item) => caseStudyPagePaths.has(item.rel))
    .map((item) => ({
      path: item.rel,
      gzipBytes: gzipBytesForPath(item.rel),
    }));

  if (totalDistBytes > limits.totalDistBytes) {
    failures.push(`dist total ${(totalDistBytes / 1024 / 1024).toFixed(2)} MB exceeds ${(limits.totalDistBytes / 1024 / 1024).toFixed(2)} MB`);
  }
  if (jsGzipBytes > limits.jsGzipBytes) {
    failures.push(`JS gzip ${(jsGzipBytes / 1024).toFixed(2)} KB exceeds ${(limits.jsGzipBytes / 1024).toFixed(2)} KB`);
  }
  if (cssGzipBytes > limits.cssGzipBytes) {
    failures.push(`CSS gzip ${(cssGzipBytes / 1024).toFixed(2)} KB exceeds ${(limits.cssGzipBytes / 1024).toFixed(2)} KB`);
  }
  if (!portfolioHtmlGzipBytes) {
    failures.push('portfolio.html missing from dist');
  } else if (portfolioHtmlGzipBytes > limits.portfolioHtmlGzipBaselineBytes) {
    failures.push(`portfolio.html gzip ${toKB(portfolioHtmlGzipBytes)} KB exceeds baseline guard ${toKB(limits.portfolioHtmlGzipBaselineBytes)} KB`);
  }
  for (const page of caseStudyHtmlGzip) {
    if (page.gzipBytes > limits.caseStudyHtmlGzipBytes) {
      failures.push(`${page.path} gzip ${toKB(page.gzipBytes)} KB exceeds ${toKB(limits.caseStudyHtmlGzipBytes)} KB`);
    }
  }
  if (largestImage && largestImage.size > limits.largestImageBytes) {
    failures.push(`largest image ${largestImage.rel} ${(largestImage.size / 1024).toFixed(1)} KB exceeds ${(limits.largestImageBytes / 1024).toFixed(1)} KB`);
  }
  for (const pdf of largePreviewPdfs) {
    if (!pdf.pdfFirstPageEnd || pdf.pdfFirstPageEnd > limits.pdfFirstPageBytes) {
      failures.push(`${pdf.rel} needs a linearized first-page section under ${toKB(limits.pdfFirstPageBytes)} KB`);
    }
  }
  if (pdfRendererGzipBytes > limits.pdfRendererGzipBytes) {
    failures.push(`On-demand PDF renderer gzip ${toKB(pdfRendererGzipBytes)} KB exceeds ${toKB(limits.pdfRendererGzipBytes)} KB`);
  }
  for (const deniedPath of deniedShippedFiles) {
    failures.push(`Shipped Artifact Policy denies editable Office file in dist: ${deniedPath}`);
  }
  for (const probe of shippedArtifactPolicy.productionProbeFacts()) {
    if (!shippedRecordPaths.has(probe.path)) {
      failures.push(`Shipped Artifact Policy probe missing from dist: ${probe.path}`);
    }
  }
  for (const page of previewIframeSources) {
    for (const src of page.sources) {
      if (src) {
        failures.push(`${page.path} loads preview iframe before click: ${src}`);
      }
    }
  }

  return {
    failures,
    metrics: {
      totalDistMB: Number((totalDistBytes / 1024 / 1024).toFixed(2)),
      jsGzipKB: toKB(jsGzipBytes),
      pdfRendererGzipKB: toKB(pdfRendererGzipBytes),
      cssGzipKB: toKB(cssGzipBytes),
      largePreviewPdfs: {
        count: largePreviewPdfs.length,
        largestFirstPageKB: toKB(Math.max(0, ...largePreviewPdfs.map((pdf) => pdf.pdfFirstPageEnd || 0))),
        firstPageLimitKB: toKB(limits.pdfFirstPageBytes),
      },
      portfolioHtml: {
        gzipKB: toKB(portfolioHtmlGzipBytes),
        baselineGuardKB: toKB(limits.portfolioHtmlGzipBaselineBytes),
        stretchTargetKB: toKB(limits.portfolioHtmlGzipStretchBytes),
        stretchTargetMet: portfolioHtmlGzipBytes <= limits.portfolioHtmlGzipStretchBytes,
      },
      caseStudyHtml: caseStudyHtmlGzip.map((page) => ({
        path: page.path,
        gzipKB: toKB(page.gzipBytes),
        limitKB: toKB(limits.caseStudyHtmlGzipBytes),
      })),
      previewIframeInitialLoad: previewIframeSources.map((page) => ({
        path: page.path,
        sources: page.sources,
      })),
      largestImage: largestImage ? {
        path: largestImage.rel,
        KB: Number((largestImage.size / 1024).toFixed(1)),
      } : null,
      deniedShippedFiles,
    }
  };
};
