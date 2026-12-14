import { portfolioDiscoveryFilters } from '../../src/portfolio-discovery.ts';
import { createEngagementInquiryHref } from '../../src/site/engagement-inquiry-journey.ts';
import { createShippedArtifactPolicy } from '../site/shipped-artifact-policy.ts';
import {
  EVIDENCE_PHOTOGRAPH, asRecord, asRecords, caseStudyPagePath, createCaseStudyPublication,
  normalizePortfolioImage, normalizeStringArray, normalizeText,
  type CaseStudy, type CaseStudyPublication, type PortfolioImage
} from './case-study-publication.ts';

export { EVIDENCE_PHOTOGRAPH, normalizePortfolioImage, normalizeText, type PortfolioImage };
export const PORTFOLIO_ITEM_SCHEMA_VERSION = 1;

export type ProofPoint = { claim: string; sourceBasis: string; confidence: string };
export type PortfolioItemProof = { visibleProofLine: string; workQuality: ProofPoint[]; impact: ProofPoint[] };
export type PortfolioItem = {
  id: string; title: string; practiceArea: string; tags: string[]; description: string; audience?: string;
  image: PortfolioImage; sourceArtifact: string; sourceType: string; portfolioItemUrl: string;
  discussUrl: string; proof: PortfolioItemProof;
};
export type PortfolioCatalogData = {
  schemaVersion: typeof PORTFOLIO_ITEM_SCHEMA_VERSION; generatedFrom: string; generatedAt: string;
  portfolioItemCount: number; portfolioItems: PortfolioItem[];
};
export type PortfolioItemSourceInput = Record<string, unknown>;
export type ProofPointSourceInput = { practiceAreaDefaults?: unknown; itemOverrides?: unknown; [k: string]: unknown };
export type ValidatePortfolioItemSourceOptions = { portfolioSource?: unknown; proofSource?: unknown };
export type ValidatedPortfolioItemSource = {
  failures: string[]; rawPortfolioItemCount: number; caseStudyCount: number;
  generatedPortfolioItemCount: number; portfolioItems: PortfolioItem[];
  caseStudyPublication: Pick<CaseStudyPublication, 'pages' | 'pageIdentities' | 'artifactMetadataByCaseStudyId' | 'featuredPagePaths'>;
};

const SOURCE_FILE = 'assets/data/portfolio-source.json', PROOF_FILE = 'assets/data/portfolio-proof-points.json';
const REQ_ITEM = ['id', 'title', 'practiceArea', 'description', 'sourceArtifact', 'sourceType', 'portfolioItemUrl'];
const REQ_CASE = ['id', 'title', 'portfolioItemTitle', 'practiceArea', 'description', 'summary', 'pagePath'];
const REQ_AUTHORED = ['id', 'portfolioItemTitle', 'practiceArea', 'description', 'pagePath'];
const REQ_ARTIFACT = ['id', 'title', 'description', 'href', 'sourceType', 'practiceArea'];
const ROOT_HTML_RE = /^[^/\\]+\.html$/i;
const knownAreas = new Set(portfolioDiscoveryFilters.areas.filter((a) => a.value !== 'all').map((a) => a.label));

const own = (obj: Record<string, unknown>, key: string) => Object.hasOwn(obj, key) ? obj[key] : undefined;
const describe = (v: unknown) => v === undefined || v === null ? 'missing' : typeof v === 'object' ? JSON.stringify(v) : String(v);
const slugify = (v: unknown) => normalizeText(v).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const normalizeProof = (v: unknown): PortfolioItemProof => {
  const p = asRecord(v);
  const points = (arr: unknown): ProofPoint[] => Array.isArray(arr)
    ? arr.map((e) => { const r = asRecord(e); return { claim: normalizeText(r.claim), sourceBasis: normalizeText(r.sourceBasis), confidence: normalizeText(r.confidence) }; }).filter((e) => e.claim)
    : [];
  return { visibleProofLine: normalizeText(p.visibleProofLine), workQuality: points(p.workQuality), impact: points(p.impact) };
};

