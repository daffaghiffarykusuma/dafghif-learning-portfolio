import {
    ARTIFACT_PREVIEW_CARD_TRIGGER_CLASS, ARTIFACT_PREVIEW_CLOSE_CLASS, ARTIFACT_PREVIEW_ELEMENT_IDS as ids,
    ARTIFACT_PREVIEW_TRIGGER_CLASS, applyArtifactPreviewFramePolicy, resolveArtifactPreview
} from './artifact-preview-policy.ts';
import { createEngagementInquiryHref } from './engagement-inquiry-journey.ts';
import { createPdfPagePreview } from './pdf-page-preview.ts';

const triggerSel = `.${ARTIFACT_PREVIEW_TRIGGER_CLASS}`, cardSel = `.${ARTIFACT_PREVIEW_CARD_TRIGGER_CLASS}`, closeSel = `.${ARTIFACT_PREVIEW_CLOSE_CLASS}`;
const isEl = (v: EventTarget | null): v is Element => v !== null && 'closest' in v && typeof v.closest === 'function';
const isTrigger = (btn: HTMLElement | null): btn is HTMLElement => Boolean(btn?.dataset.pdf || btn?.dataset.viewer);
const itemFromHash = (hash: string, root: Document = document) => {
    if (!hash || hash === '#') return null;
    try { const el = root.getElementById(decodeURIComponent(hash.slice(1))); return el?.matches('.portfolio-item') ? el : null; }
    catch { return null; }
};
const titleFor = (btn: HTMLElement) => {
    const content = btn.closest('.card-content') || btn.closest('.portfolio-item')?.querySelector('.card-content');
    return (btn.dataset.artifactTitle || content?.querySelector('.portfolio-item-title-link')?.textContent || content?.querySelector('h2, h3, h4')?.textContent)?.trim() || 'Artifact preview';
};

