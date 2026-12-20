import {
  Archive, CheckCircle2, CircleDashed, CircleDot, Clock, Eye, FlaskConical, Inbox, PauseCircle, Play,
  Trophy, TrendingDown, XCircle, AlertTriangle, HelpCircle, Sparkles, Ban, CalendarClock,
} from "lucide-react";
import { Badge, type Tone } from "./ui";
import { CREATIVE_STATUS_LABELS, DEPLOYMENT_STATUS_LABELS, type CreativeStatus, type DeploymentStatus } from "@/lib/domain";
import { LABEL_DESCRIPTIONS, labelTone, type PerformanceLabel } from "@/lib/labels";

const CREATIVE: Record<CreativeStatus, { tone: Tone; Icon: typeof Inbox }> = {
  received: { tone: "neutral", Icon: Inbox },
  under_review: { tone: "neutral", Icon: Eye },
  approved: { tone: "info", Icon: CheckCircle2 },
  ready_for_testing: { tone: "info", Icon: Clock },
  testing: { tone: "warn", Icon: FlaskConical },
  live: { tone: "good", Icon: Play },
  paused: { tone: "neutral", Icon: PauseCircle },
  winner: { tone: "good", Icon: Trophy },
  underperforming: { tone: "bad", Icon: TrendingDown },
  failed: { tone: "bad", Icon: XCircle },
  archived: { tone: "neutral", Icon: Archive },
};

export function CreativeStatusBadge({ status }: { status: CreativeStatus }) {
  const s = CREATIVE[status] ?? CREATIVE.received;
  return (
    <Badge tone={s.tone}>
      <s.Icon className="size-3.5" aria-hidden />
      {CREATIVE_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

const DEPLOYMENT: Record<DeploymentStatus, { tone: Tone; Icon: typeof Inbox }> = {
  scheduled: { tone: "info", Icon: CalendarClock },
  active: { tone: "good", Icon: CircleDot },
  paused: { tone: "neutral", Icon: PauseCircle },
  completed: { tone: "neutral", Icon: CheckCircle2 },
  rejected: { tone: "bad", Icon: Ban },
  archived: { tone: "neutral", Icon: Archive },
};

export function DeploymentStatusBadge({ status }: { status: DeploymentStatus }) {
  const s = DEPLOYMENT[status] ?? DEPLOYMENT.scheduled;
  return (
    <Badge tone={s.tone}>
      <s.Icon className="size-3.5" aria-hidden />
      {DEPLOYMENT_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

const LABEL_ICON: Record<PerformanceLabel, typeof Inbox> = {
  "Not Tested": CircleDashed,
  "Insufficient Data": HelpCircle,
  "Early Testing": FlaskConical,
  "Strong Performer": Trophy,
  Promising: Sparkles,
  "High Spend, Low Return": AlertTriangle,
  Underperforming: TrendingDown,
  Average: CircleDot,
};

export function PerformanceLabelBadge({ label }: { label: PerformanceLabel }) {
  const Icon = LABEL_ICON[label];
  return (
    <Badge tone={labelTone(label)} title={LABEL_DESCRIPTIONS[label]}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </Badge>
  );
}
