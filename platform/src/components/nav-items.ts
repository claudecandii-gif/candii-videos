import type { Permission } from "@/lib/domain";

export const NAV_ITEMS: { href: string; label: string; icon: string; permission?: Permission }[] = [
  { href: "/", label: "Overview", icon: "LayoutDashboard" },
  { href: "/creatives", label: "Creative Library", icon: "Clapperboard" },
  { href: "/deployments", label: "Deployment History", icon: "Rocket" },
  { href: "/performance", label: "Daily Performance", icon: "LineChart", permission: "viewPerformance" },
  { href: "/campaigns", label: "Campaigns & Ad Sets", icon: "Megaphone" },
  { href: "/reports", label: "Reports & Insights", icon: "Lightbulb", permission: "viewPerformance" },
  { href: "/activity", label: "Team Activity", icon: "History" },
  { href: "/settings", label: "Settings", icon: "Settings" },
];
