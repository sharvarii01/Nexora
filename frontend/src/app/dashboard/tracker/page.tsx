"use client";

import * as React from "react";
import {
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Target,
  Timer,
  Trash2,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Calendar } from "@/components/ui/calendar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { EmptyState, LoadingState } from "@/components/shared/page-states";
import { cn } from "@/lib/utils";

interface TrackerTask {
  _id: string;
  title: string;
  category: string;
  priority: "low" | "medium" | "high";
  dueDate: string | null;
  completed: boolean;
}

interface TrackerGoal {
  _id: string;
  title: string;
  targetValue: number;
  currentValue: number;
  unit: string;
  completed: boolean;
}

interface Company {
  name: string;
  logo: string;
  difficulty: string;
  domains: string[];
  rounds: string[];
}

interface WeeklyReport {
  totalMinutes: number;
  totalPoints: number;
  totalActivities: number;
  tasksCompleted: number;
  days: { date: string; day: string; minutes: number; points: number; activities: number }[];
}

const statusOptions = [
  { value: "not_started", label: "Not Started" },
  { value: "preparing", label: "Preparing" },
  { value: "applied", label: "Applied" },
  { value: "interviewing", label: "Interviewing" },
  { value: "placed", label: "Placed!" },
];

const reportConfig: ChartConfig = {
  minutes: { label: "Study Min", color: "#7c3aed" },
  points: { label: "Points", color: "#2563eb" },
};

const formatTimer = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

