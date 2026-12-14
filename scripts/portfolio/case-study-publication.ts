import { ARTIFACT_PREVIEW_TRIGGER_CLASS, createArtifactPreviewContract } from '../../src/site/artifact-preview-policy.ts';
import { createEngagementInquiryHref } from '../../src/site/engagement-inquiry-journey.ts';
import { createCaseStudyIndexPageIdentity, createCaseStudyPageIdentity, type CaseStudyPageIdentity } from '../../src/site/site-page-identity.ts';
import { PORTFOLIO_AI_CONTEXT_METADATA_LINK, escapeHtml, renderSitePage } from '../site/site-page-shell.ts';
import { IMAGE_SLOT_SIZES } from '../site/responsive-images.ts';

export const EVIDENCE_PHOTOGRAPH = 'evidence-photograph' as const;
export type PortfolioImage = { src: string; alt: string; kind?: typeof EVIDENCE_PHOTOGRAPH };
type LabeledValue = { label: string; value: string };

export type CaseStudyArtifact = {
  id: string; title: string; description: string; href: string; sourceType: string;
  practiceArea: string; tags: string[]; image: PortfolioImage; linkLabel: string;
};
export type CaseStudy = {
  id: string; documentTitle: string; title: string; portfolioItemTitle: string; practiceArea: string;
  eyebrow: string; tags: string[]; description: string; summary: string; suggestedArtifactId?: string;
  image: PortfolioImage; pagePath: string; portfolioItemUrl: string;
  reviewerContext: LabeledValue[]; caseFlow: LabeledValue[]; artifacts: CaseStudyArtifact[]; absorbedPortfolioItemIds: string[];
};
export type AuthoredCaseStudy = Pick<CaseStudy, 'id' | 'portfolioItemTitle' | 'practiceArea' | 'description' | 'pagePath' | 'image'>;
export type CaseStudyArtifactMetadata = {
  id: string; title: string; practiceArea: string; tags: string[]; publicDescription: string;
  sourceArtifact: string; sourceType: string; parentCaseStudy: string; image: PortfolioImage;
};
export type GeneratedCaseStudyPage = { outputPath: string; html: string };
export type CaseStudyPublication = {
  caseStudies: CaseStudy[]; authoredCaseStudies: AuthoredCaseStudy[];
  pageIdentities: Readonly<CaseStudyPageIdentity>[]; featuredPagePaths: string[];
  readonly pages: GeneratedCaseStudyPage[]; artifactMetadataByCaseStudyId: Map<string, CaseStudyArtifactMetadata[]>;
};

export const asRecord = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export const asRecords = (v: unknown) => Array.isArray(v) ? v.map(asRecord) : [];
const WS_NORM_RE = /^\s|\s$|\s{2,}|[\r\n\t]/;
export const normalizeText = (v: unknown = '') => {
  const s = typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
  return WS_NORM_RE.test(s) ? s.replace(/\s+/g, ' ').trim() : s;
};
export const normalizeStringArray = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(normalizeText).filter(Boolean) : [];
export const normalizePortfolioImage = (v: unknown, fallbackAlt = ''): PortfolioImage => {
  const img = asRecord(v);
  return { src: normalizeText(img.src), alt: normalizeText(img.alt) || fallbackAlt, ...(img.kind === EVIDENCE_PHOTOGRAPH ? { kind: EVIDENCE_PHOTOGRAPH } : {}) };
};

export const caseStudyPagePath = (cs: Pick<CaseStudy, 'pagePath' | 'id'>) =>
  normalizeText(cs.pagePath) || `${normalizeText(cs.id)}.html`;

const normalizeArtifact = (v: unknown): CaseStudyArtifact => {
  const a = asRecord(v), title = normalizeText(a.title);
  return {
    id: normalizeText(a.id), title, description: normalizeText(a.description), href: normalizeText(a.href),
    sourceType: normalizeText(a.sourceType), practiceArea: normalizeText(a.practiceArea),
    tags: normalizeStringArray(a.tags), image: normalizePortfolioImage(a.image, title),
    linkLabel: normalizeText(a.linkLabel) || 'Open Artifact'
  };
};

