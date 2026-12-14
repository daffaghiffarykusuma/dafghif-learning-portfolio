import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

type LoadDocument = (url: string) => Promise<PDFDocumentLoadingTask>;
const defaultLoad: LoadDocument = async (url) => (await import('./pdf-renderer.ts')).loadPdfDocument(url);

export function createPdfPagePreview(host: HTMLElement, url: string, load: LoadDocument = defaultLoad) {
    const root = host.ownerDocument;
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
        const node = root.createElement(tag);
        if (cls) node.className = cls;
        if (text) node.textContent = text;
        return node;
    };
    const reader = el('section', 'pdf-page-preview');
    reader.setAttribute('aria-label', 'PDF pages');
    const controls = el('div', 'pdf-page-controls');
    const prev = el('button', '', 'Previous'); prev.type = 'button';
    const next = el('button', '', 'Next'); next.type = 'button';
    const status = el('span', '', 'Loading PDF…'); status.setAttribute('role', 'status');
    const scroll = el('div', 'pdf-page-scroll');
    const canvas = el('canvas'); canvas.setAttribute('role', 'img'); canvas.hidden = true;
    scroll.append(canvas); controls.append(prev, status, next); reader.append(scroll, controls); host.append(reader);

    let disposed = false, loading: PDFDocumentLoadingTask | undefined, pdf: PDFDocumentProxy | undefined, rendering: RenderTask | undefined;
    let pageNumber = 1, busy = true;

    const updateControls = () => {
        prev.disabled = busy || pageNumber <= 1;
        next.disabled = busy || !pdf || pageNumber >= pdf.numPages;
    };
    const showError = () => {
        if (disposed) return;
        busy = false; canvas.hidden = true;
        status.textContent = 'Preview unavailable. Use Open full screen to read the PDF.';
        updateControls();
    };
    const renderPage = async () => {
        if (!pdf || disposed) return;
        busy = true; updateControls(); status.textContent = `Loading page ${pageNumber}…`;
        try {
            const page = await pdf.getPage(pageNumber);
            if (disposed) return;
            const ratio = Math.min(root.defaultView?.devicePixelRatio || 1, 2);
            const viewport = page.getViewport({ scale: Math.max(1, scroll.clientWidth - 24) / page.getViewport({ scale: 1 }).width * ratio });
            canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
            canvas.setAttribute('aria-label', `PDF page ${pageNumber} of ${pdf.numPages}`);
            rendering = page.render({ canvas, viewport });
            await rendering.promise;
            if (disposed) return;
            canvas.hidden = false; scroll.scrollTop = 0;
            status.textContent = `Page ${pageNumber} of ${pdf.numPages}`;
            page.cleanup(); busy = false; updateControls();
        } catch { showError(); }
    };
    const step = (delta: number) => {
        if (busy || !pdf) return;
        const target = pageNumber + delta;
        if (target < 1 || target > pdf.numPages) return;
        pageNumber = target; void renderPage();
    };
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    reader.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') next.click();
        else if (e.key === 'ArrowLeft') prev.click();
        else return;
        e.preventDefault();
    });
    updateControls();
    void (async () => {
        try {
            await Promise.resolve();
            if (disposed) return;
            loading = await load(url);
            if (disposed) { void loading.promise.catch(() => {}); void loading.destroy().catch(() => {}); return; }
            pdf = await loading.promise;
            await renderPage();
        } catch { showError(); }
    })();

    return () => { disposed = true; rendering?.cancel(); void loading?.destroy().catch(() => {}); reader.remove(); };
}
