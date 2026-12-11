import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  validatePortfolioItemSource,
  type ValidatedPortfolioItemSource
} from '../portfolio/portfolio-item-source-validator.ts';
import { findStalePortfolioEvidenceOutputs } from '../portfolio-generation-command.ts';

export type PortfolioEvidenceValidationResult = {
  failures: string[];
  portfolioItemCount: number;
  portfolioSourceItemCount: number;
  validatedSource: ValidatedPortfolioItemSource;
};

const assetExists = async (filePath: string) => {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

const getPortfolioEvidenceItems = (data: unknown): Record<string, unknown>[] => {
  const record = asRecord(data);
  return Array.isArray(record.portfolioItems) ? record.portfolioItems.map(asRecord) : [];
};

const createRootGuard = (root: string) => (targetPath: string) => {
  const relativePath = path.relative(root, targetPath);
  return relativePath === ''
    || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
};

// Validates what only post-generation checks know: on-disk existence and root
// confinement of referenced assets, non-empty committed catalog, and freshness
// of every committed Portfolio Evidence Workflow output.
export const validatePortfolioEvidence = async ({
  root = process.cwd()
}: { root?: string } = {}): Promise<PortfolioEvidenceValidationResult> => {
  const portfolioSourceData: unknown = JSON.parse(await readFile(path.join(root, 'assets/data/portfolio-source.json'), 'utf8'));
  const proofSource: unknown = JSON.parse(await readFile(path.join(root, 'assets/data/portfolio-proof-points.json'), 'utf8'));
  const portfolioCatalog: unknown = JSON.parse(await readFile(path.join(root, 'assets/data/portfolio-items.json'), 'utf8'));

  const validatedSource = validatePortfolioItemSource({
    portfolioSource: portfolioSourceData,
    proofSource
  });

  const failures: string[] = [...validatedSource.failures];
  const isInsideRoot = createRootGuard(root);
  const decodeUrlPart = (file: string, attr: string, value: string): string | null => {
    try {
      return decodeURIComponent(value);
    } catch {
      failures.push(`${file}: ${attr} uses invalid percent-encoding: ${value}`);
      return null;
    }
  };

  const portfolioItems = getPortfolioEvidenceItems(portfolioCatalog);
  if (portfolioItems.length === 0) {
    failures.push('assets/data/portfolio-items.json: expected at least one portfolio item');
  }

  for (const [index, portfolioItem] of portfolioItems.entries()) {
    const label = `assets/data/portfolio-items.json: portfolio item ${index + 1}`;
    const image = asRecord(portfolioItem.image);
    for (const value of [image.src, portfolioItem.sourceArtifact].filter(Boolean).map(String)) {
      const decodedPath = decodeUrlPart('assets/data/portfolio-items.json', 'portfolio asset', value);
      if (decodedPath === null) continue;
      const targetPath = path.resolve(root, decodedPath);
      if (!isInsideRoot(targetPath)) {
        failures.push(`${label} references asset outside the project root: ${value}`);
        continue;
      }
      if (!(await assetExists(targetPath))) {
        failures.push(`${label} references missing asset: ${value}`);
      }
    }
  }

  // Generated outputs correspond to the source exactly when they match a fresh
  // generation, so one freshness check replaces field-by-field comparison.
  const freshnessFailures = validatedSource.failures.length
    ? []
    : await findStalePortfolioEvidenceOutputs({ rootDir: root, validatedSource })
      .then((stale) => stale.map((file) => `${file} is stale; run bun run generate:portfolio`))
      .catch((error: Error) => [`Portfolio Evidence Workflow could not regenerate outputs: ${error.message}`]);

  failures.push(...freshnessFailures);

  return {
    failures,
    portfolioItemCount: portfolioItems.length,
    portfolioSourceItemCount: validatedSource.portfolioItems.length,
    validatedSource
  };
};