const normalizeCaseStudy = (v: unknown): CaseStudy => {
  const cs = asRecord(v);
  const labeled = (x: unknown) => asRecords(x).map((i) => ({ label: normalizeText(i.label), value: normalizeText(i.value) }));
  return {
    id: normalizeText(cs.id), documentTitle: normalizeText(cs.documentTitle), title: normalizeText(cs.title),
    portfolioItemTitle: normalizeText(cs.portfolioItemTitle), practiceArea: normalizeText(cs.practiceArea),
    eyebrow: normalizeText(cs.eyebrow), tags: normalizeStringArray(cs.tags), description: normalizeText(cs.description),
    summary: normalizeText(cs.summary), suggestedArtifactId: normalizeText(cs.suggestedArtifactId),
    image: normalizePortfolioImage(cs.image), pagePath: normalizeText(cs.pagePath),
    portfolioItemUrl: normalizeText(cs.portfolioItemUrl), reviewerContext: labeled(cs.reviewerContext),
    caseFlow: labeled(cs.caseFlow), artifacts: asRecords(cs.artifacts).map(normalizeArtifact),
    absorbedPortfolioItemIds: normalizeStringArray(cs.absorbedPortfolioItemIds)
  };
};

const normalizeAuthored = (v: unknown): AuthoredCaseStudy => {
  const cs = asRecord(v);
  return {
    id: normalizeText(cs.id), portfolioItemTitle: normalizeText(cs.portfolioItemTitle),
    practiceArea: normalizeText(cs.practiceArea), description: normalizeText(cs.description),
    pagePath: normalizeText(cs.pagePath), image: normalizePortfolioImage(cs.image)
  };
};

type Listing = AuthoredCaseStudy & Partial<Pick<CaseStudy, 'title' | 'summary'>>;

const renderIndexHtml = (listings: Listing[]) => renderSitePage({
  identity: createCaseStudyIndexPageIdentity(),
  title: 'Case Studies | Daffa Ghiffary Kusuma',
  description: 'Selected learning design case studies by Daffa Ghiffary Kusuma, grouped into decision-ready narratives with artifacts, assumptions, and evidence limits.',
  content: `<main id="main-content" role="main" aria-label="Main content">
    <section class="service-hero service-hero-compact">
      <div class="container">
        <p class="service-eyebrow">Case studies</p>
        <h1>Selected learning design cases</h1>
        <p class="lead">Explore learning programs, assessment tools, and practical materials. Open a case to see the work and how it was designed.</p>
      </div>
    </section>
    <section class="case-study-index">
      <div class="container">
        <div class="case-study-card-grid">
        ${listings.map((cs, i) => {
          const p = caseStudyPagePath(cs), title = normalizeText(cs.portfolioItemTitle || `${cs.title} Case Study`);
          const loading = i === 0 ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
          return `<article class="case-study-card">
          <a href="${escapeHtml(p)}" class="case-study-card-image${cs.image.kind ? ' card-image-photo' : ''}">
            <img src="${escapeHtml(cs.image.src)}" alt="${escapeHtml(cs.image.alt || title)}" ${loading} decoding="async" sizes="${IMAGE_SLOT_SIZES.twoColumnCard}">
          </a>
          <div class="case-study-card-body">
            <p class="portfolio-item-practice-label">${escapeHtml(cs.practiceArea)}</p>
            <h2><a href="${escapeHtml(p)}">${escapeHtml(title)}</a></h2>
            <p>${escapeHtml(cs.description || cs.summary)}</p>
            <a class="cta-button" href="${escapeHtml(p)}">Read case study</a>
          </div>
        </article>`;
        }).join('\n        ')}
        </div>
      </div>
    </section>
  </main>`
});