export const normalizePortfolioItem = (sourceItem: unknown): PortfolioItem => {
  const s = asRecord(sourceItem), title = normalizeText(s.title), audience = normalizeText(s.audience);
  return {
    id: normalizeText(s.id) || slugify(title), title, practiceArea: normalizeText(s.practiceArea),
    tags: normalizeStringArray(s.tags), description: normalizeText(s.description),
    ...(audience ? { audience } : {}), image: normalizePortfolioImage(s.image, title),
    sourceArtifact: normalizeText(s.sourceArtifact), sourceType: normalizeText(s.sourceType),
    portfolioItemUrl: normalizeText(s.portfolioItemUrl),
    discussUrl: createEngagementInquiryHref({ portfolioItem: title }), proof: normalizeProof(s.proof)
  };
};

export const createPortfolioCatalogData = ({
  generatedFrom, portfolioItems, generatedAt = new Date().toISOString()
}: { generatedFrom: string; portfolioItems: PortfolioItem[]; generatedAt?: string }): PortfolioCatalogData => ({
  schemaVersion: PORTFOLIO_ITEM_SCHEMA_VERSION, generatedFrom, generatedAt,
  portfolioItemCount: portfolioItems.length, portfolioItems
});

const itemForCaseStudy = (cs: CaseStudy): PortfolioItem => normalizePortfolioItem({
  id: cs.id, title: cs.portfolioItemTitle || `${cs.title} Case Study`, practiceArea: cs.practiceArea,
  tags: ['case-study', ...cs.tags], description: cs.description, image: cs.image,
  sourceArtifact: caseStudyPagePath(cs), sourceType: 'case-study-page',
  portfolioItemUrl: cs.portfolioItemUrl || caseStudyPagePath(cs)
});

