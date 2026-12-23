"use client";

import * as React from "react";
import { useDropzone } from "react-dropzone";
import { upload as blobUpload } from "@vercel/blob/client";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  History,
  Loader2,
  Sparkles,
  Target,
  Trash2,
  Upload,
  Wand2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/page-states";
import { cn } from "@/lib/utils";

interface SectionEval {
  score: number;
  atsScore?: number;
  feedback: string;
}

interface BulletRewrite {
  section?: string;
  original: string;
  rewrite: string;
  reason?: string;
}

interface ResumeCorrection {
  category: string;
  severity: "critical" | "warning" | "suggestion";
  location?: string;
  issue: string;
  found?: string;
  correction: string;
  explanation?: string;
}

interface ChecklistItem {
  item: string;
  passed: boolean;
  note?: string;
}

interface Analysis {
  overallScore: number;
  atsScore: number;
  jdMatchScore?: number | null;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  skills: { technical: string[]; soft: string[]; missing: string[] };
  matchedKeywords?: string[];
  missingKeywords?: string[];
  keywords: string[];
  sections: Record<string, SectionEval>;
  bulletRewrites?: BulletRewrite[];
  corrections?: ResumeCorrection[];
  checklist?: ChecklistItem[];
  improvements: { priority: string; category: string; suggestion: string }[];
}

interface ResumeVersionItem {
  _id: string;
  versionNumber: number;
  fileName: string;
  fileType: string;
  fileSize: number;
  targetRole: string;
  hasJobDescription: boolean;
  overallScore: number;
  atsScore: number;
  jdMatchScore: number | null;
  createdAt: string;
}

const scoreTone = (s: number) =>
  s >= 80
    ? "text-emerald-600 dark:text-emerald-400"
    : s >= 60
    ? "text-amber-600 dark:text-amber-400"
    : "text-destructive";

const ACCEPTED_MIMES = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
};

