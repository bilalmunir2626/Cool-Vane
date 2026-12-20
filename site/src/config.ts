// ============================================================
//  SITE SETTINGS — change these values, the whole site updates.
// ============================================================
//  The website address itself is set once in astro.config.mjs  (site: '...')

export const SITE = {
  // Brand name. Changing these two lines updates the whole site.
  brand: 'CoolVane',
  brandAr: 'CoolVane',

  // Hero "Book a demo" button opens this link. Paste your Calendly link here.
  calendlyUrl: 'https://calendly.com/bilalmunir2626/30min',

  // "Get started" button. A path like '/contact/' is turned into '/ar/contact/' on Arabic pages automatically.
  // To send visitors straight to the app instead, use 'https://app.coolvane.com/signup'
  getStartedUrl: '/pricing/',

  // Floating WhatsApp button + contact page. Digits only, with country code, no + or spaces.
  whatsapp: '966598083712',
  whatsappDisplay: '+966 59 808 3712',

  email: 'hello@coolvane.com',
  supportEmail: 'support@coolvane.com',
  privacyEmail: 'privacy@coolvane.com',

  // Social profiles (leave empty '' to hide)
  social: {
    linkedin: '',
    instagram: '',
    x: '',
    youtube: '',
  },
};

// ============================================================
//  LEGAL DETAILS — used on Terms, Privacy and Refund pages.
//  IMPORTANT FOR PADDLE: legalName must match EXACTLY the legal
//  entity (or sole proprietor name) on your Paddle account.
// ============================================================
export const LEGAL = {
  legalName: 'GrowByUs Lab',
  lastUpdated: '2026-12-20',
  refundDays: 14, // Paddle accepts 14 to 90 days. Keep it unconditional.
};

// ============================================================
//  PRICING — Paddle bills in USD (it does not support KWD),
//  so prices are set in USD and the KWD amount is shown as a guide.
// ============================================================
export const PRICING = {
  currency: 'USD',
  usdToKwd: 0.307, // update now and then
  annualMonthsFree: 2,
  plans: [
    { id: 'starter', usd: 99, popular: false },
    { id: 'growth', usd: 249, popular: true },
    { id: 'business', usd: 599, popular: false },
  ],
};

// ============================================================
//  TESTIMONIALS — leave empty until you have REAL customers.
//  The section stays hidden while this list is empty.
// ============================================================
export const TESTIMONIALS: { quote: string; quoteAr: string; name: string; role: string; roleAr: string }[] = [];

export const kwd = (usd: number) => Math.round(usd * PRICING.usdToKwd);
