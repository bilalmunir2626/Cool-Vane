import { SITE, LEGAL } from '../config';

const B = SITE.brand;
const L = LEGAL.legalName;
const days = LEGAL.refundDays;
const mail = (e: string) => `<a href="mailto:${e}">${e}</a>`;
const PADDLE_TERMS = '<a href="https://www.paddle.com/legal/checkout-buyer-terms" target="_blank" rel="noopener">Paddle Buyer Terms</a>';
const PADDLE_PRIVACY = '<a href="https://www.paddle.com/legal/privacy" target="_blank" rel="noopener">Paddle Privacy Notice</a>';
const PADDLE_NET = '<a href="https://paddle.net" target="_blank" rel="noopener">paddle.net</a>';
const MOR = 'Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns.';

type Block = string | string[];
export interface LegalDoc { meta: { title: string; description: string }; title: string; intro: string[]; sections: { h: string; body: Block[] }[] }

const terms: LegalDoc = {
  meta: { title: `Terms & Conditions | ${B}`, description: `The terms and conditions for using the ${B} website and HVAC business management software.` },
  title: 'Terms & Conditions',
  intro: [
    `These Terms & Conditions (“Terms”) govern your access to and use of the ${B} website and the ${B} software-as-a-service platform (together, the “Service”). The Service is provided by <strong>${L}</strong> (“${B}”, “we”, “us” or “our”). When you use the Service you enter into a contract with ${L}.`,
    'By creating an account, purchasing a subscription or continuing to use the Service, you agree to these Terms. If you do not agree, please do not use the Service.',
  ],
  sections: [
    {
      h: '1. The Service',
      body: [
        `${B} is cloud-based business management software for HVAC and air conditioning companies. It lets businesses manage leads, customers, jobs, technician scheduling, annual maintenance contracts, invoices, parts inventory, staff payroll records, expenses and profit reports. ${B} is a software product only. We do not provide air conditioning, maintenance or installation services to end customers.`,
        'We may improve, change or add features to the Service from time to time. We will not materially reduce the core features of a paid plan during your current billing period.',
      ],
    },
    {
      h: '2. Orders, payments and Paddle',
      body: [
        `<strong>${MOR}</strong>`,
        `When you buy a subscription, the purchase is made from Paddle, which also handles billing, payment processing, invoicing, sales taxes and refunds. Your purchase is also subject to the ${PADDLE_TERMS}.`,
        'Prices are shown on our pricing page in US dollars. Any amount in Kuwaiti dinar or another currency is an estimate for convenience only. Applicable taxes may be added at checkout depending on your location.',
      ],
    },
    {
      h: '3. Subscriptions, renewal and cancellation',
      body: [
        [
          'Subscriptions are billed in advance on a monthly or yearly basis, depending on the plan you choose.',
          'Your subscription renews automatically at the end of each billing period at the then-current price, unless you cancel before the renewal date.',
          'You can cancel at any time from your account settings or by contacting us. After cancellation you keep access until the end of the period you have paid for, and you will not be charged again.',
          'If you upgrade, the change takes effect immediately and any price difference is calculated by Paddle. If you downgrade, the change takes effect from the next billing period.',
          'We will give you at least 30 days’ notice by email before any price increase applies to your subscription.',
        ],
      ],
    },
    {
      h: '4. Refunds',
      body: [`We offer a ${days}-day money-back guarantee. Full details are in our <a href="/refund-policy/">Refund Policy</a>, which forms part of these Terms.`],
    },
    {
      h: '5. Your account',
      body: [
        [
          'You must be at least 18 years old and authorised to act on behalf of the business that uses the Service.',
          'You must give accurate information when you register and keep it up to date.',
          'You are responsible for keeping your login details secure and for all activity under your account, including the activity of users you invite (such as office staff and technicians).',
          'Tell us immediately at ' + mail(SITE.supportEmail) + ' if you believe your account has been accessed without permission.',
        ],
      ],
    },
    {
      h: '6. Acceptable use',
      body: [
        'You agree not to use the Service to:',
        [
          'break any law or regulation, or help anyone else do so;',
          'commit fraud, send spam or unsolicited messages, or mislead anyone;',
          'upload or share content that infringes anyone’s intellectual property or privacy rights;',
          'upload viruses or malware, probe, scan or test the vulnerability of the Service, or bypass any security or access controls;',
          'scrape, copy or harvest data from the Service by automated means, or overload or disrupt our systems;',
          'resell, sublicense or rent the Service, or use it to build a competing product.',
        ],
      ],
    },
    {
      h: '7. Your data',
      body: [
        'You keep all rights to the data you and your users enter into the Service, such as customer details, job records, invoices and payroll records (“Customer Data”). You give us permission to store and process Customer Data only to provide, secure and improve the Service and to support you.',
        'You are responsible for having the right to collect and use the Customer Data you enter, including personal data about your own customers and staff. Our <a href="/privacy/">Privacy Policy</a> explains how we handle personal data.',
        'You can export your Customer Data at any time while your account is active and for 30 days after it ends. After that we may delete it, except where we must keep it by law.',
      ],
    },
    {
      h: '8. Our intellectual property',
      body: [`${L} owns the Service, including the software, design, text, logos, trademarks and all related intellectual property rights. These Terms give you a limited, non-exclusive, non-transferable right to use the Service during your subscription. No other rights are granted.`],
    },
    {
      h: '9. Availability and support',
      body: [
        'We work hard to keep the Service available and secure, and we take regular backups. However, the Service is provided on an “as is” and “as available” basis, and we do not guarantee that it will be uninterrupted, error-free or always available. We may carry out planned maintenance, and we will try to do this at quiet times and give notice where possible.',
        'Support is provided by WhatsApp and email during our normal working hours.',
      ],
    },
    {
      h: '10. Reports and calculations',
      body: ['Profit reports, totals and tax amounts in the Service are calculated from the data you enter. They are tools to help you run your business and are not accounting, tax or legal advice. You are responsible for checking your records and for meeting your own tax and legal obligations.'],
    },
    {
      h: '11. Limitation of liability',
      body: [
        'To the maximum extent permitted by law, we are not liable for any indirect or consequential loss, loss of profit, loss of revenue, loss of data or loss of goodwill arising from your use of the Service.',
        'Our total liability to you for any claim related to the Service is limited to the amount you paid for the Service in the 12 months before the event giving rise to the claim. Nothing in these Terms limits liability that cannot be limited by law.',
      ],
    },
    {
      h: '12. Suspension and termination',
      body: [
        'You may stop using the Service and cancel your subscription at any time.',
        'We may suspend or terminate your access if:',
        ['you materially breach these Terms and do not fix the breach within 14 days of our notice;', 'payment for your subscription fails and is not resolved;', 'your use creates a security or fraud risk for us or other users; or', 'you repeatedly or seriously break the acceptable use rules above.'],
        'Where reasonable, we will tell you before suspending your account and give you the chance to export your data.',
      ],
    },
    {
      h: '13. Changes to these Terms',
      body: ['We may update these Terms from time to time. If a change is significant, we will notify you by email or in the Service at least 14 days before it takes effect. Continuing to use the Service after the change means you accept the updated Terms.'],
    },
    {
      h: '14. Complaints and disputes',
      body: [`If you have a complaint, please contact us first at ${mail(SITE.supportEmail)}. We will try to resolve it within 30 days. Nothing in these Terms removes any right you have under the mandatory consumer protection laws of your country.`],
    },
    {
      h: '15. Contact us',
      body: [`${L}<br>Email: ${mail(SITE.email)}<br>Support: ${mail(SITE.supportEmail)}<br>WhatsApp: <span dir="ltr">${SITE.whatsappDisplay}</span>`],
    },
  ],
};

