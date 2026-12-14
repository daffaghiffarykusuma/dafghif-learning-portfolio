export const DEFAULT_VISIBLE_COUNT = 9;
const MAX_TEXT_LENGTH = 120;
const FORMATS = new Set(['pdf', 'html-viewer', 'case-study-page']);
const normalizeFormat = (v: unknown) => FORMATS.has(String(v)) ? String(v) : '';

type DiscoveryFilter = { value: string; label: string };
type PracticeAreaFilter = DiscoveryFilter & { filter: 'primary' | 'topic' | 'area-only' };

const practiceAreas: readonly PracticeAreaFilter[] = [
    { value: 'training-workshop', label: 'Custom Training & Workshops', filter: 'primary' },
    { value: 'instructional-design', label: 'Instructional Design', filter: 'primary' },
    { value: 'learning-materials', label: 'Learning Materials', filter: 'primary' },
    { value: 'assessment', label: 'Assessment & Evaluation', filter: 'primary' },
    { value: 'learning-analytics', label: 'Learning Analytics', filter: 'primary' },
    { value: 'training-needs-analysis', label: 'Training Needs Analysis', filter: 'topic' },
    { value: 'curriculum-development', label: 'Curriculum Development', filter: 'topic' },
    { value: 'training-proposal', label: 'Training Proposal', filter: 'topic' },
    { value: 'learning-strategy', label: 'L&D Strategy', filter: 'topic' },
    { value: 'presentation-design', label: 'Presentation Design', filter: 'topic' },
    { value: 'mentoring', label: 'Mentoring & Coaching', filter: 'topic' },
    { value: 'mentoring-speaking', label: 'Mentoring & Speaking', filter: 'area-only' },
    { value: 'legacy-project', label: 'Review: Legacy Project', filter: 'area-only' }
];
const topicCandidates: readonly DiscoveryFilter[] = [...practiceAreas.filter((a) => a.filter === 'topic'), { value: 'worksheet', label: 'Worksheets' }];
const topicOrder = ['training-needs-analysis', 'curriculum-development', 'training-proposal', 'worksheet', 'learning-strategy', 'presentation-design', 'mentoring'];
const toFilter = ({ value, label }: DiscoveryFilter): DiscoveryFilter => ({ value, label });

export const portfolioDiscoveryFilters = {
    areas: [{ value: 'all', label: 'All practice areas' }, ...practiceAreas.map(toFilter)],
    primaryAreas: [{ value: 'all', label: 'All' }, ...practiceAreas.filter((a) => a.filter === 'primary').map(toFilter)],
    secondaryAreas: [{ value: '', label: 'Choose another area' }, ...practiceAreas.filter((a) => a.filter !== 'primary').map(toFilter)],
    topics: topicOrder.map((v) => {
        const t = topicCandidates.find((c) => c.value === v);
        if (!t) throw new Error(`Portfolio Item Discovery topic order names an unknown topic: ${v}`);
        return toFilter(t);
    })
};

const areaByLabel = new Map(practiceAreas.map((a) => [a.label, a]));
const labelByValue = new Map([...portfolioDiscoveryFilters.areas, ...portfolioDiscoveryFilters.topics].map((f) => [f.value, f.label]));
const knownAreaValues = new Set([...portfolioDiscoveryFilters.areas, ...portfolioDiscoveryFilters.topics].map((f) => f.value));
const knownTagValues = new Set([...knownAreaValues].filter((v) => v !== 'all'));

export const unknownPortfolioDiscoveryParams = (search: string) => {
    const params = new URLSearchParams(search);
    return (['area', 'tag'] as const).filter((name) =>
        params.has(name) && !(name === 'area' ? knownAreaValues : knownTagValues).has(params.get(name) || '')
    );
};

export const createPortfolioItemDiscoveryFacts = (item: { practiceArea: string; tags: string[] }) => {
    const area = areaByLabel.get(item.practiceArea);
    if (!area) throw new Error(`Unknown Portfolio Item Discovery Practice Area: ${item.practiceArea}`);
    return { practiceAreaLabel: area.label, practiceAreaHref: `portfolio.html?area=${area.value}`, categories: [...new Set([...item.tags, area.value])].join(' ') };
};

const labelFor = (v: string) => labelByValue.get(v) || v.replace(/-/g, ' ');
const cleanText = (v: unknown = '') => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_LENGTH);
const cleanToken = (v: unknown = '') => cleanText(v).toLowerCase().replace(/[^a-z0-9-]/g, '');
const cleanCount = (v: unknown) => { const n = Number.parseInt(String(v ?? ''), 10); return Number.isFinite(n) && n >= DEFAULT_VISIBLE_COUNT ? n : DEFAULT_VISIBLE_COUNT; };

type State = { query: string; area: string; tag: string; format: string; visibleCount: number };
const defaultState = (): State => ({ query: '', area: 'all', tag: '', format: '', visibleCount: DEFAULT_VISIBLE_COUNT });