export default function TrackerPage() {
  const { user, updateUser } = useAuth();
  const [status, setStatus] = React.useState(user?.placementStatus || "not_started");
  const [companies, setCompanies] = React.useState<Company[]>([]);
  const [tasks, setTasks] = React.useState<TrackerTask[]>([]);
  const [goals, setGoals] = React.useState<TrackerGoal[]>([]);
  const [report, setReport] = React.useState<WeeklyReport | null>(null);
  const [loading, setLoading] = React.useState(true);

  // Task form
  const [taskTitle, setTaskTitle] = React.useState("");
  const [taskCat, setTaskCat] = React.useState("DSA");
  const [taskPriority, setTaskPriority] = React.useState("medium");
  const [taskDue, setTaskDue] = React.useState("");

  // Goal form
  const [goalTitle, setGoalTitle] = React.useState("");
  const [goalTarget, setGoalTarget] = React.useState(10);
  const [goalUnit, setGoalUnit] = React.useState("problems");

  // Calendar selection
  const [selectedDate, setSelectedDate] = React.useState<Date | undefined>(new Date());

  // Study Timer (default 25 min Pomodoro)
  const [timerTopic, setTimerTopic] = React.useState("DSA Practice");
  const [timerSeconds, setTimerSeconds] = React.useState(25 * 60);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const [timerRunning, setTimerRunning] = React.useState(false);

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, tRes, gRes, rRes] = await Promise.all([
        api.get("/tracker/companies"),
        api.get("/tracker/tasks"),
        api.get("/tracker/goals"),
        api.get("/tracker/weekly-report"),
      ]);
      setCompanies(cRes.data.companies || []);
      setTasks(tRes.data.tasks || []);
      setGoals(gRes.data.goals || []);
      setReport(rRes.data.report || null);
    } catch {
      toast.error("Could not load tracker data.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  React.useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          toast.success("Study block complete! Log your session to earn points.");
          return 0;
        }
        return prev - 1;
      });
      setElapsedSeconds((e) => e + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const updateStatus = async (s: string) => {
    try {
      await api.put("/tracker/status", { placementStatus: s });
      setStatus(s);
      updateUser({ placementStatus: s });
      toast.success("Placement status updated!");
    } catch {
      toast.error("Failed to update status.");
    }
  };

  const addTask = async () => {
    if (!taskTitle.trim()) return;
    try {
      const { data } = await api.post("/tracker/tasks", {
        title: taskTitle.trim(),
        category: taskCat,
        priority: taskPriority,
        dueDate: taskDue || null,
      });
      setTasks((prev) => [data.task, ...prev]);
      setTaskTitle("");
      toast.success("Task added");
    } catch {
      toast.error("Failed to add task.");
    }
  };

  const toggleTask = async (task: TrackerTask) => {
    try {
      const { data } = await api.patch(`/tracker/tasks/${task._id}`, {
        completed: !task.completed,
      });
      setTasks((prev) => prev.map((t) => (t._id === task._id ? data.task : t)));
      if (data.pointsAwarded && user) {
        updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
        toast.success(`Task done! +${data.pointsAwarded} pts`);
      }
      api.get("/tracker/weekly-report").then((r) => setReport(r.data.report)).catch(() => {});
    } catch {
      toast.error("Could not update task.");
    }
  };

  const deleteTask = async (id: string) => {
    try {
      await api.delete(`/tracker/tasks/${id}`);
      setTasks((prev) => prev.filter((t) => t._id !== id));
    } catch {
      toast.error("Failed to delete task.");
    }
  };

  const addGoal = async () => {
    if (!goalTitle.trim()) return;
    try {
      const { data } = await api.post("/tracker/goals", {
        title: goalTitle.trim(),
        targetValue: goalTarget,
        unit: goalUnit,
      });
      setGoals((prev) => [data.goal, ...prev]);
      setGoalTitle("");
      toast.success("Goal created");
    } catch {
      toast.error("Failed to create goal.");
    }
  };

  const stepGoal = async (goal: TrackerGoal, delta: number) => {
    const next = Math.max(0, Math.min(goal.targetValue, goal.currentValue + delta));
    try {
      const { data } = await api.patch(`/tracker/goals/${goal._id}`, { currentValue: next });
      setGoals((prev) => prev.map((g) => (g._id === goal._id ? data.goal : g)));
      if (data.pointsAwarded && user) {
        updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
        toast.success(`Goal achieved! +${data.pointsAwarded} pts`);
      }
    } catch {
      toast.error("Could not update goal.");
    }
  };

  const deleteGoal = async (id: string) => {
    try {
      await api.delete(`/tracker/goals/${id}`);
      setGoals((prev) => prev.filter((g) => g._id !== id));
    } catch {
      toast.error("Failed to delete goal.");
    }
  };

  const logStudySession = async () => {
    const mins = Math.max(1, Math.round(elapsedSeconds / 60));
    try {
      const { data } = await api.post("/tracker/timer", {
        topic: timerTopic.trim() || "Focused Study",
        durationMinutes: mins,
      });
      setTimerRunning(false);
      setElapsedSeconds(0);
      setTimerSeconds(25 * 60);
      if (data.pointsAwarded && user) {
        updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
      }
      toast.success(`Logged ${mins}m study session! +${data.pointsAwarded} pts`);
      api.get("/tracker/weekly-report").then((r) => setReport(r.data.report)).catch(() => {});
    } catch {
      toast.error("Failed to log session.");
    }
  };

  const selectedDayTasks = React.useMemo(() => {
    if (!selectedDate) return [];
    const target = selectedDate.toISOString().slice(0, 10);
    return tasks.filter((t) => t.dueDate && t.dueDate.slice(0, 10) === target);
  }, [selectedDate, tasks]);

  const dueDates = React.useMemo(
    () => tasks.filter((t) => t.dueDate).map((t) => new Date(t.dueDate as string)),
    [tasks]
  );

  if (loading) {
    return (
      <div className="space-y-5">
        <LoadingState rows={2} />
        <LoadingState rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Prep Tracker</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage tasks, goals, calendar schedule, study timer, and weekly performance reports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {statusOptions.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => updateStatus(s.value)}
              className={cn(
                "px-3 py-1 rounded-full text-xs font-medium border transition-all cursor-pointer",
                status === s.value
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card text-muted-foreground border-border hover:border-primary/40"
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Tabs */}
      <Tabs defaultValue="tasks" className="space-y-4">
        <TabsList className="w-full sm:w-auto flex-wrap h-auto">
          <TabsTrigger value="tasks">
            <CheckCircle2 className="size-3.5" /> Tasks ({tasks.length})
          </TabsTrigger>
          <TabsTrigger value="goals">
            <Target className="size-3.5" /> Goals ({goals.length})
          </TabsTrigger>
          <TabsTrigger value="calendar">
            <CalendarDays className="size-3.5" /> Calendar
          </TabsTrigger>
          <TabsTrigger value="timer">
            <Timer className="size-3.5" /> Study Timer
          </TabsTrigger>
          <TabsTrigger value="report">
            <BarChart3 className="size-3.5" /> Weekly Report
          </TabsTrigger>
          <TabsTrigger value="companies">
            <Building2 className="size-3.5" /> Companies
          </TabsTrigger>
        </TabsList>

        {/* Tasks Tab */}
        <TabsContent value="tasks" className="space-y-4">
          <Card>
            <CardContent className="space-y-3">
              <div className="grid md:grid-cols-[1fr_140px_120px_160px_auto] gap-2.5">
                <Input
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addTask()}
                  placeholder="Add a study task..."
                />
                <Select value={taskCat} onValueChange={setTaskCat}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["DSA", "System Design", "CS Core", "Resume", "Interview", "Aptitude", "General"].map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={taskPriority} onValueChange={setTaskPriority}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                  </SelectContent>
                </Select>
                <Input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
                <Button onClick={addTask} disabled={!taskTitle.trim()}>
                  <Plus className="size-4" /> Add
                </Button>
              </div>
            </CardContent>
          </Card>

          {tasks.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No tasks yet"
              description="Add your daily placement tasks above and earn +5 pts each time you check one off."
            />
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => (
                <div
                  key={task._id}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3"
                >
                  <Checkbox checked={task.completed} onCheckedChange={() => toggleTask(task)} />
                  <div className="flex-1 min-w-0">
                    <p className={cn("text-sm font-medium", task.completed && "line-through text-muted-foreground")}>
                      {task.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <Badge variant="outline" className="text-[10px]">{task.category}</Badge>
                      <Badge
                        variant={task.priority === "high" ? "destructive" : task.priority === "medium" ? "warning" : "secondary"}
                        className="text-[10px] capitalize"
                      >
                        {task.priority}
                      </Badge>
                      {task.dueDate && (
                        <span className="text-[10px] text-muted-foreground">
                          Due {new Date(task.dueDate).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => deleteTask(task._id)} aria-label="Delete task">
                    <Trash2 className="size-4 text-muted-foreground hover:text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Goals Tab */}
        <TabsContent value="goals" className="space-y-4">
          <Card>
            <CardContent className="grid md:grid-cols-[1fr_110px_130px_auto] gap-2.5">
              <Input
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="e.g. Solve 50 LeetCode Mediums"
              />
              <Input
                type="number"
                min={1}
                value={goalTarget}
                onChange={(e) => setGoalTarget(Number(e.target.value))}
              />
              <Input
                value={goalUnit}
                onChange={(e) => setGoalUnit(e.target.value)}
                placeholder="unit"
              />
              <Button onClick={addGoal} disabled={!goalTitle.trim()}>
                <Plus className="size-4" /> Add Goal
              </Button>
            </CardContent>
          </Card>

          {goals.length === 0 ? (
            <EmptyState
              icon={Target}
              title="No goals set yet"
              description="Set measurable placement goals and earn +15 pts when you hit 100%."
            />
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {goals.map((g) => {
                const pct = Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100);
                return (
                  <Card key={g._id} className="py-4">
                    <CardContent className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold">{g.title}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {g.currentValue} / {g.targetValue} {g.unit} ({pct}%)
                          </p>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => deleteGoal(g._id)}>
                          <Trash2 className="size-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                      <Progress value={pct} />
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => stepGoal(g, -1)} disabled={g.currentValue <= 0}>
                          -1
                        </Button>
                        <Button size="sm" onClick={() => stepGoal(g, 1)} disabled={g.completed}>
                          +1 {g.unit}
                        </Button>
                        {g.completed && <Badge variant="success" className="ml-auto">Achieved</Badge>}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Calendar Tab */}
        <TabsContent value="calendar">
          <div className="grid lg:grid-cols-[auto_1fr] gap-5 items-start">
            <Card className="p-2">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={setSelectedDate}
                modifiers={{ hasTask: dueDates }}
                modifiersClassNames={{
                  hasTask: "font-bold underline decoration-primary decoration-2 underline-offset-4",
                }}
              />
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {selectedDate ? selectedDate.toDateString() : "Select a date"}
                </CardTitle>
                <CardDescription className="text-xs">
                  Tasks scheduled for the selected day
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {selectedDayTasks.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    No tasks due on this date. Add a task with a due date in the Tasks tab.
                  </p>
                ) : (
                  selectedDayTasks.map((t) => (
                    <div key={t._id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                      <Checkbox checked={t.completed} onCheckedChange={() => toggleTask(t)} />
                      <span className={cn("text-sm", t.completed && "line-through text-muted-foreground")}>
                        {t.title}
                      </span>
                      <Badge variant="outline" className="ml-auto text-[10px]">{t.category}</Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Study Timer Tab */}
        <TabsContent value="timer">
          <Card className="max-w-xl">
            <CardHeader className="text-center">
              <CardTitle className="text-lg">Focus Study Timer</CardTitle>
              <CardDescription className="text-xs">
                Pomodoro focus blocks log directly into your weekly report and earn points.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <Input
                value={timerTopic}
                onChange={(e) => setTimerTopic(e.target.value)}
                placeholder="What are you studying?"
              />
              <div className="flex justify-center gap-2">
                {[15, 25, 45, 60].map((m) => (
                  <Button
                    key={m}
                    variant="outline"
                    size="sm"
                    disabled={timerRunning}
                    onClick={() => {
                      setTimerSeconds(m * 60);
                      setElapsedSeconds(0);
                    }}
                  >
                    {m}m
                  </Button>
                ))}
              </div>
              <div className="text-center py-6 rounded-2xl bg-primary/5 border border-primary/20">
                <p className="text-6xl font-black font-mono tracking-tight gradient-text">
                  {formatTimer(timerSeconds)}
                </p>
                <p className="text-xs text-muted-foreground mt-2">
                  Elapsed: {Math.floor(elapsedSeconds / 60)}m {elapsedSeconds % 60}s
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setTimerRunning((r) => !r)}>
                  {timerRunning ? <Pause className="size-4" /> : <Play className="size-4" />}
                  {timerRunning ? "Pause" : "Start"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerSeconds(25 * 60);
                    setElapsedSeconds(0);
                  }}
                >
                  <RotateCcw className="size-4" /> Reset
                </Button>
                <Button variant="secondary" disabled={elapsedSeconds < 60} onClick={logStudySession}>
                  Log Session
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Weekly Report Tab */}
        <TabsContent value="report" className="space-y-5">
          {report && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: "Study Minutes (7d)", value: `${report.totalMinutes}m` },
                  { label: "Points Earned (7d)", value: report.totalPoints },
                  { label: "Tasks Completed (7d)", value: report.tasksCompleted },
                  { label: "Activities Logged (7d)", value: report.totalActivities },
                ].map((s) => (
                  <Card key={s.label} className="py-4">
                    <CardContent className="px-4">
                      <p className="text-xs text-muted-foreground">{s.label}</p>
                      <p className="text-2xl font-bold mt-1">{s.value}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Last 7 Days Activity</CardTitle>
                </CardHeader>
                <CardContent>
                  <ChartContainer config={reportConfig} className="h-[280px] w-full">
                    <BarChart data={report.days}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} />
                      <YAxis tickLine={false} axisLine={false} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar dataKey="minutes" fill="var(--color-minutes)" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="points" fill="var(--color-points)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ChartContainer>
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        {/* Companies Tab */}
        <TabsContent value="companies">
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {companies.map((c) => (
              <Card key={c.name} className="py-4">
                <CardContent className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{c.logo}</span>
                    <div>
                      <p className="font-semibold text-sm">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{c.difficulty} Difficulty</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {c.domains.map((d) => (
                      <Badge key={d} variant="secondary" className="text-[10px]">{d}</Badge>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                      <Clock className="size-3" /> Interview Rounds
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {c.rounds.map((r) => (
                        <Badge key={r} variant="outline" className="text-[10px] font-normal">{r}</Badge>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
