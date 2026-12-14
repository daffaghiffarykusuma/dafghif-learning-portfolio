export function initCopyButtons(root: Document = document) {
    const clipboard = root.defaultView?.navigator.clipboard;
    if (!clipboard?.writeText) return;
    root.querySelectorAll<HTMLButtonElement>('button[data-copy-text]').forEach((btn) => {
        const idleText = btn.textContent?.trim() || 'Copy';
        const idleLabel = btn.dataset.copyLabel;
        if (idleLabel) btn.setAttribute('aria-label', idleLabel);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const show = (text: string, label?: string) => {
            btn.textContent = text;
            label ? btn.setAttribute('aria-label', label) : btn.removeAttribute('aria-label');
        };
        btn.addEventListener('click', async () => {
            clearTimeout(timer);
            try {
                await clipboard.writeText(btn.dataset.copyText || '');
                show('Copied'); btn.dataset.copyState = 'copied';
            } catch {
                show('Copy failed', `Copy failed. The address is ${btn.dataset.copyText}`);
                btn.dataset.copyState = 'failed';
            }
            timer = setTimeout(() => { show(idleText, idleLabel); delete btn.dataset.copyState; }, 2500);
        });
        btn.hidden = false;
    });
}
