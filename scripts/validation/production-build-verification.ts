import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ARTIFACT_PREVIEW_ELEMENT_IDS } from '../../src/site/artifact-preview-policy.ts';
import { createShippedArtifactPolicy, type CreatedShippedArtifactPolicy } from '../site/shipped-artifact-policy.ts';
import { toPosixPath } from '../site/site-inventory.ts';

export type ProductionBuildLimits = {
  totalDistBytes: number; jsGzipBytes: number; pdfRendererGzipBytes: number; cssGzipBytes: number;
  largestImageBytes: number; portfolioHtmlGzipBaselineBytes: number; portfolioHtmlGzipStretchBytes: number;
  caseStudyHtmlGzipBytes: number; largePdfThresholdBytes: number; pdfFirstPageBytes: number;
};

export const DEFAULT_PRODUCTION_BUILD_LIMITS: Readonly<ProductionBuildLimits> = Object.freeze({
  totalDistBytes: 125 * 1024 * 1024, jsGzipBytes: 24 * 1024, pdfRendererGzipBytes: 550 * 1024,
  cssGzipBytes: 28 * 1024, largestImageBytes: 1024 * 1024, portfolioHtmlGzipBaselineBytes: 19.5 * 1024,
  portfolioHtmlGzipStretchBytes: 16.5 * 1024, caseStudyHtmlGzipBytes: 5 * 1024,
  largePdfThresholdBytes: 1_000_000, pdfFirstPageBytes: 256 * 1024
});

export type VerifyProductionBuildOptions = {
  rootDir?: string; distDir?: string; limits?: Partial<ProductionBuildLimits>; shippedArtifactPolicy?: CreatedShippedArtifactPolicy;
};
export type ProductionBuildMetrics = {
  totalDistMB: number; jsGzipKB: number; pdfRendererGzipKB: number; cssGzipKB: number;
  largePreviewPdfs: { count: number; largestFirstPageKB: number; firstPageLimitKB: number };
  portfolioHtml: { gzipKB: number; baselineGuardKB: number; stretchTargetKB: number; stretchTargetMet: boolean };
  caseStudyHtml: { path: string; gzipKB: number; limitKB: number }[];
  previewIframeInitialLoad: { path: string; sources: string[] }[];
  largestImage: { path: string; KB: number } | null; deniedShippedFiles: string[];
};
export type ProductionBuildVerificationResult = { failures: string[]; metrics: ProductionBuildMetrics };

const toKB = (b: number) => Number((b / 1024).toFixed(2));
const TEXT_EXTS = new Set(['.html', '.js', '.mjs', '.css']);
const IMG_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
const PREVIEW_IFRAME_RE = new RegExp(`<iframe\\b[^>]*\\bid="${ARTIFACT_PREVIEW_ELEMENT_IDS.frame}"[^>]*\\bsrc="([^"]*)"`, 'g');
const PDF_RENDERER_RE = /^assets\/immutable\/(?:pdf-renderer-|pdf\.worker\.min-)/;