const privacy: LegalDoc = {
  meta: { title: `Privacy Policy | ${B}`, description: `How ${B} collects, uses and protects personal data on its website and HVAC software.` },
  title: 'Privacy Policy',
  intro: [
    `This Privacy Policy explains how <strong>${L}</strong> (“${B}”, “we”, “us”), collects, uses and protects personal data when you visit our website, book a demo, contact us or use the ${B} software (the “Service”).`,
    `For questions about privacy, contact us at ${mail(SITE.privacyEmail)}.`,
  ],
  sections: [
    {
      h: '1. Our role',
      body: [
        'We are the <strong>controller</strong> of personal data we collect about website visitors, people who contact us, and the account holders and users of the Service.',
        'When our customers (HVAC companies) enter data about their own customers, technicians and staff into the Service, the HVAC company is the controller of that data and we process it on their behalf as a <strong>processor</strong>, only according to their instructions and our Terms.',
      ],
    },
    {
      h: '2. Personal data we collect',
      body: [
        [
          '<strong>Account data:</strong> name, business name, email address, phone or WhatsApp number, country and password.',
          '<strong>Billing data:</strong> plan, billing country and transaction records. Card and payment details are collected and processed by Paddle, not stored by us.',
          '<strong>Contact and demo data:</strong> information you send us by WhatsApp, email or the contact form, and details you provide when booking a demo through Calendly.',
          '<strong>Usage and device data:</strong> IP address, browser type, pages visited, actions in the Service, and log data used for security and to improve the product.',
          '<strong>Customer Data:</strong> data our customers enter into the Service, such as their customers’ names, phone numbers, addresses, job and invoice records, and staff payroll records.',
        ],
      ],
    },
    {
      h: '3. How we use personal data and our legal basis',
      body: [
        [
          '<strong>To provide the Service and manage your account</strong> (performance of a contract).',
          '<strong>To process payments and subscriptions</strong> through Paddle (performance of a contract and legal obligation).',
          '<strong>To reply to enquiries and run demos</strong> (our legitimate interest in answering you, or steps before entering a contract).',
          '<strong>To keep the Service secure</strong>, prevent fraud and fix errors (legitimate interest and legal obligation).',
          '<strong>To improve the Service</strong> using aggregated usage information (legitimate interest).',
          '<strong>To send product updates or marketing</strong>, only where you have agreed or where the law allows, and you can opt out at any time (consent or legitimate interest).',
          '<strong>To meet legal, tax and accounting requirements</strong> (legal obligation).',
        ],
        'We do not sell personal data.',
      ],
    },
    {
      h: '4. Who we share personal data with',
      body: [
        [
          `<strong>Paddle.com</strong>, our online reseller and Merchant of Record, which processes orders, payments, taxes and refunds. Paddle handles your payment data under the ${PADDLE_PRIVACY}.`,
          '<strong>Service providers</strong> who help us run the Service, such as cloud hosting, database, email delivery, customer support and error monitoring providers, under contracts that protect your data.',
          '<strong>Calendly</strong>, when you book a demo, and <strong>WhatsApp (Meta)</strong>, when you choose to message us on WhatsApp.',
          '<strong>Professional advisers</strong> such as lawyers, accountants and auditors, where needed.',
          '<strong>Authorities</strong>, courts or regulators, where the law requires it or to protect our rights and users.',
          '<strong>A buyer or successor</strong> if our business is sold or merged, with the same protections in place.',
        ],
      ],
    },
    {
      h: '5. International transfers',
      body: ['Our service providers may store or process data in countries other than your own. When we transfer personal data internationally, we use appropriate safeguards required by applicable law, such as standard contractual clauses or transfers to countries recognised as providing adequate protection.'],
    },
    {
      h: '6. How long we keep data',
      body: [
        [
          'Account data: for as long as your account is active, and up to 24 months after it closes, unless you ask us to delete it sooner.',
          'Customer Data: for as long as the customer’s account is active, plus 30 days to allow export, then deleted from active systems. Backups are overwritten within 90 days.',
          'Billing and transaction records: as long as tax and accounting laws require (usually up to 10 years).',
          'Enquiries and demo requests: up to 24 months after our last contact.',
        ],
      ],
    },
    {
      h: '7. Your rights',
      body: [
        'Depending on where you live, you may have the right to:',
        ['access the personal data we hold about you;', 'correct inaccurate data;', 'delete your data;', 'restrict or object to how we use it;', 'receive your data in a portable format;', 'withdraw consent at any time, where we rely on consent; and', 'complain to your local data protection authority.'],
        `To use any of these rights, email ${mail(SITE.privacyEmail)}. We will reply within one month. If your request is about Customer Data held by an HVAC company that uses ${B}, we will pass it to that company, as they control that data.`,
      ],
    },
    {
      h: '8. Security',
      body: ['We protect personal data with measures such as encrypted connections (HTTPS), access controls and role-based permissions, regular backups and monitoring. No system is perfectly secure, but we work to protect your data and will notify you and the authorities of a data breach where the law requires.'],
    },
    {
      h: '9. Cookies',
      body: [
        'Our website uses only essential cookies and similar technologies needed for it to work, plus those set by third-party tools when you use them, such as the Calendly booking calendar on our demo page. The software uses essential cookies to keep you logged in.',
        'If we add analytics or advertising cookies in the future, we will update this policy and ask for your consent where the law requires. You can block or delete cookies in your browser settings.',
      ],
    },
    {
      h: '10. Children',
      body: ['The Service is for businesses and is not directed at children under 18. We do not knowingly collect personal data from children.'],
    },
    {
      h: '11. Changes to this policy',
      body: ['We may update this Privacy Policy from time to time. We will show the new date at the top of this page and, for significant changes, tell account holders by email.'],
    },
    {
      h: '12. Contact',
      body: [`${L}<br>Privacy contact: ${mail(SITE.privacyEmail)}<br>General: ${mail(SITE.email)}`],
    },
  ],
};

