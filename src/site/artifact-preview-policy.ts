export const ARTIFACT_PREVIEW_ELEMENT_IDS = Object.freeze({
    modal: 'pdf-modal', title: 'pdf-modal-title', meta: 'pdf-modal-meta',
    frame: 'pdf-iframe', openFull: 'pdf-open-full', discuss: 'pdf-discuss'
});
export const ARTIFACT_PREVIEW_TRIGGER_CLASS = 'view-details-button';
export const ARTIFACT_PREVIEW_CARD_TRIGGER_CLASS = 'portfolio-preview-trigger';
export const ARTIFACT_PREVIEW_CLOSE_CLASS = 'close-modal';
export const ARTIFACT_PREVIEW_TITLE_ATTRIBUTE = 'data-artifact-title';
export const ARTIFACT_PREVIEW_SOURCE_ATTRIBUTES = Object.freeze(['data-pdf', 'data-viewer'] as const);

const ids = ARTIFACT_PREVIEW_ELEMENT_IDS;
export const renderArtifactPreviewModal = () => `<dialog aria-labelledby="${ids.title}" class="pdf-modal" id="${ids.modal}">
    <div class="pdf-modal-content" role="document">
      <div class="pdf-modal-header">
        <button type="button" class="${ARTIFACT_PREVIEW_CLOSE_CLASS} js-close-modal" aria-label="Close artifact preview"></button>
        <div>
          <h2 id="${ids.title}">Portfolio Item Details</h2>
          <p id="${ids.meta}">Artifact preview</p>
        </div>
      </div>
      <div class="pdf-modal-body">
        <iframe frameborder="0" height="500px" id="${ids.frame}" referrerpolicy="same-origin" src="" title="Artifact preview" width="100%"></iframe>
      </div>
      <div class="pdf-modal-actions">
        <a class="secondary-cta" href="#" id="${ids.openFull}">Open full screen</a>
        <a class="cta-button" href="contact.html" id="${ids.discuss}">Discuss this work</a>
      </div>
    </div>
  </dialog>`;

const PDF_VIEWER_FRAGMENT = 'toolbar=0&navpanes=0&scrollbar=0&view=FitH&zoom=page-width&statusbar=0&messages=0&pagemode=none';
type ArtifactPreviewType = 'pdf' | 'viewer';
type ArtifactPreviewDatasetKey = 'pdfPath' | 'viewerPath';
type ArtifactPreviewBaseLocation = string | URL | Location | null | undefined;
type ArtifactPreviewPolicy = Readonly<{
    datasetKey: ArtifactPreviewDatasetKey; prefix: string; extension: string;
    frameAttributes: Readonly<Record<string, string>>; urlFragment: string;
}>;
export type ArtifactPreview = {
    type: ArtifactPreviewType; url: string; src: string; frameAttributes: Record<string, string>;
    linkPolicy: { target: string; rel: string; opensOutsidePreviewFrame: boolean };
};
export type ArtifactPreviewTriggerAttribute = 'aria-haspopup' | 'data-pdf' | 'data-viewer' | typeof ARTIFACT_PREVIEW_TITLE_ATTRIBUTE;
export type ArtifactPreviewContract = ArtifactPreview & { triggerAttributes: Partial<Record<ArtifactPreviewTriggerAttribute, string>> };

