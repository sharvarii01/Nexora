"use client";

import * as React from "react";
import { useDropzone } from "react-dropzone";
import { upload as blobUpload } from "@vercel/blob/client";
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSearch,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/page-states";
import { MarkdownMessage } from "@/components/assistant/markdown-message";
import { exportSummaryMarkdown, exportSummaryPdf } from "@/lib/pdf-export";
import { cn } from "@/lib/utils";

interface PdfSummaryItem {
  _id: string;
  title: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  ocrUsed: boolean;
  chunkCount: number;
  shortPreview: string;
  flashcardCount: number;
  quizCount: number;
  createdAt: string;
}

interface Flashcard {
  front: string;
  back: string;
  page?: number | null;
}

interface McqQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  page?: number | null;
}

interface QaEntry {
  _id?: string;
  question: string;
  answer: string;
  pages: number[];
  createdAt?: string;
}

interface PdfDocDetail {
  _id: string;
  title: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  ocrUsed: boolean;
  chunkCount: number;
  summary: {
    short: string;
    detailed: string;
    bullets: string[];
    keyTerms: { term: string; definition: string; page?: number | null }[];
  };
  flashcards: Flashcard[];
  quiz: McqQuestion[];
  qaHistory: QaEntry[];
  createdAt: string;
}

function formatSize(bytes: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function PdfSummarizerPage() {
  const { user, updateUser } = useAuth();

  // Library state
  const [docs, setDocs] = React.useState<PdfSummaryItem[]>([]);
  const [listLoading, setListLoading] = React.useState(true);
  const [listError, setListError] = React.useState("");

  // Active document state
  const [activeDoc, setActiveDoc] = React.useState<PdfDocDetail | null>(null);
  const [docLoading, setDocLoading] = React.useState(false);
  const [docError, setDocError] = React.useState("");

  // Upload state
  const [blobConfigured, setBlobConfigured] = React.useState(false);
  const [maxInlineBytes, setMaxInlineBytes] = React.useState(4 * 1024 * 1024);
  const [maxBlobBytes, setMaxBlobBytes] = React.useState(25 * 1024 * 1024);
  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [uploadStage, setUploadStage] = React.useState("");

  // Ask PDF state
  const [question, setQuestion] = React.useState("");
  const [asking, setAsking] = React.useState(false);

  // Flashcards state
  const [genFlashcards, setGenFlashcards] = React.useState(false);
  const [cardIdx, setCardIdx] = React.useState(0);
  const [cardFlipped, setCardFlipped] = React.useState(false);

  // Quiz state
  const [genQuiz, setGenQuiz] = React.useState(false);
  const [selectedAnswers, setSelectedAnswers] = React.useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = React.useState(false);

  const fetchDocs = React.useCallback(async () => {
    setListLoading(true);
    setListError("");
    try {
      const { data } = await api.get("/pdf");
      setDocs(data.documents || []);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Could not load saved PDFs.";
      setListError(msg);
    } finally {
      setListLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchDocs();
    api
      .get("/pdf/storage-status")
      .then((r) => {
        setBlobConfigured(Boolean(r.data?.blobConfigured));
        if (r.data?.maxInlineBytes) setMaxInlineBytes(r.data.maxInlineBytes);
        if (r.data?.maxBlobBytes) setMaxBlobBytes(r.data.maxBlobBytes);
      })
      .catch(() => {});
  }, [fetchDocs]);

  const openDoc = async (id: string) => {
    setDocLoading(true);
    setDocError("");
    setCardIdx(0);
    setCardFlipped(false);
    setSelectedAnswers({});
    setQuizSubmitted(false);
    try {
      const { data } = await api.get(`/pdf/${id}`);
      setActiveDoc(data.document);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Could not open this document.";
      setDocError(msg);
    } finally {
      setDocLoading(false);
    }
  };

  const deleteDoc = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.delete(`/pdf/${id}`);
      setDocs((prev) => prev.filter((d) => d._id !== id));
      if (activeDoc?._id === id) setActiveDoc(null);
      toast.success("PDF deleted");
    } catch {
      toast.error("Failed to delete PDF");
    }
  };

  const handleUploadPdf = React.useCallback(
    async (file: File) => {
      if (file.type !== "application/pdf") {
        toast.error("Only PDF files are supported.");
        return;
      }
      const limit = blobConfigured ? maxBlobBytes : maxInlineBytes;
      if (file.size > limit) {
        toast.error(
          blobConfigured
            ? `PDF exceeds the ${formatSize(limit)} limit.`
            : `Local inline upload is limited to ${formatSize(limit)}. Add BLOB_READ_WRITE_TOKEN to upload larger PDFs (up to 25 MB).`
        );
        return;
      }

      setUploading(true);
      setUploadProgress(10);
      setUploadStage("Preparing PDF upload...");

      try {
        let data;
        if (blobConfigured) {
          setUploadStage("Uploading directly to secure storage...");
          const token = typeof window !== "undefined" ? localStorage.getItem("nexora_token") : null;
          const base =
            process.env.NEXT_PUBLIC_API_URL ||
            (window.location.hostname !== "localhost" ? "/api" : "http://localhost:5000/api");

          const uploaded = await blobUpload(`pdf-${Date.now()}-${file.name}`, file, {
            access: "private",
            handleUploadUrl: `${base}/pdf/upload-token`,
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
            onUploadProgress: (p) => {
              setUploadProgress(Math.min(55, Math.max(12, Math.round(p.percentage * 0.55))));
            },
          });

          setUploadProgress(65);
          setUploadStage("Extracting pages, running OCR if scanned & summarizing...");

          const resp = await api.post("/pdf/process", {
            blobUrl: uploaded.url,
            fileName: file.name,
            fileSize: file.size,
            title: file.name.replace(/\.pdf$/i, ""),
          });
          data = resp.data;
        } else {
          const formData = new FormData();
          formData.append("pdf", file);
          formData.append("title", file.name.replace(/\.pdf$/i, ""));

          setUploadStage("Uploading & summarizing with Gemini AI...");
          const resp = await api.post("/pdf/process", formData, {
            headers: { "Content-Type": undefined },
            onUploadProgress: (evt) => {
              if (evt.total) {
                const pct = Math.round((evt.loaded / evt.total) * 55);
                setUploadProgress(Math.max(15, Math.min(55, pct)));
              }
            },
          });
          data = resp.data;
        }

        setUploadProgress(100);
        setUploadStage("Complete!");
        setActiveDoc(data.document);
        setCardIdx(0);
        setCardFlipped(false);
        setSelectedAnswers({});
        setQuizSubmitted(false);
        await fetchDocs();

        if (data.pointsAwarded && user) {
          updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
        }
        toast.success(
          data.document?.ocrUsed
            ? "Scanned PDF processed with OCR & summarized! +15 pts"
            : "PDF summarized successfully! +15 pts"
        );
      } catch (err) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          "Failed to summarize this PDF. Please check the file and try again.";
        toast.error(msg);
      } finally {
        setTimeout(() => {
          setUploading(false);
          setUploadProgress(0);
          setUploadStage("");
        }, 450);
      }
    },
    [blobConfigured, maxBlobBytes, maxInlineBytes, fetchDocs, user, updateUser]
  );

  const onDrop = React.useCallback(
    (files: File[]) => {
      if (files[0]) handleUploadPdf(files[0]);
    },
    [handleUploadPdf]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "application/pdf": [".pdf"] },
    maxFiles: 1,
    disabled: uploading,
  });

  const handleAsk = async () => {
    if (!activeDoc || !question.trim() || asking) return;
    setAsking(true);
    try {
      const { data } = await api.post(`/pdf/${activeDoc._id}/ask`, { question: question.trim() });
      setActiveDoc((prev) =>
        prev ? { ...prev, qaHistory: [...(prev.qaHistory || []), data.entry] } : prev
      );
      setQuestion("");
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Could not answer that question.";
      toast.error(msg);
    } finally {
      setAsking(false);
    }
  };

  const handleGenerate = async (type: "flashcards" | "quiz") => {
    if (!activeDoc) return;
    if (type === "flashcards") setGenFlashcards(true);
    else setGenQuiz(true);

    try {
      const { data } = await api.post(`/pdf/${activeDoc._id}/generate`, { type });
      if (type === "flashcards") {
        setActiveDoc((prev) => (prev ? { ...prev, flashcards: data.flashcards || [] } : prev));
        setCardIdx(0);
        setCardFlipped(false);
        toast.success(`Generated ${data.flashcards?.length || 0} flashcards!`);
      } else {
        setActiveDoc((prev) => (prev ? { ...prev, quiz: data.quiz || [] } : prev));
        setSelectedAnswers({});
        setQuizSubmitted(false);
        toast.success(`Generated ${data.quiz?.length || 0} MCQ questions!`);
      }
      if (data.pointsAwarded && user) {
        updateUser({ points: (user.points || 0) + Number(data.pointsAwarded) });
      }
      fetchDocs();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        `Failed to generate ${type}.`;
      toast.error(msg);
    } finally {
      if (type === "flashcards") setGenFlashcards(false);
      else setGenQuiz(false);
    }
  };

  const quizScore = React.useMemo(() => {
    if (!activeDoc?.quiz?.length) return 0;
    return activeDoc.quiz.reduce(
      (acc, q, idx) => acc + (selectedAnswers[idx] === q.correctIndex ? 1 : 0),
      0
    );
  }, [activeDoc, selectedAnswers]);

  const currentCard = activeDoc?.flashcards?.[cardIdx];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">PDF Summarizer</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Upload lecture notes, textbooks, or scanned PDFs for summaries, page-cited Q&A, flashcards, and quizzes
          </p>
        </div>
        <Badge variant="outline" className="text-xs">
          {blobConfigured
            ? `Direct Blob Upload (up to ${formatSize(maxBlobBytes)})`
            : `Inline Upload (up to ${formatSize(maxInlineBytes)})`}
        </Badge>
      </div>

      {/* Upload Dropzone */}
      <Card>
        <CardContent>
          <div
            {...getRootProps()}
            className={cn(
              "rounded-2xl border-2 border-dashed p-7 text-center transition-all cursor-pointer",
              isDragActive
                ? "border-primary bg-primary/10"
                : "border-border bg-[var(--bg-input)] hover:border-primary/45 hover:bg-primary/5",
              uploading && "pointer-events-none opacity-85"
            )}
          >
            <input {...getInputProps()} id="pdf-summarizer-upload" />
            <div className="mx-auto mb-3 size-12 rounded-2xl bg-gradient-to-br from-violet-500 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-purple-500/20">
              {uploading ? <Loader2 className="size-6 animate-spin" /> : <Upload className="size-6" />}
            </div>

            {uploading ? (
              <div className="max-w-md mx-auto space-y-2.5">
                <p className="text-sm font-semibold">{uploadStage || "Processing PDF..."}</p>
                <Progress value={uploadProgress} className="h-2.5" />
                <p className="text-xs text-muted-foreground">
                  Long PDFs are chunked automatically; scanned pages use AI OCR.
                </p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-semibold">
                  {isDragActive ? "Drop your PDF here!" : "Drag & drop a PDF file, or click to browse"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Supports long documents (chunking) and scanned pages (auto OCR) • Max{" "}
                  {formatSize(blobConfigured ? maxBlobBytes : maxInlineBytes)}
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Main Split Workspace */}
      <div className="grid lg:grid-cols-[290px_1fr] gap-5 items-start">
        {/* Library List */}
        <Card className="py-4">
          <CardHeader className="px-4 pb-3 border-b border-border">
            <CardTitle className="text-sm flex items-center gap-2">
              <FileText className="size-4 text-primary" />
              Your PDFs ({docs.length})
            </CardTitle>
          </CardHeader>
          <ScrollArea className="max-h-[540px]">
            <div className="p-2.5 space-y-1.5">
              {listLoading ? (
                <LoadingState rows={3} className="border-0 bg-transparent p-2" />
              ) : listError ? (
                <ErrorState
                  title="Library error"
                  message={listError}
                  onRetry={fetchDocs}
                  className="py-6"
                />
              ) : docs.length === 0 ? (
                <div className="py-8 px-3 text-center">
                  <FileSearch className="size-6 mx-auto text-muted-foreground/60 mb-2" />
                  <p className="text-xs font-medium text-muted-foreground">No PDFs uploaded yet</p>
                </div>
              ) : (
                docs.map((d) => {
                  const isActive = activeDoc?._id === d._id;
                  return (
                    <div
                      key={d._id}
                      onClick={() => openDoc(d._id)}
                      className={cn(
                        "group rounded-xl border p-3 cursor-pointer transition-all space-y-1.5",
                        isActive
                          ? "bg-primary/10 border-primary/30"
                          : "border-transparent hover:bg-muted/70"
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <p className="text-xs font-semibold line-clamp-2 flex-1">{d.title}</p>
                        <button
                          type="button"
                          onClick={(e) => deleteDoc(d._id, e)}
                          className="opacity-0 group-hover:opacity-100 rounded-md p-1 text-muted-foreground hover:bg-destructive/15 hover:text-destructive transition-all cursor-pointer"
                          aria-label="Delete PDF"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                        <span>{d.pageCount}p</span>
                        <span>•</span>
                        <span>{formatSize(d.fileSize)}</span>
                        {d.ocrUsed && (
                          <Badge variant="secondary" className="text-[9px] px-1.5 py-0">
                            OCR
                          </Badge>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </Card>

        {/* Active Document Workspace */}
        <div className="min-w-0">
          {docLoading ? (
            <LoadingState label="Loading document..." rows={6} />
          ) : docError ? (
            <ErrorState
              title="Could not open PDF"
              message={docError}
              onRetry={() => activeDoc && openDoc(activeDoc._id)}
            />
          ) : !activeDoc ? (
            <EmptyState
              icon={FileSearch}
              title="Select a PDF or upload a new one"
              description="Get short, detailed, and bullet summaries with key terms, ask questions with page citations, generate flashcards and MCQ quizzes, and export as PDF or Markdown."
            />
          ) : (
            <Card>
              <CardHeader className="border-b border-border pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="text-lg leading-snug">{activeDoc.title}</CardTitle>
                    <CardDescription className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span>{activeDoc.fileName}</span>
                      <span>•</span>
                      <span>{activeDoc.pageCount} pages</span>
                      <span>•</span>
                      <span>{activeDoc.chunkCount} chunks</span>
                      {activeDoc.ocrUsed && <Badge variant="secondary">OCR Applied</Badge>}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        exportSummaryMarkdown(activeDoc);
                        toast.success("Downloaded Markdown summary");
                      }}
                    >
                      <Download className="size-3.5" />
                      Markdown
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        exportSummaryPdf(activeDoc);
                        toast.success("Downloaded PDF summary");
                      }}
                    >
                      <Download className="size-3.5" />
                      Export PDF
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent>
                <Tabs defaultValue="summary" className="w-full">
                  <TabsList className="w-full sm:w-auto flex-wrap h-auto">
                    <TabsTrigger value="summary">
                      <BookOpen className="size-3.5" />
                      Summary
                    </TabsTrigger>
                    <TabsTrigger value="ask">
                      <MessageSquare className="size-3.5" />
                      Ask PDF ({activeDoc.qaHistory?.length || 0})
                    </TabsTrigger>
                    <TabsTrigger value="flashcards">
                      <Layers className="size-3.5" />
                      Flashcards ({activeDoc.flashcards?.length || 0})
                    </TabsTrigger>
                    <TabsTrigger value="quiz">
                      <HelpCircle className="size-3.5" />
                      MCQ Quiz ({activeDoc.quiz?.length || 0})
                    </TabsTrigger>
                  </TabsList>

                  {/* Summary Tab */}
                  <TabsContent value="summary" className="space-y-5 mt-4">
                    <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-primary mb-2">
                        Short Summary
                      </h3>
                      <p className="text-sm leading-relaxed">{activeDoc.summary.short}</p>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold">Detailed Summary</h3>
                      <div className="rounded-xl border border-border bg-muted/30 p-4">
                        <MarkdownMessage content={activeDoc.summary.detailed} />
                      </div>
                    </div>

                    {activeDoc.summary.bullets?.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-sm font-semibold">Bullet-Point Takeaways</h3>
                        <ul className="space-y-2">
                          {activeDoc.summary.bullets.map((b, i) => (
                            <li
                              key={i}
                              className="flex items-start gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm"
                            >
                              <span className="mt-1 size-2 rounded-full bg-primary shrink-0" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activeDoc.summary.keyTerms?.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-sm font-semibold">Key Terms</h3>
                        <div className="grid sm:grid-cols-2 gap-3">
                          {activeDoc.summary.keyTerms.map((kt, i) => (
                            <div
                              key={i}
                              className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-primary">{kt.term}</span>
                                {kt.page && (
                                  <Badge variant="outline" className="text-[10px]">
                                    p. {kt.page}
                                  </Badge>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground leading-relaxed">
                                {kt.definition}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </TabsContent>

                  {/* Ask PDF Tab */}
                  <TabsContent value="ask" className="space-y-4 mt-4">
                    <div className="flex gap-2">
                      <Input
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleAsk()}
                        placeholder="Ask anything about this PDF (answers cite page numbers)..."
                        disabled={asking}
                      />
                      <Button onClick={handleAsk} disabled={asking || !question.trim()}>
                        {asking ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                        Ask
                      </Button>
                    </div>

                    {!activeDoc.qaHistory?.length ? (
                      <EmptyState
                        icon={MessageSquare}
                        title="No questions asked yet"
                        description="Ask about a theorem, definition, comparison, or example inside this PDF and get an answer with exact page references."
                      />
                    ) : (
                      <div className="space-y-4">
                        {[...activeDoc.qaHistory].reverse().map((qa, idx) => (
                          <div key={qa._id || idx} className="rounded-2xl border border-border bg-muted/25 p-4 space-y-2.5">
                            <p className="text-sm font-semibold text-foreground">{qa.question}</p>
                            <MarkdownMessage content={qa.answer} />
                            {qa.pages?.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                  Referenced pages:
                                </span>
                                {qa.pages.map((p) => (
                                  <Badge key={p} variant="secondary" className="text-[10px]">
                                    Page {p}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </TabsContent>

                  {/* Flashcards Tab */}
                  <TabsContent value="flashcards" className="space-y-4 mt-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        Click the card to flip between question and answer.
                      </p>
                      <Button
                        size="sm"
                        variant={activeDoc.flashcards?.length ? "outline" : "default"}
                        onClick={() => handleGenerate("flashcards")}
                        disabled={genFlashcards}
                      >
                        {genFlashcards ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="size-3.5" />
                        )}
                        {activeDoc.flashcards?.length ? "Regenerate Flashcards" : "Generate Flashcards"}
                      </Button>
                    </div>

                    {!currentCard ? (
                      <EmptyState
                        icon={Layers}
                        title="No flashcards generated yet"
                        description="Generate 8 high-yield study flashcards from this PDF for quick revision."
                      />
                    ) : (
                      <div className="space-y-4">
                        <div
                          onClick={() => setCardFlipped((f) => !f)}
                          className={cn(
                            "min-h-[220px] rounded-2xl border p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all select-none",
                            cardFlipped
                              ? "border-primary/40 bg-primary/8"
                              : "border-border bg-muted/35 hover:border-primary/35"
                          )}
                        >
                          <div className="flex items-center gap-2 mb-4">
                            <Badge variant={cardFlipped ? "default" : "secondary"}>
                              {cardFlipped ? "Answer" : "Question"}
                            </Badge>
                            {currentCard.page && (
                              <Badge variant="outline">p. {currentCard.page}</Badge>
                            )}
                          </div>
                          <p className="text-base font-medium leading-relaxed max-w-xl">
                            {cardFlipped ? currentCard.back : currentCard.front}
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-6">
                            Tap to flip
                          </p>
                        </div>

                        <div className="flex items-center justify-between">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={cardIdx === 0}
                            onClick={() => {
                              setCardIdx((i) => Math.max(0, i - 1));
                              setCardFlipped(false);
                            }}
                          >
                            <ChevronLeft className="size-4" />
                            Previous
                          </Button>
                          <span className="text-xs font-medium text-muted-foreground">
                            Card {cardIdx + 1} of {activeDoc.flashcards.length}
                          </span>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={cardIdx >= activeDoc.flashcards.length - 1}
                            onClick={() => {
                              setCardIdx((i) => Math.min(activeDoc.flashcards.length - 1, i + 1));
                              setCardFlipped(false);
                            }}
                          >
                            Next
                            <ChevronRight className="size-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </TabsContent>

                  {/* MCQ Quiz Tab */}
                  <TabsContent value="quiz" className="space-y-4 mt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        Test your understanding with MCQs pulled directly from this PDF.
                      </p>
                      <Button
                        size="sm"
                        variant={activeDoc.quiz?.length ? "outline" : "default"}
                        onClick={() => handleGenerate("quiz")}
                        disabled={genQuiz}
                      >
                        {genQuiz ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="size-3.5" />
                        )}
                        {activeDoc.quiz?.length ? "Regenerate Quiz" : "Generate MCQ Quiz"}
                      </Button>
                    </div>

                    {!activeDoc.quiz?.length ? (
                      <EmptyState
                        icon={HelpCircle}
                        title="No quiz generated yet"
                        description="Generate 6 exam-style multiple-choice questions with page-referenced explanations."
                      />
                    ) : (
                      <div className="space-y-4">
                        {quizSubmitted && (
                          <div className="flex items-center justify-between rounded-xl border border-primary/25 bg-primary/8 p-4">
                            <div>
                              <p className="text-sm font-bold">
                                Score: {quizScore} / {activeDoc.quiz.length} (
                                {Math.round((quizScore / activeDoc.quiz.length) * 100)}%)
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Review explanations below to lock in key concepts.
                              </p>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedAnswers({});
                                setQuizSubmitted(false);
                              }}
                            >
                              <RotateCcw className="size-3.5" />
                              Retake
                            </Button>
                          </div>
                        )}

                        {activeDoc.quiz.map((q, qIdx) => {
                          const picked = selectedAnswers[qIdx];
                          return (
                            <div key={qIdx} className="rounded-2xl border border-border bg-card p-4 space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-semibold">
                                  {qIdx + 1}. {q.question}
                                </p>
                                {q.page && (
                                  <Badge variant="outline" className="text-[10px] shrink-0">
                                    p. {q.page}
                                  </Badge>
                                )}
                              </div>
                              <div className="grid sm:grid-cols-2 gap-2">
                                {q.options.map((opt, oIdx) => {
                                  const isSelected = picked === oIdx;
                                  const isCorrect = oIdx === q.correctIndex;
                                  return (
                                    <button
                                      key={oIdx}
                                      type="button"
                                      disabled={quizSubmitted}
                                      onClick={() =>
                                        setSelectedAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                                      }
                                      className={cn(
                                        "flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-all cursor-pointer",
                                        !quizSubmitted && isSelected && "border-primary bg-primary/10 font-medium",
                                        !quizSubmitted && !isSelected && "border-border hover:border-primary/40",
                                        quizSubmitted && isCorrect && "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium",
                                        quizSubmitted && isSelected && !isCorrect && "border-destructive bg-destructive/10 text-destructive"
                                      )}
                                    >
                                      <span className="font-mono font-bold">
                                        {String.fromCharCode(65 + oIdx)}.
                                      </span>
                                      <span className="flex-1">{opt}</span>
                                      {quizSubmitted && isCorrect && <CheckCircle2 className="size-4 shrink-0" />}
                                      {quizSubmitted && isSelected && !isCorrect && <XCircle className="size-4 shrink-0" />}
                                    </button>
                                  );
                                })}
                              </div>
                              {quizSubmitted && q.explanation && (
                                <p className="text-xs text-muted-foreground rounded-lg bg-muted/50 px-3 py-2">
                                  <strong className="text-foreground">Explanation:</strong> {q.explanation}
                                </p>
                              )}
                            </div>
                          );
                        })}

                        {!quizSubmitted && (
                          <Button
                            className="w-full"
                            onClick={() => setQuizSubmitted(true)}
                            disabled={Object.keys(selectedAnswers).length === 0}
                          >
                            Submit Quiz ({Object.keys(selectedAnswers).length}/{activeDoc.quiz.length} answered)
                          </Button>
                        )}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