export const verifyProductionBuild = async ({
  rootDir = process.cwd(), distDir = path.join(rootDir, 'dist'),
  limits: customLimits = {}, shippedArtifactPolicy = createShippedArtifactPolicy({ rootDir })
}: VerifyProductionBuildOptions = {}): Promise<ProductionBuildVerificationResult> => {
  const limits: ProductionBuildLimits = { ...DEFAULT_PRODUCTION_BUILD_LIMITS, ...customLimits };
  const failures: string[] = [];
  const files = (await Array.fromAsync(new Bun.Glob('**/*').scan({ cwd: distDir, absolute: true, onlyFiles: true }))).sort();
  const contents = new Map<string, Buffer>();

  const records = await Promise.all(files.map(async (file) => {
    const size = (await stat(file)).size, ext = path.extname(file).toLowerCase(), rel = toPosixPath(path.relative(distDir, file));
    if (TEXT_EXTS.has(ext)) contents.set(rel, await readFile(file));
    let pdfFirstPageEnd = 0;
    if (ext === '.pdf' && rel.startsWith('assets/pdf/portfolio/') && size >= limits.largePdfThresholdBytes) {
      const hdr = await Bun.file(file).slice(0, 1024).text();
      if (/\/Linearized\s+1\b/.test(hdr)) pdfFirstPageEnd = Number(hdr.match(/\/E\s+(\d+)/)?.[1]) || 0;
    }
    return { file, rel, size, ext, pdfFirstPageEnd };
  }));

  const gzip = (buf?: Buffer) => buf ? Bun.gzipSync(buf as Uint8Array<ArrayBuffer>).length : 0;
  const gzipJoined = (list: typeof records) => Bun.gzipSync(Buffer.concat(list.flatMap((r) => { const c = contents.get(r.rel); return c ? [c] : []; })) as Uint8Array<ArrayBuffer>).length;

  const caseStudyPages = new Set(shippedArtifactPolicy.shippingManifest.routablePages);
  const shippedPaths = new Set(records.map((r) => r.rel));
  const totalDistBytes = records.reduce((s, r) => s + r.size, 0);
  const pdfRenderer = records.filter((r) => PDF_RENDERER_RE.test(r.rel));
  const pdfRendererSet = new Set(pdfRenderer.map((r) => r.rel));
  const jsGzipBytes = gzipJoined(records.filter((r) => (r.ext === '.js' || r.ext === '.mjs') && !pdfRendererSet.has(r.rel)));
  const pdfRendererGzipBytes = pdfRenderer.reduce((s, r) => s + gzip(contents.get(r.rel)), 0);
  const cssGzipBytes = gzipJoined(records.filter((r) => r.ext === '.css'));
  const largestImage = records.filter((r) => IMG_EXTS.has(r.ext)).reduce<typeof records[number] | null>((best, r) => !best || r.size > best.size ? r : best, null);
  const largePreviewPdfs = records.filter((r) => r.rel.startsWith('assets/pdf/portfolio/') && r.ext === '.pdf' && r.size >= limits.largePdfThresholdBytes);
  const deniedShippedFiles = records.map((r) => r.rel).filter(shippedArtifactPolicy.isDeniedPath);
  const portfolioHtmlGzipBytes = shippedPaths.has('portfolio.html') ? gzip(contents.get('portfolio.html')) : 0;
  const caseStudyHtml = records.filter((r) => r.ext === '.html' && caseStudyPages.has(r.rel)).map((r) => ({ path: r.rel, gzipBytes: gzip(contents.get(r.rel)) }));
  const previewIframeInitialLoad = records.filter((r) => r.ext === '.html').map((r) => ({
    path: r.rel, sources: [...Buffer.from(contents.get(r.rel) || '').toString('utf8').matchAll(PREVIEW_IFRAME_RE)].map((m) => m[1])
  })).filter((p) => p.sources.length);

  if (totalDistBytes > limits.totalDistBytes) failures.push(`dist total ${(totalDistBytes / 1024 / 1024).toFixed(2)} MB exceeds ${(limits.totalDistBytes / 1024 / 1024).toFixed(2)} MB`);
  if (jsGzipBytes > limits.jsGzipBytes) failures.push(`JS gzip ${(jsGzipBytes / 1024).toFixed(2)} KB exceeds ${(limits.jsGzipBytes / 1024).toFixed(2)} KB`);
  if (cssGzipBytes > limits.cssGzipBytes) failures.push(`CSS gzip ${(cssGzipBytes / 1024).toFixed(2)} KB exceeds ${(limits.cssGzipBytes / 1024).toFixed(2)} KB`);
  if (!portfolioHtmlGzipBytes) failures.push('portfolio.html missing from dist');
  else if (portfolioHtmlGzipBytes > limits.portfolioHtmlGzipBaselineBytes) failures.push(`portfolio.html gzip ${toKB(portfolioHtmlGzipBytes)} KB exceeds baseline guard ${toKB(limits.portfolioHtmlGzipBaselineBytes)} KB`);
  for (const p of caseStudyHtml) if (p.gzipBytes > limits.caseStudyHtmlGzipBytes) failures.push(`${p.path} gzip ${toKB(p.gzipBytes)} KB exceeds ${toKB(limits.caseStudyHtmlGzipBytes)} KB`);
  if (largestImage && largestImage.size > limits.largestImageBytes) failures.push(`largest image ${largestImage.rel} ${(largestImage.size / 1024).toFixed(1)} KB exceeds ${(limits.largestImageBytes / 1024).toFixed(1)} KB`);
  for (const pdf of largePreviewPdfs) if (!pdf.pdfFirstPageEnd || pdf.pdfFirstPageEnd > limits.pdfFirstPageBytes) failures.push(`${pdf.rel} needs a linearized first-page section under ${toKB(limits.pdfFirstPageBytes)} KB`);
  if (pdfRendererGzipBytes > limits.pdfRendererGzipBytes) failures.push(`On-demand PDF renderer gzip ${toKB(pdfRendererGzipBytes)} KB exceeds ${toKB(limits.pdfRendererGzipBytes)} KB`);
  for (const d of deniedShippedFiles) failures.push(`Shipped Artifact Policy denies editable Office file in dist: ${d}`);
  for (const p of shippedArtifactPolicy.productionProbeFacts()) if (!shippedPaths.has(p.path)) failures.push(`Shipped Artifact Policy probe missing from dist: ${p.path}`);
  for (const p of previewIframeInitialLoad) for (const src of p.sources) if (src) failures.push(`${p.path} loads preview iframe before click: ${src}`);

  return {
    failures,
    metrics: {
      totalDistMB: Number((totalDistBytes / 1024 / 1024).toFixed(2)), jsGzipKB: toKB(jsGzipBytes),
      pdfRendererGzipKB: toKB(pdfRendererGzipBytes), cssGzipKB: toKB(cssGzipBytes),
      largePreviewPdfs: { count: largePreviewPdfs.length, largestFirstPageKB: toKB(Math.max(0, ...largePreviewPdfs.map((p) => p.pdfFirstPageEnd))), firstPageLimitKB: toKB(limits.pdfFirstPageBytes) },
      portfolioHtml: { gzipKB: toKB(portfolioHtmlGzipBytes), baselineGuardKB: toKB(limits.portfolioHtmlGzipBaselineBytes), stretchTargetKB: toKB(limits.portfolioHtmlGzipStretchBytes), stretchTargetMet: portfolioHtmlGzipBytes <= limits.portfolioHtmlGzipStretchBytes },
      caseStudyHtml: caseStudyHtml.map((p) => ({ path: p.path, gzipKB: toKB(p.gzipBytes), limitKB: toKB(limits.caseStudyHtmlGzipBytes) })),
      previewIframeInitialLoad,
      largestImage: largestImage ? { path: largestImage.rel, KB: Number((largestImage.size / 1024).toFixed(1)) } : null,
      deniedShippedFiles
    }
  };
};