export default function ResumePage() {
  const { user, updateUser } = useAuth();
  const [file, setFile] = React.useState<File | null>(null);
  const [targetRole, setTargetRole] = React.useState(user?.targetRole || "");
  const [jobDescription, setJobDescription] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [stage, setStage] = React.useState("");

  const [analysis, setAnalysis] = React.useState<Analysis | null>(null);
  const [activeVersionId, setActiveVersionId] = React.useState<string | null>(null);
  const [versions, setVersions] = React.useState<ResumeVersionItem[]>([]);
  const [versionsLoading, setVersionsLoading] = React.useState(true);
  const [versionsError, setVersionsError] = React.useState("");
  const [blobConfigured, setBlobConfigured] = React.useState(false);
  const [maxBlobBytes, setMaxBlobBytes] = React.useState(10 * 1024 * 1024);
  const [maxInlineBytes, setMaxInlineBytes] = React.useState(4 * 1024 * 1024);
  const [copiedIdx, setCopiedIdx] = React.useState<number | null>(null);
  const [copiedFixIdx, setCopiedFixIdx] = React.useState<number | null>(null);
  const [severityFilter, setSeverityFilter] = React.useState<"all" | "critical" | "warning" | "suggestion">("all");
  const [activeTab, setActiveTab] = React.useState("corrections");

  const fetchVersions = React.useCallback(async () => {
    setVersionsLoading(true);
    setVersionsError("");
    try {
      const { data } = await api.get("/resume/versions");
      setVersions(data.versions || []);
    } catch {
      setVersionsError("Could not load version history.");
    } finally {
      setVersionsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchVersions();
    api
      .get("/resume/storage-status")
      .then((r) => {
        setBlobConfigured(Boolean(r.data?.blobConfigured));
        if (r.data?.maxBlobBytes) setMaxBlobBytes(r.data.maxBlobBytes);
        if (r.data?.maxInlineBytes) setMaxInlineBytes(r.data.maxInlineBytes);
      })
      .catch(() => {});
    api
      .get("/resume/analysis")
      .then((r) => {
        if (r.data?.analysis) setAnalysis(r.data.analysis);
      })
      .catch(() => {});
  }, [fetchVersions]);

  const onDrop = React.useCallback((files: File[]) => {
    if (files[0]) setFile(files[0]);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED_MIMES,
    maxFiles: 1,
    disabled: loading,
  });

  const analyze = async () => {
    if (!file) {
      toast.error("Please upload a PDF or DOCX resume.");
      return;
    }
    const limit = blobConfigured ? maxBlobBytes : maxInlineBytes;
    if (file.size > limit) {
      toast.error(
        `File exceeds ${Math.round(limit / (1024 * 1024))} MB limit.${
          !blobConfigured ? " Add BLOB_READ_WRITE_TOKEN for files up to 10 MB." : ""
        }`
      );
      return;
    }

    setLoading(true);
    setProgress(12);
    setStage("Preparing upload...");

    try {
      let data;
      if (blobConfigured) {
        setStage("Uploading resume directly to storage...");
        const token = typeof window !== "undefined" ? localStorage.getItem("nexora_token") : null;
        const base =
          process.env.NEXT_PUBLIC_API_URL ||
          (window.location.hostname !== "localhost" ? "/api" : "http://localhost:5000/api");

        const uploaded = await blobUpload(`resume-${Date.now()}-${file.name}`, file, {
          access: "private",
          handleUploadUrl: `${base}/resume/upload-token`,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          onUploadProgress: (p) => setProgress(Math.max(15, Math.min(55, Math.round(p.percentage * 0.55)))),
        });

        setProgress(68);
        setStage("Analyzing ATS score, JD match & bullet rewrites...");
        const resp = await api.post("/resume/analyze", {
          blobUrl: uploaded.url,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type,
          targetRole,
          jobDescription,
        });
        data = resp.data;
      } else {
        const formData = new FormData();
        formData.append("resume", file);
        if (targetRole) formData.append("targetRole", targetRole);
        if (jobDescription) formData.append("jobDescription", jobDescription);

        setStage("Uploading & analyzing with Gemini AI...");
        const resp = await api.post("/resume/analyze", formData, {
          headers: { "Content-Type": undefined },
          onUploadProgress: (evt) => {
            if (evt.total) {
              setProgress(Math.max(15, Math.min(55, Math.round((evt.loaded / evt.total) * 55))));
            }
          },
        });
        data = resp.data;
      }

      setProgress(100);
      setAnalysis(data.analysis);
      setActiveVersionId(data.version?._id || null);
      if (data.pointsAwarded && user) {
        updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
      }
      await fetchVersions();
      toast.success("Resume analyzed! +15 pts");
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Analysis failed. Please try again.";
      toast.error(msg);
    } finally {
      setTimeout(() => {
        setLoading(false);
        setProgress(0);
        setStage("");
      }, 400);
    }
  };

  const openVersion = async (id: string) => {
    try {
      const { data } = await api.get(`/resume/versions/${id}`);
      setAnalysis(data.version.analysis);
      setActiveVersionId(data.version._id);
      if (data.version.targetRole) setTargetRole(data.version.targetRole);
      toast.success(`Loaded version v${data.version.versionNumber}`);
    } catch {
      toast.error("Could not load this version.");
    }
  };

  const deleteVersion = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.delete(`/resume/versions/${id}`);
      setVersions((prev) => prev.filter((v) => v._id !== id));
      if (activeVersionId === id) setActiveVersionId(null);
      toast.success("Version deleted");
    } catch {
      toast.error("Could not delete version");
    }
  };

  const copyRewrite = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      toast.error("Could not copy text");
    }
  };

  const copyFix = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFixIdx(idx);
      setTimeout(() => setCopiedFixIdx(null), 1500);
    } catch {
      toast.error("Could not copy fix");
    }
  };

  const copyAllFixes = async () => {
    const list = analysis?.corrections || [];
    if (!list.length) return;
    const text = list
      .map(
        (c, i) =>
          `${i + 1}. [${c.severity.toUpperCase()}] ${c.category} (${c.location || "Resume"})\n   Issue: ${c.issue}${
            c.found ? `\n   Found: "${c.found}"` : ""
          }\n   Fix: ${c.correction}${c.explanation ? `\n   Why: ${c.explanation}` : ""}`
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied all correction suggestions!");
    } catch {
      toast.error("Could not copy fixes");
    }
  };

  const allCorrections = analysis?.corrections || [];
  const filteredCorrections =
    severityFilter === "all"
      ? allCorrections
      : allCorrections.filter((c) => c.severity === severityFilter);
  const criticalCount = allCorrections.filter((c) => c.severity === "critical").length;
  const warningCount = allCorrections.filter((c) => c.severity === "warning").length;

  const sectionEntries = analysis?.sections ? Object.entries(analysis.sections) : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">AI Resume Analyzer</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Upload PDF or DOCX for section-by-section ATS scores, JD matching, missing keywords, bullet rewrites, and version history
          </p>
        </div>
        <Badge variant="outline">
          {blobConfigured
            ? `PDF/DOCX • Direct Blob (${Math.round(maxBlobBytes / (1024 * 1024))} MB)`
            : `PDF/DOCX • Inline (${Math.round(maxInlineBytes / (1024 * 1024))} MB)`}
        </Badge>
      </div>

      {/* Upload & JD Matching Form */}
      <Card>
        <CardContent className="space-y-4">
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Target Role</label>
                <Input
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="e.g. Software Engineer, Backend Developer"
                />
              </div>

              <div
                {...getRootProps()}
                className={cn(
                  "rounded-2xl border-2 border-dashed p-6 text-center transition-all cursor-pointer",
                  isDragActive
                    ? "border-primary bg-primary/10"
                    : "border-border bg-[var(--bg-input)] hover:border-primary/45 hover:bg-primary/5"
                )}
              >
                <input {...getInputProps()} id="resume-upload" />
                <div className="mx-auto mb-2.5 size-11 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 text-white flex items-center justify-center shadow-sm">
                  {loading ? <Loader2 className="size-5 animate-spin" /> : <Upload className="size-5" />}
                </div>
                {file ? (
                  <div>
                    <p className="text-sm font-semibold truncate">{file.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {(file.size / 1024).toFixed(1)} KB • Ready to analyze
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-sm font-semibold">
                      {isDragActive ? "Drop your resume here!" : "Drag & drop PDF or DOCX"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      or click to browse (max {Math.round((blobConfigured ? maxBlobBytes : maxInlineBytes) / (1024 * 1024))} MB)
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5 flex flex-col">
              <label className="text-xs font-semibold">
                Job Description <span className="text-muted-foreground font-normal">(optional — unlocks JD match score)</span>
              </label>
              <Textarea
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the job description here to compare keywords, skills, and requirements against your resume..."
                className="flex-1 min-h-[140px] resize-none text-xs leading-relaxed"
              />
            </div>
          </div>

          {loading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{stage}</span>
                <span>{progress}%</span>
              </div>
              <Progress value={progress} />
            </div>
          )}

          <Button id="analyze-btn" onClick={analyze} disabled={loading || !file} className="w-full h-11">
            {loading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Analyzing Resume...
              </>
            ) : (
              <>
                <Sparkles className="size-4" />
                Analyze Resume
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Main Split: Results + Version History */}
      <div className="grid xl:grid-cols-[1fr_300px] gap-5 items-start">
        <div className="min-w-0">
          {!analysis ? (
            <EmptyState
              icon={FileText}
              title="No resume analysis yet"
              description="Upload your PDF or DOCX above to inspect ATS scores by section, missing keywords, job description match, and AI bullet rewrites."
            />
          ) : (
            <div className="space-y-5">
              {/* Top Score Strip */}
              <div className="grid sm:grid-cols-3 gap-4">
                <Card className="py-5">
                  <CardContent className="text-center space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Overall Score</p>
                    <p className={cn("text-4xl font-black", scoreTone(analysis.overallScore || 0))}>
                      {analysis.overallScore ?? 0}%
                    </p>
                    <Progress value={analysis.overallScore || 0} className="mt-2" />
                  </CardContent>
                </Card>
                <Card className="py-5">
                  <CardContent className="text-center space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">ATS Readiness</p>
                    <p className={cn("text-4xl font-black", scoreTone(analysis.atsScore || 0))}>
                      {analysis.atsScore ?? 0}%
                    </p>
                    <Progress value={analysis.atsScore || 0} className="mt-2" />
                  </CardContent>
                </Card>
                <Card className="py-5">
                  <CardContent className="text-center space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">JD Match</p>
                    {analysis.jdMatchScore !== null && analysis.jdMatchScore !== undefined ? (
                      <>
                        <p className={cn("text-4xl font-black", scoreTone(analysis.jdMatchScore))}>
                          {analysis.jdMatchScore}%
                        </p>
                        <Progress value={analysis.jdMatchScore} className="mt-2" />
                      </>
                    ) : (
                      <p className="text-sm text-muted-foreground pt-3">
                        Paste a JD to score match
                      </p>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Issue summary banner */}
              {allCorrections.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="size-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                        Found {allCorrections.length} correction{allCorrections.length === 1 ? "" : "s"} to improve your resume
                        {criticalCount > 0 ? ` (${criticalCount} critical` : ""}
                        {criticalCount > 0 && warningCount > 0 ? `, ${warningCount} warning)` : criticalCount > 0 ? ")" : warningCount > 0 ? ` (${warningCount} warning)` : ""}
                      </p>
                      <p className="text-xs text-amber-800/85 dark:text-amber-300/85">
                        Review exact errors found and copy suggested fixes in the Corrections & Fixes tab.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={copyAllFixes}>
                      <Copy className="size-3.5" />
                      Copy All Fixes
                    </Button>
                    <Button size="sm" onClick={() => setActiveTab("corrections")}>
                      View Fixes
                    </Button>
                  </div>
                </div>
              )}

              <Card>
                <CardContent>
                  <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                    <TabsList className="w-full sm:w-auto flex-wrap h-auto">
                      <TabsTrigger value="corrections">
                        Corrections & Fixes ({allCorrections.length})
                      </TabsTrigger>
                      <TabsTrigger value="ats">ATS by Section</TabsTrigger>
                      <TabsTrigger value="keywords">Keywords & Gaps</TabsTrigger>
                      <TabsTrigger value="rewrites">
                        Bullet Rewrites ({analysis.bulletRewrites?.length || 0})
                      </TabsTrigger>
                      <TabsTrigger value="improvements">
                        Improvements ({analysis.improvements?.length || 0})
                      </TabsTrigger>
                    </TabsList>

                    {/* Corrections & Fixes */}
                    <TabsContent value="corrections" className="space-y-5 mt-4">
                      {/* Resume Health Checklist */}
                      {analysis.checklist && analysis.checklist.length > 0 && (
                        <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-3">
                          <div className="flex items-center gap-2">
                            <ClipboardCheck className="size-4 text-primary" />
                            <h3 className="text-sm font-semibold">Resume Health Checklist</h3>
                          </div>
                          <div className="grid sm:grid-cols-2 gap-2.5">
                            {analysis.checklist.map((chk, idx) => (
                              <div
                                key={idx}
                                className={cn(
                                  "flex items-start gap-2.5 rounded-xl border p-2.5 text-xs",
                                  chk.passed
                                    ? "border-emerald-500/25 bg-emerald-500/5"
                                    : "border-destructive/25 bg-destructive/5"
                                )}
                              >
                                {chk.passed ? (
                                  <CheckCircle2 className="size-4 text-emerald-500 shrink-0 mt-0.5" />
                                ) : (
                                  <XCircle className="size-4 text-destructive shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <p className="font-medium text-foreground">{chk.item}</p>
                                  {chk.note && (
                                    <p className="text-[11px] text-muted-foreground mt-0.5">{chk.note}</p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Severity Filters + Copy All */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(["all", "critical", "warning", "suggestion"] as const).map((sev) => (
                            <button
                              key={sev}
                              type="button"
                              onClick={() => setSeverityFilter(sev)}
                              className={cn(
                                "px-3 py-1 rounded-full text-xs font-medium capitalize border transition-all cursor-pointer",
                                severityFilter === sev
                                  ? "bg-primary text-primary-foreground border-primary"
                                  : "bg-card text-muted-foreground border-border hover:border-primary/40"
                              )}
                            >
                              {sev}
                            </button>
                          ))}
                        </div>
                        {allCorrections.length > 0 && (
                          <Button variant="outline" size="sm" onClick={copyAllFixes}>
                            <Copy className="size-3.5" />
                            Copy All Fixes
                          </Button>
                        )}
                      </div>

                      {allCorrections.length === 0 ? (
                        <EmptyState
                          icon={CheckCircle2}
                          title="No errors found — or re-analyze to run the new error checker"
                          description="Re-analyze your resume to scan for grammar/spelling errors, formatting issues, missing details, date inconsistencies, and concrete correction suggestions."
                        />
                      ) : filteredCorrections.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-6">
                          No {severityFilter} issues found.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {filteredCorrections.map((item, idx) => (
                            <div
                              key={idx}
                              className="rounded-2xl border border-border bg-card p-4 space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge
                                    variant={
                                      item.severity === "critical"
                                        ? "destructive"
                                        : item.severity === "warning"
                                        ? "warning"
                                        : "secondary"
                                    }
                                    className="capitalize text-[10px]"
                                  >
                                    {item.severity}
                                  </Badge>
                                  <Badge variant="outline" className="text-[10px]">
                                    {item.category}
                                  </Badge>
                                  {item.location && (
                                    <span className="text-[11px] text-muted-foreground">
                                      • {item.location}
                                    </span>
                                  )}
                                </div>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => copyFix(item.correction, idx)}
                                >
                                  {copiedFixIdx === idx ? (
                                    <>
                                      <Check className="size-3.5 text-emerald-500" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="size-3.5" />
                                      Copy Fix
                                    </>
                                  )}
                                </Button>
                              </div>

                              <p className="text-sm font-semibold text-foreground">{item.issue}</p>

                              {item.found ? (
                                <div className="grid md:grid-cols-[1fr_auto_1fr] gap-3 items-center">
                                  <div className="rounded-xl bg-destructive/5 border border-destructive/20 p-3 text-xs leading-relaxed">
                                    <p className="text-[10px] font-bold uppercase text-destructive mb-1">
                                      What&apos;s Wrong (Found)
                                    </p>
                                    {item.found}
                                  </div>
                                  <ArrowRight className="size-4 text-muted-foreground hidden md:block" />
                                  <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 p-3 text-xs leading-relaxed">
                                    <p className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400 mb-1">
                                      Suggested Correction
                                    </p>
                                    {item.correction}
                                  </div>
                                </div>
                              ) : (
                                <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 p-3 text-xs leading-relaxed">
                                  <p className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400 mb-1">
                                    How to Fix It
                                  </p>
                                  {item.correction}
                                </div>
                              )}

                              {item.explanation && (
                                <p className="text-xs text-muted-foreground">
                                  <strong className="text-foreground">Why:</strong> {item.explanation}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </TabsContent>

                    {/* ATS by Section */}
                    <TabsContent value="ats" className="space-y-5 mt-4">
                      <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm leading-relaxed">
                        {analysis.summary}
                      </div>

                      <div className="grid md:grid-cols-2 gap-3.5">
                        {sectionEntries.map(([name, val]) => (
                          <div
                            key={name}
                            className="rounded-xl border border-border bg-muted/25 p-4 space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-semibold capitalize">{name}</span>
                              <div className="flex items-center gap-1.5">
                                {typeof val.atsScore === "number" && (
                                  <Badge variant="outline" className="text-[10px]">
                                    ATS {val.atsScore}%
                                  </Badge>
                                )}
                                <span className={cn("text-sm font-bold", scoreTone(val.score))}>
                                  {val.score}%
                                </span>
                              </div>
                            </div>
                            <Progress value={val.score} />
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              {val.feedback}
                            </p>
                          </div>
                        ))}
                      </div>

                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="size-3.5" /> Strengths
                          </h3>
                          <ul className="space-y-1.5">
                            {(analysis.strengths || []).map((s, i) => (
                              <li key={i} className="text-xs leading-relaxed flex gap-2">
                                <span className="text-emerald-500">•</span>
                                <span>{s}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-destructive flex items-center gap-1.5">
                            <AlertCircle className="size-3.5" /> Weaknesses
                          </h3>
                          <ul className="space-y-1.5">
                            {(analysis.weaknesses || []).map((w, i) => (
                              <li key={i} className="text-xs leading-relaxed flex gap-2">
                                <span className="text-destructive">•</span>
                                <span>{w}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </TabsContent>

                    {/* Keywords & JD Match */}
                    <TabsContent value="keywords" className="space-y-4 mt-4">
                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-border bg-card p-4 space-y-2.5">
                          <h3 className="text-sm font-semibold flex items-center gap-2">
                            <CheckCircle2 className="size-4 text-emerald-500" />
                            Matched Keywords & Technical Skills
                          </h3>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              ...(analysis.matchedKeywords || []),
                              ...(analysis.skills?.technical || []),
                            ]
                              .filter((v, i, a) => v && a.indexOf(v) === i)
                              .map((kw) => (
                                <Badge key={kw} variant="success">
                                  {kw}
                                </Badge>
                              ))}
                          </div>
                        </div>

                        <div className="rounded-xl border border-border bg-card p-4 space-y-2.5">
                          <h3 className="text-sm font-semibold flex items-center gap-2">
                            <Target className="size-4 text-destructive" />
                            Missing Keywords
                          </h3>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              ...(analysis.missingKeywords || []),
                              ...(analysis.skills?.missing || []),
                            ]
                              .filter((v, i, a) => v && a.indexOf(v) === i)
                              .map((kw) => (
                                <Badge key={kw} variant="destructive">
                                  {kw}
                                </Badge>
                              ))}
                          </div>
                        </div>
                      </div>

                      {analysis.keywords?.length > 0 && (
                        <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Recommended ATS Keywords
                          </h3>
                          <div className="flex flex-wrap gap-1.5">
                            {analysis.keywords.map((kw) => (
                              <Badge key={kw} variant="secondary">
                                {kw}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </TabsContent>

                    {/* Bullet Rewrites */}
                    <TabsContent value="rewrites" className="space-y-3 mt-4">
                      {!analysis.bulletRewrites?.length ? (
                        <EmptyState
                          icon={Wand2}
                          title="No bullet rewrites available"
                          description="Re-analyze your resume to get quantified, ATS-friendly before/after bullet suggestions."
                        />
                      ) : (
                        analysis.bulletRewrites.map((rw, idx) => (
                          <div
                            key={idx}
                            className="rounded-2xl border border-border bg-card p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <Badge variant="secondary">{rw.section || "Experience"}</Badge>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => copyRewrite(rw.rewrite, idx)}
                              >
                                {copiedIdx === idx ? (
                                  <>
                                    <Check className="size-3.5 text-emerald-500" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="size-3.5" />
                                    Copy rewrite
                                  </>
                                )}
                              </Button>
                            </div>
                            <div className="grid md:grid-cols-[1fr_auto_1fr] gap-3 items-center">
                              <div className="rounded-xl bg-destructive/5 border border-destructive/20 p-3 text-xs leading-relaxed">
                                <p className="text-[10px] font-bold uppercase text-destructive mb-1">
                                  Before
                                </p>
                                {rw.original}
                              </div>
                              <ArrowRight className="size-4 text-muted-foreground hidden md:block" />
                              <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 p-3 text-xs leading-relaxed">
                                <p className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400 mb-1">
                                  Suggested Rewrite
                                </p>
                                {rw.rewrite}
                              </div>
                            </div>
                            {rw.reason && (
                              <p className="text-xs text-muted-foreground">
                                <strong className="text-foreground">Why:</strong> {rw.reason}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </TabsContent>

                    {/* Improvements Accordion */}
                    <TabsContent value="improvements" className="mt-4">
                      <Accordion type="multiple" className="rounded-xl border border-border px-4">
                        {(analysis.improvements || []).map((imp, i) => (
                          <AccordionItem key={i} value={`imp-${i}`}>
                            <AccordionTrigger className="hover:no-underline">
                              <div className="flex items-center gap-2.5 text-left">
                                <Badge
                                  variant={
                                    imp.priority === "high"
                                      ? "destructive"
                                      : imp.priority === "medium"
                                      ? "warning"
                                      : "success"
                                  }
                                  className="capitalize text-[10px]"
                                >
                                  {imp.priority}
                                </Badge>
                                <span className="text-sm font-medium">{imp.category}</span>
                              </div>
                            </AccordionTrigger>
                            <AccordionContent className="text-xs text-muted-foreground leading-relaxed">
                              {imp.suggestion}
                            </AccordionContent>
                          </AccordionItem>
                        ))}
                      </Accordion>
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            </div>
          )}
        </div>

        {/* Version History Sidebar */}
        <Card className="py-4">
          <CardHeader className="px-4 pb-3 border-b border-border">
            <CardTitle className="text-sm flex items-center gap-2">
              <History className="size-4 text-primary" />
              Version History ({versions.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Track score changes across iterations
            </CardDescription>
          </CardHeader>
          <ScrollArea className="max-h-[520px]">
            <div className="p-2.5 space-y-2">
              {versionsLoading ? (
                <LoadingState rows={3} className="border-0 bg-transparent p-2" />
              ) : versionsError ? (
                <ErrorState title="History error" message={versionsError} onRetry={fetchVersions} />
              ) : versions.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6 px-2">
                  Each analyzed resume is saved here automatically so you can compare versions.
                </p>
              ) : (
                versions.map((v, idx) => {
                  const prev = versions[idx + 1];
                  const delta = prev ? v.overallScore - prev.overallScore : 0;
                  const active = activeVersionId === v._id;
                  return (
                    <div
                      key={v._id}
                      onClick={() => openVersion(v._id)}
                      className={cn(
                        "group rounded-xl border p-3 cursor-pointer transition-all space-y-1.5",
                        active ? "bg-primary/10 border-primary/30" : "border-border hover:bg-muted/60"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              v{v.versionNumber}
                            </Badge>
                            <Badge variant="outline" className="text-[9px] px-1.5 py-0 uppercase">
                              {v.fileType}
                            </Badge>
                            {v.hasJobDescription && (
                              <Badge variant="outline" className="text-[9px] px-1.5 py-0">
                                JD
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs font-semibold truncate mt-1">{v.fileName}</p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => deleteVersion(v._id, e)}
                          className="opacity-0 group-hover:opacity-100 rounded p-1 text-muted-foreground hover:bg-destructive/15 hover:text-destructive cursor-pointer"
                          aria-label="Delete version"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold">
                          Score: <span className={scoreTone(v.overallScore)}>{v.overallScore}%</span>
                          {prev && delta !== 0 && (
                            <span
                              className={cn(
                                "ml-1.5 text-[10px]",
                                delta > 0 ? "text-emerald-600" : "text-destructive"
                              )}
                            >
                              {delta > 0 ? `+${delta}` : delta}
                            </span>
                          )}
                        </span>
                        <span className="text-muted-foreground">
                          {new Date(v.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </Card>
      </div>
    </div>
  );
}