export const initPortfolioDiscovery = () => {
    const $ = <T extends Element>(s: string) => document.querySelector<T>(s);
    const container = $<HTMLElement>('#portfolio-discovery'), searchInput = $<HTMLInputElement>('#portfolio-search');
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('#portfolio-discovery .filter-button')];
    const moreFilter = $<HTMLSelectElement>('#portfolio-more-filter'), areaFilter = $<HTMLSelectElement>('#portfolio-area-filter');
    const formatFilter = $<HTMLSelectElement>('#portfolio-format-filter'), filterDetails = $<HTMLDetailsElement>('.portfolio-filter-details');
    const activeFilters = $<HTMLElement>('#portfolio-active-filters'), summary = $<HTMLElement>('#portfolio-result-summary');
    const clearBtn = $<HTMLButtonElement>('#portfolio-clear-filters'), showMoreBtn = $<HTMLButtonElement>('#portfolio-show-more');
    const items = [...document.querySelectorAll<HTMLElement>('#portfolio-items .portfolio-item')];
    if (!container || !searchInput || !buttons.length || !summary || !clearBtn || !showMoreBtn || !items.length) return;
    if (container.dataset.discoveryInitialized === 'true') return;
    container.dataset.discoveryInitialized = 'true';

    const buttonValues = new Set(buttons.map((b) => b.dataset.filter || ''));
    const indexed = items.map((el) => ({
        el, placeholder: el.classList.contains('portfolio-item-placeholder'),
        categories: new Set(String(el.dataset.category || '').split(/\s+/).map(cleanToken).filter(Boolean)),
        searchText: String(el.dataset.searchText || el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase(),
        format: el.dataset.format
    }));

    const initParams = new URLSearchParams(window.location.search || '');
    let state: State = {
        query: cleanText(initParams.get('q')), area: cleanToken(initParams.get('area')) || 'all',
        tag: cleanToken(initParams.get('tag')), format: normalizeFormat(initParams.get('format')),
        visibleCount: cleanCount(initParams.get('show'))
    };
    if (filterDetails) {
        const desktop = window.matchMedia('(min-width: 768px)');
        filterDetails.open = desktop.matches;
        desktop.addEventListener('change', (e) => { filterDetails.open = e.matches; });
    }

    const render = (updateUrl = false) => {
        searchInput.value = state.query;
        const areaMenuVal = buttonValues.has(state.area) ? '' : state.area;
        for (const [sel, val] of [[areaFilter, areaMenuVal], [moreFilter, state.tag]] as const) {
            if (!sel) continue;
            if (val && ![...sel.options].some((o) => o.value === val)) {
                const o = document.createElement('option'); o.value = val; o.textContent = labelFor(val); sel.append(o);
            }
            sel.value = val;
        }
        if (formatFilter) formatFilter.value = state.format;
        for (const b of buttons) {
            const on = b.dataset.filter === state.area;
            b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
        }
        if (activeFilters) {
            activeFilters.textContent = [
                state.area !== 'all' ? labelFor(state.area) : '',
                state.tag ? `Topic: ${labelFor(state.tag)}` : '',
                state.format ? formatFilter?.selectedOptions[0]?.textContent : ''
            ].filter(Boolean).join(' · ');
        }

        const tokens = state.query.toLowerCase().split(/\s+/).filter(Boolean);
        let matched = 0;
        for (const item of indexed) {
            const ok = !item.placeholder
                && (state.area === 'all' || item.categories.has(state.area))
                && (!state.tag || item.categories.has(state.tag))
                && (!state.format || item.format === state.format)
                && tokens.every((t) => item.searchText.includes(t));
            const hidden = !ok || matched >= state.visibleCount;
            if (ok) matched++;
            if (item.el.hidden !== hidden) item.el.hidden = hidden;
        }
        const visible = Math.min(state.visibleCount, matched);
        const allVisible = matched <= visible;
        summary.textContent = matched === 0
            ? 'No matching work samples. Try another search or clear the filters.'
            : allVisible ? `Showing all ${matched} matching work samples` : `Showing ${visible} of ${matched} matching work samples`;
        clearBtn.hidden = !state.query && state.area === 'all' && !state.tag && !state.format;
        showMoreBtn.hidden = allVisible;
        if (!allVisible) showMoreBtn.textContent = `Show ${Math.min(DEFAULT_VISIBLE_COUNT, matched - visible)} more`;
        if (updateUrl) {
            const p = new URLSearchParams();
            const q = cleanText(state.query), a = cleanToken(state.area), t = cleanToken(state.tag), f = normalizeFormat(state.format), n = cleanCount(state.visibleCount);
            if (q) p.set('q', q); if (a && a !== 'all') p.set('area', a); if (t) p.set('tag', t); if (f) p.set('format', f);
            if (n !== DEFAULT_VISIBLE_COUNT) p.set('show', String(n));
            const qs = p.toString();
            window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`);
        }
    };

    const set = (patch: Partial<State>) => { state = { ...state, visibleCount: DEFAULT_VISIBLE_COUNT, ...patch }; render(true); };
    searchInput.addEventListener('input', () => set({ query: cleanText(searchInput.value) }));
    buttons.forEach((b) => b.addEventListener('click', () => set({ area: cleanToken(b.dataset.filter) || 'all' })));
    moreFilter?.addEventListener('change', () => set({ tag: cleanToken(moreFilter.value) }));
    areaFilter?.addEventListener('change', () => set({ area: cleanToken(areaFilter.value) || 'all' }));
    formatFilter?.addEventListener('change', () => set({ format: normalizeFormat(formatFilter.value) }));
    showMoreBtn.addEventListener('click', () => set({ visibleCount: state.visibleCount + DEFAULT_VISIBLE_COUNT }));
    clearBtn.addEventListener('click', () => { state = defaultState(); render(true); searchInput.focus(); });
    render();
};
