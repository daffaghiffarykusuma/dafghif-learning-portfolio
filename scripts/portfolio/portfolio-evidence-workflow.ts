import { DEFAULT_VISIBLE_COUNT, createPortfolioItemDiscoveryFacts, portfolioDiscoveryFilters } from '../../src/portfolio-discovery.ts';
import { ARTIFACT_PREVIEW_CARD_TRIGGER_CLASS, ARTIFACT_PREVIEW_TRIGGER_CLASS, createArtifactPreviewContract } from '../../src/site/artifact-preview-policy.ts';
import { SITE_PAGE_KINDS } from '../../src/site/site-page-identity.ts';
import { BLOG_SHOW_ALL_ATTRIBUTE, PUBLICATION_LANGUAGES, PUBLICATION_TOPICS, createPublicationSourceFacts, sizeMediumImage, type Publication } from '../../src/site/publication-source-facts.ts';
import { escapeHtml, parseSitePageSource, renderSitePage, renderSitePageSource, type SitePageSource } from '../site/site-page-shell.ts';
import { IMAGE_SLOT_SIZES } from '../site/responsive-images.ts';
import { PORTFOLIO_ITEM_SCHEMA_VERSION, assertValidPortfolioItemSource, createPortfolioCatalogData, type PortfolioItem, type ValidatedPortfolioItemSource } from './portfolio-item-source-validator.ts';
import { createAiContextPortfolioItem, practiceAreaProfiles } from './portfolio-context-inference.ts';

type WorkflowPathKey = 'portfolioHtml' | 'catalogOutput' | 'aiContextOutput';
type OutputType = 'portfolio-html' | 'catalog-json' | 'case-study-html' | 'ai-context-json' | 'site-page-html';
export type PortfolioEvidenceOutput =
  | { type: OutputType; pathKey: WorkflowPathKey; contents: string }
  | { type: OutputType; outputPath: string; contents: string };
export type PortfolioEvidenceWorkflowSummary = {
  renderedPortfolioItemCount: number; catalogPortfolioItemCount: number;
  aiContextPortfolioItemCount: number; caseStudyPageCount: number; sitePageCount: number;
};
export type PortfolioEvidenceWorkflowResult = { outputs: PortfolioEvidenceOutput[]; summary: PortfolioEvidenceWorkflowSummary };
export type PortfolioEvidenceWorkflowInput = {
  portfolioPageSource: string; sitePageSources?: readonly SitePageSource[];
  portfolioSource: unknown; proofSource: unknown; validatedSource?: ValidatedPortfolioItemSource;
  publicationSource?: unknown; generatedFrom: string; catalogGeneratedFrom?: string; generatedAt?: string;
};

