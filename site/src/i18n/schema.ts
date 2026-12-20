import { SITE, PRICING } from '../config';

export interface QA { q: string; a: string }

export function faqSchema(items: QA[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({
      '@type': 'Question',
      name: i.q,
      acceptedAnswer: { '@type': 'Answer', text: i.a },
    })),
  };
}

export function softwareSchema(opts: { url: string; description: string; lang: 'en' | 'ar'; features: string[] }) {
  const prices = PRICING.plans.map((p) => p.usd);
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: opts.lang === 'ar' ? SITE.brandAr : SITE.brand,
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'HVAC field service management software',
    operatingSystem: 'Web browser, Android, iOS (PWA)',
    url: opts.url,
    description: opts.description,
    inLanguage: ['en', 'ar'],
    availableLanguage: ['English', 'Arabic'],
    areaServed: ['KW', 'AE', 'SA', 'QA', 'BH', 'OM'],
    featureList: opts.features,
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: PRICING.currency,
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      offerCount: prices.length,
    },
    publisher: { '@type': 'Organization', name: SITE.brand },
  };
}
