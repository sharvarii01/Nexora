"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Flame,
  Lightbulb,
  Loader2,
  Play,
  Search,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/page-states";
import { cn } from "@/lib/utils";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="h-[380px] flex items-center justify-center text-sm text-muted-foreground gap-2">
      <Loader2 className="size-4 animate-spin" /> Loading Monaco editor...
    </div>
  ),
});

interface ProblemListItem {
  id: string;
  title: string;
  difficulty: "Easy" | "Medium" | "Hard";
  category: string;
  tags: string[];
  companies: string[];
  isDaily: boolean;
  solved: boolean;
}

interface ProblemDetail {
  id: string;
  title: string;
  difficulty: "Easy" | "Medium" | "Hard";
  category: string;
  description: string;
  examples: { input: string; output: string }[];
  constraints: string[];
  starterCode: Record<string, string>;
  tags: string[];
  companies: string[];
  sampleTests: { input: string; expected: string }[];
  totalTestCount: number;
  isDaily: boolean;
}

interface TestResult {
  passed: boolean;
  status: string;
  stdout: string;
  stderr: string;
  expected: string;
  input: string;
  runtime: number;
  hidden?: boolean;
}

interface ExecResult {
  mode: "run" | "submit";
  status: string;
  passedTests: number;
  totalTests: number;
  score?: number;
  runtime?: number;
  results: TestResult[];
  pointsAwarded?: number;
}

interface CodeReview {
  score: number;
  timeComplexity: string;
  spaceComplexity: string;
  summary: string;
  strengths: string[];
  issues: string[];
  suggestions: string[];
}

const LANGS = [
  { id: "python", label: "Python 3", monaco: "python" },
  { id: "javascript", label: "JavaScript", monaco: "javascript" },
  { id: "java", label: "Java", monaco: "java" },
  { id: "cpp", label: "C++", monaco: "cpp" },
];

const diffVariant = (d: string) =>
  d === "Easy" ? "success" : d === "Medium" ? "warning" : "destructive";

