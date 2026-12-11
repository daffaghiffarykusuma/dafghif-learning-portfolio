import { Window } from 'happy-dom';
import { DEFAULT_VISIBLE_COUNT, createPortfolioItemDiscoveryFacts, portfolioDiscoveryFilters } from '../../src/portfolio-discovery.ts';
import {
  ARTIFACT_PREVIEW_CARD_TRIGGER_CLASS,
  ARTIFACT_PREVIEW_TRIGGER_CLASS,
  createArtifactPreviewContract
} from '../../src/site/artifact-preview-policy.ts';
import { SITE_PAGE_KINDS } from '../../src/site/site-page-identity.ts';
import {
  BLOG_SHOW_ALL_ATTRIBUTE,
  PUBLICATION_LANGUAGES,
  PUBLICATION_TOPICS,
  createPublicationSourceFacts,
  sizeMediumImage,
  type Publication
} from '../../src/site/publication-source-facts.ts';
import {
  escapeHtml,
  parseSitePageSource,
  renderSitePage,
  renderSitePageSource,
  type SitePageSource
} from '../site/site-page-shell.ts';
import { IMAGE_SLOT_SIZES } from '../site/responsive-images.ts';
import {
  PORTFOLIO_ITEM_SCHEMA_VERSION,
  assertValidPortfolioItemSource,
  createPortfolioCatalogData,
  type PortfolioItem,
  type ValidatedPortfolioItemSource
} from './portfolio-item-source-validator.ts';
import { createAiContextPortfolioItem, practiceAreaProfiles } from './portfolio-context-inference.ts';
import type { CaseStudyArtifactMetadata } from './case-study-publication.ts';

type WorkflowPathKey = 'portfolioHtml' | 'catalogOutput' | 'aiContextOutput';
type PortfolioEvidenceOutputType =
  | 'portfolio-html'
  | 'catalog-json'
  | 'case-study-html'
  | 'ai-context-json'
  | 'site-page-html';

export type PortfolioEvidenceOutput =
  | { type: PortfolioEvidenceOutputType; pathKey: WorkflowPathKey; contents: string }
  | { type: PortfolioEvidenceOutputType; outputPath: string; contents: string };

export type PortfolioEvidenceWorkflowSummary = {
  renderedPortfolioItemCount: number;
  catalogPortfolioItemCount: number;
  aiContextPortfolioItemCount: number;
  caseStudyPageCount: number;
  /** Authored pages rendered through the Site Page Shell, including the portfolio page. */
  sitePageCount: number;
};

export type PortfolioEvidenceWorkflowResult = {
  outputs: PortfolioEvidenceOutput[];
  summary: PortfolioEvidenceWorkflowSummary;
};

export type PortfolioEvidenceWorkflowInput = {
  /** The portfolio Site Page Source: front matter plus a listing template with an empty card grid. */
  portfolioPageSource: string;
  /** Every other authored Site Page Source; each becomes a root page through the Site Page Shell. */
  sitePageSources?: readonly SitePageSource[];
  portfolioSource: unknown;
  proofSource: unknown;
  /** Optional already-validated source so callers avoid re-validating on freshness checks. */
  validatedSource?: ValidatedPortfolioItemSource;
  /** Blog publications (`assets/blog.json`), rendered into the blog page's `#blog-cards`. */
  publicationSource?: unknown;
  generatedFrom: string;
  catalogGeneratedFrom?: string;
  generatedAt?: string;
};

const jsonOutput = (data: unknown) => `${JSON.stringify(data, null, 2)}\n`;

const PORTFOLIO_PAGE_PATH = 'portfolio.html';

// The template is parsed fresh on every run and output is never read back,
// so regenerating is idempotent.
const createPortfolioDocument = (content: string) => {
  const window = new Window();
  window.SyntaxError = window.SyntaxError || SyntaxError;
  window.document.write(`<!DOCTYPE html><html><body>${content}</body></html>`);
  window.document.close();
  return window.document;
};

