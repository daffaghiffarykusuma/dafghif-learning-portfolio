import { initPortfolioDiscovery } from '../../portfolio-discovery.ts';
import { initEngagementInquiryJourney } from '../engagement-inquiry-journey.ts';
import { initNavigation } from '../navigation.ts';
import { initCopyButtons } from '../page-enhancements.ts';
import { BLOG_SHOW_ALL_ATTRIBUTE } from '../publication-source-facts.ts';
import {
    createCaseStudyArtifactPreviewExperience,
    createPortfolioItemPreviewExperience
} from '../artifact-preview-experience.ts';
import { SITE_PAGE_KINDS, isCaseStudyPageIdentity, readPageIdentity } from '../site-page-identity.ts';

// Blog cards arrive pre-rendered in blog.html. Browser behavior reveals a
// topic's remaining posts on request and swaps failed Medium covers cleanly.
function initBlogPage(root: Document = document) {
    root.querySelectorAll<HTMLButtonElement>(`button[${BLOG_SHOW_ALL_ATTRIBUTE}]`).forEach((button) => {
        const grid = root.getElementById(button.getAttribute('aria-controls') || '');
        if (!grid) return;
        button.addEventListener('click', () => {
            const hiddenCards = [...grid.querySelectorAll<HTMLElement>('.blog-card[hidden]')];
            hiddenCards.forEach((card) => { card.hidden = false; });
            // Move focus to the first newly shown post so keyboard users continue in place.
            hiddenCards[0]?.querySelector<HTMLAnchorElement>('.blog-card-title a')?.focus();
            button.closest('.blog-show-more')?.remove();
        });
    });

    root.querySelectorAll<HTMLImageElement>('.blog-card-media img').forEach((image) => {
        const fallBack = () => {
            image.closest('.blog-card-media')?.classList.add('blog-card-media-empty');
            image.remove();
        };
        if (image.complete && image.naturalWidth === 0 && image.currentSrc) fallBack();
        else image.addEventListener('error', fallBack, { once: true });
    });
}

// Site Page Identity, serialized onto <body> by the Site Page Shell, is the only
// routing input: no pathname or markup sniffing.
export function initCurrentPage() {
    [
        { name: 'navigation', init: initNavigation },
        { name: 'engagement inquiry journey', init: initEngagementInquiryJourney },
        { name: 'copy buttons', init: initCopyButtons }
    ].forEach(({ name, init }) => {
        try {
            init();
        } catch (error) {
            console.warn(`Optional page initializer failed: ${name}`, error);
        }
    });

    const pageIdentity = readPageIdentity();
    if (pageIdentity.kind === SITE_PAGE_KINDS.portfolio) {
        const preview = createPortfolioItemPreviewExperience();
        // Discovery reveals the requested batch first, so a hash can target any card.
        initPortfolioDiscovery();
        preview.openPreviewFromHash();
        return preview;
    }

    if (isCaseStudyPageIdentity(pageIdentity)) {
        return createCaseStudyArtifactPreviewExperience();
    }

    if (pageIdentity.kind === SITE_PAGE_KINDS.blog) {
        initBlogPage();
        return null;
    }

    return null;
}