export default function CodingPage() {
  const { user, updateUser } = useAuth();
  const { theme } = useTheme();

  const [problems, setProblems] = React.useState<ProblemListItem[]>([]);
  const [topics, setTopics] = React.useState<string[]>([]);
  const [dailyId, setDailyId] = React.useState<string>("");
  const [judge0Configured, setJudge0Configured] = React.useState<boolean>(true);
  const [listLoading, setListLoading] = React.useState(true);
  const [listError, setListError] = React.useState("");

  // Filters
  const [diffFilter, setDiffFilter] = React.useState("All");
  const [topicFilter, setTopicFilter] = React.useState("All");
  const [query, setQuery] = React.useState("");

  // Active problem & editor
  const [selected, setSelected] = React.useState<ProblemDetail | null>(null);
  const [lang, setLang] = React.useState("python");
  const [code, setCode] = React.useState("");
  const [running, setRunning] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [execResult, setExecResult] = React.useState<ExecResult | null>(null);
  const [execNotice, setExecNotice] = React.useState("");

  // Hints & AI Code Review
  const [hints, setHints] = React.useState<{ level: number; hint: string }[]>([]);
  const [hintLoading, setHintLoading] = React.useState(false);
  const [review, setReview] = React.useState<CodeReview | null>(null);
  const [reviewLoading, setReviewLoading] = React.useState(false);

  const fetchProblems = React.useCallback(async () => {
    setListLoading(true);
    setListError("");
    try {
      const { data } = await api.get("/coding/problems", {
        params: {
          difficulty: diffFilter !== "All" ? diffFilter : undefined,
          topic: topicFilter !== "All" ? topicFilter : undefined,
          q: query.trim() || undefined,
        },
      });
      setProblems(data.problems || []);
      setTopics(data.topics || []);
      setDailyId(data.dailyChallengeId || "");
      setJudge0Configured(Boolean(data.judge0Configured));
    } catch {
      setListError("Could not load coding problems.");
    } finally {
      setListLoading(false);
    }
  }, [diffFilter, topicFilter, query]);

  React.useEffect(() => {
    const t = setTimeout(fetchProblems, 180);
    return () => clearTimeout(t);
  }, [fetchProblems]);

  const selectProblem = async (id: string) => {
    try {
      const { data } = await api.get(`/coding/problems/${id}`);
      setSelected(data.problem);
      setCode(data.problem.starterCode?.[lang] || "");
      setJudge0Configured(Boolean(data.judge0Configured));
      setExecResult(null);
      setExecNotice("");
      setHints([]);
      setReview(null);
    } catch {
      toast.error("Could not load problem.");
    }
  };

  const handleLangChange = (nextLang: string) => {
    setLang(nextLang);
    if (selected?.starterCode?.[nextLang]) {
      setCode(selected.starterCode[nextLang]);
    }
  };

  const runOrSubmit = async (mode: "run" | "submit") => {
    if (!selected) return;
    if (!code.trim()) {
      toast.error("Write some code first.");
      return;
    }
    setExecNotice("");
    if (mode === "run") setRunning(true);
    else setSubmitting(true);

    try {
      const { data } = await api.post(`/coding/${mode}`, {
        code,
        language: lang,
        problemId: selected.id,
      });
      setExecResult(data);
      if (data.status === "accepted") {
        toast.success(
          mode === "submit"
            ? `Accepted! ${data.passedTests}/${data.totalTests} passed${data.pointsAwarded ? ` (+${data.pointsAwarded} pts)` : ""}`
            : "All sample tests passed!"
        );
        if (data.pointsAwarded && user) {
          updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
        }
        if (mode === "submit") fetchProblems();
      } else {
        toast.error(`${data.passedTests}/${data.totalTests} test cases passed.`);
      }
    } catch (err) {
      const resData = (err as { response?: { data?: { message?: string; code?: string } } })?.response?.data;
      if (resData?.code === "JUDGE0_NOT_CONFIGURED") {
        setExecNotice(resData.message || "Judge0 sandbox not configured.");
      }
      toast.error(resData?.message || "Execution failed.");
    } finally {
      setRunning(false);
      setSubmitting(false);
    }
  };

  const requestHint = async () => {
    if (!selected || hints.length >= 3 || hintLoading) return;
    const nextLevel = hints.length + 1;
    setHintLoading(true);
    try {
      const { data } = await api.post("/coding/hint", {
        problemId: selected.id,
        code,
        language: lang,
        level: nextLevel,
      });
      setHints((prev) => [...prev, { level: data.level, hint: data.hint }]);
    } catch {
      toast.error("Could not load hint.");
    } finally {
      setHintLoading(false);
    }
  };

  const requestReview = async () => {
    if (!selected || !code.trim() || reviewLoading) return;
    setReviewLoading(true);
    try {
      const { data } = await api.post("/coding/review", {
        problemId: selected.id,
        code,
        language: lang,
      });
      setReview(data.review);
      toast.success("AI code review ready!");
    } catch {
      toast.error("Could not review code.");
    } finally {
      setReviewLoading(false);
    }
  };

  const dailyProblem = problems.find((p) => p.id === dailyId);
  const monacoLang = LANGS.find((l) => l.id === lang)?.monaco || "python";

  return (
    <div className="space-y-5">
      {/* Header + Daily Challenge */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Coding Arena</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Monaco editor, multi-language support, Judge0 sandboxed testing, progressive hints & AI code review
          </p>
        </div>
        {dailyProblem && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => selectProblem(dailyProblem.id)}
            className="gap-2 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
          >
            <Flame className="size-4" />
            Daily Challenge: {dailyProblem.title} (+10 bonus)
          </Button>
        )}
      </div>

      {!judge0Configured && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <p>
            <strong>Judge0 sandbox not configured.</strong> Code is never executed on the app server. Add{" "}
            <code className="font-mono font-semibold">JUDGE0_API_KEY</code> and{" "}
            <code className="font-mono font-semibold">JUDGE0_BASE_URL</code> to run/submit against test cases.
            Progressive Hints and AI Code Review work right away.
          </p>
        </div>
      )}

      {/* Main Layout */}
      <div className="grid xl:grid-cols-[310px_1fr] gap-5 items-start">
        {/* Problem List + Filters */}
        <Card className="py-4">
          <CardHeader className="px-4 pb-3 border-b border-border space-y-2.5">
            <CardTitle className="text-sm flex items-center gap-2">
              <Code2 className="size-4 text-primary" />
              Problems ({problems.length})
            </CardTitle>
            <div className="relative">
              <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search problems..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select value={diffFilter} onValueChange={setDiffFilter}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Difficulty" />
                </SelectTrigger>
                <SelectContent>
                  {["All", "Easy", "Medium", "Hard"].map((d) => (
                    <SelectItem key={d} value={d} className="text-xs">
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={topicFilter} onValueChange={setTopicFilter}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Topic" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All" className="text-xs">All Topics</SelectItem>
                  {topics.map((t) => (
                    <SelectItem key={t} value={t} className="text-xs">
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>

          <ScrollArea className="max-h-[580px]">
            <div className="p-2 space-y-1.5">
              {listLoading ? (
                <LoadingState rows={4} className="border-0 bg-transparent p-2" />
              ) : listError ? (
                <ErrorState title="Could not load" message={listError} onRetry={fetchProblems} />
              ) : problems.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  No problems match your filters.
                </p>
              ) : (
                problems.map((p) => {
                  const active = selected?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectProblem(p.id)}
                      className={cn(
                        "w-full text-left rounded-xl border p-3 transition-all cursor-pointer space-y-1",
                        active ? "border-primary/35 bg-primary/10" : "border-transparent hover:bg-muted/70"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold leading-snug flex-1">
                          {p.isDaily && <Flame className="inline size-3 text-amber-500 mr-1" />}
                          {p.title}
                        </p>
                        {p.solved && <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0 mt-0.5" />}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-muted-foreground">{p.category}</span>
                        <Badge variant={diffVariant(p.difficulty)} className="text-[9px] px-1.5 py-0">
                          {p.difficulty}
                        </Badge>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </Card>

        {/* Right Workspace */}
        <div className="min-w-0 space-y-4">
          {!selected ? (
            <EmptyState
              icon={Code2}
              title="Pick a problem to start coding"
              description="Filter by topic or difficulty on the left, or jump into today's Daily Challenge for +10 bonus points."
              action={
                dailyProblem ? (
                  <Button size="sm" onClick={() => selectProblem(dailyProblem.id)}>
                    <Flame className="size-4" /> Solve Daily Challenge
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Problem Statement */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-lg">{selected.title}</CardTitle>
                      <Badge variant={diffVariant(selected.difficulty)}>{selected.difficulty}</Badge>
                      {selected.isDaily && (
                        <Badge variant="warning">
                          <Flame className="size-3" /> Daily Challenge
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selected.tags.map((t) => (
                        <Badge key={t} variant="outline" className="text-[10px]">
                          {t}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <CardDescription className="text-sm text-foreground/85 pt-2 leading-relaxed">
                    {selected.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid md:grid-cols-2 gap-2.5">
                    {selected.examples.map((ex, i) => (
                      <div key={i} className="rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs space-y-1">
                        <p className="text-muted-foreground">
                          <strong className="text-foreground">Input:</strong> {ex.input.replace(/\n/g, " | ")}
                        </p>
                        <p className="text-muted-foreground">
                          <strong className="text-emerald-600 dark:text-emerald-400">Output:</strong> {ex.output}
                        </p>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    <strong>Constraints:</strong> {selected.constraints.join(" • ")} •{" "}
                    <strong>Asked at:</strong> {selected.companies.join(", ")}
                  </p>
                </CardContent>
              </Card>

              {/* Monaco Editor Card */}
              <Card className="p-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5 bg-card">
                  <Select value={lang} onValueChange={handleLangChange}>
                    <SelectTrigger className="w-[150px] h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LANGS.map((l) => (
                        <SelectItem key={l.id} value={l.id} className="text-xs">
                          {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={requestHint} disabled={hintLoading || hints.length >= 3}>
                      {hintLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Lightbulb className="size-3.5 text-amber-500" />}
                      Hint ({hints.length}/3)
                    </Button>
                    <Button variant="outline" size="sm" onClick={requestReview} disabled={reviewLoading || !code.trim()}>
                      {reviewLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5 text-primary" />}
                      AI Review
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => runOrSubmit("run")} disabled={running || submitting}>
                      {running ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
                      Run Tests
                    </Button>
                    <Button size="sm" onClick={() => runOrSubmit("submit")} disabled={running || submitting}>
                      {submitting ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                      Submit
                    </Button>
                  </div>
                </div>

                <div className="h-[380px] w-full">
                  <MonacoEditor
                    height="100%"
                    language={monacoLang}
                    theme={theme === "dark" ? "vs-dark" : "light"}
                    value={code}
                    onChange={(val) => setCode(val || "")}
                    options={{
                      fontSize: 13.5,
                      fontFamily: "JetBrains Mono, monospace",
                      minimap: { enabled: false },
                      scrollBeyondLastLine: false,
                      automaticLayout: true,
                      padding: { top: 14, bottom: 14 },
                    }}
                  />
                </div>
              </Card>

              {/* Results / Hints / Review Tabs */}
              <Card>
                <CardContent>
                  <Tabs defaultValue="results">
                    <TabsList>
                      <TabsTrigger value="results">Test Results</TabsTrigger>
                      <TabsTrigger value="hints">Hints ({hints.length}/3)</TabsTrigger>
                      <TabsTrigger value="review">AI Code Review</TabsTrigger>
                    </TabsList>

                    <TabsContent value="results" className="mt-4 space-y-3">
                      {execNotice && (
                        <ErrorState title="Sandbox not configured" message={execNotice} className="py-6" />
                      )}
                      {!execResult && !execNotice && (
                        <p className="text-xs text-muted-foreground py-4 text-center">
                          Click <strong>Run Tests</strong> or <strong>Submit</strong> to evaluate against Judge0 test cases.
                        </p>
                      )}
                      {execResult && (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3">
                            <div className="flex items-center gap-2">
                              {execResult.status === "accepted" ? (
                                <CheckCircle2 className="size-5 text-emerald-500" />
                              ) : (
                                <XCircle className="size-5 text-destructive" />
                              )}
                              <span className="text-sm font-bold capitalize">
                                {execResult.status.replace("_", " ")}
                              </span>
                              <Badge variant="outline">
                                {execResult.passedTests}/{execResult.totalTests} passed
                              </Badge>
                            </div>
                            {execResult.runtime ? (
                              <span className="text-xs text-muted-foreground">
                                Runtime: {execResult.runtime}s
                              </span>
                            ) : null}
                          </div>

                          <div className="grid sm:grid-cols-2 gap-2.5">
                            {execResult.results.map((r, i) => (
                              <div
                                key={i}
                                className={cn(
                                  "rounded-xl border p-3 text-xs font-mono space-y-1",
                                  r.passed
                                    ? "border-emerald-500/30 bg-emerald-500/5"
                                    : "border-destructive/30 bg-destructive/5"
                                )}
                              >
                                <div className="flex items-center justify-between font-sans font-semibold">
                                  <span>Test #{i + 1} {r.hidden ? "(Hidden)" : ""}</span>
                                  <span className={r.passed ? "text-emerald-600" : "text-destructive"}>
                                    {r.passed ? "PASS" : "FAIL"}
                                  </span>
                                </div>
                                <p className="text-muted-foreground">In: {r.input}</p>
                                <p className="text-muted-foreground">Expected: {r.expected}</p>
                                <p className="text-foreground">Got: {r.stderr || r.stdout || "(empty)"}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </TabsContent>

                    <TabsContent value="hints" className="mt-4 space-y-3">
                      {hints.length === 0 ? (
                        <EmptyState
                          icon={Lightbulb}
                          title="Stuck? Get a progressive hint"
                          description="Hints start gentle (intuition), then reveal the approach, then pseudocode — without spoiling the full solution."
                          action={
                            <Button size="sm" onClick={requestHint} disabled={hintLoading}>
                              Get Hint 1
                            </Button>
                          }
                        />
                      ) : (
                        <>
                          {hints.map((h) => (
                            <div key={h.level} className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-4 space-y-1">
                              <Badge variant="warning" className="text-[10px]">
                                Hint {h.level} / 3
                              </Badge>
                              <p className="text-xs leading-relaxed pt-1">{h.hint}</p>
                            </div>
                          ))}
                          {hints.length < 3 && (
                            <Button variant="outline" size="sm" onClick={requestHint} disabled={hintLoading}>
                              {hintLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Lightbulb className="size-3.5" />}
                              Show Hint {hints.length + 1}
                            </Button>
                          )}
                        </>
                      )}
                    </TabsContent>

                    <TabsContent value="review" className="mt-4">
                      {!review ? (
                        <EmptyState
                          icon={Sparkles}
                          title="No AI code review yet"
                          description="Get static complexity analysis, bug checks, and improvement ideas for your code."
                          action={
                            <Button size="sm" onClick={requestReview} disabled={reviewLoading || !code.trim()}>
                              Review My Code
                            </Button>
                          }
                        />
                      ) : (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
                            <span className="text-3xl font-black text-primary">{review.score}/100</span>
                            <div className="flex-1 min-w-[200px]">
                              <p className="text-xs leading-relaxed">{review.summary}</p>
                              <div className="flex gap-2 mt-2">
                                <Badge variant="outline">Time: {review.timeComplexity}</Badge>
                                <Badge variant="outline">Space: {review.spaceComplexity}</Badge>
                              </div>
                            </div>
                          </div>
                          <div className="grid md:grid-cols-3 gap-3 text-xs">
                            <div className="rounded-xl border border-border p-3 space-y-1.5">
                              <p className="font-semibold text-emerald-600 dark:text-emerald-400">Strengths</p>
                              {review.strengths?.map((s, i) => <p key={i}>• {s}</p>)}
                            </div>
                            <div className="rounded-xl border border-border p-3 space-y-1.5">
                              <p className="font-semibold text-destructive">Issues / Edge Cases</p>
                              {review.issues?.map((s, i) => <p key={i}>• {s}</p>)}
                            </div>
                            <div className="rounded-xl border border-border p-3 space-y-1.5">
                              <p className="font-semibold text-primary">Suggestions</p>
                              {review.suggestions?.map((s, i) => <p key={i}>• {s}</p>)}
                            </div>
                          </div>
                        </div>
                      )}
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
