import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import blogData from '../../assets/blog.json';
import { createPortfolioEvidenceWorkflow } from '../../scripts/portfolio/portfolio-evidence-workflow.ts';
import { createDom, importFresh, projectRoot, resetDom } from '../helpers/dom.mjs';

const blogPageSource = readFileSync(path.join(projectRoot, 'page-sources/blog.html'), 'utf8');
const portfolioPageSource = readFileSync(path.join(projectRoot, 'page-sources/portfolio.html'), 'utf8');
const portfolioSource = JSON.parse(readFileSync(path.join(projectRoot, 'assets/data/portfolio-source.json'), 'utf8'));
const proofSource = JSON.parse(readFileSync(path.join(projectRoot, 'assets/data/portfolio-proof-points.json'), 'utf8'));

const renderGeneratedBlogHtml = (publicationSource = blogData) => {
  const workflow = createPortfolioEvidenceWorkflow({
    portfolioPageSource,
    sitePageSources: [{ pagePath: 'blog.html', source: blogPageSource }],
    portfolioSource,
    proofSource,
    publicationSource,
    generatedFrom: 'assets/data/portfolio-source.json'
  });
  return workflow.outputs.find((output) => output.outputPath === 'blog.html').contents;
};

// happy-dom never loads images, so covers report as already failed unless marked
// as still loading, which matches what a browser shows while the script starts.
const createBlogPage = async ({ coversStillLoading = true, publicationSource = blogData } = {}) => {
  createDom(renderGeneratedBlogHtml(publicationSource), 'http://127.0.0.1/blog.html');
  globalThis.console = window.console;
  Object.defineProperty(window.HTMLImageElement.prototype, 'complete', { configurable: true, get: () => !coversStillLoading });
  const { initCurrentPage } = await importFresh('../../src/site/pages/page-router.ts');
  initCurrentPage();
};

afterEach(() => {
  resetDom();
});

describe('blog card rendering and Site Page Identity routing', () => {
  test('renders Medium posts with safe outbound links, images, and a single shared entry script', async () => {
    await createBlogPage();

    expect([...document.querySelectorAll('script')].map((script) => script.getAttribute('src'))).toEqual(['src/script.ts']);

    const cards = document.querySelectorAll('.blog-card');
    expect(cards.length).toBeGreaterThan(0);

    const firstCard = cards[0];
    expect(firstCard.querySelector('.blog-card-body > h3.blog-card-title')).toBeTruthy();
    expect(firstCard.closest('.blog-group').querySelector('h2').textContent).toBe('Learning, work, and wellbeing');
    const links = firstCard.querySelectorAll('a');
    expect(links.length).toBe(2);
    for (const link of links) {
      expect(link.href.startsWith('https://medium.com/')).toBe(true);
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
    }

    const image = firstCard.querySelector('img');
    expect(image).toBeTruthy();
    expect(['cdn-images-1.medium.com', 'miro.medium.com']).toContain(new URL(image.src).hostname);
    expect(image.loading).toBe('eager');
    expect(image.referrerPolicy).toBe('no-referrer');
    expect(image.getAttribute('fetchpriority')).toBe('high');
    // 400px cards on 1x screens take the smaller rendition; 2x screens and phones the 800px one.
    expect(image.getAttribute('srcset')).toMatch(/resize:fit:400\/format:webp\/.+ 400w, .+resize:fit:800\/format:webp\/.+ 800w$/);
    expect(image.getAttribute('sizes')).toBeTruthy();
    expect(document.querySelectorAll('img[loading="eager"]')).toHaveLength(1);
  });

  test('labels each post language and marks it for assistive technology', async () => {
    await createBlogPage();

    const cards = [...document.querySelectorAll('.blog-card')];
    const indonesian = cards.find((card) => card.lang === 'id');
    const english = cards.find((card) => card.lang === 'en');
    expect(indonesian.querySelector('.blog-card-language').textContent).toBe('Bahasa Indonesia');
    expect(english.querySelector('.blog-card-language').textContent).toBe('English');
    // The language label and call to action are site chrome, so they stay English.
    expect(indonesian.querySelector('.blog-card-language').lang).toBe('en');
    expect(indonesian.querySelector('.blog-card-cta').lang).toBe('en');
    expect(indonesian.querySelector('.blog-card-cta').textContent).toContain('opens Medium in a new tab');
  });

  test('shows two rows per topic and reveals the rest on request', async () => {
    await createBlogPage();

    for (const group of document.querySelectorAll('.blog-group')) {
      const cards = [...group.querySelectorAll('.blog-card')];
      const button = group.querySelector('.blog-show-more button');
      if (cards.length <= 6) {
        expect(button).toBeNull();
        continue;
      }
      expect(cards.filter((card) => !card.hidden)).toHaveLength(6);
      expect(button.textContent).toBe(`Show all ${cards.length} posts`);
      button.click();
      expect(cards.every((card) => !card.hidden)).toBe(true);
      expect(document.activeElement).toBe(cards[6].querySelector('.blog-card-title a'));
      expect(group.querySelector('.blog-show-more')).toBeNull();
    }
  });

  test('swaps a cover that fails to load for the empty media state', async () => {
    await createBlogPage();
    const media = document.querySelector('.blog-card-media');
    media.querySelector('img').dispatchEvent(new window.Event('error'));
    expect(media.classList.contains('blog-card-media-empty')).toBe(true);
    expect(media.querySelector('img')).toBeNull();
    expect(document.querySelectorAll('.blog-card-media img').length).toBeGreaterThan(0);
  });

  test('also swaps covers that failed before the script ran', async () => {
    await createBlogPage({ coversStillLoading: false });
    const media = [...document.querySelectorAll('.blog-card-media')];
    expect(media.length).toBeGreaterThan(0);
    expect(media.every((item) => item.classList.contains('blog-card-media-empty') && !item.querySelector('img'))).toBe(true);
  });

  test('renders an empty state when there are no publications', async () => {
    await createBlogPage({ publicationSource: [] });
    expect(document.getElementById('blog-cards').textContent).toBe('No publications found.');
  });

  test('does nothing when a blog page has no cards', async () => {
    createDom('<body data-page-kind="blog" data-page-path="blog.html"><main></main></body>', 'http://127.0.0.1/blog.html');
    globalThis.console = window.console;
    const { initCurrentPage } = await importFresh('../../src/site/pages/page-router.ts');
    expect(() => initCurrentPage()).not.toThrow();
  });
});
