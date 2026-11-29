import { createEngagementInquiryHref } from '../../src/site/engagement-inquiry-journey.ts';

export const PORTFOLIO_ITEM_SCHEMA_VERSION = 1;

export type ProofPoint = {
  claim: string;
  sourceBasis: string;
  confidence: string;
};

export type PortfolioItemProof = {
  visibleProofLine: string;
  workQuality: ProofPoint[];
  impact: ProofPoint[];
};

// An authentic photograph from the work may fill its card frame; Product Thumbnails
// are always shown whole so their title text is never cropped.
export const EVIDENCE_PHOTOGRAPH = 'evidence-photograph';
export type PortfolioImage = { src: string; alt: string; kind?: typeof EVIDENCE_PHOTOGRAPH };

/** Normalizes an image record, keeping `kind` only when it marks an Evidence Photograph. */
export const normalizePortfolioImage = (value: unknown, fallbackAlt = ''): PortfolioImage => {
  const image = asRecord(value);
  return {
    src: normalizeText(image.src),
    alt: normalizeText(image.alt) || fallbackAlt,
    ...(image.kind === EVIDENCE_PHOTOGRAPH ? { kind: EVIDENCE_PHOTOGRAPH } : {})
  };
};

/** Returns a failure message when an image declares an unknown kind. */
export const imageKindFailure = (value: unknown, label: string) => {
  const kind = asRecord(value).kind;
  return kind === undefined || kind === EVIDENCE_PHOTOGRAPH
    ? ''
    : `${label} image.kind must be "${EVIDENCE_PHOTOGRAPH}" when present`;
};

export type PortfolioItem = {
  id: string;
  title: string;
  practiceArea: string;
  tags: string[];
  description: string;
  audience?: string;
  image: PortfolioImage;
  sourceArtifact: string;
  sourceType: string;
  portfolioItemUrl: string;
  /** Derived from the title through the Engagement Inquiry Journey. */
  discussUrl: string;
  proof: PortfolioItemProof;
};

type PortfolioCatalogData = {
  schemaVersion: typeof PORTFOLIO_ITEM_SCHEMA_VERSION;
  generatedFrom: string;
  generatedAt: string;
  portfolioItemCount: number;
  portfolioItems: PortfolioItem[];
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

// Only text and numbers are text; anything else (null, objects) normalizes to ''
// so validation reports the field as missing instead of as "null" or crashing.
export const normalizeText = (value: unknown = '') =>
  (typeof value === 'string' || typeof value === 'number' ? String(value) : '').replace(/\s+/g, ' ').trim();

const normalizeProofPoint = (value: unknown): ProofPoint => {
  const entry = asRecord(value);
  return {
    claim: normalizeText(entry.claim),
    sourceBasis: normalizeText(entry.sourceBasis),
    confidence: normalizeText(entry.confidence)
  };
};

export const normalizePortfolioItemProof = (value: unknown): PortfolioItemProof => {
  const proof = asRecord(value);
  return {
    visibleProofLine: normalizeText(proof.visibleProofLine),
    workQuality: Array.isArray(proof.workQuality)
      ? proof.workQuality.map(normalizeProofPoint).filter((entry) => entry.claim)
      : [],
    impact: Array.isArray(proof.impact)
      ? proof.impact.map(normalizeProofPoint).filter((entry) => entry.claim)
      : []
  };
};

export const slugify = (value: unknown) =>
  normalizeText(value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const normalizePortfolioItem = (sourceItem: unknown): PortfolioItem => {
  const source = asRecord(sourceItem);
  const title = normalizeText(source.title);
  const practiceArea = normalizeText(source.practiceArea);

  return {
    id: normalizeText(source.id) || slugify(title),
    title,
    practiceArea,
    tags: Array.isArray(source.tags) ? source.tags.map(normalizeText).filter(Boolean) : [],
    description: normalizeText(source.description),
    ...(normalizeText(source.audience) ? { audience: normalizeText(source.audience) } : {}),
    image: normalizePortfolioImage(source.image, title),
    sourceArtifact: normalizeText(source.sourceArtifact),
    sourceType: normalizeText(source.sourceType),
    portfolioItemUrl: normalizeText(source.portfolioItemUrl),
    discussUrl: createEngagementInquiryHref({ portfolioItem: title }),
    proof: normalizePortfolioItemProof(source.proof)
  };
};

export const createPortfolioCatalogData = ({
  generatedFrom,
  portfolioItems,
  generatedAt = new Date().toISOString()
}: { generatedFrom: string; portfolioItems: PortfolioItem[]; generatedAt?: string }): PortfolioCatalogData => ({
  schemaVersion: PORTFOLIO_ITEM_SCHEMA_VERSION,
  generatedFrom,
  generatedAt,
  portfolioItemCount: portfolioItems.length,
  portfolioItems
});