const OUTSIDE_LINK = Object.freeze({ target: '_blank', rel: 'noopener noreferrer', opensOutsidePreviewFrame: true });
export const ARTIFACT_PREVIEW_TYPES: Readonly<Record<ArtifactPreviewType, ArtifactPreviewPolicy>> = Object.freeze({
    pdf: Object.freeze({ datasetKey: 'pdfPath', prefix: 'assets/pdf/portfolio/', extension: '.pdf', frameAttributes: Object.freeze({}), urlFragment: PDF_VIEWER_FRAGMENT }),
    viewer: Object.freeze({ datasetKey: 'viewerPath', prefix: 'assets/portfolio-viewers/', extension: '.html', frameAttributes: Object.freeze({ sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox' }), urlFragment: '' })
});

const defaultBase = () => globalThis.window?.location || 'http://127.0.0.1/';
const toBaseUrl = (base: ArtifactPreviewBaseLocation) => {
    const loc = base || defaultBase();
    return new URL(typeof loc === 'string' ? loc : loc.href);
};

export const artifactPreviewTypeForSource = (sourceType: unknown = ''): ArtifactPreviewType | '' =>
    sourceType === 'pdf' ? 'pdf' : (sourceType === 'html-viewer' || sourceType === 'viewer') ? 'viewer' : '';

export const safeArtifactPreviewPath = (candidatePath: string | null | undefined, previewType: string, baseLocation: ArtifactPreviewBaseLocation = defaultBase()) => {
    if ((previewType !== 'pdf' && previewType !== 'viewer') || typeof candidatePath !== 'string' || !candidatePath) return '';
    if (/[\u0000-\u001f\u007f]/.test(candidatePath)) return '';
    const policy = ARTIFACT_PREVIEW_TYPES[previewType];
    try {
        const baseUrl = toBaseUrl(baseLocation);
        let decoded = candidatePath;
        for (let i = 0; i < 10; i++) {
            if (/%(?:2e|2f|5c)/i.test(decoded)) return '';
            const next = decodeURI(decoded);
            if (next === decoded) break;
            decoded = next;
        }
        if (/%(?:2e|2f|5c|25)/i.test(decoded)) return '';
        const url = new URL(decoded.replace(/\\/g, '/'), baseUrl.href);
        const expectedPrefix = `/${policy.prefix.replace(/^\/+/, '')}`;
        return url.origin === baseUrl.origin
            && !url.search && !url.hash
            && url.pathname.startsWith(expectedPrefix)
            && !url.pathname.includes('//')
            && url.pathname.endsWith(policy.extension)
            && url.pathname.length > expectedPrefix.length + policy.extension.length
            && !url.pathname.split('/').includes('..')
            && !/%(?:2e|2f|5c|25)/i.test(url.pathname)
            ? url.href : '';
    } catch { return ''; }
};

export const resolveArtifactPreview = (candidatePaths: Partial<Record<ArtifactPreviewDatasetKey, string>> = {}, baseLocation: ArtifactPreviewBaseLocation = defaultBase()): ArtifactPreview | null => {
    for (const type of ['pdf', 'viewer'] as const) {
        const policy = ARTIFACT_PREVIEW_TYPES[type];
        const url = safeArtifactPreviewPath(candidatePaths?.[policy.datasetKey], type, baseLocation);
        if (url) {
            return {
                type, url, src: policy.urlFragment ? `${url}#${policy.urlFragment}` : url,
                frameAttributes: { ...policy.frameAttributes }, linkPolicy: { ...OUTSIDE_LINK }
            };
        }
    }
    return null;
};

export const createArtifactPreviewContract = (
    { sourceArtifact = '', sourceType = '', title = '' }: { sourceArtifact?: string; sourceType?: string; title?: string } = {},
    baseLocation: ArtifactPreviewBaseLocation = defaultBase()
): ArtifactPreviewContract | null => {
    const type = artifactPreviewTypeForSource(sourceType);
    if (!type) return null;
    const preview = resolveArtifactPreview(type === 'pdf' ? { pdfPath: sourceArtifact } : { viewerPath: sourceArtifact }, baseLocation);
    return preview ? {
        ...preview,
        triggerAttributes: {
            'aria-haspopup': 'dialog',
            ...(title ? { [ARTIFACT_PREVIEW_TITLE_ATTRIBUTE]: title } : {}),
            ...(type === 'pdf' ? { 'data-pdf': sourceArtifact } : { 'data-viewer': sourceArtifact })
        }
    } : null;
};

export const applyArtifactPreviewFramePolicy = (iframe: HTMLIFrameElement, preview: Pick<ArtifactPreview, 'frameAttributes'> | null | undefined) => {
    iframe.removeAttribute('sandbox');
    for (const [k, v] of Object.entries(preview?.frameAttributes || {})) if (v) iframe.setAttribute(k, v);
};