const renderCaseStudyHtml = (cs: CaseStudy) => {
  const { title, reviewerContext, caseFlow, artifacts } = cs;
  const suggested = artifacts.find((a) => a.id === cs.suggestedArtifactId);
  const useCase = reviewerContext.find((i) => /^use case$/i.test(i.label));
  const evidenceNotes = reviewerContext.filter((i) => /limit/i.test(i.label));
  const scope = reviewerContext.filter((i) => !/limit|use case/i.test(i.label));
  const pdfCount = artifacts.filter((a) => a.sourceType === 'pdf').length;
  const interactiveCount = artifacts.length - pdfCount;
  const formats = [pdfCount ? `${pdfCount} PDF${pdfCount === 1 ? '' : 's'}` : '', interactiveCount ? `${interactiveCount} interactive` : ''].filter(Boolean).join(' · ');

  const artifactCards = artifacts.map((item, i) => {
    const attrs = Object.entries(createArtifactPreviewContract({ sourceArtifact: item.href, sourceType: item.sourceType, title: item.title })?.triggerAttributes || {})
      .map(([k, v]) => `${k}="${escapeHtml(v)}"`).join(' ');
    const loading = i === 0 ? 'loading="eager" fetchpriority="high" width="660" height="400"' : 'loading="lazy"';
    return `<article id="${escapeHtml(item.id)}" class="card portfolio-item case-artifact-card" data-category="${escapeHtml(item.tags.join(' '))}">
            <div class="card-image">
              <a class="portfolio-item-thumbnail-link" href="#${escapeHtml(item.id)}">
                <img src="${escapeHtml(item.image.src)}" alt="${escapeHtml(item.image.alt)}" ${loading} decoding="async" sizes="${IMAGE_SLOT_SIZES.threeColumnCard}">
              </a>
            </div>
            <div class="card-content">
              <h3><a class="portfolio-item-title-link" href="#${escapeHtml(item.id)}">${escapeHtml(item.title)}</a></h3>
              <p>${escapeHtml(item.description)}</p>
              <div class="card-actions">
                <button class="${ARTIFACT_PREVIEW_TRIGGER_CLASS}" type="button" ${attrs}>Preview work sample</button>
              </div>
            </div>
          </article>`;
  }).join('\n          ');

  const content = `<main id="main-content" class="case-reading-page" role="main" aria-label="Main content">
    <section class="service-hero generated-case-hero" id="overview">
      <div class="container case-hero-grid">
        <div class="case-hero-copy">
          <a class="case-back" href="case-studies.html">&larr; All case studies</a>
          <p class="service-eyebrow">Case study</p>
          <h1>${escapeHtml(title)}</h1>
          <p class="lead">${escapeHtml(cs.summary)}</p>
          <nav class="case-jump-links" aria-label="On this page">
            <a href="#work-samples">View ${artifacts.length} work samples &darr;</a>
            ${caseFlow.length ? '<a href="#approach">How it was designed</a>' : ''}
          </nav>
        </div>
        <aside class="case-glance" aria-label="Case at a glance">
          <dl class="case-glance-facts">
            <div><dt>Practice area</dt><dd>${escapeHtml(cs.practiceArea || 'Case study')}</dd></div>
            <div><dt>Work samples</dt><dd>${escapeHtml(formats)}</dd></div>
          </dl>${caseFlow.length ? `
          <p class="case-glance-label">Design path</p>
          <ol class="case-glance-steps">
            ${caseFlow.map((s) => `<li>${escapeHtml(s.label)}</li>`).join('\n            ')}
          </ol>` : ''}
        </aside>
      </div>
    </section>

    <section class="generated-case-artifacts" id="work-samples">
      <div class="container">
        ${suggested ? `<div class="case-section-heading case-work-intro">
          <h2>What this demonstrates</h2>
          ${useCase ? `<p>${escapeHtml(useCase.value)}</p>` : ''}
          <p class="case-start-here"><strong>Start here:</strong> <a class="portfolio-item-title-link" href="#${escapeHtml(suggested.id)}">Preview ${escapeHtml(suggested.title)}</a></p>
        </div>
        ` : ''}<div class="case-section-heading case-work-heading">
          <h2>All work samples</h2>
          <p>Open any sample to inspect it without leaving this page.</p>
        </div>
        ${evidenceNotes.map((i) => `<p class="case-evidence-note"><strong>${escapeHtml(i.label)}:</strong> ${escapeHtml(i.value)}</p>`).join('')}
        <div class="resource-grid artifact-list">
          ${artifactCards}
        </div>
      </div>
    </section>

    ${caseFlow.length || scope.length ? `<section class="generated-case-flow" id="approach">
      <div class="container">
        <details class="case-approach-details">
          <summary>How it was designed <span>Scope and approach</span></summary>
          ${scope.map((i) => `<p class="case-scope"><strong>${escapeHtml(i.label)}:</strong> ${escapeHtml(i.value)}</p>`).join('')}
          <ol class="case-steps">${caseFlow.map((i) => `<li>\n              <h3>${escapeHtml(i.label)}</h3>\n              <p>${escapeHtml(i.value)}</p>\n            </li>`).join('\n            ')}</ol>
        </details>
      </div>
    </section>` : ''}

    <section class="generated-case-cta">
      <div class="container case-next-step">
        <div><h2>Let's talk about learning design</h2><p>Get in touch about a role or project, or discuss the work shown here.</p></div>
        <a href="${escapeHtml(createEngagementInquiryHref({ portfolioItem: cs.portfolioItemTitle || title }))}" class="cta-button">Discuss this work</a>
      </div>
    </section>
  </main>`;

  return renderSitePage({
    identity: createCaseStudyPageIdentity(caseStudyPagePath(cs)),
    title: cs.documentTitle || title, description: cs.description || cs.summary,
    metadataLinks: [PORTFOLIO_AI_CONTEXT_METADATA_LINK], content, artifactPreview: true
  });
};

