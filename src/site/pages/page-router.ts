import { initPortfolioDiscovery } from '../../portfolio-discovery.ts';
import { initEngagementInquiryJourney } from '../engagement-inquiry-journey.ts';
import { initNavigation } from '../navigation.ts';
import { initCopyButtons } from '../page-enhancements.ts';
import { BLOG_SHOW_ALL_ATTRIBUTE } from '../publication-source-facts.ts';
import { createCaseStudyArtifactPreviewExperience, createPortfolioItemPreviewExperience } from '../artifact-preview-experience.ts';
import { SITE_PAGE_KINDS, isCaseStudyPageIdentity, readPageIdentity } from '../site-page-identity.ts';

function initBlogPage(root: Document = document) {
    root.querySelectorAll<HTMLButtonElement>(`button[${BLOG_SHOW_ALL_ATTRIBUTE}]`).forEach((btn) => {
        const grid = root.getElementById(btn.getAttribute('aria-controls') || '');
        if (!grid) return;
        btn.addEventListener('click', () => {
            const hidden = [...grid.querySelectorAll<HTMLElement>('.blog-card[hidden]')];
            hidden.forEach((card) => { card.hidden = false; });
            hidden[0]?.querySelector<HTMLAnchorElement>('.blog-card-title a')?.focus();
            btn.closest('.blog-show-more')?.remove();
        });
    });
    root.querySelectorAll<HTMLImageElement>('.blog-card-media img').forEach((img) => {
        const fallBack = () => { img.closest('.blog-card-media')?.classList.add('blog-card-media-empty'); img.remove(); };
        if (img.complete && img.naturalWidth === 0 && img.currentSrc) fallBack();
        else img.addEventListener('error', fallBack, { once: true });
    });
}

export function initCurrentPage() {
    for (const [name, init] of [['navigation', initNavigation], ['engagement inquiry journey', initEngagementInquiryJourney], ['copy buttons', initCopyButtons]] as const) {
        try { init(); } catch (error) { console.warn(`Optional page initializer failed: ${name}`, error); }
    }
    const id = readPageIdentity();
    if (id.kind === SITE_PAGE_KINDS.portfolio) {
        const preview = createPortfolioItemPreviewExperience();
        initPortfolioDiscovery();
        preview.openPreviewFromHash();
        return preview;
    }
    if (isCaseStudyPageIdentity(id)) return createCaseStudyArtifactPreviewExperience();
    if (id.kind === SITE_PAGE_KINDS.blog) { initBlogPage(); return null; }
    return null;
}
