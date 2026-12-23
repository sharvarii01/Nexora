"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Brain,
  Code2,
  Compass,
  FileSearch,
  FileText,
  Flame,
  Loader2,
  Settings2,
  Sparkles,
  Star,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
} from "recharts";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/page-states";
import { cn } from "@/lib/utils";

interface ProgressStats {
  resumeAnalyzed: boolean;
  resumeScore: number;
  totalSubmissions: number;
  acceptedSubmissions: number;
  solvedRate: number;
  interviewsCompleted: number;
  avgInterviewScore: number;
  studyChatsCount: number;
  pdfDocsCount: number;
  studyScore: number;
  points: number;
  streak: number;
  placementStatus: string;
  roadmapProgress: number;
  activeDaysLast16Weeks: number;
}

interface HeatmapDay {
  date: string;
  count: number;
}

interface RadarPoint {
  skill: string;
  score: number;
}

interface NextStep {
  id: string;
  title: string;
  description: string;
  href: string;
  priority: "high" | "medium" | "low";
  actionLabel: string;
}

interface ActivityItem {
  id: string;
  type: string;
  title: string;
  status: string;
  score: number | null;
  points?: number;
  date: string;
}

const statusLabels: Record<string, string> = {
  not_started: "Not Started",
  preparing: "Preparing",
  applied: "Applied",
  interviewing: "Interviewing",
  placed: "Placed!",
};

const statusColors: Record<string, string> = {
  not_started: "#64748b",
  preparing: "#f59e0b",
  applied: "#3b82f6",
  interviewing: "#8b5cf6",
  placed: "#10b981",
};

const typeMeta: Record<string, { label: string; color: string }> = {
  coding: { label: "Coding", color: "#10b981" },
  interview: { label: "Interview", color: "#8b5cf6" },
  resume: { label: "Resume", color: "#7c3aed" },
  assistant: { label: "Study AI", color: "#2563eb" },
  pdf: { label: "PDF", color: "#f59e0b" },
  roadmap: { label: "Roadmap", color: "#ec4899" },
  tracker: { label: "Tracker", color: "#06b6d4" },
  goal: { label: "Goal", color: "#10b981" },
};

const radarConfig: ChartConfig = {
  score: {
    label: "Readiness",
    color: "#7c3aed",
  },
};

function heatClass(count: number): string {
  if (count <= 0) return "bg-muted";
  if (count === 1) return "bg-violet-200 dark:bg-violet-900/70";
  if (count === 2) return "bg-violet-400 dark:bg-violet-700";
  if (count <= 4) return "bg-violet-500 dark:bg-violet-500";
  return "bg-violet-700 dark:bg-violet-400";
}

function relativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