export const validatePortfolioItemSource = ({
  portfolioSource, proofSource = {}
}: ValidatePortfolioItemSourceOptions = {}): ValidatedPortfolioItemSource => {
  const source = asRecord(portfolioSource), proof = asRecord(proofSource), failures: string[] = [];
  const fail = (msg: string) => failures.push(`${SOURCE_FILE}: ${msg}`);
  const rejectDupes = (vals: unknown[], label: string) => {
    const seen = new Set<string>();
    for (const v of vals.map(normalizeText).filter(Boolean)) { if (seen.has(v)) fail(`duplicate ${label} "${v}"`); seen.add(v); }
  };
  const reqFields = (rec: Record<string, unknown>, fields: readonly string[], label: string) => {
    for (const f of fields) if (!normalizeText(rec[f])) fail(`${label} is missing ${f}`);
  };
  const reqImage = (rec: Record<string, unknown>, label: string) => {
    const img = asRecord(rec.image);
    if (!normalizeText(img.src)) fail(`${label} is missing image.src`);
    if (!normalizeText(img.alt)) fail(`${label} is missing image.alt`);
    if (img.kind !== undefined && img.kind !== EVIDENCE_PHOTOGRAPH) fail(`${label} image.kind must be "${EVIDENCE_PHOTOGRAPH}" when present`);
  };
  const reqArea = (v: unknown, label: string, file = SOURCE_FILE) => {
    const a = normalizeText(v);
    if (a && !knownAreas.has(a)) failures.push(`${file}: ${label} uses unknown Practice Area "${a}"`);
  };
  const reqRootHtml = (v: unknown, label: string) => {
    const p = normalizeText(v);
    if (p && !ROOT_HTML_RE.test(p)) fail(`${label} pagePath must be a root-level .html path`);
  };

  const rawItems = asRecords(source.portfolioItems), rawCases = asRecords(source.caseStudies), rawAuthored = asRecords(source.authoredCaseStudies);
  const pub = createCaseStudyPublication(source);

  if (source.schemaVersion !== PORTFOLIO_ITEM_SCHEMA_VERSION) fail(`schemaVersion must be ${PORTFOLIO_ITEM_SCHEMA_VERSION}; received ${describe(source.schemaVersion)}`);
  if (!Array.isArray(source.portfolioItems)) fail('portfolioItems must be an array');
  if (source.portfolioItemCount !== rawItems.length) fail(`portfolioItemCount must equal raw portfolioItems length; declared=${describe(source.portfolioItemCount)}, actual=${rawItems.length}`);
  if (!Array.isArray(source.caseStudies)) fail('caseStudies must be an array');
  if (source.authoredCaseStudies !== undefined && !Array.isArray(source.authoredCaseStudies)) fail('authoredCaseStudies must be an array');

  rejectDupes(rawItems.map((i) => i.id), 'Portfolio Item id');
  rawItems.forEach((item, idx) => {
    const label = `Portfolio Item "${normalizeText(item.id) || `record ${idx + 1}`}"`;
    reqFields(item, REQ_ITEM, label); reqImage(item, label); reqArea(item.practiceArea, label);
    if (Object.hasOwn(item, 'discussUrl')) fail(`${label} discussUrl is derived from the title; remove it from the source`);
    if (!Array.isArray(item.tags) || normalizeStringArray(item.tags).length === 0) fail(`${label} must declare at least one tag`);
  });

  const allCases = [...rawCases, ...rawAuthored];
  rejectDupes(allCases.map((c) => c.id), 'Case Study id');
  rejectDupes(allCases.map((c) => c.pagePath), 'Case Study pagePath');
  const rawItemIds = new Set(rawItems.map((i) => normalizeText(i.id)).filter(Boolean));
  const absorbedOwners = new Map<string, string>();

  rawCases.forEach((cs, idx) => {
    const id = normalizeText(cs.id) || `record ${idx + 1}`, label = `Case Study "${id}"`;
    reqFields(cs, REQ_CASE, label); reqImage(cs, label); reqArea(cs.practiceArea, label); reqRootHtml(cs.pagePath, label);
    for (const f of ['outputPath', 'discussUrl']) if (Object.hasOwn(cs, f)) fail(`${label} ${f} is derived by Case Study Publication; remove it from the source`);
    for (const f of ['reviewerContext', 'caseFlow', 'artifacts']) if (!Array.isArray(cs[f])) fail(`${label} ${f} must be an array`);
    for (const absId of normalizeStringArray(cs.absorbedPortfolioItemIds)) {
      if (!rawItemIds.has(absId)) fail(`${label} absorbs missing Portfolio Item "${absId}"`);
      const owner = absorbedOwners.get(absId);
      if (owner) fail(`Portfolio Item "${absId}" is absorbed by both Case Study "${owner}" and "${id}"`);
      else absorbedOwners.set(absId, id);
    }
    const arts = asRecords(cs.artifacts);
    if (cs.suggestedArtifactId !== undefined && (typeof cs.suggestedArtifactId !== 'string' || !arts.some((a) => normalizeText(a.id) === normalizeText(cs.suggestedArtifactId))))
      fail(`${label} suggestedArtifactId must reference an Artifact in the same Case Study`);
    rejectDupes(arts.map((a) => a.id), `${label} Artifact id`);
    arts.forEach((a, ai) => {
      const aLabel = `${label} Artifact "${normalizeText(a.id) || `record ${ai + 1}`}"`;
      reqFields(a, REQ_ARTIFACT, aLabel); reqImage(a, aLabel); reqArea(a.practiceArea, aLabel);
      if (!Array.isArray(a.tags) || normalizeStringArray(a.tags).length === 0) fail(`${aLabel} must declare at least one tag`);
    });
  });

  rawAuthored.forEach((cs, idx) => {
    const label = `authored Case Study "${normalizeText(cs.id) || `record ${idx + 1}`}"`;
    reqFields(cs, REQ_AUTHORED, label); reqImage(cs, label); reqArea(cs.practiceArea, label); reqRootHtml(cs.pagePath, label);
  });

  if (source.featuredCaseStudyIds !== undefined) {
    if (!Array.isArray(source.featuredCaseStudyIds)) fail('featuredCaseStudyIds must be an array');
    else {
      const knownIds = new Set(allCases.map((c) => normalizeText(c.id)).filter(Boolean));
      rejectDupes(source.featuredCaseStudyIds, 'featured Case Study id');
      for (const fid of source.featuredCaseStudyIds.map(normalizeText)) if (!knownIds.has(fid)) fail(`featured Case Study "${fid}" does not reference a Case Study`);
    }
  }

  const caseItems = pub.caseStudies.map(itemForCaseStudy);
  const caseIds = new Set(caseItems.map((i) => i.id));
  const absorbedIds = new Set(pub.caseStudies.flatMap((c) => c.absorbedPortfolioItemIds));
  const expanded = [...caseItems, ...rawItems.map(normalizePortfolioItem).filter((i) => !caseIds.has(i.id) && !absorbedIds.has(i.id))];
  const byId = new Map(expanded.map((i) => [i.id, i]));
  const featuredList = Array.isArray(source.featuredPortfolioItemIds) ? source.featuredPortfolioItemIds : [];
  const featuredSeen = new Set<string>();
  const featured = featuredList.map((id) => byId.get(normalizeText(id))).filter((i): i is PortfolioItem => {
    if (!i || featuredSeen.has(i.id)) return false;
    featuredSeen.add(i.id); return true;
  });
  const ordered = [...featured, ...expanded.filter((i) => !featuredSeen.has(i.id))];
  if (!ordered.length) fail('expected at least one Portfolio Item source record');

  const generatedIds = new Set(expanded.map((i) => i.id).filter(Boolean));
  rejectDupes(expanded.map((i) => i.id), 'generated Portfolio Item id');
  if (!Array.isArray(source.featuredPortfolioItemIds)) fail('featuredPortfolioItemIds must be an array');
  else {
    rejectDupes(source.featuredPortfolioItemIds, 'featured Portfolio Item id');
    for (const fid of source.featuredPortfolioItemIds.map(normalizeText))
      if (!generatedIds.has(fid)) fail(`featured Portfolio Item "${fid}" does not reference a generated Portfolio Item`);
  }

  const shipped = createShippedArtifactPolicy({ routableCaseStudyPages: pub.pageIdentities.map((i) => i.pagePath) });
  const checkPath = (label: string, p: string) => {
    if (!p) return;
    if (shipped.isDeniedPath(p)) fail(`${label} references a denied shipped Artifact source type: ${p}`);
    else if (!shipped.isPublicPath(p)) fail(`${label} sourceArtifact is outside the Shipped Artifact Policy: ${p}`);
  };
  for (const item of ordered) checkPath(`Portfolio Item "${item.id}"`, item.sourceArtifact);
  for (const cs of pub.caseStudies) for (const a of cs.artifacts) checkPath(`Case Study "${cs.id}" Artifact "${a.id}"`, a.href);

  const areaDefaults = proof.practiceAreaDefaults;
  if (!areaDefaults || typeof areaDefaults !== 'object' || Array.isArray(areaDefaults)) failures.push(`${PROOF_FILE}: practiceAreaDefaults must be an object`);
  else for (const area of Object.keys(areaDefaults)) reqArea(area, `practiceAreaDefault "${area}"`, PROOF_FILE);

  const overrides = proof.itemOverrides ?? {};
  if (typeof overrides !== 'object' || overrides === null || Array.isArray(overrides)) failures.push(`${PROOF_FILE}: itemOverrides must be an object`);
  else for (const id of Object.keys(overrides)) if (!generatedIds.has(normalizeText(id))) failures.push(`${PROOF_FILE}: itemOverride "${id}" does not reference a generated Portfolio Item`);

  const defaultsRec = asRecord(areaDefaults), overridesRec = asRecord(overrides);
  const portfolioItems = ordered.map((item) => {
    const def = normalizeProof(own(defaultsRec, item.practiceArea));
    const rawOv = asRecord(own(overridesRec, item.id)), ov = normalizeProof(rawOv);
    const merged: PortfolioItemProof = {
      visibleProofLine: ov.visibleProofLine || def.visibleProofLine,
      workQuality: ov.workQuality.length ? ov.workQuality : def.workQuality,
      impact: ov.impact
    };
    const label = `${PROOF_FILE}: Portfolio Item "${item.id}"`;
    if (!merged.visibleProofLine) failures.push(`${label} is missing proof.visibleProofLine`);
    if (!merged.workQuality.length) failures.push(`${label} is missing proof.workQuality evidence`);
    if (Array.isArray(rawOv.impact)) {
      rawOv.impact.map(asRecord).forEach((e, i) => {
        if (!normalizeText(e.claim) || normalizeText(e.confidence) !== 'direct')
          failures.push(`${label} impact proof ${i + 1} must be a direct, explicitly supported claim`);
      });
    }
    return { ...item, proof: merged };
  });

  return {
    failures, rawPortfolioItemCount: rawItems.length, caseStudyCount: rawCases.length,
    generatedPortfolioItemCount: expanded.length, portfolioItems,
    caseStudyPublication: {
      get pages() { return pub.pages; },
      pageIdentities: pub.pageIdentities, artifactMetadataByCaseStudyId: pub.artifactMetadataByCaseStudyId,
      featuredPagePaths: pub.featuredPagePaths
    }
  };
};

export const assertValidPortfolioItemSource = (options: ValidatePortfolioItemSourceOptions = {}): ValidatedPortfolioItemSource => {
  const result = validatePortfolioItemSource(options);
  if (result.failures.length) throw new Error(`Portfolio Item Source validation failed:\n- ${result.failures.join('\n- ')}`);
  return result;
};
