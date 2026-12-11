// The Artifact Preview contract: DOM structure, element IDs, trigger classes
// and attributes, safe same-origin preview paths, and iframe sandbox policy.
// Generation, Site Page Shell, browser runtime, and verification all cross here.

export const ARTIFACT_PREVIEW_ELEMENT_IDS = Object.freeze({
    modal: 'pdf-modal',
    title: 'pdf-modal-title',
    meta: 'pdf-modal-meta',
    frame: 'pdf-iframe',
    openFull: 'pdf-open-full',
    discuss: 'pdf-discuss'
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
    datasetKey: ArtifactPreviewDatasetKey;
    prefix: string;
    extension: string;
    frameAttributes: Readonly<Record<string, string>>;
    urlFragment: string;
}>;

export type ArtifactPreview = {
    type: ArtifactPreviewType;
    url: string;
    src: string;
    frameAttributes: Record<string, string>;
    linkPolicy: {
        target: string;
        rel: string;
        opensOutsidePreviewFrame: boolean;
    };
};

export type ArtifactPreviewTriggerAttribute =
    | 'aria-haspopup'
    | 'data-pdf'
    | 'data-viewer'
    | typeof ARTIFACT_PREVIEW_TITLE_ATTRIBUTE;

export type ArtifactPreviewContract = ArtifactPreview & {
    triggerAttributes: Partial<Record<ArtifactPreviewTriggerAttribute, string>>;
};

const OUTSIDE_PREVIEW_LINK_POLICY = Object.freeze({
    target: '_blank',
    rel: 'noopener noreferrer',
    opensOutsidePreviewFrame: true
});

export const ARTIFACT_PREVIEW_TYPES: Readonly<Record<ArtifactPreviewType, ArtifactPreviewPolicy>> = Object.freeze({
    pdf: Object.freeze({
        datasetKey: 'pdfPath',
        prefix: 'assets/pdf/portfolio/',
        extension: '.pdf',
        frameAttributes: Object.freeze({}),
        urlFragment: PDF_VIEWER_FRAGMENT
    }),
    viewer: Object.freeze({
        datasetKey: 'viewerPath',
        prefix: 'assets/portfolio-viewers/',
        extension: '.html',
        frameAttributes: Object.freeze({
            sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox'
        }),
        urlFragment: ''
    })
});

const ARTIFACT_PREVIEW_ORDER: readonly ArtifactPreviewType[] = Object.freeze(['pdf', 'viewer']);

const defaultBaseLocation = () => globalThis.window?.location || 'http://127.0.0.1/';
const toBaseUrl = (baseLocation: ArtifactPreviewBaseLocation) => {
    const resolvedLocation = baseLocation || defaultBaseLocation();
    return new URL(typeof resolvedLocation === 'string' ? resolvedLocation : resolvedLocation.href);
};

export const artifactPreviewTypeForSource = (sourceType: unknown = ''): ArtifactPreviewType | '' => {
    if (sourceType === 'pdf') return 'pdf';
    if (sourceType === 'html-viewer' || sourceType === 'viewer') return 'viewer';
    return '';
};

export const createArtifactPreviewContract = ({
    sourceArtifact = '',
    sourceType = '',
    title = ''
}: { sourceArtifact?: string; sourceType?: string; title?: string } = {}, baseLocation: ArtifactPreviewBaseLocation = defaultBaseLocation()): ArtifactPreviewContract | null => {
    const previewType = artifactPreviewTypeForSource(sourceType);
    if (!previewType) return null;

    const triggerAttributes: Partial<Record<ArtifactPreviewTriggerAttribute, string>> = {
        'aria-haspopup': 'dialog',
        ...(title ? { [ARTIFACT_PREVIEW_TITLE_ATTRIBUTE]: title } : {}),
        ...(previewType === 'pdf'
            ? { 'data-pdf': sourceArtifact }
            : { 'data-viewer': sourceArtifact })
    };
    const preview = resolveArtifactPreview(
        previewType === 'pdf'
            ? { pdfPath: sourceArtifact }
            : { viewerPath: sourceArtifact },
        baseLocation
    );

    return preview ? {
        ...preview,
        triggerAttributes
    } : null;
};

export const safeArtifactPreviewPath = (candidatePath: string | null | undefined, previewType: string, baseLocation: ArtifactPreviewBaseLocation = defaultBaseLocation()) => {
    if (previewType !== 'pdf' && previewType !== 'viewer') return '';
    const policy = ARTIFACT_PREVIEW_TYPES[previewType];
    if (!policy || !candidatePath || /[\u0000-\u001f]/.test(candidatePath)) return '';
    if (/%(?:2e|2f|5c)/i.test(candidatePath)) return '';

    try {
        const baseUrl = toBaseUrl(baseLocation);
        const normalizedPath = decodeURI(candidatePath).replace(/\\/g, '/');
        // Double encoding (%252f) survives one decode as %2f; reject it the same way.
        if (/%(?:2e|2f|5c)/i.test(normalizedPath)) return '';
        const url = new URL(normalizedPath, baseUrl.href);
        const cleanPath = url.pathname.replace(/^\/+/, '');
        const normalizedPrefix = policy.prefix.replace(/^\/+/, '');

        return url.origin === baseUrl.origin
            && !cleanPath.includes('../')
            && cleanPath.startsWith(normalizedPrefix)
            && cleanPath.endsWith(policy.extension)
            ? url.href
            : '';
    } catch {
        return '';
    }
};

export const resolveArtifactPreview = (candidatePaths: Partial<Record<ArtifactPreviewDatasetKey, string>> = {}, baseLocation: ArtifactPreviewBaseLocation = defaultBaseLocation()): ArtifactPreview | null => {
    for (const previewType of ARTIFACT_PREVIEW_ORDER) {
        const policy = ARTIFACT_PREVIEW_TYPES[previewType];
        const url = safeArtifactPreviewPath(candidatePaths?.[policy.datasetKey], previewType, baseLocation);
        if (!url) continue;

        return {
            type: previewType,
            url,
            src: policy.urlFragment ? `${url}#${policy.urlFragment}` : url,
            frameAttributes: { ...policy.frameAttributes },
            linkPolicy: { ...OUTSIDE_PREVIEW_LINK_POLICY }
        };
    }

    return null;
};

export const applyArtifactPreviewFramePolicy = (iframe: HTMLIFrameElement, preview: Pick<ArtifactPreview, 'frameAttributes'> | null | undefined) => {
    iframe.removeAttribute('sandbox');

    const frameAttributes = preview?.frameAttributes || {};

    for (const [attribute, value] of Object.entries(frameAttributes)) {
        if (value) iframe.setAttribute(attribute, value);
    }
};
