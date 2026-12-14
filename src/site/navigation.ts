export function initNavigation() {
    const year = document.getElementById('current-year');
    if (year) year.textContent = String(new Date().getFullYear());
    const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle');
    const nav = document.querySelector<HTMLElement>('header nav');
    if (!toggle || !nav) return;
    const setOpen = (open: boolean) => {
        nav.classList.toggle('active', open);
        toggle.setAttribute('aria-expanded', String(open));
        document.body.classList.toggle('navigation-open', open);
    };
    toggle.addEventListener('click', () => setOpen(!nav.classList.contains('active')));
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && nav.classList.contains('active')) { setOpen(false); toggle.focus(); }
    });
    nav.querySelectorAll('ul li a').forEach((a) =>
        a.addEventListener('click', () => { if (nav.classList.contains('active')) setOpen(false); })
    );
}
