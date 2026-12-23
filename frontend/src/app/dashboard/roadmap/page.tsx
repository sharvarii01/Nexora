"use client";

import * as React from "react";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/page-states";
import { cn } from "@/lib/utils";

interface RoadmapTask {
  id: string;
  title: string;
  completed: boolean;
}

interface RoadmapWeek {
  week: number;
  theme: string;
  startDate?: string | null;
  endDate?: string | null;
  goals: string[];
  topics: string[];
  resources: { title: string; type: string; url?: string }[];
  tasks: RoadmapTask[];
  estimatedHours: number;
}

interface RoadmapMilestone {
  week: number;
  title: string;
  description: string;
  completed: boolean;
}

interface RoadmapPlan {
  title: string;
  summary: string;
  targetRole: string;
  targetCompany: string;
  deadline: string | null;
  weeklyHours: number;
  weakAreas: string[];
  skillGaps: string[];
  keyFocusAreas: string[];
  milestones: RoadmapMilestone[];
  weeks: RoadmapWeek[];
  replannedCount?: number;
}

export default function RoadmapPage() {
  const { user, updateUser } = useAuth();
  const [plan, setPlan] = React.useState<RoadmapPlan | null>(null);
  const [behind, setBehind] = React.useState<{ behindCount: number; isBehind: boolean }>({
    behindCount: 0,
    isBehind: false,
  });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  // Generator form
  const [targetRole, setTargetRole] = React.useState(user?.targetRole || "");
  const [targetCompany, setTargetCompany] = React.useState("");
  const [deadline, setDeadline] = React.useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 56);
    return d.toISOString().slice(0, 10);
  });
  const [weeklyHours, setWeeklyHours] = React.useState(12);
  const [weakAreas, setWeakAreas] = React.useState("");
  const [generating, setGenerating] = React.useState(false);
  const [replanning, setReplanning] = React.useState(false);

  const fetchRoadmap = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/roadmap");
      if (data.roadmap) {
        setPlan(data.roadmap);
        setBehind(data.behind || { behindCount: 0, isBehind: false });
        setTargetRole(data.roadmap.targetRole || user?.targetRole || "");
        setTargetCompany(data.roadmap.targetCompany || "");
        setWeeklyHours(data.roadmap.weeklyHours || 12);
        setWeakAreas((data.roadmap.weakAreas || []).join(", "));
        if (data.roadmap.deadline) {
          setDeadline(new Date(data.roadmap.deadline).toISOString().slice(0, 10));
        }
      }
    } catch {
      setError("Could not load roadmap.");
    } finally {
      setLoading(false);
    }
  }, [user?.targetRole]);

  React.useEffect(() => {
    fetchRoadmap();
  }, [fetchRoadmap]);

  const generate = async () => {
    if (!targetRole.trim()) {
      toast.error("Enter a target role first.");
      return;
    }
    setGenerating(true);
    try {
      const { data } = await api.post("/roadmap/generate", {
        targetRole: targetRole.trim(),
        targetCompany: targetCompany.trim(),
        deadline,
        weeklyHours,
        weakAreas: weakAreas
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setPlan(data.roadmap);
      setBehind(data.behind || { behindCount: 0, isBehind: false });
      if (data.pointsAwarded && user) {
        updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
      }
      toast.success("Personalized roadmap generated! +10 pts");
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to generate roadmap.";
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  const toggleTask = async (week: number, taskId: string, nextVal: boolean) => {
    try {
      const { data } = await api.patch("/roadmap/task", { week, taskId, completed: nextVal });
      setPlan(data.roadmap);
      setBehind(data.behind || { behindCount: 0, isBehind: false });
      if (data.pointsAwarded && user) {
        updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
        toast.success(`Task completed! +${data.pointsAwarded} pts`);
      }
    } catch {
      toast.error("Could not update task.");
    }
  };

  const toggleMilestone = async (index: number, nextVal: boolean) => {
    try {
      const { data } = await api.patch("/roadmap/milestone", { index, completed: nextVal });
      setPlan(data.roadmap);
    } catch {
      toast.error("Could not update milestone.");
    }
  };

  const replan = async () => {
    setReplanning(true);
    try {
      const { data } = await api.post("/roadmap/replan", { weeklyHours, deadline });
      setPlan(data.roadmap);
      setBehind(data.behind || { behindCount: 0, isBehind: false });
      toast.success("Roadmap re-planned starting today!");
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Could not re-plan roadmap.";
      toast.error(msg);
    } finally {
      setReplanning(false);
    }
  };

  const completion = React.useMemo(() => {
    if (!plan?.weeks?.length) return { done: 0, total: 0, pct: 0 };
    let done = 0;
    let total = 0;
    for (const w of plan.weeks) {
      for (const t of w.tasks || []) {
        total += 1;
        if (t.completed) done += 1;
      }
    }
    return { done, total, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
  }, [plan]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Placement Roadmap</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Adaptive week-by-week plan built around your deadline, weekly hours, and weak areas
          </p>
        </div>
        {plan && (
          <Button variant="outline" size="sm" onClick={replan} disabled={replanning}>
            {replanning ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Re-plan Remaining Tasks
          </Button>
        )}
      </div>

      {/* Generator Card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Build or Regenerate Plan</CardTitle>
          <CardDescription className="text-xs">
            Enter your constraints and Nexora will schedule concrete weekly milestones.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Target Role *</label>
              <Input
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="Software Engineer"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Target Company</label>
              <Input
                value={targetCompany}
                onChange={(e) => setTargetCompany(e.target.value)}
                placeholder="Google, Amazon..."
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Deadline</label>
              <Input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Weekly Hours</label>
              <Input
                type="number"
                min={2}
                max={60}
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold">
              Weak Areas <span className="text-muted-foreground font-normal">(comma-separated)</span>
            </label>
            <Input
              value={weakAreas}
              onChange={(e) => setWeakAreas(e.target.value)}
              placeholder="e.g. Dynamic Programming, Graphs, System Design, SQL Joins"
            />
          </div>

          <Button id="gen-roadmap" onClick={generate} disabled={generating} className="w-full sm:w-auto">
            {generating ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Generating Roadmap...
              </>
            ) : (
              <>
                <Sparkles className="size-4" />
                {plan ? "Regenerate Roadmap" : "Generate Roadmap"}
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Behind Schedule Banner */}
      {behind.isBehind && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="size-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
                You have {behind.behindCount} overdue task{behind.behindCount === 1 ? "" : "s"}
              </p>
              <p className="text-xs text-amber-700/90 dark:text-amber-300/90">
                Re-plan to redistribute unfinished tasks evenly across the weeks left before your deadline.
              </p>
            </div>
          </div>
          <Button size="sm" onClick={replan} disabled={replanning}>
            {replanning ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Re-plan Now
          </Button>
        </div>
      )}

      {/* Plan Content */}
      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState title="Roadmap error" message={error} onRetry={fetchRoadmap} />
      ) : !plan ? (
        <EmptyState
          icon={Target}
          title="No roadmap generated yet"
          description="Set your role, deadline, weekly hours, and weak areas above to create an adaptive preparation plan."
        />
      ) : (
        <div className="space-y-5">
          {/* Summary + Progress */}
          <Card>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{plan.title}</h2>
                  <p className="text-sm text-muted-foreground mt-1">{plan.summary}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">
                    <Clock className="size-3" /> {plan.weeklyHours}h / week
                  </Badge>
                  {plan.deadline && (
                    <Badge variant="outline">
                      <CalendarIcon className="size-3" /> Due {new Date(plan.deadline).toLocaleDateString()}
                    </Badge>
                  )}
                  {Boolean(plan.replannedCount) && (
                    <Badge variant="secondary">Re-planned {plan.replannedCount}x</Badge>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">
                    Overall Completion ({completion.done}/{completion.total} tasks)
                  </span>
                  <span className="font-bold text-primary">{completion.pct}%</span>
                </div>
                <Progress value={completion.pct} />
              </div>

              {plan.skillGaps?.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground mr-1">Priority gaps:</span>
                  {plan.skillGaps.map((g) => (
                    <Badge key={g} variant="secondary" className="text-[11px]">
                      {g}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Milestones */}
          {plan.milestones?.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-primary" />
                  Key Milestones
                </CardTitle>
              </CardHeader>
              <CardContent className="grid md:grid-cols-2 gap-2.5">
                {plan.milestones.map((m, i) => (
                  <label
                    key={i}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-all",
                      m.completed ? "border-emerald-500/30 bg-emerald-500/5" : "border-border hover:bg-muted/40"
                    )}
                  >
                    <Checkbox
                      checked={m.completed}
                      onCheckedChange={(v) => toggleMilestone(i, Boolean(v))}
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          Week {m.week}
                        </Badge>
                        <p className={cn("text-sm font-semibold", m.completed && "line-through text-muted-foreground")}>
                          {m.title}
                        </p>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">{m.description}</p>
                    </div>
                  </label>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Weekly Plan Accordion */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Weekly Schedule</CardTitle>
            </CardHeader>
            <CardContent>
              <Accordion type="multiple" defaultValue={["w-1"]}>
                {plan.weeks.map((wk) => {
                  const wkDone = wk.tasks.filter((t) => t.completed).length;
                  const wkTotal = wk.tasks.length;
                  const isPastDue =
                    wk.endDate && new Date(wk.endDate).getTime() < Date.now() && wkDone < wkTotal;
                  return (
                    <AccordionItem key={wk.week} value={`w-${wk.week}`}>
                      <AccordionTrigger className="hover:no-underline">
                        <div className="flex flex-wrap items-center gap-2.5 text-left flex-1 pr-3">
                          <Badge variant={wkDone === wkTotal && wkTotal > 0 ? "success" : isPastDue ? "destructive" : "secondary"}>
                            Week {wk.week}
                          </Badge>
                          <span className="text-sm font-semibold">{wk.theme}</span>
                          <span className="text-xs text-muted-foreground ml-auto">
                            {wkDone}/{wkTotal} done • ~{wk.estimatedHours}h
                          </span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="space-y-4">
                        {wk.topics?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {wk.topics.map((t) => (
                              <Badge key={t} variant="outline" className="text-[11px]">
                                {t}
                              </Badge>
                            ))}
                          </div>
                        )}

                        <div className="space-y-2">
                          {wk.tasks.map((t) => (
                            <label
                              key={t.id}
                              className="flex items-center gap-3 rounded-xl border border-border bg-muted/25 px-3.5 py-2.5 cursor-pointer hover:bg-muted/50 transition-colors"
                            >
                              <Checkbox
                                checked={t.completed}
                                onCheckedChange={(v) => toggleTask(wk.week, t.id, Boolean(v))}
                              />
                              <span
                                className={cn(
                                  "text-sm",
                                  t.completed && "line-through text-muted-foreground"
                                )}
                              >
                                {t.title}
                              </span>
                            </label>
                          ))}
                        </div>

                        {wk.resources?.length > 0 && (
                          <div className="flex flex-wrap gap-2 text-xs">
                            {wk.resources.map((r, i) => (
                              <Badge key={i} variant="outline" className="font-normal">
                                {r.type}: {r.title}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  );
                })}
              </Accordion>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
