import { portfolioDiscoveryFilters } from '../../src/portfolio-discovery.ts';
import { createEngagementInquiryHref } from '../../src/site/engagement-inquiry-journey.ts';
import { createShippedArtifactPolicy } from '../site/shipped-artifact-policy.ts';
import {
  caseStudyPagePath,
  createCaseStudyPublication,
  type CaseStudy,
  type CaseStudyPublication
} from './case-study-publication.ts';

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
export const EVIDENCE_PHOTOGRAPH = 'evidence-photograph' as const;
export type PortfolioImage = { src: string; alt: string; kind?: typeof EVIDENCE_PHOTOGRAPH };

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

export type PortfolioCatalogData = {
  schemaVersion: typeof PORTFOLIO_ITEM_SCHEMA_VERSION;
  generatedFrom: string;
  generatedAt: string;
  portfolioItemCount: number;
  portfolioItems: PortfolioItem[];
};

export type PortfolioItemSourceInput = {
  schemaVersion?: unknown;
  portfolioItemCount?: unknown;
  featuredPortfolioItemIds?: unknown;
  featuredCaseStudyIds?: unknown;
  portfolioItems?: unknown;
  caseStudies?: unknown;
  authoredCaseStudies?: unknown;
  [key: string]: unknown;
};

export type ProofPointSourceInput = {
  practiceAreaDefaults?: unknown;
  itemOverrides?: unknown;
  [key: string]: unknown;
};

export type ValidatePortfolioItemSourceOptions = {
  portfolioSource?: unknown;
  proofSource?: unknown;
};

export type ValidatedPortfolioItemSource = {
  failures: string[];
  rawPortfolioItemCount: number;
  caseStudyCount: number;
  generatedPortfolioItemCount: number;
  portfolioItems: PortfolioItem[];
  caseStudyPublication: Pick<
    CaseStudyPublication,
    'pages' | 'pageIdentities' | 'artifactMetadataByCaseStudyId' | 'featuredPagePaths'
  >;
};

const sourceFile = 'assets/data/portfolio-source.json';
const proofFile = 'assets/data/portfolio-proof-points.json';
const requiredPortfolioItemFields = [
  'id',
  'title',
  'practiceArea',
  'description',
  'sourceArtifact',
  'sourceType',
  'portfolioItemUrl'
];
const requiredCaseStudyFields = ['id', 'title', 'portfolioItemTitle', 'practiceArea', 'description', 'summary', 'pagePath'];
const requiredAuthoredCaseStudyFields = ['id', 'portfolioItemTitle', 'practiceArea', 'description', 'pagePath'];
const requiredArtifactFields = ['id', 'title', 'description', 'href', 'sourceType', 'practiceArea'];
// Derived by generation; leaving them in source would suggest they still steer output.
const derivedPortfolioItemFields = ['discussUrl'];
const derivedCaseStudyFields = ['outputPath', 'discussUrl'];
const rootHtmlPathPattern = /^[^/\\]+\.html$/i;

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

const asRecords = (value: unknown) => Array.isArray(value) ? value.map(asRecord) : [];

// Only text and numbers are text; anything else (null, objects) normalizes to ''
// so validation reports the field as missing instead of as "null" or crashing.
export const normalizeText = (value: unknown = '') =>
  (typeof value === 'string' || typeof value === 'number' ? String(value) : '').replace(/\s+/g, ' ').trim();

const normalizeStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(normalizeText).filter(Boolean) : [];

export const normalizePortfolioImage = (value: unknown, fallbackAlt = ''): PortfolioImage => {
  const image = asRecord(value);
  return {
    src: normalizeText(image.src),
    alt: normalizeText(image.alt) || fallbackAlt,
    ...(image.kind === EVIDENCE_PHOTOGRAPH ? { kind: EVIDENCE_PHOTOGRAPH } : {})
  };
};

const imageKindFailure = (value: unknown, label: string) => {
  const kind = asRecord(value).kind;
  return kind === undefined || kind === EVIDENCE_PHOTOGRAPH
    ? ''
    : `${label} image.kind must be "${EVIDENCE_PHOTOGRAPH}" when present`;
};

