// What a visitor sees about CoolVane before signing in: a short description, the price and the policies.
// The same words are in index.html, for visitors (and checkers such as Paddle's) that read the page without running
// the app. When the lowest price on the website changes, change it here and in index.html.
export const ABOUT = {
  en: {
    text: 'CoolVane is business software for air conditioning companies: leads, jobs, technicians, invoices, parts, payroll and a clear profit report every month.',
    price: 'Plans from $99 a month',
    website: 'About CoolVane',
    pricing: 'Pricing',
    terms: 'Terms & Conditions',
    privacy: 'Privacy Policy',
    refund: 'Refund Policy',
    links: 'About CoolVane and its policies',
  },
  ar: {
    text: 'CoolVane برنامج لإدارة شركات التكييف: العملاء المحتملون والمهام والفنيون والفواتير والقطع والرواتب، مع تقرير أرباح واضح كل شهر.',
    price: 'الباقات من 99 دولاراً في الشهر',
    website: 'عن CoolVane',
    pricing: 'الأسعار',
    terms: 'الشروط والأحكام',
    privacy: 'سياسة الخصوصية',
    refund: 'سياسة الاسترداد',
    links: 'عن CoolVane وسياساته',
  },
};

// Pages of the website, without the /ar in front.
export const ABOUT_PAGES = {
  website: '/',
  pricing: '/pricing/',
  terms: '/terms/',
  privacy: '/privacy/',
  refund: '/refund-policy/',
};
