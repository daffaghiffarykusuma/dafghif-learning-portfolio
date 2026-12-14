export const ENGAGEMENT_INQUIRY_PAGE = 'contact.html';
export const ENGAGEMENT_INQUIRY_CHANNELS = Object.freeze({
    whatsapp: 'https://wa.link/rn7fa4',
    email: 'mailto:daffaghifarykusuma@gmail.com',
    linkedin: 'https://www.linkedin.com/in/daffa-ghiffary-kusuma'
});

const CONTACT_EMAIL = 'daffaghifarykusuma@gmail.com';
const CONTACT_WHATSAPP_NUMBER = '62895329473179';
const clean = (v: unknown = '') =>
    String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);

export const createEngagementInquiryHref = ({ portfolioItem, engagement }: { portfolioItem?: string; engagement?: string } = {}) => {
    const params = new URLSearchParams();
    const item = clean(portfolioItem), type = clean(engagement);
    if (item) params.set('portfolioItem', item);
    else if (type) params.set('engagement', type);
    const q = params.toString();
    return q ? `${ENGAGEMENT_INQUIRY_PAGE}?${q}` : ENGAGEMENT_INQUIRY_PAGE;
};

export const readEngagementInquiryLabel = (search = '') => {
    const p = new URLSearchParams(search);
    return clean(p.get('portfolioItem')) || clean(p.get('engagement') || p.get('service'));
};

export const initEngagementInquiryJourney = () => {
    const label = readEngagementInquiryLabel(window.location.search);
    if (!label) return;
    const msg = `Hello Daffa, I would like to discuss ${label}. Please share availability and next steps.`;
    const summary = document.getElementById('contact-context');
    if (summary) { summary.textContent = `Regarding: ${label}`; summary.removeAttribute('hidden'); }
    const wa = document.querySelector<HTMLAnchorElement>('.contact-method-card.whatsapp');
    if (wa) wa.href = `https://wa.me/${CONTACT_WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
    const mail = document.querySelector<HTMLAnchorElement>('.contact-method-card.email');
    if (mail) mail.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Inquiry about ${label}`)}&body=${encodeURIComponent(msg)}`;
};