const PORTFOLIO_PAGE_PATH = 'portfolio.html';
const INITIAL_POSTS_PER_GROUP = 6;
const BLOG_CARDS_RE = /<([a-z][a-z0-9-]*)([^>]*\bid=["']blog-cards["'][^>]*)>([\s\S]*?)<\/\1>/i;
const FILTERS_SLOT_RE = /(<div\b[^>]*\bid=["']portfolio-item-filters["'][^>]*>)[\s\S]*?(<\/div>)/i;
const AREA_SLOT_RE = /(<select\b[^>]*\bid=["']portfolio-area-filter["'][^>]*>)[\s\S]*?(<\/select>)/i;
const MORE_SLOT_RE = /(<select\b[^>]*\bid=["']portfolio-more-filter["'][^>]*>)[\s\S]*?(<\/select>)/i;
const PORTFOLIO_GRID_OPEN_RE = /<div\b[^>]*\bclass=["'][^"']*\bportfolio-items-grid\b[^"']*["'][^>]*>/i;

const jsonOutput = (data: unknown) => `${JSON.stringify(data, null, 2)}\n`;
const PRIMARY_BUTTONS_HTML = portfolioDiscoveryFilters.primaryAreas.map(({ value, label }) =>
  `<button type="button" class="${value === 'all' ? 'filter-button active' : 'filter-button'}" data-filter="${escapeHtml(value)}">${escapeHtml(label)}</button>`
).join('');
const optionsHtml = (opts: readonly { value: string; label: string }[]) =>
  opts.map(({ value, label }) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('');
const SECONDARY_AREA_OPTIONS_HTML = optionsHtml(portfolioDiscoveryFilters.secondaryAreas);
const TOPIC_OPTIONS_HTML = optionsHtml([{ value: '', label: 'All topics' }, ...portfolioDiscoveryFilters.topics]);

const renderMediumLink = (href: string, text: string, className = '', lang = '', arrow = false) => {
  const attrs = [`href="${escapeHtml(href)}"`, 'target="_blank"', 'rel="noopener noreferrer"', className ? `class="${escapeHtml(className)}"` : '', lang ? `lang="${escapeHtml(lang)}"` : ''].filter(Boolean).join(' ');
  return `<a ${attrs}>${escapeHtml(text)}${arrow ? '<span class="blog-card-cta-icon" aria-hidden="true">↗</span>' : ''}<span class="sr-only"> (opens Medium in a new tab)</span></a>`;
};

const renderBlogPage = (pageSource: SitePageSource, publicationSource: unknown) => {
  const page = parseSitePageSource(pageSource);
  const { publications, failures } = createPublicationSourceFacts(publicationSource, { sourceName: 'assets/blog.json' });
  if (failures.length) throw new Error(failures.join('\n'));
  const match = page.content.match(BLOG_CARDS_RE);
  if (!match) throw new Error(`${pageSource.pagePath}: blog Site Page Source has no #blog-cards container`);
  if (match[3].trim()) throw new Error(`${pageSource.pagePath}: the #blog-cards template must be empty; cards are generated`);

  let cardsHtml = '<p>No publications found.</p>';
  if (publications.length) {
    const groups = PUBLICATION_TOPICS.map((t) => ({ ...t, posts: publications.filter((p) => p.topic === t.value) })).filter((g) => g.posts.length);
    const jump = groups.length > 1 ? `<nav class="blog-topic-links" aria-label="Blog topics">${groups.map(({ value, label, posts }) => `<a href="#blog-topic-${escapeHtml(value)}">${escapeHtml(`${label} (${posts.length})`)}</a>`).join('')}</nav>` : '';
    let eagerUsed = false;
    const renderPost = (post: Publication, eager: boolean, hidden: boolean) => {
      const media = post.image ? `<div class="blog-card-media"><img src="${escapeHtml(post.image)}" srcset="${escapeHtml([400, 800].map((w) => `${sizeMediumImage(post.image, w)} ${w}w`).join(', '))}" sizes="${escapeHtml(IMAGE_SLOT_SIZES.threeColumnCard)}" alt="${escapeHtml(post.title)}" loading="${eager ? 'eager' : 'lazy'}"${eager ? ' fetchpriority="high"' : ''} decoding="async" referrerpolicy="no-referrer" width="800" height="450"></div>` : '';
      const lang = post.language ? `<p class="blog-card-language" lang="en">${escapeHtml(PUBLICATION_LANGUAGES[post.language])}</p>` : '';
      const desc = post.description ? `<p class="blog-card-desc">${escapeHtml(post.description)}</p>` : '';
      const attrs = ['class="blog-card"', post.language ? `lang="${escapeHtml(post.language)}"` : '', hidden ? 'hidden' : ''].filter(Boolean).join(' ');
      return `<article ${attrs}>${media}<div class="blog-card-body">${lang}<h3 class="blog-card-title">${renderMediumLink(post.url, post.title)}</h3>${desc}</div><div class="blog-card-footer">${renderMediumLink(post.url, 'Read on Medium', 'blog-card-cta', 'en', true)}</div></article>`;
    };
    const sections = groups.map(({ value, label, posts }) => {
      const headingId = `blog-topic-${value}-heading`, gridId = `blog-topic-${value}-posts`;
      const cards = posts.map((post, i) => {
        const eager = !eagerUsed && Boolean(post.image);
        if (eager) eagerUsed = true;
        return renderPost(post, eager, i >= INITIAL_POSTS_PER_GROUP);
      }).join('');
      const more = posts.length > INITIAL_POSTS_PER_GROUP ? `<div class="blog-show-more"><button type="button" class="secondary-cta" aria-controls="${escapeHtml(gridId)}" ${BLOG_SHOW_ALL_ATTRIBUTE}>Show all ${posts.length} posts</button></div>` : '';
      return `<section class="blog-group" id="blog-topic-${escapeHtml(value)}" aria-labelledby="${escapeHtml(headingId)}"><h2 class="blog-group-title" id="${escapeHtml(headingId)}">${escapeHtml(label)}</h2><div class="grid blog-card-grid" id="${escapeHtml(gridId)}">${cards}</div>${more}</section>`;
    }).join('');
    cardsHtml = `${jump}${sections}`;
  }
  return renderSitePage({ ...page, content: page.content.replace(BLOG_CARDS_RE, (_, tag: string, attrs: string) => `<${tag}${attrs}>${cardsHtml}</${tag}>`) });
};

// Pure string template rendering replaces happy-dom DOM construction (>100x faster).
const renderPortfolioCardHtml = (item: PortfolioItem, index: number) => {
  const discovery = createPortfolioItemDiscoveryFacts(item);
  const preview = item.sourceType === 'case-study-page' ? null : createArtifactPreviewContract({ sourceArtifact: item.sourceArtifact, sourceType: item.sourceType });
  const control = (cls: string, inner: string) => preview
    ? `<button type="button" class="${cls} ${ARTIFACT_PREVIEW_CARD_TRIGGER_CLASS}" aria-haspopup="dialog">${inner}</button>`
    : `<a class="${cls}" href="${escapeHtml(item.portfolioItemUrl)}">${inner}</a>`;
  const imgAttrs = index === 0 ? ' loading="eager" fetchpriority="high" width="660" height="400"' : ' loading="lazy"';
  const hasDirectProof = [...item.proof.workQuality, ...item.proof.impact].some((e) => e.confidence === 'direct');
  const format = item.sourceType === 'pdf' ? 'PDF' : item.sourceType === 'case-study-page' ? 'Case study' : 'HTML preview';
  const meta = [format, item.audience].filter(Boolean).join(' · ');
  const primaryAction = item.sourceType === 'case-study-page'
    ? `<a class="view-details-button portfolio-review-action" href="${escapeHtml(item.sourceArtifact)}">Read case study</a>`
    : `<button class="${ARTIFACT_PREVIEW_TRIGGER_CLASS} portfolio-review-action" type="button"${Object.entries(preview?.triggerAttributes || {}).filter(([, v]) => v).map(([k, v]) => ` ${k}="${escapeHtml(v)}"`).join('')}>${item.sourceType === 'pdf' ? 'Preview PDF' : 'Open interactive preview'}</button>`;

  return `<div class="card portfolio-item" id="${escapeHtml(item.id)}" data-category="${escapeHtml(discovery.categories)}" data-format="${escapeHtml(item.sourceType)}"${index >= DEFAULT_VISIBLE_COUNT ? ' hidden=""' : ''}>`
    + `<div class="${item.image.kind ? 'card-image card-image-photo' : 'card-image'}">${control('portfolio-item-thumbnail-link', `<img src="${escapeHtml(item.image.src)}" alt="${escapeHtml(item.image.alt || item.title)}" decoding="async" sizes="${escapeHtml(IMAGE_SLOT_SIZES.threeColumnCard)}"${imgAttrs}>`)}</div>`
    + `<div class="card-content"><span class="portfolio-item-practice-label"><a href="${escapeHtml(discovery.practiceAreaHref)}">${escapeHtml(discovery.practiceAreaLabel)}</a></span>`
    + `<h2>${control('portfolio-item-title-link', escapeHtml(item.title))}</h2><p>${escapeHtml(item.description)}</p>`
    + `${hasDirectProof ? `<p class="portfolio-item-proof">${escapeHtml(item.proof.visibleProofLine)}</p>` : ''}`
    + `<p class="portfolio-item-meta">${escapeHtml(meta)}</p>`
    + `<div class="card-actions">${primaryAction}<a class="portfolio-discuss-link" href="${escapeHtml(item.discussUrl)}">Discuss this work</a></div></div></div>`;
};

const renderPortfolioContent = (template: string, items: PortfolioItem[]) => {
  const html = template
    .replace(FILTERS_SLOT_RE, `$1${PRIMARY_BUTTONS_HTML}$2`)
    .replace(AREA_SLOT_RE, `$1${SECONDARY_AREA_OPTIONS_HTML}$2`)
    .replace(MORE_SLOT_RE, `$1${TOPIC_OPTIONS_HTML}$2`);

  const gridMatch = PORTFOLIO_GRID_OPEN_RE.exec(html);
  if (!gridMatch) throw new Error(`${PORTFOLIO_PAGE_PATH}: Site Page Source has no .portfolio-items-grid for Portfolio Item cards`);
  const afterOpen = gridMatch.index + gridMatch[0].length;
  const closeMatch = /^\s*<\/div>/i.exec(html.slice(afterOpen));
  if (!closeMatch) throw new Error(`${PORTFOLIO_PAGE_PATH}: the .portfolio-items-grid template must be empty; cards are generated`);
  return `${html.slice(0, afterOpen)}${items.map(renderPortfolioCardHtml).join('')}${html.slice(afterOpen + closeMatch[0].length - 6)}`;
};

export const createPortfolioEvidenceWorkflow = ({
  portfolioPageSource, sitePageSources = [], portfolioSource, proofSource,
  validatedSource: prevalidated, publicationSource = { posts: [] },
  generatedFrom, catalogGeneratedFrom = 'assets/data/portfolio-items.json', generatedAt = new Date().toISOString()
}: PortfolioEvidenceWorkflowInput): PortfolioEvidenceWorkflowResult => {
  const validated = prevalidated ?? assertValidPortfolioItemSource({ portfolioSource, proofSource });
  const { portfolioItems, caseStudyPublication: pub } = validated;
  const portfolioPage = parseSitePageSource({ pagePath: PORTFOLIO_PAGE_PATH, source: portfolioPageSource });
  if (portfolioPage.identity.kind !== SITE_PAGE_KINDS.portfolio)
    throw new Error(`${PORTFOLIO_PAGE_PATH}: Site Page Source kind must be "${SITE_PAGE_KINDS.portfolio}"`);

  const caseStudyPages = pub.pages;
  const aiItems = portfolioItems.map(createAiContextPortfolioItem).map((item) => {
    const arts = pub.artifactMetadataByCaseStudyId.get(item.id);
    return arts?.length ? { ...item, caseStudyArtifacts: arts } : item;
  });
  const caseStudyArtifactCount = [...pub.artifactMetadataByCaseStudyId.values()].reduce((n, a) => n + a.length, 0);
  const aiContextData = {
    schemaVersion: PORTFOLIO_ITEM_SCHEMA_VERSION, generatedFrom: catalogGeneratedFrom, generatedAt,
    owner: 'Daffa Ghiffary Kusuma',
    positioning: 'Learning Designer and Program Manager focused on competency-based training, learning assets, evaluation systems, mentoring, and learning analytics.',
    usage: 'Use this file as AI-readable context for tailored CVs, cover letters, recruiter summaries, and portfolio item matching when the original portfolio artifacts are unavailable.',
    evidenceNote: 'Portfolio item titles, practice areas, descriptions, tags, source artifact paths, proof points, and outcome evidence are read from structured portfolio sources. Outcome evidence is limited to direct Proof Point impact entries. Role, audience, deliverables, skills, tools, AI hints, and CV bullets may include inferred fields and should be refined when exact Portfolio Item details are available.',
    portfolioItemCount: aiItems.length, caseStudyArtifactCount, practiceAreaProfiles, portfolioItems: aiItems
  };

  const outputs: PortfolioEvidenceOutput[] = [
    { type: 'portfolio-html', pathKey: 'portfolioHtml', contents: renderSitePage({ ...portfolioPage, content: renderPortfolioContent(portfolioPage.content, portfolioItems) }) },
    { type: 'catalog-json', pathKey: 'catalogOutput', contents: jsonOutput(createPortfolioCatalogData({ generatedFrom, generatedAt, portfolioItems })) },
    ...caseStudyPages.map((p): PortfolioEvidenceOutput => ({ type: 'case-study-html', outputPath: p.outputPath, contents: p.html })),
    { type: 'ai-context-json', pathKey: 'aiContextOutput', contents: jsonOutput(aiContextData) },
    ...sitePageSources.map((ps): PortfolioEvidenceOutput => ({
      type: 'site-page-html', outputPath: ps.pagePath,
      contents: parseSitePageSource(ps).identity.kind === SITE_PAGE_KINDS.blog ? renderBlogPage(ps, publicationSource) : renderSitePageSource(ps)
    }))
  ];

  const claimed = new Set<string>([PORTFOLIO_PAGE_PATH]);
  for (const out of outputs) {
    if (!('outputPath' in out)) continue;
    if (claimed.has(out.outputPath)) throw new Error(`${out.outputPath}: generated by more than one source; a Site Page Source cannot replace a generated page`);
    claimed.add(out.outputPath);
  }
  return {
    outputs,
    summary: {
      renderedPortfolioItemCount: portfolioItems.length, catalogPortfolioItemCount: portfolioItems.length,
      aiContextPortfolioItemCount: portfolioItems.length, caseStudyPageCount: caseStudyPages.length,
      sitePageCount: sitePageSources.length + 1
    }
  };
};
