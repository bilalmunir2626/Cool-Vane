// Shared page list (same for English and Arabic)
export const FEATURE_PAGES = [
  { slug: 'hvac-crm', icon: 'users' },
  { slug: 'amc-management-software', icon: 'repeat' },
  { slug: 'ac-maintenance-software', icon: 'snowflake' },
  { slug: 'technician-dispatch', icon: 'calendar-days' },
  { slug: 'hvac-invoicing', icon: 'receipt' },
  { slug: 'profit-reports', icon: 'chart-column' },
] as const;

export type FeatureSlug = (typeof FEATURE_PAGES)[number]['slug'];
