import type { APIRoute } from 'astro';
import { SITE, PRICING, LEGAL, kwd } from '../config';
import { en } from '../data/en';
import { FEATURE_PAGES } from '../data/pages';

// /llms.txt — a plain summary of the website for AI assistants (GEO). Built from your content automatically.
export const GET: APIRoute = ({ site }) => {
  const u = (p: string) => new URL(p, site).href;
  const facts = en.home.facts.rows.map(([k, v]) => `- ${k}: ${v}`).join('\n');
  const features = FEATURE_PAGES.map((f) => `- [${en.features[f.slug].nav.title}](${u(`/${f.slug}/`)}): ${en.features[f.slug].meta.description}`).join('\n');
  const featuresAr = FEATURE_PAGES.map((f) => `- [${en.features[f.slug].nav.title} (Arabic)](${u(`/ar/${f.slug}/`)})`).join('\n');
  const plans = PRICING.plans.map((p) => `- ${en.pricing.plans[p.id as keyof typeof en.pricing.plans].name}: $${p.usd}/month (about ${kwd(p.usd)} KWD)`).join('\n');
  const faq = en.home.faq.map((f) => `### ${f.q}\n${f.a}`).join('\n\n');

  const body = `# ${SITE.brand}

> ${SITE.brand} is HVAC business management software for air conditioning (AC) and HVAC companies in Kuwait and the Gulf (UAE, Saudi Arabia, Qatar, Bahrain, Oman). It manages leads with source tracking, customers, jobs with parts cost, technician dispatch, AMC (annual maintenance) contracts, bilingual VAT-ready invoices in KWD, parts inventory, staff and payroll, expenses, and month-end profit reports for any date range. Fully bilingual English and Arabic, with WhatsApp built in.

## Key facts
${facts}

## Feature pages
${features}

## Arabic pages
- [Home (Arabic)](${u('/ar/')})
${featuresAr}

## Pricing
${plans}
- Billing: in USD through Paddle (Merchant of Record). ${LEGAL.refundDays}-day money-back guarantee. No setup fee.
- Details: ${u('/pricing/')}

## Other pages
- [Compare: ${SITE.brand} vs Odoo](${u('/compare/odoo-alternative/')})
- [Book a demo](${u('/book-demo/')})
- [About](${u('/about/')})
- [Contact](${u('/contact/')}): WhatsApp ${SITE.whatsappDisplay}, email ${SITE.email}
- [Blog](${u('/blog/')})
- [Terms](${u('/terms/')}) · [Privacy](${u('/privacy/')}) · [Refund policy](${u('/refund-policy/')})

## Frequently asked questions
${faq}
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