const refund: LegalDoc = {
  meta: { title: `Refund Policy | ${B}`, description: `${B} offers a ${days}-day money-back guarantee on all subscription payments. Learn how to request a refund.` },
  title: 'Refund Policy',
  intro: [`We want you to be happy with ${B}. If you are not, we offer a simple <strong>${days}-day money-back guarantee</strong>.`],
  sections: [
    {
      h: `1. ${days}-day money-back guarantee`,
      body: [`If you are not satisfied with ${B} for any reason, you can request a full refund within ${days} days of any subscription payment, including your first payment and renewals. No questions asked.`],
    },
    {
      h: '2. How to request a refund',
      body: [
        `${MOR}`,
        'You can request a refund in either of these ways:',
        [`Visit ${PADDLE_NET}, find your order using the email address you paid with, and request a refund; or`, `Email us at ${mail(SITE.supportEmail)} with the email address used for the purchase, and we will arrange the refund with Paddle.`],
      ],
    },
    {
      h: '3. When you will receive your money',
      body: ['Approved refunds are processed by Paddle back to the original payment method. Most refunds appear within 5 to 10 business days, depending on your bank or card provider.'],
    },
    {
      h: '4. Cancelling your subscription',
      body: [
        'You can cancel your subscription at any time from your account settings or by contacting us. After you cancel, you will not be charged again and you keep access until the end of the period you paid for.',
        'When a refund is issued for a payment, the subscription for that period ends and access to paid features stops.',
      ],
    },
    {
      h: '5. Questions',
      body: [`If you have any questions about this policy, contact us at ${mail(SITE.supportEmail)} or on WhatsApp at <span dir="ltr">${SITE.whatsappDisplay}</span>. For payment questions you can also contact Paddle through ${PADDLE_NET}.`],
    },
  ],
};

export const legalEn = { terms, privacy, refund };