export const createCaseStudyPublication = (value: unknown = {}): CaseStudyPublication => {
  const source = asRecord(value);
  const caseStudies = asRecords(source.caseStudies).map(normalizeCaseStudy);
  const authoredCaseStudies = asRecords(source.authoredCaseStudies).map(normalizeAuthored);
  const featuredIds = normalizeStringArray(source.featuredCaseStudyIds);
  const rankMap = new Map(featuredIds.map((id, i) => [id, i]));
  const rank = (id: string) => rankMap.get(id) ?? featuredIds.length;
  const listings: Listing[] = [...authoredCaseStudies, ...caseStudies].sort((a, b) => rank(a.id) - rank(b.id));
  let cachedPages: GeneratedCaseStudyPage[] | undefined;

  return {
    caseStudies, authoredCaseStudies,
    pageIdentities: [...caseStudies, ...authoredCaseStudies].map((cs) => createCaseStudyPageIdentity(caseStudyPagePath(cs))),
    featuredPagePaths: listings.filter((l) => rankMap.has(l.id)).map(caseStudyPagePath),
    get pages() {
      return cachedPages ??= [
        { outputPath: 'case-studies.html', html: renderIndexHtml(listings) },
        ...caseStudies.map((cs) => ({ outputPath: caseStudyPagePath(cs), html: renderCaseStudyHtml(cs) }))
      ];
    },
    artifactMetadataByCaseStudyId: new Map(caseStudies.map((cs) => [
      cs.id,
      cs.artifacts.filter((a) => a.id && a.title && a.href).map((a) => ({
        id: a.id, title: a.title, practiceArea: a.practiceArea, tags: a.tags,
        publicDescription: a.description, sourceArtifact: a.href, sourceType: a.sourceType,
        parentCaseStudy: cs.id, image: a.image
      }))
    ]))
  };
};
