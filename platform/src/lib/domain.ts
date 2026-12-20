/** Shared domain constants and types (safe for client and server). */
export type AppRole = "admin" | "ads_manager" | "creative";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin / Owner",
  ads_manager: "Ads Manager",
  creative: "Creative Team",
};

export const CREATIVE_STATUSES = [
  "received", "under_review", "approved", "ready_for_testing", "testing", "live",
  "paused", "winner", "underperforming", "failed", "archived",
] as const;
export type CreativeStatus = (typeof CREATIVE_STATUSES)[number];

export const CREATIVE_STATUS_LABELS: Record<CreativeStatus, string> = {
  received: "Received",
  under_review: "Under Review",
  approved: "Approved",
  ready_for_testing: "Ready for Testing",
  testing: "Testing",
  live: "Live",
  paused: "Paused",
  winner: "Winner",
  underperforming: "Underperforming",
  failed: "Failed",
  archived: "Archived",
};

/** Statuses the creative team may set (enforced in the database too). */
export const REVIEW_STATUSES: CreativeStatus[] = ["received", "under_review", "approved", "ready_for_testing"];

export const DEPLOYMENT_STATUSES = ["scheduled", "active", "paused", "completed", "rejected", "archived"] as const;
export type DeploymentStatus = (typeof DEPLOYMENT_STATUSES)[number];
export const DEPLOYMENT_STATUS_LABELS: Record<DeploymentStatus, string> = {
  scheduled: "Scheduled",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  rejected: "Rejected",
  archived: "Archived",
};

export const NOTE_TYPES = {
  observation: "Observation",
  hook: "Hook",
  audience: "Audience",
  conversion: "Conversion",
  relaunch: "Relaunch idea",
  edit_request: "Edit request",
  general: "General",
} as const;
export type NoteType = keyof typeof NOTE_TYPES;

export const CONTENT_TYPES = ["Talking head", "Voice-over", "Animation", "Text-on-screen", "Mixed", "Static image", "Other"];
export const LANGUAGES = ["English", "Hindi", "Hinglish", "Tamil", "Telugu", "Marathi", "Bengali", "Kannada", "Malayalam", "Other"];

export const VIDEO_MIME_TYPES = ["video/mp4", "video/quicktime", "video/webm", "video/x-m4v", "video/x-matroska", "video/mpeg"];
export const VIDEO_EXTENSIONS = ["mp4", "mov", "webm", "m4v", "mkv", "mpeg", "mpg"];
export const MAX_VIDEO_BYTES = 5 * 1024 ** 3; // 5 GB (raise the bucket limit in Supabase to match)

/** Fixed product → chart colour (categorical slots 1–3, validated all-pairs). */
export const PRODUCT_COLORS: Record<string, string> = {
  GLO: "#257de0",
  CHI: "#f47230",
  AOD: "#00b894",
};
export const EXTRA_PRODUCT_COLORS = ["#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

export function productColor(code: string, index = 0) {
  return PRODUCT_COLORS[code] ?? EXTRA_PRODUCT_COLORS[index % EXTRA_PRODUCT_COLORS.length];
}

export function can(role: AppRole | null | undefined, action: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[action] as readonly AppRole[]).includes(role);
}

const PERMISSIONS = {
  uploadCreative: ["admin", "creative", "ads_manager"],
  editAnyCreative: ["admin"],
  setOutcomeStatus: ["admin", "ads_manager"],
  manageDeployments: ["admin", "ads_manager"],
  viewPerformance: ["admin", "ads_manager"],
  importData: ["admin", "ads_manager"],
  syncMeta: ["admin", "ads_manager"],
  manageUsers: ["admin"],
  manageSettings: ["admin"],
  viewActivity: ["admin"],
  deleteRecords: ["admin"],
} satisfies Record<string, AppRole[]>;
export type Permission = keyof typeof PERMISSIONS;
