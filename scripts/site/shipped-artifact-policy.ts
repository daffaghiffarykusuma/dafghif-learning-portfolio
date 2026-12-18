import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { createCaseStudyPublication } from '../portfolio/case-study-publication.ts';
import type { PortfolioItemSourceInput } from '../portfolio/portfolio-item-source-validator.ts';
import { toPosixPath } from './site-inventory.ts';

type ShippedArtifactPolicy = Readonly<{
  shippedDirectoryTrees: readonly string[]; shippedFiles: readonly string[];
  rootFiles: Readonly<{ extensions: readonly string[] }>; platformFiles: readonly string[];
  excludedFiles: readonly string[]; productionProbes: readonly string[];
  denyRules: Readonly<{ editableOfficeExtensions: readonly string[] }>;
}>;
export type ShippingManifest = Readonly<{
  directoryTrees: readonly string[]; files: readonly string[];
  routablePages: readonly string[]; platformFiles: readonly string[];
}>;
export type CreatedShippedArtifactPolicy = {
  shippingManifest: ShippingManifest;
  productionProbeFacts: () => { path: string; requestPath: string; existsInSource: boolean }[];
  copyStaticArtifacts: (options: { outDir: string }) => void;
  isDeniedPath: (relativePath: string) => boolean;
  isExcludedPath: (relativePath: string) => boolean;
  isPublicPath: (relativePath: string) => boolean;
};

const defaultPolicy: ShippedArtifactPolicy = Object.freeze({
  shippedDirectoryTrees: Object.freeze(['assets/data', 'assets/pdf', 'assets/portfolio-viewers']),
  shippedFiles: Object.freeze(['assets/blog.json', 'assets/images/portfolio/course_2.webp', 'cv/Profile.pdf']),
  rootFiles: Object.freeze({ extensions: Object.freeze(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.pdf']) }),
  platformFiles: Object.freeze(['_headers']),
  excludedFiles: Object.freeze([
    'assets/pdf/portfolio/7_habits.pdf',
    'assets/pdf/portfolio/[SUT] Jualan Mulainya Darimana.pdf',
    'assets/pdf/portfolio/adaptability.pdf',
    'assets/pdf/portfolio/[KJ] Pitch Deck Creation.pdf',
    'assets/pdf/portfolio/[KJ] Customer Relationship.pdf',
    'assets/pdf/portfolio/[CA] Presentation Skill.pdf',
    'assets/pdf/portfolio/[ToT] Salesmanship.pdf',
    'assets/pdf/portfolio/[ToT] Evaluasi Segmen Pasar & Strategi Penjualan.pdf',
    'assets/pdf/portfolio/PPT Webinar Facing Loneliness.pdf',
    'assets/pdf/publication/treat-kindness-like-capital',
    'assets/pdf/personal_data'
  ]),
  productionProbes: Object.freeze([
    'assets/blog.json', 'assets/data/portfolio-ai-context.json', 'assets/data/portfolio-items.json',
    'assets/pdf/portfolio/adaptive_communication_1.pdf', 'assets/pdf/portfolio/employee_assessment_individual_report_redacted.pdf',
    'case-studies.html', 'cv/Profile.pdf', '_headers'
  ]),
  denyRules: Object.freeze({ editableOfficeExtensions: Object.freeze(['.docx', '.pptx', '.xlsx']) })
});

// Canonicalizes relative paths and rejects escapes, absolute paths, and control/query smuggling.
const canonicalRel = (relativePath: string): string | null => {
  if (!relativePath || /[\u0000-\u001f\u007f?#]/.test(relativePath)) return null;
  const posix = toPosixPath(relativePath).replace(/\\/g, '/');
  if (posix.startsWith('/') || /^[a-z]:/i.test(posix)) return null;
  const normalized = path.posix.normalize(posix).replace(/\/+$/, '');
  return !normalized || normalized === '.' || normalized === '..' || normalized.startsWith('../') ? null : normalized;
};

const readSource = (rootDir: string): PortfolioItemSourceInput => {
  try {
    const raw: unknown = JSON.parse(readFileSync(path.resolve(rootDir, 'assets/data/portfolio-source.json'), 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as PortfolioItemSourceInput : {};
  } catch { return {}; }
};

export function createShippedArtifactPolicy({
  rootDir = process.cwd(), policy = defaultPolicy, portfolioSource, routableCaseStudyPages
}: {
  rootDir?: string; policy?: ShippedArtifactPolicy;
  portfolioSource?: PortfolioItemSourceInput; routableCaseStudyPages?: readonly string[];
} = {}): CreatedShippedArtifactPolicy {
  const routablePages = Object.freeze(
    routableCaseStudyPages ? [...routableCaseStudyPages]
      : createCaseStudyPublication(portfolioSource ?? readSource(rootDir)).pageIdentities.map((id) => id.pagePath)
  );
  const shippingManifest: ShippingManifest = Object.freeze({
    directoryTrees: policy.shippedDirectoryTrees, files: policy.shippedFiles,
    routablePages, platformFiles: policy.platformFiles
  });
  const deniedExts = new Set(policy.denyRules.editableOfficeExtensions);
  const rootExts = new Set(policy.rootFiles.extensions);
  const directPublic = new Set([...policy.shippedFiles, ...routablePages, ...policy.platformFiles]);
  const probePaths = [...new Set([...policy.productionProbes, ...routablePages])];

  const isDeniedPath = (p: string) => {
    const clean = canonicalRel(p);
    return deniedExts.has(path.posix.extname((clean ?? p.replace(/[?#].*$/, '')).replace(/\/+$/, '')).toLowerCase());
  };
  const isExcludedPath = (p: string) => {
    const clean = canonicalRel(p);
    return clean !== null && policy.excludedFiles.some((ex) => clean === ex || clean.startsWith(`${ex}/`));
  };
  const isPublicPath = (p: string) => {
    const clean = canonicalRel(p);
    if (!clean || isDeniedPath(clean) || isExcludedPath(clean)) return false;
    return directPublic.has(clean) || policy.shippedDirectoryTrees.some((dir) => clean === dir || clean.startsWith(`${dir}/`));
  };
  const productionProbeFacts = () => probePaths.map((rel) => ({
    path: rel, requestPath: `/${toPosixPath(rel)}`, existsInSource: existsSync(path.resolve(rootDir, rel))
  }));
  const copyStaticArtifacts = ({ outDir }: { outDir: string }) => {
    mkdirSync(outDir, { recursive: true });
    for (const dir of shippingManifest.directoryTrees) {
      const src = path.resolve(rootDir, dir);
      if (existsSync(src)) {
        cpSync(src, path.resolve(outDir, dir), {
          recursive: true, force: true,
          filter: (srcPath) => { const rel = path.relative(rootDir, srcPath); return !isDeniedPath(rel) && !isExcludedPath(rel); }
        });
      }
    }
    for (const file of [...shippingManifest.files, ...shippingManifest.platformFiles]) {
      const src = path.resolve(rootDir, file);
      if (existsSync(src)) {
        const dst = path.resolve(outDir, file);
        mkdirSync(path.dirname(dst), { recursive: true });
        copyFileSync(src, dst);
      }
    }
    for (const file of readdirSync(rootDir)) {
      const src = path.resolve(rootDir, file);
      if (statSync(src).isFile() && rootExts.has(path.extname(file).toLowerCase())) copyFileSync(src, path.resolve(outDir, file));
    }
  };
  return { shippingManifest, productionProbeFacts, copyStaticArtifacts, isDeniedPath, isExcludedPath, isPublicPath };
}
