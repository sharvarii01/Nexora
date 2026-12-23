"use client";

import * as React from "react";
import {
  Bot,
  Brain,
  CheckCircle2,
  History,
  Loader2,
  Mic,
  MicOff,
  Play,
  Send,
  Sparkles,
  Star,
  StopCircle,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { EmptyState, LoadingState } from "@/components/shared/page-states";
import { cn } from "@/lib/utils";

interface Message {
  role: "user" | "model";
  content: string;
}

interface SampleAnswer {
  question: string;
  yourAnswerSummary: string;
  betterAnswer: string;
  tip?: string;
}

interface Feedback {
  score: number;
  grade: string;
  summary: string;
  strengths: string[];
  improvements: string[];
  communication: number;
  technical: number;
  problemSolving?: number;
  confidence: number;
  nextSteps: string[];
  sampleAnswers?: SampleAnswer[];
}

interface SessionSummary {
  _id: string;
  targetRole: string;
  targetCompany: string;
  companyType: string;
  difficulty: string;
  type: string;
  score: number | null;
  status: string;
  createdAt: string;
}

const ROUNDS = [
  { value: "technical", label: "Technical", desc: "DSA, coding & CS fundamentals" },
  { value: "system_design", label: "System Design", desc: "Architecture, scale & trade-offs" },
  { value: "hr", label: "HR Round", desc: "Motivation, culture fit & goals" },
  { value: "behavioral", label: "Behavioral", desc: "STAR method & past impact" },
  { value: "mixed", label: "Mixed", desc: "Balanced placement loop" },
];

const COMPANY_TYPES = [
  "Big Tech / FAANG",
  "Product Startup",
  "Service / Consulting",
  "Fintech",
  "General",
];

const DIFFICULTIES = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

const scoreTone = (s: number) =>
  s >= 80
    ? "text-emerald-600 dark:text-emerald-400"
    : s >= 60
      ? "text-amber-600 dark:text-amber-400"
      : "text-destructive";

export default function InterviewPage() {
  const { user, updateUser } = useAuth();
  const [phase, setPhase] = React.useState<"setup" | "active" | "feedback">("setup");

  // Setup state
  const [targetRole, setTargetRole] = React.useState(user?.targetRole || "");
  const [targetCompany, setTargetCompany] = React.useState("");
  const [companyType, setCompanyType] = React.useState("General");
  const [difficulty, setDifficulty] = React.useState("medium");
  const [type, setType] = React.useState("technical");
  const [isVoiceMode, setIsVoiceMode] = React.useState(false);

  // Active interview state
  const [sessionId, setSessionId] = React.useState("");
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [input, setInput] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [feedback, setFeedback] = React.useState<Feedback | null>(null);
  const [isListening, setIsListening] = React.useState(false);
  const [isSpeaking, setIsSpeaking] = React.useState(false);

  // Past sessions
  const [sessions, setSessions] = React.useState<SessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = React.useState(true);

  const bottomRef = React.useRef<HTMLDivElement>(null);
  const recognitionRef = React.useRef<{
    continuous: boolean;
    interimResults: boolean;
    onresult: ((e: unknown) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
  } | null>(null);

  const fetchSessions = React.useCallback(async () => {
    setSessionsLoading(true);
    try {
      const { data } = await api.get("/interview/sessions");
      setSessions(data.sessions || []);
    } catch {
      // ignore non-fatal list error
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const speak = (text: string) => {
    if (!isVoiceMode || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      webkitSpeechRecognition?: new () => NonNullable<typeof recognitionRef.current>;
      SpeechRecognition?: new () => NonNullable<typeof recognitionRef.current>;
    };
    const SR = win.webkitSpeechRecognition || win.SpeechRecognition;
    if (SR) {
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event: unknown) => {
        const results = (event as { results: ArrayLike<{ 0: { transcript: string } }> }).results;
        let transcript = "";
        for (let i = 0; i < results.length; i++) {
          transcript += results[i][0].transcript;
        }
        setInput(transcript);
      };
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
    }
    return () => {
      window.speechSynthesis?.cancel();
    };
  }, []);

  const toggleListening = () => {
    if (!recognitionRef.current) {
      toast.error("Speech recognition is not supported in this browser. You can type your answer instead.");
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      window.speechSynthesis?.cancel();
      recognitionRef.current.start();
      setIsListening(true);
    }
  };

  const start = async () => {
    if (!targetRole.trim()) {
      toast.error("Please enter a target role.");
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post("/interview/start", {
        targetRole: targetRole.trim(),
        targetCompany: targetCompany.trim(),
        companyType,
        difficulty,
        type,
      });
      setSessionId(data.sessionId);
      setMessages([{ role: "model", content: data.message }]);
      setFeedback(null);
      setPhase("active");
      if (isVoiceMode) speak(data.message);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to start interview.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const send = async () => {
    const userMsg = input.trim();
    if (!userMsg || loading) return;
    setInput("");
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
    setMessages((m) => [...m, { role: "user", content: userMsg }]);
    setLoading(true);
    try {
      const { data } = await api.post("/interview/message", { sessionId, message: userMsg });
      setMessages((m) => [...m, { role: "model", content: data.message }]);
      if (isVoiceMode) speak(data.message);
    } catch {
      toast.error("Failed to get interviewer response.");
    } finally {
      setLoading(false);
    }
  };

  const end = async () => {
    window.speechSynthesis?.cancel();
    setLoading(true);
    try {
      const { data } = await api.post("/interview/end", { sessionId });
      setFeedback(data.feedback);
      setPhase("feedback");
      if (data.pointsAwarded && user) {
        updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
      }
      fetchSessions();
      toast.success(`Report ready! +${data.pointsAwarded || 20} pts`);
    } catch {
      toast.error("Failed to generate interview report.");
    } finally {
      setLoading(false);
    }
  };

  const openPastSession = async (id: string) => {
    setLoading(true);
    try {
      const { data } = await api.get(`/interview/sessions/${id}`);
      const s = data.session;
      setSessionId(s._id);
      setTargetRole(s.targetRole);
      setTargetCompany(s.targetCompany || "");
      setCompanyType(s.companyType || "General");
      setDifficulty(s.difficulty || "medium");
      setType(s.type || "mixed");
      setMessages(s.messages || []);
      if (s.status === "completed" && data.feedback) {
        setFeedback(data.feedback);
        setPhase("feedback");
      } else {
        setFeedback(null);
        setPhase("active");
      }
    } catch {
      toast.error("Could not load interview session.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">AI Mock Interview</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Role, company type, difficulty & round-tailored interviews with follow-ups and sample answers
          </p>
        </div>
        {phase !== "setup" && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              window.speechSynthesis?.cancel();
              setPhase("setup");
              setMessages([]);
              setFeedback(null);
              setSessionId("");
            }}
          >
            New Interview
          </Button>
        )}
      </div>

      <div className="grid xl:grid-cols-[1fr_290px] gap-5 items-start">
        {/* Main Phase Area */}
        <div className="min-w-0">
          {phase === "setup" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Configure Your Interview</CardTitle>
                <CardDescription>
                  Tailor the AI interviewer to match your upcoming placement round.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Target Role *</label>
                    <Input
                      value={targetRole}
                      onChange={(e) => setTargetRole(e.target.value)}
                      placeholder="e.g. Software Engineer, Data Scientist"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Target Company (optional)</label>
                    <Input
                      value={targetCompany}
                      onChange={(e) => setTargetCompany(e.target.value)}
                      placeholder="e.g. Google, Razorpay, Infosys"
                    />
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Company Type</label>
                    <Select value={companyType} onValueChange={setCompanyType}>
                      <SelectTrigger>
                        <SelectValue placeholder="Company type" />
                      </SelectTrigger>
                      <SelectContent>
                        {COMPANY_TYPES.map((ct) => (
                          <SelectItem key={ct} value={ct}>
                            {ct}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Difficulty</label>
                    <div className="grid grid-cols-3 gap-2">
                      {DIFFICULTIES.map((d) => (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => setDifficulty(d.value)}
                          className={cn(
                            "h-10 rounded-xl border text-xs font-semibold transition-all cursor-pointer",
                            difficulty === d.value
                              ? "border-primary bg-primary/12 text-primary"
                              : "border-border bg-[var(--bg-input)] text-muted-foreground hover:border-primary/40"
                          )}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold">Interview Round</label>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {ROUNDS.map((r) => (
                      <button
                        key={r.value}
                        type="button"
                        onClick={() => setType(r.value)}
                        className={cn(
                          "rounded-xl border p-3.5 text-left transition-all cursor-pointer",
                          type === r.value
                            ? "border-primary bg-primary/10"
                            : "border-border bg-card hover:border-primary/40"
                        )}
                      >
                        <p className="text-sm font-semibold">{r.label}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">{r.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 p-4">
                  <div className="flex items-center gap-3">
                    <div
                      className={cn(
                        "size-10 rounded-xl flex items-center justify-center",
                        isVoiceMode ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                      )}
                    >
                      {isVoiceMode ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
                    </div>
                    <div>
                      <p className="text-sm font-semibold">Voice Interview Mode</p>
                      <p className="text-xs text-muted-foreground">
                        AI reads questions aloud and transcribes your microphone answers
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsVoiceMode((v) => !v)}
                    className={cn(
                      "w-12 h-6 rounded-full transition-colors relative cursor-pointer",
                      isVoiceMode ? "bg-primary" : "bg-muted-foreground/30"
                    )}
                    aria-label="Toggle voice mode"
                  >
                    <span
                      className={cn(
                        "size-4 bg-white rounded-full absolute top-1 transition-all",
                        isVoiceMode ? "left-7" : "left-1"
                      )}
                    />
                  </button>
                </div>

                <Button id="start-interview" onClick={start} disabled={loading} className="w-full h-11">
                  {loading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Starting Interview...
                    </>
                  ) : (
                    <>
                      <Play className="size-4" />
                      Start Interview
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          )}

          {phase === "active" && (
            <Card className="p-0 overflow-hidden flex flex-col h-[calc(100vh-14rem)] min-h-[520px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3 bg-card/90">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-sm font-semibold">{targetRole}</span>
                  <Badge variant="secondary" className="capitalize text-[10px]">
                    {type.replace("_", " ")}
                  </Badge>
                  <Badge variant="outline" className="capitalize text-[10px]">
                    {difficulty}
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {companyType}
                  </Badge>
                </div>
                <Button variant="destructive" size="sm" onClick={end} disabled={loading}>
                  <StopCircle className="size-3.5" />
                  End & Get Report
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4 scrollbar-thin">
                {isVoiceMode && isSpeaking && (
                  <div className="sticky top-0 z-10 flex justify-end">
                    <Badge variant="secondary" className="gap-1.5">
                      <Volume2 className="size-3.5 animate-pulse" />
                      AI Speaking
                    </Badge>
                  </div>
                )}

                {messages.map((msg, i) => (
                  <div
                    key={i}
                    className={cn("flex gap-3", msg.role === "user" && "flex-row-reverse")}
                  >
                    <div
                      className={cn(
                        "size-8 shrink-0 rounded-xl flex items-center justify-center",
                        msg.role === "model" ? "text-white" : "bg-muted text-foreground"
                      )}
                      style={msg.role === "model" ? { background: "var(--gradient-primary)" } : undefined}
                    >
                      {msg.role === "model" ? <Bot className="size-4" /> : <User className="size-4" />}
                    </div>
                    <div
                      className={cn(
                        "max-w-[78%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed border",
                        msg.role === "model"
                          ? "bg-primary/8 border-primary/20"
                          : "bg-muted/60 border-border"
                      )}
                    >
                      {msg.content}
                    </div>
                  </div>
                ))}

                {loading && (
                  <div className="flex gap-3 items-center text-xs text-muted-foreground">
                    <Loader2 className="size-4 animate-spin text-primary" />
                    Interviewer is thinking...
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              <div className="border-t border-border p-3.5 flex items-center gap-2 bg-card">
                <Button
                  type="button"
                  variant={isListening ? "destructive" : "outline"}
                  size="icon"
                  onClick={toggleListening}
                  aria-label="Toggle microphone"
                  className={cn(isListening && "animate-pulse")}
                >
                  {isListening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
                </Button>
                <Input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
                  placeholder={isListening ? "Listening..." : "Type or speak your answer..."}
                  disabled={loading}
                />
                <Button id="send-msg" onClick={send} disabled={loading || !input.trim()} size="icon">
                  <Send className="size-4" />
                </Button>
              </div>
            </Card>
          )}

          {phase === "feedback" && feedback && (
            <div className="space-y-5">
              <Card>
                <CardContent className="text-center space-y-2 py-2">
                  <p className={cn("text-5xl font-black", scoreTone(feedback.score))}>
                    {feedback.score}
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <Badge variant="default">Grade {feedback.grade}</Badge>
                    <Badge variant="outline" className="capitalize">
                      {type.replace("_", " ")} • {difficulty}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground max-w-2xl mx-auto pt-1">
                    {feedback.summary}
                  </p>
                </CardContent>
              </Card>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  { label: "Communication", value: feedback.communication },
                  { label: "Technical Depth", value: feedback.technical },
                  { label: "Problem Solving", value: feedback.problemSolving ?? feedback.technical },
                  { label: "Confidence", value: feedback.confidence },
                ].map((m) => (
                  <Card key={m.label} className="py-4">
                    <CardContent className="px-4 space-y-2">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground">{m.label}</span>
                        <span className={cn("font-bold", scoreTone(m.value))}>{m.value}%</span>
                      </div>
                      <Progress value={m.value} />
                    </CardContent>
                  </Card>
                ))}
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                <Card className="py-5">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Star className="size-4 text-emerald-500" /> Strengths
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-1.5 text-xs leading-relaxed">
                      {(feedback.strengths || []).map((s, i) => (
                        <li key={i} className="flex gap-2">
                          <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>

                <Card className="py-5">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Brain className="size-4 text-primary" /> Improvements & Next Steps
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-1.5 text-xs leading-relaxed">
                      {[...(feedback.improvements || []), ...(feedback.nextSteps || [])].map((s, i) => (
                        <li key={i} className="flex gap-2">
                          <Sparkles className="size-3.5 text-primary shrink-0 mt-0.5" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>

              {feedback.sampleAnswers && feedback.sampleAnswers.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Better Sample Answers</CardTitle>
                    <CardDescription className="text-xs">
                      Compare your responses with high-scoring model answers for each question.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Accordion type="multiple">
                      {feedback.sampleAnswers.map((sa, idx) => (
                        <AccordionItem key={idx} value={`sa-${idx}`}>
                          <AccordionTrigger className="text-left text-sm hover:no-underline">
                            {idx + 1}. {sa.question}
                          </AccordionTrigger>
                          <AccordionContent className="space-y-3">
                            {sa.yourAnswerSummary && (
                              <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs">
                                <p className="font-semibold text-muted-foreground mb-1">Your answer covered:</p>
                                {sa.yourAnswerSummary}
                              </div>
                            )}
                            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3 text-xs leading-relaxed">
                              <p className="font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                                Stronger sample answer:
                              </p>
                              {sa.betterAnswer}
                            </div>
                            {sa.tip && (
                              <p className="text-xs text-muted-foreground">
                                <strong className="text-foreground">Coach tip:</strong> {sa.tip}
                              </p>
                            )}
                          </AccordionContent>
                        </AccordionItem>
                      ))}
                    </Accordion>
                  </CardContent>
                </Card>
              )}

              <Button
                className="w-full"
                variant="outline"
                onClick={() => {
                  setPhase("setup");
                  setMessages([]);
                  setFeedback(null);
                }}
              >
                Start Another Mock Interview
              </Button>
            </div>
          )}
        </div>

        {/* Past Sessions Sidebar */}
        <Card className="py-4">
          <CardHeader className="px-4 pb-3 border-b border-border">
            <CardTitle className="text-sm flex items-center gap-2">
              <History className="size-4 text-primary" />
              Past Sessions ({sessions.length})
            </CardTitle>
          </CardHeader>
          <ScrollArea className="max-h-[540px]">
            <div className="p-2.5 space-y-1.5">
              {sessionsLoading ? (
                <LoadingState rows={3} className="border-0 bg-transparent p-2" />
              ) : sessions.length === 0 ? (
                <EmptyState
                  icon={Brain}
                  title="No sessions yet"
                  description="Completed interviews and reports will appear here."
                  className="border-0 bg-transparent py-8"
                />
              ) : (
                sessions.map((s) => (
                  <button
                    key={s._id}
                    type="button"
                    onClick={() => openPastSession(s._id)}
                    className={cn(
                      "w-full text-left rounded-xl border p-3 transition-all cursor-pointer space-y-1",
                      sessionId === s._id
                        ? "border-primary/30 bg-primary/10"
                        : "border-border hover:bg-muted/60"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold truncate">{s.targetRole}</p>
                      {s.score !== null && (
                        <span className={cn("text-xs font-bold", scoreTone(s.score))}>
                          {s.score}%
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                      <Badge variant="outline" className="text-[9px] px-1.5 py-0 capitalize">
                        {s.type.replace("_", " ")}
                      </Badge>
                      <Badge variant="outline" className="text-[9px] px-1.5 py-0 capitalize">
                        {s.difficulty}
                      </Badge>
                      <span>• {new Date(s.createdAt).toLocaleDateString()}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </ScrollArea>
        </Card>
      </div>
    </div>
  );
}
