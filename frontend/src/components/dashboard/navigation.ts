import {
  LayoutDashboard,
  FileText,
  Brain,
  Code2,
  Sparkles,
  FileSearch,
  Map,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  description: string;
  badge?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        description: "Stats, streaks, activity & next steps",
      },
    ],
  },
  {
    label: "Prepare",
    items: [
      {
        href: "/dashboard/resume",
        label: "Resume Analyzer",
        icon: FileText,
        description: "ATS score, JD matching & bullet rewrites",
      },
      {
        href: "/dashboard/interview",
        label: "Mock Interview",
        icon: Brain,
        description: "Role-based AI voice & text interviews",
      },
      {
        href: "/dashboard/coding",
        label: "Coding Arena",
        icon: Code2,
        description: "Practice DSA problems & daily challenges",
      },
    ],
  },
  {
    label: "Study Tools",
    items: [
      {
        href: "/dashboard/assistant",
        label: "AI Study Assistant",
        icon: Sparkles,
        description: "Ask doubts, step-by-step solutions & photo OCR",
        badge: "New",
      },
      {
        href: "/dashboard/pdf-summarizer",
        label: "PDF Summarizer",
        icon: FileSearch,
        description: "Summaries, citations, flashcards & quizzes",
        badge: "New",
      },
    ],
  },
  {
    label: "Progress",
    items: [
      {
        href: "/dashboard/roadmap",
        label: "My Roadmap",
        icon: Map,
        description: "Weekly milestones & adaptive prep plan",
      },
      {
        href: "/dashboard/tracker",
        label: "Prep Tracker",
        icon: TrendingUp,
        description: "Tasks, goals, calendar & study timer",
      },
      {
        href: "/dashboard/leaderboard",
        label: "Leaderboard",
        icon: Trophy,
        description: "Rankings, badges & peer progress",
      },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);