export function createArtifactPreviewExperience({
    openHashOnInit = true, updateHashOnOpen = true, root = document, warn = console.warn
}: { openHashOnInit?: boolean; updateHashOnOpen?: boolean; root?: Document; warn?: (...data: unknown[]) => void } = {}) {
    const modal = root.getElementById(ids.modal) as HTMLDialogElement | null;
    const modalTitle = root.getElementById(ids.title), modalMeta = root.getElementById(ids.meta);
    const openFull = root.getElementById(ids.openFull) as HTMLAnchorElement | null;
    const discuss = root.getElementById(ids.discuss) as HTMLAnchorElement | null;
    let iframe = root.getElementById(ids.frame) as HTMLIFrameElement | null;
    const hasTriggers = Boolean(root.querySelector(triggerSel));
    let lastTrigger: HTMLElement | null = null, activeBtn: HTMLElement | null = null, disposePdf: (() => void) | undefined;

    const clearPreview = () => {
        disposePdf?.(); disposePdf = undefined;
        if (!iframe) return;
        iframe.parentElement?.removeAttribute('data-loading');
        const empty = iframe.cloneNode(false) as HTMLIFrameElement;
        empty.removeAttribute('sandbox'); empty.src = ''; empty.hidden = false;
        iframe.replaceWith(empty); iframe = empty;
    };
    const canFocus = (el: HTMLElement | null): el is HTMLElement => Boolean(
        el?.isConnected && !el.closest('[hidden], [inert]') && !el.matches(':disabled')
        && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    );
    const closePdfModal = (updateHash = true) => {
        const activeItem = activeBtn?.closest('.portfolio-item');
        if (updateHash && activeItem && itemFromHash(window.location.hash, root) === activeItem) {
            history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}`);
        }
        activeBtn = null;
        if (modal?.open) modal.close();
        if (lastTrigger) {
            clearPreview();
            const target = canFocus(lastTrigger)
                ? lastTrigger
                : [root.querySelector<HTMLElement>('#portfolio-search'), ...root.querySelectorAll<HTMLElement>(triggerSel)].find(canFocus);
            target?.focus(); lastTrigger = null;
        }
    };

    if (!(modal && modalTitle && iframe && hasTriggers)) {
        if (modal || modalTitle || iframe || hasTriggers) {
            if (!modal) warn(`Artifact Preview modal (#${ids.modal}) not found.`);
            if (!modalTitle) warn(`Artifact Preview title (#${ids.title}) not found.`);
            if (!iframe) warn(`Artifact Preview frame (#${ids.frame}) not found.`);
            if (!hasTriggers) warn('No view details buttons found.');
        }
        return { closePdfModal, openPreviewFromHash: () => false, destroy: closePdfModal };
    }

    const openPreview = (btn: HTMLElement, opts: { trigger?: HTMLElement; updateHash?: boolean } = {}) => {
        if (!iframe) return false;
        const { pdf: pdfPath, viewer: viewerPath } = btn.dataset;
        if (!pdfPath && !viewerPath) { warn('View Details button clicked has no data-pdf or data-viewer attribute.'); return false; }
        const preview = resolveArtifactPreview(pdfPath ? { pdfPath } : { viewerPath });
        if (!preview) { warn('Blocked unsafe portfolio preview path.'); return false; }

        if (activeBtn) clearPreview();
        const title = titleFor(btn);
        modalTitle.textContent = title; iframe.title = `${title} preview`;
        lastTrigger = opts.trigger || btn; activeBtn = btn;
        applyArtifactPreviewFramePolicy(iframe, preview);
        const renderPages = preview.type === 'pdf' && (
            window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches || window.navigator.pdfViewerEnabled === false
        );
        iframe.hidden = renderPages;
        if (renderPages) {
            iframe.removeAttribute('src');
            disposePdf = createPdfPagePreview(iframe.parentElement!, preview.url);
        } else {
            const frame = iframe, host = frame.parentElement;
            host?.setAttribute('data-loading', '');
            frame.addEventListener('load', () => { if (frame === iframe) host?.removeAttribute('data-loading'); }, { once: true });
            frame.src = preview.src;
        }
        if (modalMeta) modalMeta.textContent = `${preview.type === 'pdf' ? 'PDF work sample' : 'Interactive work sample'}. It shows the design, not measured results.`;
        if (openFull) { openFull.href = preview.url; openFull.target = preview.linkPolicy.target; openFull.rel = preview.linkPolicy.rel; }
        if (discuss) discuss.href = new URL(createEngagementInquiryHref({ portfolioItem: title }), window.location.href).href;
        const card = btn.closest('.portfolio-item');
        if (updateHashOnOpen && card?.id && opts.updateHash !== false) history.pushState(null, '', `#${card.id}`);
        if (!modal.open) modal.showModal();
        modal.querySelector<HTMLElement>(closeSel)?.focus();
        return true;
    };

    const openPreviewFromHash = () => {
        const btn = itemFromHash(window.location.hash, root)?.querySelector<HTMLElement>(triggerSel) || null;
        if (!isTrigger(btn)) { if (updateHashOnOpen) closePdfModal(false); return false; }
        return modal.open && activeBtn === btn ? true : openPreview(btn, { trigger: btn, updateHash: false });
    };

    const onClick = (e: MouseEvent) => {
        const target = isEl(e.target) ? e.target : null;
        const control = target?.closest<HTMLElement>(`${triggerSel}, ${cardSel}`) || null;
        const btn = control?.matches(cardSel) ? control.closest('.portfolio-item')?.querySelector<HTMLElement>(triggerSel) || null : control;
        if (btn && isTrigger(btn)) { e.preventDefault(); e.stopPropagation(); openPreview(btn, { trigger: control || btn }); return; }
        const link = target?.closest<HTMLAnchorElement>('.portfolio-item-title-link, .portfolio-item-thumbnail-link');
        if (!link) return;
        const linkedBtn = itemFromHash(new URL(link.href, window.location.href).hash, root)?.querySelector<HTMLElement>(triggerSel)
            || link.closest('.portfolio-item')?.querySelector<HTMLElement>(triggerSel) || null;
        if (!isTrigger(linkedBtn)) return;
        e.preventDefault(); e.stopPropagation(); openPreview(linkedBtn, { trigger: link });
    };
    const onCloseClick = (e: Event) => { e.preventDefault(); e.stopPropagation(); closePdfModal(); };
    const onBackdrop = (e: MouseEvent) => { if (e.target === modal) closePdfModal(); };
    const onDialogClose = () => { if (!modal.open) closePdfModal(); };

    root.addEventListener('click', onClick, true);
    window.addEventListener('hashchange', openPreviewFromHash);
    window.addEventListener('popstate', openPreviewFromHash);
    modal.querySelector<HTMLElement>(closeSel)?.addEventListener('click', onCloseClick);
    modal.addEventListener('click', onBackdrop);
    modal.addEventListener('close', onDialogClose);
    if (openHashOnInit) openPreviewFromHash();

    return {
        closePdfModal, openPreviewFromHash,
        destroy: () => {
            closePdfModal();
            root.removeEventListener('click', onClick, true);
            window.removeEventListener('hashchange', openPreviewFromHash);
            window.removeEventListener('popstate', openPreviewFromHash);
            modal.querySelector<HTMLElement>(closeSel)?.removeEventListener('click', onCloseClick);
            modal.removeEventListener('click', onBackdrop);
            modal.removeEventListener('close', onDialogClose);
        }
    };
}

export const createPortfolioItemPreviewExperience = () => createArtifactPreviewExperience({ openHashOnInit: false, updateHashOnOpen: true });
export const createCaseStudyArtifactPreviewExperience = () => createArtifactPreviewExperience({ openHashOnInit: true, updateHashOnOpen: false });