const normalizeProofPoint = (value: unknown): ProofPoint => {
  const entry = asRecord(value);
  return {
    claim: normalizeText(entry.claim),
    sourceBasis: normalizeText(entry.sourceBasis),
    confidence: normalizeText(entry.confidence)
  };
};

const normalizePortfolioItemProof = (value: unknown): PortfolioItemProof => {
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

const slugify = (value: unknown) =>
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
    tags: normalizeStringArray(source.tags),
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

const portfolioItemForCaseStudy = (caseStudy: CaseStudy): PortfolioItem =>
  normalizePortfolioItem({
    id: caseStudy.id,
    title: caseStudy.portfolioItemTitle || `${caseStudy.title} Case Study`,
    practiceArea: caseStudy.practiceArea,
    tags: ['case-study', ...caseStudy.tags],
    description: caseStudy.description,
    image: caseStudy.image,
    sourceArtifact: caseStudyPagePath(caseStudy),
    sourceType: 'case-study-page',
    portfolioItemUrl: caseStudy.portfolioItemUrl || caseStudyPagePath(caseStudy)
  });

// Source values can be any JSON, and some objects cannot be turned into strings.
const describeValue = (value: unknown) =>
  value === undefined || value === null ? 'missing' : typeof value === 'object' ? JSON.stringify(value) : String(value);

const prioritizeFeaturedPortfolioItems = (
  portfolioItems: PortfolioItem[],
  featuredIds: unknown[] = []
): PortfolioItem[] => {
  const itemsById = new Map(portfolioItems.map((item) => [item.id, item]));
  const featured = featuredIds
    .map((id) => itemsById.get(normalizeText(id)))
    .filter((item): item is PortfolioItem => Boolean(item));
  const featuredIdSet = new Set(featured.map((item) => item.id));
  return [...featured, ...portfolioItems.filter((item) => !featuredIdSet.has(item.id))];
};

const applyProofPoints = (
  portfolioItems: PortfolioItem[],
  proofSource: ProofPointSourceInput,
  failures: string[]
): PortfolioItem[] => {
  const practiceAreaDefaults = asRecord(proofSource.practiceAreaDefaults);
  const itemOverrides = asRecord(proofSource.itemOverrides);
  return portfolioItems.map((portfolioItem) => {
    const rawDefault = asRecord(practiceAreaDefaults[portfolioItem.practiceArea]);
    const rawOverride = asRecord(itemOverrides[portfolioItem.id]);
    const defaultProof = normalizePortfolioItemProof(rawDefault);
    const overrideProof = normalizePortfolioItemProof(rawOverride);
    const proof: PortfolioItemProof = {
      visibleProofLine: overrideProof.visibleProofLine || defaultProof.visibleProofLine,
      workQuality: overrideProof.workQuality.length
        ? overrideProof.workQuality
        : defaultProof.workQuality,
      impact: overrideProof.impact
    };

    const label = `${proofFile}: Portfolio Item "${portfolioItem.id}"`;
    if (!proof.visibleProofLine) {
      failures.push(`${label} is missing proof.visibleProofLine`);
    }
    if (proof.workQuality.length === 0) {
      failures.push(`${label} is missing proof.workQuality evidence`);
    }
    if (Array.isArray(rawOverride.impact)) {
      rawOverride.impact.map(asRecord).forEach((entry, proofIndex) => {
        if (!normalizeText(entry.claim) || normalizeText(entry.confidence) !== 'direct') {
          failures.push(`${label} impact proof ${proofIndex + 1} must be a direct, explicitly supported claim`);
        }
      });
    }

    return { ...portfolioItem, proof };
  });
};

export const validatePortfolioItemSource = ({
  portfolioSource,
  proofSource = {}
}: ValidatePortfolioItemSourceOptions = {}): ValidatedPortfolioItemSource => {
  const source = asRecord(portfolioSource) as PortfolioItemSourceInput;
  const proof = asRecord(proofSource) as ProofPointSourceInput;
  const failures: string[] = [];
  const knownPracticeAreas = new Set(
    portfolioDiscoveryFilters.areas.filter(({ value }) => value !== 'all').map(({ label }) => label)
  );

  const fail = (message: string) => failures.push(`${sourceFile}: ${message}`);
  const rejectDuplicates = (values: unknown[], label: string) => {
    const seen = new Set<string>();
    for (const value of values.map(normalizeText).filter(Boolean)) {
      if (seen.has(value)) fail(`duplicate ${label} "${value}"`);
      seen.add(value);
    }
  };
  const requireFields = (record: Record<string, unknown>, fields: readonly string[], label: string) => {
    for (const field of fields) {
      if (!normalizeText(record?.[field])) fail(`${label} is missing ${field}`);
    }
  };
  const requireImage = (record: Record<string, unknown>, label: string) => {
    const image = asRecord(record.image);
    if (!normalizeText(image.src)) fail(`${label} is missing image.src`);
    if (!normalizeText(image.alt)) fail(`${label} is missing image.alt`);
    const kindFailure = imageKindFailure(image, label);
    if (kindFailure) fail(kindFailure);
  };
  const requirePracticeArea = (value: unknown, label: string, file = sourceFile) => {
    const practiceArea = normalizeText(value);
    if (practiceArea && !knownPracticeAreas.has(practiceArea)) {
      failures.push(`${file}: ${label} uses unknown Practice Area "${practiceArea}"`);
    }
  };
  const requireRootHtmlPath = (value: unknown, label: string) => {
    if (normalizeText(value) && !rootHtmlPathPattern.test(normalizeText(value))) {
      fail(`${label} pagePath must be a root-level .html path`);
    }
  };

  const rawPortfolioItems = asRecords(source.portfolioItems);
  const rawCaseStudies = asRecords(source.caseStudies);
  const rawAuthoredCaseStudies = asRecords(source.authoredCaseStudies);
  const caseStudyPublication = createCaseStudyPublication(source);

  if (source.schemaVersion !== PORTFOLIO_ITEM_SCHEMA_VERSION) {
    fail(`schemaVersion must be ${PORTFOLIO_ITEM_SCHEMA_VERSION}; received ${describeValue(source.schemaVersion)}`);
  }
  if (!Array.isArray(source.portfolioItems)) {
    fail('portfolioItems must be an array');
  }
  if (source.portfolioItemCount !== rawPortfolioItems.length) {
    fail(`portfolioItemCount must equal raw portfolioItems length; declared=${describeValue(source.portfolioItemCount)}, actual=${rawPortfolioItems.length}`);
  }
  if (!Array.isArray(source.caseStudies)) fail('caseStudies must be an array');
  if (source.authoredCaseStudies !== undefined && !Array.isArray(source.authoredCaseStudies)) {
    fail('authoredCaseStudies must be an array');
  }

  rejectDuplicates(rawPortfolioItems.map((item) => item?.id), 'Portfolio Item id');
  rawPortfolioItems.forEach((item, index) => {
    const id = normalizeText(item?.id) || `record ${index + 1}`;
    const label = `Portfolio Item "${id}"`;
    requireFields(item, requiredPortfolioItemFields, label);
    requireImage(item, label);
    requirePracticeArea(item?.practiceArea, label);
    for (const field of derivedPortfolioItemFields) {
      if (field in item) fail(`${label} ${field} is derived from the title; remove it from the source`);
    }
    if (!Array.isArray(item?.tags) || item.tags.length === 0) {
      fail(`${label} must declare at least one tag`);
    }
  });

  const allCaseStudies = [...rawCaseStudies, ...rawAuthoredCaseStudies];
  rejectDuplicates(allCaseStudies.map((caseStudy) => caseStudy.id), 'Case Study id');
  rejectDuplicates(allCaseStudies.map((caseStudy) => caseStudy.pagePath), 'Case Study pagePath');

  const rawPortfolioItemIds = new Set(rawPortfolioItems.map((item) => normalizeText(item.id)).filter(Boolean));
  const absorbedOwners = new Map<string, string>();
  rawCaseStudies.forEach((caseStudy, index) => {
    const id = normalizeText(caseStudy.id) || `record ${index + 1}`;
    const label = `Case Study "${id}"`;
    requireFields(caseStudy, requiredCaseStudyFields, label);
    requireImage(caseStudy, label);
    requirePracticeArea(caseStudy.practiceArea, label);
    requireRootHtmlPath(caseStudy.pagePath, label);
    for (const field of derivedCaseStudyFields) {
      if (field in caseStudy) fail(`${label} ${field} is derived by Case Study Publication; remove it from the source`);
    }
    for (const field of ['reviewerContext', 'caseFlow', 'artifacts']) {
      if (!Array.isArray(caseStudy[field])) fail(`${label} ${field} must be an array`);
    }

    for (const absorbedId of normalizeStringArray(caseStudy.absorbedPortfolioItemIds)) {
      if (!rawPortfolioItemIds.has(absorbedId)) fail(`${label} absorbs missing Portfolio Item "${absorbedId}"`);
      const existingOwner = absorbedOwners.get(absorbedId);
      if (existingOwner) {
        fail(`Portfolio Item "${absorbedId}" is absorbed by both Case Study "${existingOwner}" and "${id}"`);
      } else {
        absorbedOwners.set(absorbedId, id);
      }
    }

    const artifacts = asRecords(caseStudy.artifacts);
    if (caseStudy.suggestedArtifactId !== undefined && (
      typeof caseStudy.suggestedArtifactId !== 'string'
      || !artifacts.some((artifact) => normalizeText(artifact.id) === normalizeText(caseStudy.suggestedArtifactId))
    )) {
      fail(`${label} suggestedArtifactId must reference an Artifact in the same Case Study`);
    }
    rejectDuplicates(artifacts.map((artifact) => artifact.id), `${label} Artifact id`);
    artifacts.forEach((artifact, artifactIndex) => {
      const artifactLabel = `${label} Artifact "${normalizeText(artifact.id) || `record ${artifactIndex + 1}`}"`;
      requireFields(artifact, requiredArtifactFields, artifactLabel);
      requireImage(artifact, artifactLabel);
      requirePracticeArea(artifact.practiceArea, artifactLabel);
      if (!Array.isArray(artifact.tags) || artifact.tags.length === 0) fail(`${artifactLabel} must declare at least one tag`);
    });
  });

  rawAuthoredCaseStudies.forEach((caseStudy, index) => {
    const label = `authored Case Study "${normalizeText(caseStudy.id) || `record ${index + 1}`}"`;
    requireFields(caseStudy, requiredAuthoredCaseStudyFields, label);
    requireImage(caseStudy, label);
    requirePracticeArea(caseStudy.practiceArea, label);
    requireRootHtmlPath(caseStudy.pagePath, label);
  });

  if (source.featuredCaseStudyIds !== undefined) {
    if (!Array.isArray(source.featuredCaseStudyIds)) {
      fail('featuredCaseStudyIds must be an array');
    } else {
      const knownIds = new Set(allCaseStudies.map((caseStudy) => normalizeText(caseStudy.id)).filter(Boolean));
      rejectDuplicates(source.featuredCaseStudyIds, 'featured Case Study id');
      for (const featuredId of source.featuredCaseStudyIds.map(normalizeText)) {
        if (!knownIds.has(featuredId)) fail(`featured Case Study "${featuredId}" does not reference a Case Study`);
      }
    }
  }

  // Single-pass expansion and normalization: Case Studies replace any raw item
  // sharing their id and absorb any listed child items.
  const caseStudyItems = caseStudyPublication.caseStudies.map(portfolioItemForCaseStudy);
  const caseStudyIds = new Set(caseStudyItems.map((item) => item.id));
  const absorbedItemIds = new Set(
    caseStudyPublication.caseStudies.flatMap((caseStudy) => caseStudy.absorbedPortfolioItemIds)
  );
  const normalizedRawItems = rawPortfolioItems.map(normalizePortfolioItem);
  const expandedItems = [
    ...caseStudyItems,
    ...normalizedRawItems.filter((item) => !caseStudyIds.has(item.id) && !absorbedItemIds.has(item.id))
  ];
  const orderedItems = prioritizeFeaturedPortfolioItems(
    expandedItems,
    Array.isArray(source.featuredPortfolioItemIds) ? source.featuredPortfolioItemIds : []
  );

  if (orderedItems.length === 0) {
    fail('expected at least one Portfolio Item source record');
  }

  const generatedItemIds = new Set(expandedItems.map((item) => item.id).filter(Boolean));
  rejectDuplicates(expandedItems.map((item) => item.id), 'generated Portfolio Item id');
  if (!Array.isArray(source.featuredPortfolioItemIds)) {
    fail('featuredPortfolioItemIds must be an array');
  } else {
    rejectDuplicates(source.featuredPortfolioItemIds, 'featured Portfolio Item id');
    for (const featuredId of source.featuredPortfolioItemIds.map(normalizeText).filter(Boolean)) {
      if (!generatedItemIds.has(featuredId)) {
        fail(`featured Portfolio Item "${featuredId}" does not reference a generated Portfolio Item`);
      }
    }
  }

  const shippedArtifacts = createShippedArtifactPolicy({
    routableCaseStudyPages: caseStudyPublication.pageIdentities.map((identity) => identity.pagePath)
  });
  const checkArtifactPath = (label: string, artifactPath: string) => {
    if (!artifactPath) return;
    if (shippedArtifacts.isDeniedPath(artifactPath)) {
      fail(`${label} references a denied shipped Artifact source type: ${artifactPath}`);
    } else if (!shippedArtifacts.isPublicPath(artifactPath)) {
      fail(`${label} sourceArtifact is outside the Shipped Artifact Policy: ${artifactPath}`);
    }
  };
  for (const item of orderedItems) {
    checkArtifactPath(`Portfolio Item "${item.id}"`, item.sourceArtifact);
  }
  for (const caseStudy of caseStudyPublication.caseStudies) {
    for (const artifact of caseStudy.artifacts) {
      checkArtifactPath(`Case Study "${caseStudy.id}" Artifact "${artifact.id}"`, artifact.href);
    }
  }

  const practiceAreaDefaults = proof.practiceAreaDefaults;
  if (!practiceAreaDefaults || typeof practiceAreaDefaults !== 'object' || Array.isArray(practiceAreaDefaults)) {
    failures.push(`${proofFile}: practiceAreaDefaults must be an object`);
  } else {
    for (const practiceArea of Object.keys(practiceAreaDefaults)) {
      requirePracticeArea(practiceArea, `practiceAreaDefault "${practiceArea}"`, proofFile);
    }
  }

  const itemOverrides = proof.itemOverrides || {};
  if (typeof itemOverrides !== 'object' || Array.isArray(itemOverrides)) {
    failures.push(`${proofFile}: itemOverrides must be an object`);
  } else {
    for (const itemId of Object.keys(itemOverrides)) {
      if (!generatedItemIds.has(normalizeText(itemId))) {
        failures.push(`${proofFile}: itemOverride "${itemId}" does not reference a generated Portfolio Item`);
      }
    }
  }

  const portfolioItems = applyProofPoints(orderedItems, proof, failures);

  return {
    failures,
    rawPortfolioItemCount: rawPortfolioItems.length,
    caseStudyCount: rawCaseStudies.length,
    generatedPortfolioItemCount: expandedItems.length,
    portfolioItems,
    caseStudyPublication: {
      get pages() {
        return caseStudyPublication.pages;
      },
      pageIdentities: caseStudyPublication.pageIdentities,
      artifactMetadataByCaseStudyId: caseStudyPublication.artifactMetadataByCaseStudyId,
      featuredPagePaths: caseStudyPublication.featuredPagePaths
    }
  };
};

export const assertValidPortfolioItemSource = (
  options: ValidatePortfolioItemSourceOptions = {}
): ValidatedPortfolioItemSource => {
  const result = validatePortfolioItemSource(options);
  if (result.failures.length > 0) {
    throw new Error(`Portfolio Item Source validation failed:\n- ${result.failures.join('\n- ')}`);
  }
  return result;
};
