import { SITE, PRICING, LEGAL, kwd } from '../config';
import { legalEn } from './legal-en';

const B = SITE.brand;
const fromUsd = PRICING.plans[0].usd;

export const en = {
  ui: {
    home: 'Home',
    skip: 'Skip to content',
    mainNav: 'Main navigation',
    nav: { features: 'Features', pricing: 'Pricing', compare: 'Compare', blog: 'Blog', about: 'About', contact: 'Contact' },
    megaFoot: 'See the full system in a 30-minute walkthrough.',
    bookDemo: 'Book a demo',
    getStarted: 'Get started',
    switchLang: 'العربية',
    switchLangLabel: 'Switch to Arabic',
    menu: 'Open menu',
    footerTagline: `${B} is HVAC business software for AC companies in Kuwait and the Gulf. Leads, jobs, AMC, invoices, payroll and real monthly profit in one place.`,
    footerProduct: 'Product',
    footerCompany: 'Company',
    footerLegal: 'Legal',
    footerMor: 'Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders.',
    rights: 'All rights reserved.',
    whatsappPrefill: `Hello ${B}, I would like to know more about your HVAC software.`,
    whatsappLabel: 'Chat with us on WhatsApp',
    whatsappTip: 'Chat on WhatsApp',
    faqEyebrow: 'FAQ',
    faqTitle: 'Questions HVAC owners ask',
    faqIntro: 'Short, straight answers. Still unsure? Message us on WhatsApp and a real person replies.',
    ctaTitle: 'Know your real profit before the month ends',
    ctaText: `See how ${B} runs leads, jobs, AMC contracts, invoices and payroll for AC companies in Kuwait and the Gulf, in English and Arabic.`,
    ctaPoints: ['30-minute live demo', 'English and Arabic', 'Help importing your Excel data'],
    breadcrumb: 'Breadcrumb',
    learnMore: 'Learn more',
    kwd: 'KWD',
    testimonialsEyebrow: 'Customers',
    testimonialsTitle: 'What HVAC companies say',
    whatYouGet: 'What you get',
    howItWorks: 'How it works',
    keyPoints: 'In short',
    relatedTitle: 'More HVAC software features',
    readMore: 'Read article',
    lastUpdated: 'Last updated',
    onThisPage: 'On this page',
  },

  legalNav: { terms: 'Terms & Conditions', privacy: 'Privacy Policy', refund: 'Refund Policy' },

  // SEO: heading (H2) above the FAQ on each page. Keep the page's own keyword in it.
  // Pages that are not listed here use ui.faqTitle.
  faqTitles: {
    '/': 'HVAC software in Kuwait: questions owners ask',
    '/hvac-crm/': 'HVAC CRM questions AC companies ask',
    '/amc-management-software/': 'AMC software questions, answered',
    '/ac-maintenance-software/': 'AC maintenance software questions, answered',
    '/technician-dispatch/': 'HVAC dispatch questions, answered',
    '/hvac-invoicing/': 'HVAC invoicing questions, answered',
    '/profit-reports/': 'AC company profit questions owners ask',
    '/pricing/': 'HVAC software pricing questions',
    '/compare/odoo-alternative/': 'Odoo alternative questions, answered',
    '/about/': `Questions about ${B}`,
    '/contact/': 'Support and setup questions',
    '/book-demo/': 'Questions about the demo',
    '/blog/': 'Questions about running an AC company in Kuwait',
    '/blog/ac-amc-contracts-guide/': 'AC AMC contract questions, answered',
    '/blog/ac-company-monthly-profit/': 'Questions about AC company profit',
  },

  // ================= HOME =================
  home: {
    meta: {
      title: `HVAC Software Kuwait | AC Maintenance & AMC | ${B}`,
      description: `${B} is HVAC software for AC companies in Kuwait and the Gulf: leads, jobs, AMC contracts, dispatch, invoices, payroll and profit, in English and Arabic.`,
    },
    hero: {
      kicker: 'HVAC software for Kuwait and the Gulf', // this line is the H1
      title: 'Run your AC company from one system',
      lead: `${B} is HVAC software for AC companies: leads, jobs, technicians, AMC contracts, invoices and payroll, in English and Arabic. Every month you see exactly what you made.`,
      facts: ['English and Arabic', 'Invoices in KWD, VAT-ready', 'WhatsApp built in', 'Works on any phone'],
      modulesTitle: 'Modules',
    },
    problems: {
      label: 'The problem',
      title: 'Most AC companies still run on WhatsApp groups and Excel',
      lead: 'It works while you are small. As you grow, jobs get missed, parts go missing and the real profit only shows up in the bank balance.',
      items: [
        { title: 'Enquiries get lost', text: 'Customer messages sit on several phones. Follow-ups are late and nobody knows which advert brought the job.' },
        { title: 'The day runs on phone calls', text: 'Technicians call the office to ask where to go next. Visits overlap and customers wait.' },
        { title: 'AMC visits are forgotten', text: 'Contracts are paid for, but visits and renewals are tracked on paper or from memory.' },
        { title: 'Profit is a guess', text: 'Parts, salaries and marketing sit in different files, so the monthly profit is never clear.' },
      ],
    },
    features: {
      label: 'Features',
      title: 'HVAC management software for your office and technicians',
      lead: 'HVAC CRM, AC maintenance jobs, dispatch, invoices and reports in one connected system. Every record feeds the next, so nothing is typed twice.',
      items: [
        { icon: 'user-plus', title: 'Leads and sources', text: 'Log every enquiry from WhatsApp, calls, Instagram, Google and referrals, and see which source brings paying jobs.', link: '/hvac-crm/' },
        { icon: 'users', title: 'Customers and sites', text: 'Each customer with their addresses, AC units and full visit history in one record.' },
        { icon: 'wrench', title: 'Jobs with parts cost', text: 'Record labour and the parts used on every job, and see its profit as soon as it is done.', link: '/ac-maintenance-software/' },
        { icon: 'calendar-days', title: 'Dispatch calendar', text: 'Assign jobs to technicians by day and area. Each technician sees their schedule on their phone.', link: '/technician-dispatch/' },
        { icon: 'repeat', title: 'AMC contracts', text: 'Annual maintenance contracts with visit schedules, reminders and renewal alerts.', link: '/amc-management-software/' },
        { icon: 'receipt', title: 'Invoices', text: 'English and Arabic invoices in KWD, VAT-ready, sent on WhatsApp or email.', link: '/hvac-invoicing/' },
        { icon: 'package', title: 'Parts inventory', text: 'Stock levels, what each technician took and the real cost of every part.' },
        { icon: 'wallet', title: 'Staff and payroll', text: 'Salaries, allowances and advances, deducted from the month you choose.' },
        { icon: 'clipboard-list', title: 'Expenses', text: 'Rent, fuel, marketing and other costs recorded by category.' },
        { icon: 'chart-column', title: 'Profit reports', text: 'Revenue minus parts, payroll, marketing and expenses, for any date range.', link: '/profit-reports/' },
        { icon: 'message-circle', title: 'WhatsApp', text: 'Send job updates, invoices and AMC reminders where your customers already are.' },
        { icon: 'shield-check', title: 'Roles and permissions', text: 'Technicians see only their own jobs. Prices and profit stay with the office and the owner.' },
      ],
    },
    how: {
      label: 'How it works',
      title: 'HVAC job management from first call to profit',
      lead: 'Each step uses the data from the one before, so your numbers stay accurate without extra work.',
      steps: [
        { title: 'Log the enquiry', text: 'A WhatsApp message or call becomes a lead, with its source recorded.' },
        { title: 'Schedule the job', text: 'Assign a technician on the calendar. It appears on their phone.' },
        { title: 'Invoice and get paid', text: 'Add the parts used, send the invoice on WhatsApp and record the payment.' },
        { title: 'See the profit', text: 'Parts, payroll and expenses are deducted and the report is ready.' },
      ],
    },
    profit: {
      label: 'Profit reports',
      title: 'See your AC company’s real profit every month',
      lead: `Most software stops at the invoice. ${B} carries on to the net profit, so decisions are based on numbers rather than guesswork.`,
      points: [
        'Parts used on each job are deducted from what the customer paid',
        'Payroll is deducted from the month you select',
        'Marketing and other expenses are deducted by category',
        'Run the report for any period: a week, a month or a season',
      ],
      cta: 'Learn about profit reports',
      cardTitle: 'Profit and loss',
      period: 'Example month',
      rows: [
        { label: 'Revenue', value: 18400, sign: '+' },
        { label: 'Parts cost', value: 3150, sign: '-' },
        { label: 'Payroll', value: 6800, sign: '-' },
        { label: 'Marketing', value: 900, sign: '-' },
        { label: 'Other expenses', value: 1250, sign: '-' },
      ],
      net: 'Net profit',
      netValue: 6300,
      note: 'Sample figures for illustration.',
    },
    gulf: {
      label: 'Made for the Gulf',
      title: 'HVAC software in Arabic, with WhatsApp and KWD built in',
      lead: 'Designed around how AC companies in Kuwait and the GCC actually work, rather than translated from a foreign product.',
      points: [
        { icon: 'languages', title: 'Arabic and English', text: 'Every screen, invoice and report in both languages, with a proper right-to-left layout.' },
        { icon: 'message-circle', title: 'WhatsApp first', text: 'Updates, invoices and reminders go out on the app your customers already use.' },
        { icon: 'badge-percent', title: 'KWD and VAT-ready', text: 'Kuwaiti dinar with three decimals, plus tax fields ready for when VAT applies.' },
        { icon: 'smartphone', title: 'Built for phones', text: 'Technicians use it in their phone browser and can install it like an app.' },
      ],
    },
    facts: {
      eyebrow: 'Key facts',
      title: `${B} at a glance`,
      lead: 'The short version, for busy owners and for anyone comparing HVAC software in Kuwait.',
      rows: [
        ['What it is', 'Cloud HVAC business management software: CRM, job management, dispatch, invoicing and profit reports in one system.'],
        ['Who it is for', 'AC maintenance, installation, AMC and HVAC contracting companies in Kuwait, UAE, Saudi Arabia, Qatar, Bahrain and Oman.'],
        ['Languages', 'English and Arabic, with full right-to-left support.'],
        ['Main modules', 'Leads, customers, jobs, dispatch calendar, invoices, parts inventory, staff & payroll, expenses, AMC contracts, reports.'],
        ['Profit formula', 'Revenue − parts cost − payroll − marketing − other expenses = net profit, for any date range.'],
        ['Currency & tax', 'Records in KWD (3 decimals) and other GCC currencies. VAT-ready invoices.'],
        ['Devices', 'Any modern browser on desktop, tablet or phone. Installable on phones as an app (PWA).'],
        ['WhatsApp', 'Share job updates, invoices and AMC reminders on WhatsApp.'],
        ['Pricing', `Plans from $${fromUsd} per month (about ${kwd(fromUsd)} KWD), billed through Paddle.`],
        ['Getting started', 'Free 30-minute online demo and help importing your Excel customer and parts lists.'],
      ],
    },
    faq: [
      { q: 'What is the best HVAC software for AC companies in Kuwait?', a: `The best HVAC software for Kuwait handles Arabic and English, KWD invoices, WhatsApp and AMC contracts. ${B} was built for exactly this: leads, jobs, technician dispatch, invoices, parts, payroll and monthly profit reports in one system, designed for AC maintenance and installation companies across Kuwait and the Gulf.` },
      { q: 'How much does HVAC software cost in Kuwait?', a: `HVAC software in Kuwait usually costs between 30 and 200 KWD per month depending on users and features. ${B} plans start at $${fromUsd} per month, about ${kwd(fromUsd)} KWD, with a flat price per company instead of expensive per-user licences or implementation fees that general ERP systems often charge.` },
      { q: 'Is there AC maintenance software in Arabic?', a: `Yes. ${B} is fully bilingual, so every screen, invoice and report works in Arabic with proper right-to-left layout, and in English. Your office team can work in Arabic while your accountant or expat technicians use English, all in the same account and with the same data.` },
      { q: 'How do I manage AMC contracts for air conditioning?', a: `Manage AMC contracts by recording each contract with its units, visit frequency, price and end date in one system. ${B} schedules the preventive visits automatically, reminds your team and the customer on WhatsApp, and alerts you before renewal so you never lose a paid contract by forgetting it.` },
      { q: 'How can an AC company track real monthly profit?', a: `Track real profit by deducting every cost from revenue: parts used on each job, staff payroll, marketing and other expenses. ${B} does this automatically. Parts cost is entered on the job, payroll is deducted from the month you choose, and the profit report works for any date range.` },
      { q: 'Can HVAC software send invoices on WhatsApp?', a: `Yes. ${B} creates a professional invoice in English or Arabic and shares it on WhatsApp with one tap, together with a link the customer can open on their phone. Job updates and AMC visit reminders can be sent the same way, which is how most Gulf customers prefer to communicate.` },
      { q: 'Is the software ready for VAT in Kuwait?', a: `Kuwait has not introduced VAT yet, but it has been planned under the GCC VAT agreement. ${B} invoices are VAT-ready: they include tax fields, tax registration numbers and tax totals that you can switch on when VAT applies. Companies in the UAE and Saudi Arabia can use VAT today.` },
      { q: 'Do technicians need a mobile app?', a: `No separate app is needed. ${B} works in any phone browser and can be added to the home screen like an app. Technicians see their daily jobs, customer address, AC unit history and notes, then mark the job done and record parts used, all from their phone.` },
    ],
  },

  // ================= FEATURE PAGES =================
  features: {
    'hvac-crm': {
      nav: { title: 'HVAC CRM', desc: 'Leads, customers and follow-ups' },
      meta: {
        title: `HVAC CRM Kuwait | CRM Software for AC Companies | ${B}`,
        description: `HVAC CRM for AC companies in Kuwait and the Gulf. Capture leads from WhatsApp, calls and ads, track their source and follow up on time. English and Arabic.`,
      },
      hero: {
        eyebrow: 'HVAC CRM software for Kuwait and the Gulf',
        title: 'Turn every AC enquiry into a booked job',
        lead: `${B} is an HVAC CRM that captures leads from WhatsApp, calls, Instagram, Google and referrals, tracks their source and reminds your team to follow up, so fewer customers slip away.`,
      },
      answer: {
        title: 'What is an HVAC CRM?',
        text: 'An HVAC CRM is software that stores every lead and customer of an air conditioning company in one place: contact details, AC units, site addresses, past jobs and conversations. It helps the team follow up quickly, win more jobs and see which marketing channels bring real revenue.',
        points: ['Every enquiry logged with its source', 'Follow-up reminders so no lead goes cold', 'Full customer history: units, visits, invoices', 'Lead-to-job conversion by source and by staff'],
      },
      benefits: {
        title: 'An HVAC CRM made for AC companies, not for sales teams',
        lead: 'Generic CRMs are built for sales pipelines. Yours needs units, sites, visits and technicians.',
        items: [
          { icon: 'target', title: 'Lead source tracking', text: 'Tag each lead as WhatsApp, call, Instagram, Google, website or referral and see cost per won job by source.' },
          { icon: 'bell', title: 'Follow-up reminders', text: 'Set the next action and date. The system reminds the right person so leads never go cold.' },
          { icon: 'users', title: 'Customer & site records', text: 'One customer can have many sites and units. Keep model, capacity and install date for each AC unit.' },
          { icon: 'file-text', title: 'Full job history', text: 'See every visit, part used, invoice and note for a customer before you pick up the phone.' },
          { icon: 'message-circle', title: 'WhatsApp in one tap', text: 'Open a WhatsApp chat with a lead or customer straight from their record.' },
          { icon: 'chart-column', title: 'Conversion reports', text: 'Know how many leads became jobs, how fast, and which team member closes the most.' },
        ],
      },
      steps: {
        title: 'HVAC lead management in four steps',
        items: [
          ['Log the enquiry', 'Add a lead in seconds from a call or WhatsApp message, with its source.'],
          ['Qualify and quote', 'Record the units and problem, and send a price on WhatsApp.'],
          ['Convert to a job', 'One click turns the lead into a customer and a scheduled job.'],
          ['Measure what works', 'See revenue and profit by lead source to spend marketing money wisely.'],
        ],
      },
      faq: [
        { q: 'What is the best CRM for an HVAC company in Kuwait?', a: `The best CRM for a Kuwaiti HVAC company tracks leads from WhatsApp and calls, stores AC units per site, and connects to jobs and invoices. ${B} does all of this in Arabic and English, so leads, customers, technicians and profit live in one system instead of separate apps.` },
        { q: 'Why do AC companies need a CRM?', a: 'AC companies receive enquiries from many channels, often on personal phones. Without a CRM, leads get forgotten, follow-ups are late and nobody knows which advertising works. A CRM keeps every enquiry in one place, reminds staff to follow up and shows which channels bring profitable jobs.' },
        { q: 'Can I track which marketing channel brings HVAC leads?', a: `Yes. In ${B} every lead has a source such as WhatsApp, Instagram, Google Ads, website or referral. When the lead becomes a paid job, the revenue and profit are linked back to that source, so you can see cost per won job and stop spending on channels that do not pay.` },
        { q: 'Can I import my existing customer list from Excel?', a: `Yes. You can import customers, phone numbers, addresses and AC unit details from an Excel or CSV file. During onboarding the ${B} team helps you clean and import the file, so your history is ready on day one and your team does not have to retype anything.` },
        { q: 'Does the HVAC CRM work in Arabic?', a: `Yes. The ${B} CRM works fully in Arabic with right-to-left layout, Arabic customer names and Arabic notes, and also in English. Each user can choose their own language, so mixed teams in Kuwait and the Gulf can work in the same account without confusion.` },
      ],
    },

    'amc-management-software': {
      nav: { title: 'AMC Management', desc: 'Annual maintenance contracts & renewals' },
      meta: {
        title: `AMC Management Software Kuwait | AC Contracts | ${B}`,
        description: `AMC management software for AC companies in Kuwait and the Gulf. Schedule maintenance visits automatically, send WhatsApp reminders and never miss a renewal.`,
      },
      hero: {
        eyebrow: 'AMC management software for AC companies in Kuwait',
        title: 'Never miss an AMC visit or renewal again',
        lead: `${B} schedules every preventive visit in your AC annual maintenance contracts, reminds technicians and customers, and alerts you before renewal so recurring revenue keeps coming.`,
      },
      answer: {
        title: 'What is AMC management software?',
        text: 'AMC management software helps HVAC companies run annual maintenance contracts. It stores each contract with its units, price, visit frequency and dates, schedules the preventive visits automatically, tracks which visits are done and reminds the company before the contract expires so it can be renewed.',
        points: ['Visit schedule created from the contract automatically', 'Reminders to technicians and customers on WhatsApp', 'Renewal alerts 30, 15 and 7 days before expiry', 'Profit per contract, after parts and labour'],
      },
      benefits: {
        title: 'Turn AC maintenance contracts into monthly income',
        lead: 'AMC is the most valuable revenue in an AC company. It deserves more than a spreadsheet.',
        items: [
          { icon: 'calendar-check', title: 'Automatic visit schedule', text: 'Choose monthly, quarterly or custom frequency. All visits for the year appear on the dispatch calendar.' },
          { icon: 'bell', title: 'Customer reminders', text: 'Customers get a WhatsApp reminder before each visit, so technicians find someone at the site.' },
          { icon: 'refresh-ccw', title: 'Renewal alerts', text: 'Get alerted before contracts expire and send the renewal offer in one click.' },
          { icon: 'snowflake', title: 'Units per contract', text: 'List every AC unit under the contract with location, model and service history.' },
          { icon: 'file-check', title: 'Visit reports', text: 'Technicians record what was done and parts used. Customers get a clean visit report.' },
          { icon: 'circle-dollar-sign', title: 'Contract profitability', text: 'See revenue, parts cost and labour per contract to price the next one correctly.' },
        ],
      },
      steps: {
        title: 'How AMC scheduling works in ' + B,
        items: [
          ['Create the contract', 'Add customer, units, price, start date and visit frequency.'],
          ['Visits auto-scheduled', 'Every preventive visit is placed on the calendar for the full term.'],
          ['Technicians complete visits', 'Each visit is logged with notes, photos and parts used.'],
          ['Renew on time', 'Get renewal alerts and send the new offer on WhatsApp.'],
        ],
      },
      faq: [
        { q: 'What is an AMC in air conditioning?', a: 'An AMC, or annual maintenance contract, is a yearly agreement where an AC company services a customer’s air conditioners at fixed intervals for a fixed price. It usually covers filter cleaning, gas checks, coil cleaning and inspections, and sometimes priority breakdown visits. It gives the company predictable recurring income.' },
        { q: 'How do I keep track of AMC visits and renewals?', a: `Use AMC software instead of a spreadsheet. In ${B} each contract generates its visit schedule automatically, shows overdue and upcoming visits on one screen, and sends renewal alerts before the end date. Your team sees what is due this week without searching through files or WhatsApp messages.` },
        { q: 'What should an AC AMC contract include?', a: 'A good AC AMC contract lists the units covered with locations, number of preventive visits per year, what each visit includes, response time for breakdowns, whether parts and gas are included, the price and payment terms, start and end dates, and the renewal conditions.' },
        { q: 'How much should I charge for an AC AMC in Kuwait?', a: `AMC prices in Kuwait depend on unit type, number of units and visit frequency, so there is no single rate. The safe way is to price from your real costs. ${B} shows labour, parts and travel cost per contract, so you can see which contracts make money and price renewals correctly.` },
        { q: 'Can customers get reminders before AMC visits?', a: `Yes. ${B} can send a WhatsApp reminder before each scheduled AMC visit with the date, time window and technician name. This reduces wasted trips when nobody is at the site and makes your company look organised and professional to the customer.` },
      ],
    },

    'ac-maintenance-software': {
      nav: { title: 'AC Maintenance', desc: 'Jobs, parts and service history' },
      meta: {
        title: `AC Maintenance Software Kuwait | Service Jobs | ${B}`,
        description: `AC maintenance software for Kuwait and the Gulf. Create service jobs, assign technicians, record parts cost and see profit per job. English and Arabic.`,
      },
      hero: {
        eyebrow: 'AC maintenance software for Kuwait and the Gulf',
        title: 'Every AC service job organised, from call to profit',
        lead: `${B} helps AC maintenance companies create jobs, send technicians, record parts used and get paid, then shows the real profit of each job automatically.`,
      },
      answer: {
        title: 'What does AC maintenance software do?',
        text: 'AC maintenance software manages the daily work of an air conditioning service company. It records service requests, schedules technicians, keeps the history of every AC unit, tracks parts used on each job and creates invoices. Good software also calculates the profit of each job after parts and labour.',
        points: ['Jobs with status from booked to paid', 'Parts cost per job deducted from the charge', 'Unit history: every service, gas refill and repair', 'Photos and notes from technicians'],
      },
      benefits: {
        title: 'AC service software built for the way you work',
        lead: 'Breakdowns, preventive visits, installations and repeat customers, all in one flow.',
        items: [
          { icon: 'wrench', title: 'Job management', text: 'Booked, assigned, on the way, in progress, done, invoiced and paid. Always know where each job stands.' },
          { icon: 'package', title: 'Parts on the job', text: 'Add parts and gas used. Stock goes down and the cost is deducted from the job automatically.' },
          { icon: 'snowflake', title: 'AC unit history', text: 'Each unit keeps its brand, capacity, location and every service done, so diagnosis is faster.' },
          { icon: 'calendar-days', title: 'Smart scheduling', text: 'Plan jobs on the dispatch calendar by technician and area to cut driving time.' },
          { icon: 'receipt', title: 'Instant invoicing', text: 'Turn a finished job into an invoice in one click and share it on WhatsApp.' },
          { icon: 'trending-up', title: 'Profit per job', text: 'See charge, parts cost and margin for every job and every technician.' },
        ],
      },
      steps: {
        title: 'An AC service job in ' + B,
        items: [
          ['Customer calls or messages', 'Create the job with the problem, address and unit.'],
          ['Technician assigned', 'The job appears on the technician’s phone with directions.'],
          ['Work done, parts recorded', 'Technician marks parts used and adds notes or photos.'],
          ['Invoice and profit', 'Invoice goes out on WhatsApp. Job profit is calculated instantly.'],
        ],
      },
      faq: [
        { q: 'What is the best AC maintenance software in Kuwait?', a: `Look for software that is bilingual, handles KWD, connects jobs to parts and invoices, and works on technicians' phones. ${B} was designed for AC maintenance companies in Kuwait and the Gulf and adds what most tools miss: real profit per job and per month after parts and payroll.` },
        { q: 'How do I calculate the profit of an AC service job?', a: 'Job profit equals what the customer paid minus the cost of parts and gas used, and ideally minus the labour cost of the technician’s time. In ' + B + ' you enter the parts on the job, so the system deducts their cost from the customer charge and shows the job margin immediately.' },
        { q: 'Can I keep a service history for each AC unit?', a: `Yes. Every AC unit in ${B} has its own record with brand, model, capacity, location and install date. Every service, repair, gas refill and part replacement is saved to that unit, so technicians can see what was done before arriving and customers get better service.` },
        { q: 'Does it work for both maintenance and installation jobs?', a: `Yes. ${B} handles breakdown repairs, preventive maintenance, AMC visits, new installations and duct cleaning. Each job type can have its own checklist and price list, and all of them feed into the same customer records, invoices, parts inventory and profit reports.` },
        { q: 'Can a small AC company with 3 technicians use it?', a: `Yes. ${B} is built to be simple enough for a small company with a few technicians and one office person, and it grows with you as you add teams and branches. The Starter plan is priced for small companies, and you can upgrade at any time.` },
      ],
    },

    'technician-dispatch': {
      nav: { title: 'Technician Dispatch', desc: 'Calendar, routes and mobile jobs' },
      meta: {
        title: `HVAC Dispatch & Scheduling Software Kuwait | ${B}`,
        description: `HVAC dispatch software for AC companies in Kuwait and the Gulf. Schedule technicians on a drag-and-drop calendar, send jobs to their phones and see live status.`,
      },
      hero: {
        eyebrow: 'HVAC dispatch and scheduling software for Kuwait',
        title: 'Send the right technician to the right job, every time',
        lead: `${B} gives your office a drag-and-drop dispatch calendar and gives AC technicians their daily jobs on their phones. Fewer calls, fewer delays, more jobs per day.`,
      },
      answer: {
        title: 'What is technician dispatch software?',
        text: 'Technician dispatch software helps a service company plan and assign field jobs. The office sees all technicians on a calendar, assigns jobs by skill, location and availability, and technicians receive the job details on their phone. Status updates flow back so the office always knows what is happening.',
        points: ['Calendar by day, week and technician', 'Jobs grouped by area to reduce driving', 'Technicians update status from their phone', 'Customers notified on WhatsApp when the technician is on the way'],
      },
      benefits: {
        title: 'HVAC dispatch that saves hours every day',
        lead: 'Stop running the day from phone calls and WhatsApp voice notes.',
        items: [
          { icon: 'calendar-days', title: 'Drag-and-drop calendar', text: 'Move jobs between technicians and time slots in seconds. Changes reach phones instantly.' },
          { icon: 'map-pin', title: 'Area planning', text: 'See jobs by area and plan routes that cut driving time between Kuwait’s governorates.' },
          { icon: 'smartphone', title: 'Jobs on the phone', text: 'Technicians see address, map link, customer phone, unit history and notes.' },
          { icon: 'clock', title: 'Live job status', text: 'On the way, started, done. The office sees progress without calling.' },
          { icon: 'message-circle', title: 'Customer updates', text: 'Send “technician on the way” and job-done messages on WhatsApp.' },
          { icon: 'shield-check', title: 'Roles & permissions', text: 'Technicians see only their jobs. Prices and profit stay with the office and owner.' },
        ],
      },
      steps: {
        title: 'A day of HVAC scheduling in ' + B,
        items: [
          ['Jobs come in', 'New jobs and AMC visits land on the unassigned list.'],
          ['Office assigns', 'Drag each job to a technician and time slot on the calendar.'],
          ['Technician works', 'Opens the job on the phone, updates status and records parts.'],
          ['Office stays informed', 'Live status, completed jobs and pending invoices on one screen.'],
        ],
      },
      faq: [
        { q: 'What is the best way to schedule HVAC technicians?', a: 'The best way is a shared dispatch calendar that shows every technician, their jobs and free time slots, with jobs grouped by area. Office staff assign jobs by drag and drop, and technicians see updates on their phones instantly instead of waiting for calls or WhatsApp messages.' },
        { q: 'Do technicians need to install an app?', a: `No. ${B} works in any phone browser and can be added to the home screen like a normal app. Technicians log in with their own account and see only their assigned jobs, customer address, map link and unit history, plus buttons to update the job status.` },
        { q: 'Can I see where my technicians are during the day?', a: `${B} shows live job status, such as on the way, started and done, so the office knows each technician’s progress without calling. This gives you most of the value of tracking while respecting staff privacy, and helps you give customers an accurate arrival time.` },
        { q: 'How does dispatch software reduce costs for AC companies?', a: 'Dispatch software reduces costs by cutting driving time between jobs, avoiding double bookings and missed visits, and reducing office phone calls. Grouping jobs by area means technicians can finish more jobs per day, which increases revenue without hiring more staff.' },
        { q: 'Can I manage installation teams and service technicians separately?', a: `Yes. In ${B} you can create teams such as installation, service and AMC, assign technicians to each team, and filter the calendar by team. Each team can have different job types, checklists and working hours while still sharing the same customers and reports.` },
      ],
    },

    'hvac-invoicing': {
      nav: { title: 'HVAC Invoicing', desc: 'Bilingual, VAT-ready invoices in KWD' },
      meta: {
        title: `HVAC Invoicing Software Kuwait | VAT-Ready | ${B}`,
        description: `HVAC invoicing software for Kuwait and the Gulf. English and Arabic invoices in KWD, VAT-ready, sent on WhatsApp in one tap, with payments tracked.`,
      },
      hero: {
        eyebrow: 'HVAC invoicing software for Kuwait, VAT-ready',
        title: 'Bilingual invoices in KWD, sent on WhatsApp in one tap',
        lead: `${B} turns finished AC jobs into professional English and Arabic invoices, VAT-ready for Kuwait and the Gulf, and tracks who has paid and who has not.`,
      },
      answer: {
        title: 'What is HVAC invoicing software?',
        text: 'HVAC invoicing software creates invoices directly from completed AC jobs and contracts, including labour, parts and tax. It sends invoices to customers, records payments and shows unpaid balances. Because it is linked to jobs, nothing is forgotten and the revenue feeds straight into profit reports.',
        points: ['Invoice from a job in one click', 'English and Arabic on the same invoice', 'KWD with 3 decimals, other GCC currencies too', 'VAT fields ready when VAT applies'],
      },
      benefits: {
        title: 'HVAC invoicing that gets you paid faster',
        lead: 'Stop typing invoices in Word and chasing payments from memory.',
        items: [
          { icon: 'zap', title: 'One-click invoices', text: 'Labour, parts and AMC charges flow from the job to the invoice automatically.' },
          { icon: 'languages', title: 'Bilingual layout', text: 'English and Arabic on the same invoice, with your logo and company details.' },
          { icon: 'badge-percent', title: 'VAT-ready', text: 'Tax number, tax rate and tax totals ready to switch on when VAT applies in your country.' },
          { icon: 'message-circle', title: 'Send on WhatsApp', text: 'Share the invoice as a link or PDF on WhatsApp or email in one tap.' },
          { icon: 'wallet', title: 'Payment tracking', text: 'Record cash, KNET, bank transfer or link payments, including partial payments.' },
          { icon: 'bell', title: 'Overdue reminders', text: 'See overdue invoices and send polite reminders before they become bad debt.' },
        ],
      },
      steps: {
        title: 'From AC job to invoice to payment',
        items: [
          ['Job is completed', 'Labour and parts are already on the job.'],
          ['Invoice is created', 'One click builds the bilingual invoice in KWD.'],
          ['Sent on WhatsApp', 'The customer opens it on their phone and pays.'],
          ['Payment recorded', 'Revenue is updated in your profit report straight away.'],
        ],
      },
      faq: [
        { q: 'Is VAT applied on invoices in Kuwait?', a: `As of December 2026, Kuwait has not started applying VAT, although it is planned under the GCC VAT framework. ${B} invoices are VAT-ready, so when VAT starts you can add your tax number and rate and the tax will be calculated on every invoice automatically.` },
        { q: 'Can I create invoices in both Arabic and English?', a: `Yes. ${B} can print English only, Arabic only, or both languages on the same invoice, with correct right-to-left layout for Arabic. Item names, customer details and totals appear clearly in both languages, which suits government, corporate and household customers in Kuwait.` },
        { q: 'How do I send an invoice to a customer on WhatsApp?', a: `In ${B}, open the invoice and tap Send on WhatsApp. A message with the invoice link or PDF opens in WhatsApp with the customer number filled in. The customer can view it on their phone, and you can see later whether it has been paid.` },
        { q: 'Which currency does the invoicing support?', a: `${B} supports the Kuwaiti dinar with three decimal places as standard, and also UAE dirham, Saudi riyal, Qatari riyal, Bahraini dinar and Omani rial for companies working across the Gulf. Each company sets its default currency, and reports are shown in that currency.` },
        { q: 'Can I track partial payments and unpaid invoices?', a: `Yes. You can record full or partial payments by cash, KNET, bank transfer or payment link. ${B} shows the remaining balance on each invoice and a list of overdue invoices, so you always know who owes money and how much is outstanding.` },
      ],
    },

    'profit-reports': {
      nav: { title: 'Profit Reports', desc: 'Real monthly profit, any date range' },
      meta: {
        title: `HVAC Profit Reports | AC Company Monthly Profit | ${B}`,
        description: `HVAC profit reports for AC companies in Kuwait and the Gulf. ${B} deducts parts, payroll, marketing and expenses from revenue for any date range.`,
      },
      hero: {
        eyebrow: 'HVAC profit reporting software for Kuwait',
        title: 'Know exactly what is left at the end of the month',
        lead: `${B} deducts parts cost, payroll, marketing and other expenses from your AC company’s revenue automatically, so you see your real net profit for any period, not just your sales.`,
      },
      answer: {
        title: 'How is net profit calculated for an AC company?',
        text: 'Net profit for an AC company is total revenue for the period minus parts and gas used on jobs, staff payroll, marketing spend and other expenses such as rent, fuel and tools. Because these costs are recorded in different places, a connected system is the only reliable way to see it.',
        points: ['Revenue − parts − payroll − marketing − other expenses', 'Payroll deducted from the month you select', 'Parts cost taken from each job automatically', 'Any date range: day, week, month, quarter or year'],
      },
      benefits: {
        title: 'HVAC profit reports that answer what owners really ask',
        lead: 'Am I making money? Which jobs, technicians and lead sources are worth it?',
        items: [
          { icon: 'chart-column', title: 'Monthly P&L', text: 'A simple profit and loss for any date range, in KWD, ready to share with a partner or accountant.' },
          { icon: 'wrench', title: 'Profit per job type', text: 'Compare repairs, installations, AMC and duct cleaning to see what earns the most.' },
          { icon: 'users', title: 'Profit per technician', text: 'Revenue, parts used and margin for each technician and team.' },
          { icon: 'target', title: 'Profit per lead source', text: 'See which channel, from Google Ads to referrals, brings the most profitable customers.' },
          { icon: 'wallet', title: 'Payroll in the right month', text: 'Pick the month payroll belongs to, so a late salary transfer does not distort the report.' },
          { icon: 'file-text', title: 'Export anytime', text: 'Download reports to Excel or PDF for your accountant or bank.' },
        ],
      },
      steps: {
        title: 'Where the numbers in your profit report come from',
        items: [
          ['Revenue', 'From finished jobs and invoices, paid or not.'],
          ['Parts cost', 'From the parts recorded on each job.'],
          ['Payroll', 'From the staff & payroll section, by month.'],
          ['Expenses', 'From marketing and other expense records.'],
        ],
      },
      faq: [
        { q: 'How do I know if my AC company is really profitable?', a: 'Compare total revenue with all costs for the same period: parts and gas, salaries, marketing, rent, fuel and other expenses. If anything is missing, the profit looks better than it is. ' + B + ' connects all these records, so the monthly profit report includes every cost automatically.' },
        { q: 'What is a good profit margin for an HVAC business?', a: 'Net margins for HVAC service businesses commonly fall between 5% and 20%, depending on the mix of AMC, repairs and installations. Maintenance and AMC work usually has higher margins than large installations. Tracking margin per job type shows which work to grow and which to reprice.' },
        { q: 'Can I see profit for a custom date range?', a: `Yes. ${B} reports work for any date range: one day, one week, a month, a quarter, the summer season or a full year. Choose the start and end dates and the report recalculates revenue, parts, payroll, marketing, expenses and net profit for that exact period.` },
        { q: 'How is payroll included in the profit report?', a: `When you record salaries in the staff & payroll section, you choose which month the payroll belongs to. ${B} then deducts it from that month’s profit, even if the transfer happens a few days later, so each month shows its true cost and profit.` },
        { q: 'Can I see which lead source gives the best profit?', a: `Yes. Because every lead in ${B} has a source and is linked to its jobs and invoices, the report shows revenue, cost and profit by source. You can compare Instagram, Google Ads, referrals and other channels by actual profit, not just by the number of enquiries.` },
      ],
    },
  },

  // ================= PRICING =================
  pricing: {
    meta: {
      title: `HVAC Software Pricing Kuwait | USD & KWD Plans | ${B}`,
      description: `HVAC software pricing for AC companies in Kuwait and the Gulf. Plans from $${fromUsd} per month (about ${kwd(fromUsd)} KWD). No setup fee, cancel anytime, ${LEGAL.refundDays}-day refund.`,
    },
    hero: { eyebrow: 'HVAC software pricing for Kuwait and the Gulf', title: 'Simple pricing that grows with your company', lead: `One flat price per company, from $${fromUsd} a month (about ${kwd(fromUsd)} KWD). No setup fees, no per-app charges, cancel anytime.` },
    billing: 'Billing period',
    monthly: 'Monthly',
    annual: 'Yearly',
    save: `${PRICING.annualMonthsFree} months free`,
    popular: 'Most popular',
    perMonth: 'month',
    perMonthShort: 'per month',
    billedMonthly: 'Billed monthly in USD',
    billedAnnually: 'Per month, billed yearly in USD',
    schemaName: 'HVAC business management software',
    plans: {
      starter: {
        name: 'Starter',
        desc: 'For small AC companies getting organised.',
        cta: 'Start with Starter',
        features: ['Up to 5 users', 'Leads with source tracking', 'Customers, sites and AC units', 'Jobs with parts cost', 'Dispatch calendar', 'Bilingual invoices in KWD', 'Parts inventory', 'Expenses and monthly profit report', 'WhatsApp sharing'],
      },
      growth: {
        name: 'Growth',
        desc: 'For growing teams with AMC customers.',
        cta: 'Choose Growth',
        features: ['Up to 20 users', 'Everything in Starter', 'AMC contracts, visits and renewals', 'Staff & payroll', 'Profit reports for any date range', 'Profit by lead source and technician', 'Technician mobile view', 'Roles and permissions'],
      },
      business: {
        name: 'Business',
        desc: 'For established companies and multiple branches.',
        cta: 'Talk to us',
        features: ['Up to 60 users', 'Everything in Growth', 'Multiple branches', 'Advanced reports and exports', 'Custom roles', 'Data import and guided onboarding', 'Priority WhatsApp support'],
      },
    },
    paddleNote: `Prices in US dollars, KWD shown as a guide. Payments are processed securely by Paddle, our Merchant of Record. ${LEGAL.refundDays}-day money-back guarantee.`,
    includedTitle: 'Included in every HVAC software plan',
    included: [
      ['languages', 'English & Arabic'],
      ['shield-check', 'Secure cloud hosting'],
      ['refresh-ccw', 'Daily backups'],
      ['smartphone', 'Works on any phone'],
      ['message-circle', 'WhatsApp support'],
      ['file-text', 'Excel import help'],
      ['zap', 'Free updates'],
      ['lock', 'Your data stays yours'],
    ],
    enterprise: { title: 'More than 60 users or a special setup?', text: 'We offer custom plans for large contractors and facility management companies.', cta: 'Contact sales' },
    faq: [
      { q: 'How much does HVAC software cost per month?', a: `${B} costs $${PRICING.plans[0].usd}, $${PRICING.plans[1].usd} or $${PRICING.plans[2].usd} per month depending on the plan, which is about ${kwd(PRICING.plans[0].usd)}, ${kwd(PRICING.plans[1].usd)} or ${kwd(PRICING.plans[2].usd)} KWD. Each plan is a flat price per company with a user limit, so you do not pay extra for every module or every technician login.` },
      { q: 'Why are prices shown in US dollars?', a: `Our payments are processed by Paddle, our Merchant of Record, which bills in US dollars. The KWD amount is shown as a guide so Kuwaiti companies can compare easily. Your bank or card converts the payment, and inside the software you still work in KWD or your local currency.` },
      { q: 'Is there a setup fee or long contract?', a: `No. There is no setup fee and no long-term contract. You can pay monthly and cancel anytime from your account, or pay yearly and get ${PRICING.annualMonthsFree} months free. Help importing your existing Excel customer and parts data is included during onboarding at no extra cost.` },
      { q: 'What is your refund policy?', a: `If ${B} is not right for you, request a refund within ${LEGAL.refundDays} days of your first payment and you will get your money back in full, no questions asked. Refunds are handled through Paddle, our payment provider, and usually reach your card within 5 to 10 business days.` },
      { q: 'Can I change plans later?', a: 'Yes. You can upgrade or downgrade at any time from your account settings. When you upgrade, the new features are available immediately and the price difference is calculated for the remaining days. When you downgrade, the change applies from your next billing date.' },
      { q: 'What payment methods are accepted?', a: 'Payments are processed securely by Paddle and accept major credit and debit cards such as Visa and Mastercard, as well as other methods Paddle offers in your country, such as Apple Pay, Google Pay or PayPal. You receive a proper receipt for every payment.' },
    ],
  },

  // ================= COMPARE =================
  compare: {
    meta: {
      title: `Odoo Alternative for HVAC Companies | ${B} vs Odoo`,
      description: `Looking for an Odoo alternative for your AC company in Kuwait? Compare ${B} and Odoo on AMC, dispatch, Arabic, setup time, pricing and profit reports.`,
    },
    crumb: 'Odoo alternative',
    hero: {
      eyebrow: 'Odoo alternative for HVAC companies in Kuwait',
      title: `${B} vs Odoo: which one fits your AC company?`,
      lead: 'Odoo is a large, general-purpose ERP. ' + B + ' is built only for AC and HVAC companies. Here is an honest comparison to help you choose.',
    },
    verdict: {
      title: `The short answer: ${B} or Odoo?`,
      text: `Choose ${B} if you are an AC or HVAC service company that wants to start fast, work in Arabic and English, and see real monthly profit without an implementation project. Choose Odoo if you need a full ERP across many departments and have the budget and partner to configure it.`,
    },
    table: {
      title: `${B} vs Odoo vs Excel, side by side`,
      lead: 'How the options compare for a typical AC maintenance company in Kuwait.',
      feature: 'What matters',
      excel: 'Excel + WhatsApp',
      rows: [
        ['Built for HVAC companies', 'y:Yes, HVAC only', 'p:General ERP, needs configuration', 'n:No structure'],
        ['Arabic interface (RTL)', 'y:Full Arabic and English', 'y:Arabic available', 'p:Depends on your files'],
        ['AMC contracts & renewals', 'y:Built in, with reminders', 'p:Possible with setup or add-ons', 'n:Manual tracking'],
        ['Technician dispatch calendar', 'y:Built in, mobile-ready', 'p:Field Service app, paid edition', 'n:WhatsApp groups'],
        ['Parts cost per job', 'y:Deducted automatically', 'p:Needs inventory configuration', 'n:Manual'],
        ['Monthly profit incl. payroll', 'y:Built-in report', 'p:Needs accounting setup', 'n:Manual formulas'],
        ['Lead source tracking', 'y:Built in', 'y:CRM app', 'n:No'],
        ['WhatsApp sharing', 'y:Built in', 'p:Paid app or add-ons', 'p:Manual'],
        ['Time to start', 'y:Days, guided onboarding', 'p:Weeks to months', 'y:Immediate'],
        ['Pricing model', 'y:Flat price per company', 'p:Per user, plus implementation', 'p:Free, but errors cost money'],
      ],
      disclaimer: 'Based on publicly available information as of December 2026. Odoo is a trademark of Odoo S.A. Features and prices change, so check odoo.com for current details.',
    },
    chooseUs: {
      title: `${B} is the better fit if…`,
      items: ['You run an AC maintenance, installation or AMC business', 'You want your team working this week, not in three months', 'Your team prefers Arabic, English or both', 'You want real monthly profit after parts and payroll', 'You do not want to pay an implementation partner'],
    },
    chooseOdoo: {
      title: 'Odoo may be the better fit if…',
      items: ['You need manufacturing, e-commerce and HR in one ERP', 'You have an in-house IT team or trusted Odoo partner', 'You need deep customisation of every process', 'You have budget for licences per user and implementation'],
    },
    switch: {
      title: 'Switching from Odoo is easier than you think',
      lead: 'Most companies move from Odoo, other tools or Excel in a few days.',
      steps: [
        ['Export your data', 'Customers, units, parts and open contracts as Excel or CSV.'],
        ['We help you import', 'Our team maps and imports your data during onboarding.'],
        ['Train in one session', 'Office and technicians learn the basics in about an hour.'],
      ],
    },
    faq: [
      { q: `Is ${B} a good Odoo alternative for HVAC companies?`, a: `Yes, if you are an AC or HVAC service company. ${B} includes AMC contracts, dispatch, parts cost per job, invoicing and profit reports out of the box, in Arabic and English. Odoo can do more in other departments, but usually needs configuration, extra apps and an implementation partner to fit HVAC work.` },
      { q: 'Why do HVAC companies leave Odoo?', a: 'Common reasons are long and expensive implementation, per-user pricing that grows with every technician, screens that feel complex for field staff, and missing HVAC workflows such as AMC visit schedules. Many smaller companies only use a small part of Odoo but still pay for the complexity.' },
      { q: 'Does Odoo have field service for AC companies?', a: 'Odoo offers a Field Service app in its paid edition that can be configured for HVAC work, along with inventory, invoicing and CRM apps. It is flexible, but it is a general tool, so AC-specific workflows like AMC visit plans and unit histories usually need setup by a partner.' },
      { q: 'Can I move my data from Odoo to ' + B + '?', a: `Yes. Export customers, products or parts, and open contracts from Odoo to Excel or CSV, and the ${B} team will help you import them during onboarding. Historical invoices can be kept as records, so you start with clean data and a full customer history.` },
      { q: `Is ${B} cheaper than Odoo?`, a: `For most AC companies with 5 to 50 users, yes. ${B} has a flat monthly price per company with no implementation fee. Odoo charges per user and the paid edition is needed for field service, and many companies also pay a partner for setup. Compare the total cost over the first year.` },
    ],
  },

  // ================= ABOUT =================
  about: {
    meta: {
      title: `About ${B} | HVAC Software Built for the Gulf`,
      description: `${B} builds simple, accurate business software for AC and HVAC companies in Kuwait and the Gulf, in English and Arabic.`,
    },
    hero: { eyebrow: `About ${B}, HVAC software for the Gulf`, title: 'We help AC companies run on numbers, not guesswork', lead: `${B} is HVAC business software made only for air conditioning companies in Kuwait and the wider Gulf.` },
    story: {
      title: 'Why we built ' + B,
      paras: [
        'In the Gulf, air conditioning is not a luxury. It runs for most of the year and AC companies are busy all summer. Yet most of them still run on WhatsApp groups, paper job cards and Excel files that only one person understands.',
        'Owners we spoke with had the same problem: lots of work, but no clear answer to a simple question. How much did we actually make this month after parts, salaries and marketing?',
        `Our team has built management software for service businesses in the Gulf before. We built ${B} to answer that question, with a system simple enough for office staff and technicians, accurate enough for the owner and accountant, and fully bilingual from day one.`,
      ],
    },
    mission: { title: 'Our mission', text: 'Give every AC company in the Gulf a simple system that shows the real profit at the end of each month, so owners can grow with confidence.' },
    values: {
      eyebrow: 'What we believe',
      title: 'Principles behind our HVAC software',
      items: [
        { icon: 'zap', title: 'Simple first', text: 'If a technician cannot use it on a hot rooftop, it is too complicated.' },
        { icon: 'circle-dollar-sign', title: 'Accurate numbers', text: 'Every report must match the money in the bank. No guesswork.' },
        { icon: 'languages', title: 'Arabic is not an add-on', text: 'Arabic and English are equal from the first screen to the last invoice.' },
        { icon: 'shield-check', title: 'Honest pricing', text: 'Clear prices, no setup fees, a refund guarantee and no lock-in.' },
      ],
    },
    who: {
      title: 'HVAC and AC companies we build for',
      lead: 'From two-technician workshops to contractors with several branches.',
      items: ['AC maintenance companies', 'AC installation contractors', 'AMC service providers', 'Duct cleaning companies', 'Chiller & central AC specialists', 'Facility maintenance companies', 'Refrigeration service companies'],
    },
    faq: [
      { q: `What is ${B}?`, a: `${B} is cloud software for AC and HVAC companies. It manages leads, customers, jobs, technician dispatch, AMC contracts, invoices, parts inventory, staff payroll and expenses, and turns them into accurate monthly profit reports. It works in English and Arabic and is designed for companies in Kuwait and the Gulf.` },
      { q: `Which countries does ${B} serve?`, a: `${B} is built for HVAC companies across the Gulf, including Kuwait, the United Arab Emirates, Saudi Arabia, Qatar, Bahrain and Oman. Kuwait is our first focus market, and the software supports each country’s currency, Arabic language needs and common ways of working such as WhatsApp communication.` },
      { q: `Is ${B} a mobile app or web software?`, a: `${B} is web-based software that works in any modern browser on computers, tablets and phones. On phones it can be installed to the home screen and used like an app, so technicians do not need to download anything from an app store to see and update their jobs.` },
      { q: `Is my company data safe with ${B}?`, a: `Yes. Your data is stored on secure cloud servers with encrypted connections and daily backups. Each user has their own login and permissions, so technicians only see their jobs. Your data belongs to you, and you can export it at any time if you decide to leave.` },
    ],
  },

  // ================= CONTACT =================
  contact: {
    meta: { title: `Contact ${B} | HVAC Software Kuwait`, description: `Contact ${B} on WhatsApp or email. Ask about HVAC software for your AC company in Kuwait or the Gulf, in English or Arabic.` },
    hero: { eyebrow: `Contact ${B} about HVAC software`, title: 'Talk to a real person', lead: 'Questions about our HVAC software, pricing or switching from another system? Message us. We reply in English and Arabic.' },
    cards: { whatsapp: 'WhatsApp', email: 'Email', demo: 'Book a demo', demoText: 'Pick a time that suits you' },
    hours: 'We usually reply within a few hours, Sunday to Thursday.',
    form: {
      title: 'Send us a message',
      lead: 'Fill this in and it opens WhatsApp with your message ready to send.',
      name: 'Your name',
      company: 'Company name',
      phone: 'Phone / WhatsApp',
      country: 'Country',
      countries: ['Kuwait', 'United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Bahrain', 'Oman', 'Other'],
      size: 'Number of technicians',
      sizes: ['1–5', '6–15', '16–40', '40+'],
      message: 'Message',
      submit: 'Send on WhatsApp',
      note: 'Nothing is stored on this website. Your message goes straight to our WhatsApp.',
      waIntro: `Hello ${B}, new enquiry from the website:`,
    },
    faq: [
      { q: `How can I contact ${B}?`, a: `The fastest way is WhatsApp on ${SITE.whatsappDisplay}. You can also email ${SITE.email} or book a 30-minute online demo at a time that suits you. Our team replies in English and Arabic, usually within a few hours during working days.` },
      { q: 'Can I get help moving from Excel or another system?', a: `Yes. Send us your Excel files or exports from your current system and the ${B} team will help map and import customers, AC units, parts and open contracts during onboarding, so you can start working with your real data quickly.` },
      { q: 'Do you offer support in Arabic?', a: `Yes. Support is available in Arabic and English over WhatsApp and email. Training sessions for your office team and technicians can also be held in Arabic, English or both, depending on who is attending, so every person learns the system in the language they are most comfortable with.` },
    ],
  },

  // ================= BOOK DEMO =================
  bookDemo: {
    meta: { title: `Book a Free HVAC Software Demo | ${B}`, description: `Book a free 30-minute online demo of ${B}, the HVAC software for AC companies in Kuwait and the Gulf. See leads, jobs, AMC, invoices and profit reports.` },
    hero: { eyebrow: 'Free HVAC software demo in English or Arabic', title: 'See ' + B + ' working with your kind of jobs', lead: 'A 30-minute online call for AC companies in Kuwait and the Gulf. Bring your questions, we bring a live system.' },
    agenda: {
      title: 'What we cover in the HVAC software demo',
      items: [
        ['5 min', 'Your business', 'How many technicians, which job types and what slows you down today.'],
        ['15 min', 'Live walkthrough', 'Leads, jobs, dispatch, AMC, invoices and the profit report, in English or Arabic.'],
        ['10 min', 'Your questions & next steps', 'Pricing, data import and how fast your team can start.'],
      ],
    },
    altText: 'Prefer to chat first? Message us on WhatsApp and we can arrange a time.',
    altCta: 'Chat on WhatsApp',
    openCalendly: 'Calendar not loading? Open it in a new tab',
    faq: [
      { q: 'Is the demo free?', a: `Yes. The ${B} demo is a free 30-minute online video call with no obligation. You will see the real software working with sample AC company data, and you can ask any questions about features, pricing, data import or how it fits your team.` },
      { q: 'Can the demo be in Arabic?', a: 'Yes. Choose the language you prefer when you book, or mention it in the notes. We run demos in Arabic, English or both, and we can show the software screens in Arabic so your team sees exactly what they will use.' },
      { q: 'Who from my company should join the demo?', a: 'The owner or general manager should join, ideally with the person who handles scheduling or invoicing. They know the daily problems best. Technicians do not need to join the first demo, as their part of the system is simple and is covered in training later.' },
      { q: 'What happens after the demo?', a: `If ${B} looks right for you, we help you choose a plan, import your data and train your team, usually within a few days. If it is not the right fit, that is fine too. There is no pressure and no follow-up spam.` },
    ],
  },

  // ================= BLOG =================
  blog: {
    meta: { title: `HVAC Business Blog for AC Companies in Kuwait | ${B}`, description: `Practical guides for AC and HVAC company owners in Kuwait and the Gulf: AMC contracts, pricing, profit, dispatch and growing a service business.` },
    hero: { eyebrow: 'HVAC business blog for AC companies in Kuwait', title: 'Guides for running a profitable AC company', lead: 'Practical advice on AMC contracts, pricing, profit and operations for HVAC businesses in Kuwait and the Gulf.' },
    faq: [
      { q: 'How can I grow my AC maintenance business in Kuwait?', a: 'Focus on recurring AMC contracts, respond to enquiries within minutes, track which marketing channels bring profitable jobs, and keep customers informed on WhatsApp. Most importantly, measure profit per job type and per month so you grow the work that actually makes money.' },
      { q: 'What is the busiest season for AC companies in the Gulf?', a: 'Demand peaks from April to September, when temperatures regularly pass 45°C and breakdowns rise sharply. Smart companies sell AMC contracts and do preventive maintenance in the cooler months, so their teams stay busy all year and summer emergencies are easier to handle.' },
      { q: 'How often should air conditioners be serviced in Kuwait?', a: 'Because of the heat and dust, most AC units in Kuwait benefit from servicing every three months, with filter cleaning more often during summer. Heavy-use commercial units may need monthly checks. Regular servicing lowers electricity bills and prevents breakdowns in the hottest weeks.' },
    ],
  },

  legal: legalEn,
};

export type Content = typeof en;