export default function DashboardPage() {
  const { user, updateUser } = useAuth();
  const [progress, setProgress] = React.useState<ProgressStats | null>(null);
  const [heatmap, setHeatmap] = React.useState<HeatmapDay[]>([]);
  const [radar, setRadar] = React.useState<RadarPoint[]>([]);
  const [nextSteps, setNextSteps] = React.useState<NextStep[]>([]);
  const [activities, setActivities] = React.useState<ActivityItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  // Target role setup dialog
  const [roleOpen, setRoleOpen] = React.useState(false);
  const [targetRole, setTargetRole] = React.useState(user?.targetRole || "");
  const [targetCompanies, setTargetCompanies] = React.useState(
    (user?.targetCompanies || []).join(", ")
  );
  const [college, setCollege] = React.useState(user?.college || "");
  const [savingRole, setSavingRole] = React.useState(false);

  const loadDashboard = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [progRes, actRes] = await Promise.all([
        api.get("/tracker/progress"),
        api.get("/tracker/activity"),
      ]);
      setProgress(progRes.data.progress);
      setHeatmap(progRes.data.heatmap || []);
      setRadar(progRes.data.skillsRadar || []);
      setNextSteps(progRes.data.nextSteps || []);
      setActivities(actRes.data.activity || []);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Could not load dashboard metrics.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  React.useEffect(() => {
    if (user) {
      setTargetRole(user.targetRole || "");
      setTargetCompanies((user.targetCompanies || []).join(", "));
      setCollege(user.college || "");
    }
  }, [user]);

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetRole.trim()) {
      toast.error("Please enter a target role.");
      return;
    }
    setSavingRole(true);
    try {
      const companies = targetCompanies
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
      const { data } = await api.put("/auth/profile", {
        targetRole: targetRole.trim(),
        targetCompanies: companies,
        college: college.trim(),
      });
      updateUser(data.user);
      localStorage.setItem("nexora_user", JSON.stringify(data.user));
      setRoleOpen(false);
      toast.success("Target role updated!");
      loadDashboard();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Could not save profile.";
      toast.error(msg);
    } finally {
      setSavingRole(false);
    }
  };

  // Group 112-day heatmap into 16 columns of 7 days
  const heatmapWeeks = React.useMemo(() => {
    const weeks: HeatmapDay[][] = [];
    for (let i = 0; i < heatmap.length; i += 7) {
      weeks.push(heatmap.slice(i, i + 7));
    }
    return weeks;
  }, [heatmap]);

  const quickActions = [
    {
      href: "/dashboard/resume",
      icon: FileText,
      label: "Analyze Resume",
      desc: "ATS score & keywords",
      color: "from-violet-500 to-purple-600",
    },
    {
      href: "/dashboard/interview",
      icon: Brain,
      label: "Mock Interview",
      desc: "AI voice & text rounds",
      color: "from-blue-500 to-cyan-600",
    },
    {
      href: "/dashboard/coding",
      icon: Code2,
      label: "Coding Arena",
      desc: "Solve DSA problems",
      color: "from-emerald-500 to-teal-600",
    },
    {
      href: "/dashboard/assistant",
      icon: Sparkles,
      label: "Study Assistant",
      desc: "Chat & photo OCR",
      color: "from-orange-500 to-amber-600",
    },
    {
      href: "/dashboard/pdf-summarizer",
      icon: FileSearch,
      label: "PDF Summarizer",
      desc: "Notes, cards & quiz",
      color: "from-pink-500 to-rose-600",
    },
    {
      href: "/dashboard/roadmap",
      icon: Target,
      label: "My Roadmap",
      desc: "Weekly prep plan",
      color: "from-indigo-500 to-blue-600",
    },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <LoadingState label="Loading dashboard..." rows={2} />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <LoadingState key={i} rows={1} />
          ))}
        </div>
        <div className="grid lg:grid-cols-2 gap-5">
          <LoadingState rows={5} />
          <LoadingState rows={5} />
        </div>
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Dashboard unavailable" message={error} onRetry={loadDashboard} />;
  }

  const statusKey = user?.placementStatus || "not_started";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome back, {user?.name?.split(" ")[0] || "Student"}!
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {user?.targetRole ? (
              <>
                Targeting <span className="font-medium text-foreground">{user.targetRole}</span>
                {user.targetCompanies?.length ? ` • ${user.targetCompanies.join(", ")}` : ""}
              </>
            ) : (
              "Set your target role to personalize your placement prep"
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border"
            style={{
              background: `${statusColors[statusKey]}18`,
              color: statusColors[statusKey],
              borderColor: `${statusColors[statusKey]}35`,
            }}
          >
            {statusLabels[statusKey] || "Preparing"}
          </span>
          <Button variant="outline" size="sm" onClick={() => setRoleOpen(true)}>
            <Settings2 className="size-3.5" />
            {user?.targetRole ? "Edit Role" : "Set Target Role"}
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      {progress && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {[
            {
              label: "Total Points",
              value: progress.points,
              icon: Star,
              tile: "from-amber-400 to-orange-500",
            },
            {
              label: "Daily Streak",
              value: `${progress.streak}d`,
              icon: Flame,
              tile: "from-orange-500 to-rose-500",
            },
            {
              label: "Problems Solved",
              value: `${progress.acceptedSubmissions}/${progress.totalSubmissions}`,
              icon: Code2,
              tile: "from-emerald-500 to-teal-600",
            },
            {
              label: "Interviews Done",
              value: progress.interviewsCompleted,
              icon: Brain,
              tile: "from-violet-500 to-purple-600",
            },
            {
              label: "Resume Score",
              value: progress.resumeAnalyzed ? `${progress.resumeScore}%` : "N/A",
              icon: FileText,
              tile: "from-blue-500 to-indigo-600",
            },
          ].map((stat) => (
            <Card key={stat.label} className="py-4">
              <CardContent className="px-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-bold tracking-tight mt-1">{stat.value}</p>
                </div>
                <div
                  className={cn(
                    "size-10 shrink-0 rounded-xl bg-gradient-to-br text-white flex items-center justify-center shadow-sm",
                    stat.tile
                  )}
                >
                  <stat.icon className="size-5" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Quick Actions */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground">Quick Actions</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
          {quickActions.map((a) => (
            <Link key={a.href} href={a.href} className="group">
              <Card className="h-full py-4 transition-all hover:border-primary/40 hover:-translate-y-0.5">
                <CardContent className="px-4 flex flex-col gap-2.5">
                  <div
                    className={cn(
                      "size-9 rounded-xl bg-gradient-to-br text-white flex items-center justify-center shadow-sm",
                      a.color
                    )}
                  >
                    <a.icon className="size-4.5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold leading-tight group-hover:text-primary transition-colors">
                      {a.label}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{a.desc}</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </div>

      {/* Heatmap + Skill Radar */}
      <div className="grid xl:grid-cols-[1.35fr_1fr] gap-5">
        {/* Activity Heatmap */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Flame className="size-4 text-primary" />
                  Activity Heatmap
                </CardTitle>
                <CardDescription className="text-xs mt-1">
                  {progress?.activeDaysLast16Weeks || 0} active days in the last 16 weeks
                </CardDescription>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <span>Less</span>
                {[0, 1, 2, 3, 5].map((lvl) => (
                  <span key={lvl} className={cn("size-3 rounded-[3px]", heatClass(lvl))} />
                ))}
                <span>More</span>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto pb-1 scrollbar-thin">
              <div className="inline-flex gap-1.5">
                {heatmapWeeks.map((week, wIdx) => (
                  <div key={wIdx} className="flex flex-col gap-1.5">
                    {week.map((day) => (
                      <Tooltip key={day.date}>
                        <TooltipTrigger asChild>
                          <div
                            className={cn(
                              "size-4 rounded-[4px] transition-transform hover:scale-125 cursor-default",
                              heatClass(day.count)
                            )}
                          />
                        </TooltipTrigger>
                        <TooltipContent>
                          {day.count} {day.count === 1 ? "activity" : "activities"} on {day.date}
                        </TooltipContent>
                      </Tooltip>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Skill Radar Chart */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Compass className="size-4 text-primary" />
              Skill Radar
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              Calculated from your real activity across Nexora
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={radarConfig} className="mx-auto max-h-[240px] w-full">
              <RadarChart data={radar}>
                <PolarGrid />
                <PolarAngleAxis dataKey="skill" tick={{ fontSize: 11 }} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Radar
                  dataKey="score"
                  stroke="var(--color-score)"
                  fill="var(--color-score)"
                  fillOpacity={0.28}
                  strokeWidth={2}
                />
              </RadarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Grid: Next Steps + Progress | Recent Activity */}
      <div className="grid xl:grid-cols-[1fr_360px] gap-5 items-start">
        <div className="space-y-5">
          {/* What to do next */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Target className="size-4 text-primary" />
                What to do next
              </CardTitle>
              <CardDescription className="text-xs">
                Recommended actions based on your current readiness
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {nextSteps.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Great job — you have started every core module! Keep practicing daily to grow your streak.
                </p>
              ) : (
                nextSteps.map((step) => (
                  <div
                    key={step.id}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold truncate">{step.title}</p>
                        <Badge
                          variant={
                            step.priority === "high"
                              ? "destructive"
                              : step.priority === "medium"
                              ? "warning"
                              : "secondary"
                          }
                          className="text-[10px] px-1.5 py-0 capitalize"
                        >
                          {step.priority}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{step.description}</p>
                    </div>
                    {step.href === "#target-role" ? (
                      <Button size="sm" onClick={() => setRoleOpen(true)} className="shrink-0">
                        {step.actionLabel}
                        <ArrowRight className="size-3.5" />
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" asChild className="shrink-0">
                        <Link href={step.href}>
                          {step.actionLabel}
                          <ArrowRight className="size-3.5" />
                        </Link>
                      </Button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Preparation Progress */}
          {progress && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <TrendingUp className="size-4 text-primary" />
                  Preparation Progress
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {[
                  { label: "Resume Optimization", value: progress.resumeScore },
                  { label: "Coding Proficiency", value: progress.solvedRate },
                  { label: "Interview Performance", value: progress.avgInterviewScore },
                  { label: "Study Tools Usage (AI + PDF)", value: progress.studyScore },
                ].map((item) => (
                  <div key={item.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">{item.label}</span>
                      <span className="font-semibold">{item.value}%</span>
                    </div>
                    <Progress value={item.value} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Real Recent Activity */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Recent Activity</CardTitle>
            <CardDescription className="text-xs">
              Latest coding, interviews, study chats, and PDFs
            </CardDescription>
          </CardHeader>
          <CardContent>
            {activities.length === 0 ? (
              <EmptyState
                title="No activity yet"
                description="Ask a study question, analyze a resume, or solve a problem to see your timeline here."
                className="py-8"
              />
            ) : (
              <div className="space-y-4">
                {activities.map((act) => {
                  const meta = typeMeta[act.type] || { label: act.type, color: "#7c3aed" };
                  return (
                    <div
                      key={act.id}
                      className="relative pl-5 border-l-2 border-border pb-1"
                    >
                      <span
                        className="absolute -left-[5px] top-1.5 size-2 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[10px] font-bold uppercase tracking-wider"
                          style={{ color: meta.color }}
                        >
                          {meta.label}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {relativeTime(act.date)}
                        </span>
                      </div>
                      <p className="text-xs font-semibold mt-0.5 line-clamp-2">{act.title}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 capitalize">
                          {act.status.replace("_", " ")}
                        </Badge>
                        {act.score !== null && act.score !== undefined && (
                          <span className="text-[10px] text-muted-foreground">
                            Score: {act.score}
                          </span>
                        )}
                        {Boolean(act.points) && (
                          <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            +{act.points} pts
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Target Role Setup Dialog */}
      <Dialog open={roleOpen} onOpenChange={setRoleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Target Role Setup</DialogTitle>
            <DialogDescription>
              Tell Nexora what you are preparing for so AI feedback, roadmaps, and leaderboards stay personalized.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveRole} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Target Role *</label>
              <Input
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Software Engineer, Data Analyst, Frontend Developer"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Target Companies (comma-separated)</label>
              <Input
                value={targetCompanies}
                onChange={(e) => setTargetCompanies(e.target.value)}
                placeholder="e.g. Google, Amazon, Razorpay"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">College / University</label>
              <Input
                value={college}
                onChange={(e) => setCollege(e.target.value)}
                placeholder="e.g. IIT Bombay, VIT, MIT"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRoleOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingRole}>
                {savingRole && <Loader2 className="size-4 animate-spin" />}
                Save Goal
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