// Each blog topic opens with two rows; the rest wait behind a "Show all" control.
const INITIAL_POSTS_PER_GROUP = 6;
const BLOG_CARD_IMAGE_WIDTHS = [400, 800];
const BLOG_CARDS_CONTAINER = /<([a-z][a-z0-9-]*)([^>]*\bid=["']blog-cards["'][^>]*)>([\s\S]*?)<\/\1>/i;

const renderMediumLink = (href: string, text: string, { className = '', lang = '', arrow = false } = {}) => {
  const attrs = [
    `href="${escapeHtml(href)}"`,
    'target="_blank"',
    'rel="noopener noreferrer"',
    className ? `class="${escapeHtml(className)}"` : '',
    lang ? `lang="${escapeHtml(lang)}"` : ''
  ].filter(Boolean).join(' ');
  const icon = arrow ? '<span class="blog-card-cta-icon" aria-hidden="true">↗</span>' : '';
  return `<a ${attrs}>${escapeHtml(text)}${icon}<span class="sr-only"> (opens Medium in a new tab)</span></a>`;
};

const renderPublicationCardHtml = (post: Publication, eager: boolean, hidden: boolean) => {
  const { title, url, image, description, language } = post;
  const media = image
    ? `<div class="blog-card-media"><img src="${escapeHtml(image)}" srcset="${escapeHtml(BLOG_CARD_IMAGE_WIDTHS.map((width) => `${sizeMediumImage(image, width)} ${width}w`).join(', '))}" sizes="${escapeHtml(IMAGE_SLOT_SIZES.threeColumnCard)}" alt="${escapeHtml(title)}" loading="${eager ? 'eager' : 'lazy'}"${eager ? ' fetchpriority="high"' : ''} decoding="async" referrerpolicy="no-referrer" width="800" height="450"></div>`
    : '';
  const languageLabel = language
    ? `<p class="blog-card-language" lang="en">${escapeHtml(PUBLICATION_LANGUAGES[language])}</p>`
    : '';
  const desc = description ? `<p class="blog-card-desc">${escapeHtml(description)}</p>` : '';
  const attrs = [
    'class="blog-card"',
    language ? `lang="${escapeHtml(language)}"` : '',
    hidden ? 'hidden' : ''
  ].filter(Boolean).join(' ');

  return `<article ${attrs}>${media}<div class="blog-card-body">${languageLabel}<h3 class="blog-card-title">${renderMediumLink(url, title)}</h3>${desc}</div><div class="blog-card-footer">${renderMediumLink(url, 'Read on Medium', { className: 'blog-card-cta', lang: 'en', arrow: true })}</div></article>`;
};

const renderPublicationCardsHtml = (posts: readonly Publication[]): string => {
  if (!posts.length) return '<p>No publications found.</p>';

  // Group posts by topic, in topic order, so learning writing leads.
  const groups = PUBLICATION_TOPICS
    .map((topic) => ({ ...topic, posts: posts.filter((post) => post.topic === topic.value) }))
    .filter((group) => group.posts.length);

  const jumpLinks = groups.length > 1
    ? `<nav class="blog-topic-links" aria-label="Blog topics">${groups.map(({ value, label, posts: groupPosts }) => `<a href="#blog-topic-${escapeHtml(value)}">${escapeHtml(`${label} (${groupPosts.length})`)}</a>`).join('')}</nav>`
    : '';

  // Only the first cover image is fetched eagerly: it is the page's largest first-viewport element.
  let eagerImageUsed = false;
  const sections = groups.map(({ value, label, posts: groupPosts }) => {
    const headingId = `blog-topic-${value}-heading`;
    const gridId = `blog-topic-${value}-posts`;
    const cards = groupPosts.map((post, index) => {
      const eager = !eagerImageUsed && Boolean(post.image);
      if (eager) eagerImageUsed = true;
      return renderPublicationCardHtml(post, eager, index >= INITIAL_POSTS_PER_GROUP);
    }).join('');
    const showMore = groupPosts.length > INITIAL_POSTS_PER_GROUP
      ? `<div class="blog-show-more"><button type="button" class="secondary-cta" aria-controls="${escapeHtml(gridId)}" ${BLOG_SHOW_ALL_ATTRIBUTE}>Show all ${groupPosts.length} posts</button></div>`
      : '';
    return `<section class="blog-group" id="blog-topic-${escapeHtml(value)}" aria-labelledby="${escapeHtml(headingId)}"><h2 class="blog-group-title" id="${escapeHtml(headingId)}">${escapeHtml(label)}</h2><div class="grid blog-card-grid" id="${escapeHtml(gridId)}">${cards}</div>${showMore}</section>`;
  }).join('');

  return `${jumpLinks}${sections}`;
};

// The blog page ships its cards in the HTML so the first cover image is found by
// the browser's preload scanner instead of after a script runs.
const renderBlogPage = (pageSource: SitePageSource, publicationSource: unknown) => {
  const page = parseSitePageSource(pageSource);
  const { publications, failures } = createPublicationSourceFacts(publicationSource, { sourceName: 'assets/blog.json' });
  if (failures.length) throw new Error(failures.join('\n'));
  const match = page.content.match(BLOG_CARDS_CONTAINER);
  if (!match) throw new Error(`${pageSource.pagePath}: blog Site Page Source has no #blog-cards container`);
  if (match[3].trim()) throw new Error(`${pageSource.pagePath}: the #blog-cards template must be empty; cards are generated`);
  const cardsHtml = renderPublicationCardsHtml(publications);
  const content = page.content.replace(
    BLOG_CARDS_CONTAINER,
    (_, tag: string, attrs: string) => `<${tag}${attrs}>${cardsHtml}</${tag}>`
  );
  return renderSitePage({ ...page, content });
};

const renderPortfolioDiscoveryControls = (document: ReturnType<typeof createPortfolioDocument>) => {
  const buttons = document.querySelector('#portfolio-item-filters');
  if (buttons) {
    buttons.replaceChildren(...portfolioDiscoveryFilters.primaryAreas.map(({ value, label }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = value === 'all' ? 'filter-button active' : 'filter-button';
      button.dataset.filter = value;
      button.textContent = label;
      return button;
    }));
  }
  for (const [selector, options] of [
    ['#portfolio-area-filter', portfolioDiscoveryFilters.secondaryAreas],
    ['#portfolio-more-filter', [{ value: '', label: 'All topics' }, ...portfolioDiscoveryFilters.topics]]
  ] as const) {
    document.querySelector(selector)?.replaceChildren(...options.map(({ value, label }) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      return option;
    }));
  }
};

const renderPortfolioItemCard = (
  document: ReturnType<typeof createPortfolioDocument>,
  portfolioItem: PortfolioItem,
  index = 0
) => {
  const item = portfolioItem;
  const discovery = createPortfolioItemDiscoveryFacts(item);
  const previewContract = item.sourceType === 'case-study-page' ? null : createArtifactPreviewContract({
    sourceArtifact: item.sourceArtifact,
    sourceType: item.sourceType
  });
  const createReviewControl = (className: string) => {
    if (!previewContract) {
      const link = document.createElement('a');
      link.className = className;
      link.href = item.portfolioItemUrl;
      return link;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `${className} ${ARTIFACT_PREVIEW_CARD_TRIGGER_CLASS}`;
    button.setAttribute('aria-haspopup', 'dialog');
    return button;
  };
  const card = document.createElement('div');
  card.className = 'card portfolio-item';
  card.id = item.id;
  card.dataset.category = discovery.categories;
  card.dataset.format = item.sourceType;
  // Match Portfolio Discovery's default view: cards past the first batch start
  // hidden, so the browser never lays out or lazy-loads thumbnails for cards the
  // script would hide on load. Discovery reveals them for filters and "Show more".
  if (index >= DEFAULT_VISIBLE_COUNT) card.hidden = true;

  const imageWrapper = document.createElement('div');
  imageWrapper.className = item.image.kind ? 'card-image card-image-photo' : 'card-image';
  const imageLink = createReviewControl('portfolio-item-thumbnail-link');
  const image = document.createElement('img');
  image.src = item.image.src;
  image.alt = item.image.alt || item.title;
  image.decoding = 'async';
  image.sizes = IMAGE_SLOT_SIZES.threeColumnCard;
  image.loading = index === 0 ? 'eager' : 'lazy';
  if (index === 0) {
    image.setAttribute('fetchpriority', 'high');
    image.width = 660;
    image.height = 400;
  }
  imageLink.append(image);
  imageWrapper.append(imageLink);

  const content = document.createElement('div');
  content.className = 'card-content';
  const title = document.createElement('h2');
  const titleLink = createReviewControl('portfolio-item-title-link');
  titleLink.textContent = item.title;
  title.append(titleLink);

  const practiceLabel = document.createElement('span');
  practiceLabel.className = 'portfolio-item-practice-label';
  const practiceLink = document.createElement('a');
  practiceLink.href = discovery.practiceAreaHref;
  practiceLink.textContent = discovery.practiceAreaLabel;
  practiceLabel.append(practiceLink);

  const description = document.createElement('p');
  description.textContent = item.description;
  const metadata = document.createElement('p');
  metadata.className = 'portfolio-item-meta';
  const format = item.sourceType === 'pdf' ? 'PDF' : item.sourceType === 'case-study-page' ? 'Case study' : 'HTML preview';
  metadata.textContent = [format, item.audience].filter(Boolean).join(' · ');

  const proof = document.createElement('p');
  proof.className = 'portfolio-item-proof';
  proof.textContent = item.proof.visibleProofLine;

  const actions = document.createElement('div');
  actions.className = 'card-actions';
  const discussLink = document.createElement('a');
  discussLink.className = 'portfolio-discuss-link';
  discussLink.href = item.discussUrl;
  discussLink.textContent = 'Discuss this work';
  if (item.sourceType === 'case-study-page') {
    const caseStudyLink = document.createElement('a');
    caseStudyLink.className = 'view-details-button portfolio-review-action';
    caseStudyLink.href = item.sourceArtifact;
    caseStudyLink.textContent = 'Read case study';
    actions.append(caseStudyLink, discussLink);
  } else {
    const detailsButton = document.createElement('button');
    detailsButton.className = `${ARTIFACT_PREVIEW_TRIGGER_CLASS} portfolio-review-action`;
    detailsButton.type = 'button';
    detailsButton.textContent = item.sourceType === 'pdf'
      ? 'Preview PDF'
      : 'Open interactive preview';
    for (const [attribute, value] of Object.entries(previewContract?.triggerAttributes || {})) {
      if (value) detailsButton.setAttribute(attribute, value);
    }
    actions.append(detailsButton, discussLink);
  }

  // Every card reads in the same order so reviewers can compare them at a glance.
  content.append(practiceLabel, title, description);
  if ([...item.proof.workQuality, ...item.proof.impact].some((entry) => entry.confidence === 'direct')) {
    content.append(proof);
  }
  content.append(metadata, actions);
  card.append(imageWrapper, content);
  return card;
};

const renderPortfolioItemCards = (
  document: ReturnType<typeof createPortfolioDocument>,
  portfolioItems: PortfolioItem[]
): number => {
  const grid = document.querySelector('.portfolio-items-grid');
  if (!grid) throw new Error(`${PORTFOLIO_PAGE_PATH}: Site Page Source has no .portfolio-items-grid for Portfolio Item cards`);
  if (grid.children.length) {
    throw new Error(`${PORTFOLIO_PAGE_PATH}: the .portfolio-items-grid template must be empty; cards are generated`);
  }
  grid.replaceChildren(...portfolioItems.map((item, index) => renderPortfolioItemCard(document, item, index)));
  return portfolioItems.length;
};

const createPortfolioAiContextData = ({
  portfolioItems,
  artifactMetadataByCaseStudyId,
  generatedFrom,
  generatedAt
}: {
  portfolioItems: PortfolioItem[];
  artifactMetadataByCaseStudyId: Map<string, CaseStudyArtifactMetadata[]>;
  generatedFrom: string;
  generatedAt: string;
}) => {
  const aiContextItems = portfolioItems.map(createAiContextPortfolioItem);
  const portfolioItemsWithCaseArtifacts = aiContextItems.map((item) => {
    const caseStudyArtifacts = artifactMetadataByCaseStudyId.get(item.id) || [];
    return caseStudyArtifacts.length ? { ...item, caseStudyArtifacts } : item;
  });
  const caseStudyArtifactCount = [...artifactMetadataByCaseStudyId.values()]
    .reduce((count, artifacts) => count + artifacts.length, 0);

  return {
    schemaVersion: PORTFOLIO_ITEM_SCHEMA_VERSION,
    generatedFrom,
    generatedAt,
    owner: 'Daffa Ghiffary Kusuma',
    positioning:
      'Learning Designer and Program Manager focused on competency-based training, learning assets, evaluation systems, mentoring, and learning analytics.',
    usage:
      'Use this file as AI-readable context for tailored CVs, cover letters, recruiter summaries, and portfolio item matching when the original portfolio artifacts are unavailable.',
    evidenceNote:
      'Portfolio item titles, practice areas, descriptions, tags, source artifact paths, proof points, and outcome evidence are read from structured portfolio sources. Outcome evidence is limited to direct Proof Point impact entries. Role, audience, deliverables, skills, tools, AI hints, and CV bullets may include inferred fields and should be refined when exact Portfolio Item details are available.',
    portfolioItemCount: aiContextItems.length,
    caseStudyArtifactCount,
    practiceAreaProfiles,
    portfolioItems: portfolioItemsWithCaseArtifacts
  };
};

export const createPortfolioEvidenceWorkflow = ({
  portfolioPageSource,
  sitePageSources = [],
  portfolioSource,
  proofSource,
  validatedSource: prevalidatedSource,
  publicationSource = { posts: [] },
  generatedFrom,
  catalogGeneratedFrom = 'assets/data/portfolio-items.json',
  generatedAt = new Date().toISOString()
}: PortfolioEvidenceWorkflowInput): PortfolioEvidenceWorkflowResult => {
  const validatedSource = prevalidatedSource ?? assertValidPortfolioItemSource({
    portfolioSource,
    proofSource
  });
  const portfolioItems = validatedSource.portfolioItems;
  const portfolioPage = parseSitePageSource({ pagePath: PORTFOLIO_PAGE_PATH, source: portfolioPageSource });
  if (portfolioPage.identity.kind !== SITE_PAGE_KINDS.portfolio) {
    throw new Error(`${PORTFOLIO_PAGE_PATH}: Site Page Source kind must be "${SITE_PAGE_KINDS.portfolio}"`);
  }
  const document = createPortfolioDocument(portfolioPage.content);
  renderPortfolioDiscoveryControls(document);
  const renderedPortfolioItemCount = renderPortfolioItemCards(document, portfolioItems);
  const catalogData = createPortfolioCatalogData({
    generatedFrom,
    generatedAt,
    portfolioItems
  });
  const caseStudyPublication = validatedSource.caseStudyPublication;
  const caseStudyPages = caseStudyPublication.pages;
  const aiContextData = createPortfolioAiContextData({
    portfolioItems,
    artifactMetadataByCaseStudyId: caseStudyPublication.artifactMetadataByCaseStudyId,
    generatedFrom: catalogGeneratedFrom,
    generatedAt
  });

  const outputs: PortfolioEvidenceOutput[] = [
    {
      type: 'portfolio-html',
      pathKey: 'portfolioHtml',
      contents: renderSitePage({ ...portfolioPage, content: document.body.innerHTML })
    },
    {
      type: 'catalog-json',
      pathKey: 'catalogOutput',
      contents: jsonOutput(catalogData)
    },
    ...caseStudyPages.map((page): PortfolioEvidenceOutput => ({
      type: 'case-study-html',
      outputPath: page.outputPath,
      contents: page.html
    })),
    {
      type: 'ai-context-json',
      pathKey: 'aiContextOutput',
      contents: jsonOutput(aiContextData)
    },
    ...sitePageSources.map((pageSource): PortfolioEvidenceOutput => ({
      type: 'site-page-html',
      outputPath: pageSource.pagePath,
      contents: parseSitePageSource(pageSource).identity.kind === SITE_PAGE_KINDS.blog
        ? renderBlogPage(pageSource, publicationSource)
        : renderSitePageSource(pageSource)
    }))
  ];

  const claimedPaths = new Set<string>([PORTFOLIO_PAGE_PATH]);
  for (const output of outputs) {
    if (!('outputPath' in output)) continue;
    if (claimedPaths.has(output.outputPath)) {
      throw new Error(`${output.outputPath}: generated by more than one source; a Site Page Source cannot replace a generated page`);
    }
    claimedPaths.add(output.outputPath);
  }

  return {
    outputs,
    summary: {
      renderedPortfolioItemCount,
      catalogPortfolioItemCount: portfolioItems.length,
      aiContextPortfolioItemCount: portfolioItems.length,
      caseStudyPageCount: caseStudyPages.length,
      sitePageCount: sitePageSources.length + 1
    }
  };
};
