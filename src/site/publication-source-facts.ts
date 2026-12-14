export const ALLOWED_PUBLICATION_IMAGE_HOSTS: readonly string[] = Object.freeze(['cdn-images-1.medium.com', 'miro.medium.com']);
export const BLOG_SHOW_ALL_ATTRIBUTE = 'data-blog-show-all';
const allowedImageHosts = new Set(ALLOWED_PUBLICATION_IMAGE_HOSTS);

export const PUBLICATION_TOPICS = Object.freeze([
    Object.freeze({ value: 'learning-work', label: 'Learning, work, and wellbeing' }),
    Object.freeze({ value: 'ai-industry', label: 'AI and industry notes' })
]);
export type PublicationTopic = (typeof PUBLICATION_TOPICS)[number]['value'];
export const PUBLICATION_LANGUAGES = Object.freeze({ en: 'English', id: 'Bahasa Indonesia' });
export type PublicationLanguage = keyof typeof PUBLICATION_LANGUAGES;

const CARD_IMAGE_WIDTH = 800;
export const sizeMediumImage = (href: string, width = CARD_IMAGE_WIDTH): string => {
    const parsed = new URL(href);
    const id = parsed.pathname.split('/').filter(Boolean).at(-1);
    const safeWidth = Number.isFinite(width) && width > 0 ? Math.round(width) : CARD_IMAGE_WIDTH;
    return !id || !/^\d\*[\w.-]+$/.test(id) ? parsed.href : `https://miro.medium.com/v2/resize:fit:${safeWidth}/format:webp/${id}`;
};

export type Publication = { title: string; description: string; url: string; image: string; topic: PublicationTopic; language?: PublicationLanguage };
export type PublicationSourceFacts = { publications: Publication[]; failures: string[] };

const postsOf = (source: unknown): unknown[] =>
    Array.isArray(source) ? source : (source && typeof source === 'object' && 'posts' in source && Array.isArray((source as { posts?: unknown }).posts)) ? (source as { posts: unknown[] }).posts : [];

export function createPublicationSourceFacts(source: unknown, { sourceName = 'Publication source' } = {}): PublicationSourceFacts {
    const failures: string[] = [];
    const publications = postsOf(source).map((raw, i) => {
        const post = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
        const label = `${sourceName}: post ${i + 1}`;
        let url = '#', image = '';

        if (post.url !== undefined && post.url !== null && post.url !== '') {
            try {
                if (typeof post.url !== 'string') throw new TypeError();
                const u = new URL(post.url.trim()), h = u.hostname.toLowerCase();
                const isMedium = h === 'medium.com' || h.endsWith('.medium.com');
                if (u.protocol !== 'https:') failures.push(`${label} url is not HTTPS`);
                if (!isMedium) failures.push(`${label} URL is not a Medium host`);
                if (u.protocol === 'https:' && isMedium) url = u.href;
            } catch { failures.push(`${label} url is not a valid URL`); }
        }
        if (post.image !== undefined && post.image !== null && post.image !== '') {
            try {
                if (typeof post.image !== 'string') throw new TypeError();
                const u = new URL(post.image.trim());
                const allowed = allowedImageHosts.has(u.hostname.toLowerCase());
                if (u.protocol !== 'https:') failures.push(`${label} image is not HTTPS`);
                if (!allowed) failures.push(`${label} image host is not allowlisted`);
                if (u.protocol === 'https:' && allowed) image = sizeMediumImage(u.href);
            } catch { failures.push(`${label} image is not a valid URL`); }
        }

        let topic: PublicationTopic = 'ai-industry';
        if (post.topic !== undefined) {
            if (PUBLICATION_TOPICS.some((t) => t.value === post.topic)) topic = post.topic as PublicationTopic;
            else failures.push(`${label} topic is not a known publication topic`);
        }
        let language: PublicationLanguage | undefined;
        if (post.language !== undefined) {
            if (typeof post.language === 'string' && Object.hasOwn(PUBLICATION_LANGUAGES, post.language)) language = post.language as PublicationLanguage;
            else failures.push(`${label} language is not a known publication language`);
        }
        const title = typeof post.title === 'string' && post.title.trim() ? post.title : 'Untitled Post';
        return { title, description: typeof post.description === 'string' ? post.description : '', url, image, topic, ...(language ? { language } : {}) };
    });
    return { publications, failures };
}
