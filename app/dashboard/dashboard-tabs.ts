export const DASHBOARD_TABS = [
  "overview",
  "posts",
  "projects",
  "products",
  "site-content",
  "payment",
  "shipping",
  "admins",
] as const;

export type DashboardTab = (typeof DASHBOARD_TABS)[number];
