import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { asRecord } from '../portfolio/case-study-publication.ts';
import { validatePortfolioItemSource, type ValidatedPortfolioItemSource } from '../portfolio/portfolio-item-source-validator.ts';
import { findStalePortfolioEvidenceOutputs } from '../portfolio-generation-command.ts';
import { isInsideRoot } from '../site/site-inventory.ts';

export type PortfolioEvidenceValidationResult = {
  failures: string[]; portfolioItemCount: number; portfolioSourceItemCount: number; validatedSource: ValidatedPortfolioItemSource;
};

export const validatePortfolioEvidence = async ({ root = process.cwd() }: { root?: string } = {}): Promise<PortfolioEvidenceValidationResult> => {
  const [portfolioSource, proofSource, portfolioCatalog] = await Promise.all([
    readFile(path.join(root, 'assets/data/portfolio-source.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'assets/data/portfolio-proof-points.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'assets/data/portfolio-items.json'), 'utf8').then(JSON.parse)
  ]);
  const validatedSource = validatePortfolioItemSource({ portfolioSource, proofSource });
  const failures: string[] = [...validatedSource.failures];
  const statCache = new Map<string, Promise<boolean>>();
  const exists = (p: string) => statCache.get(p) ?? (statCache.set(p, stat(p).then(() => true, () => false)), statCache.get(p)!);

  const catalogRec = asRecord(portfolioCatalog);
  const items = Array.isArray(catalogRec.portfolioItems) ? catalogRec.portfolioItems.map(asRecord) : [];
  if (!items.length) failures.push('assets/data/portfolio-items.json: expected at least one portfolio item');

  const assetChecks: Promise<void>[] = [];
  items.forEach((item, index) => {
    const label = `assets/data/portfolio-items.json: portfolio item ${index + 1}`;
    for (const val of [asRecord(item.image).src, item.sourceArtifact].filter(Boolean).map(String)) {
      let decoded: string;
      try { decoded = decodeURIComponent(val); }
      catch { failures.push(`assets/data/portfolio-items.json: portfolio asset uses invalid percent-encoding: ${val}`); continue; }
      const target = path.resolve(root, decoded);
      if (!isInsideRoot(root, target)) { failures.push(`${label} references asset outside the project root: ${val}`); continue; }
      assetChecks.push(exists(target).then((ok) => { if (!ok) failures.push(`${label} references missing asset: ${val}`); }));
    }
  });

  const [, freshness] = await Promise.all([
    Promise.all(assetChecks),
    validatedSource.failures.length
      ? Promise.resolve<string[]>([])
      : findStalePortfolioEvidenceOutputs({ rootDir: root, validatedSource })
        .then((stale) => stale.map((f) => `${f} is stale; run bun run generate:portfolio`))
        .catch((e: Error) => [`Portfolio Evidence Workflow could not regenerate outputs: ${e.message}`])
  ]);
  failures.push(...freshness);

  return { failures, portfolioItemCount: items.length, portfolioSourceItemCount: validatedSource.portfolioItems.length, validatedSource };
};
