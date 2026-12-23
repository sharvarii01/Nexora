"use client";

import * as React from "react";
import {
  Bot,
  Camera,
  Check,
  Copy,
  History,
  Lightbulb,
  ListOrdered,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  User,
  BookOpen,
  HelpCircle,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/page-states";
import { MarkdownMessage } from "@/components/assistant/markdown-message";
import {
  PhotoUploadDialog,
  type PhotoSolvePayload,
} from "@/components/assistant/photo-upload-dialog";
import { cn } from "@/lib/utils";

type StudyMode = "simple" | "step_by_step" | "hint" | "quiz";

interface ChatMessage {
  _id?: string;
  role: "user" | "model";
  content: string;
  mode?: StudyMode;
  imageUrl?: string;
  previewDataUrl?: string;
  extractedText?: string;
  createdAt?: string;
}

interface ChatSummary {
  _id: string;
  title: string;
  subject: string;
  mode: StudyMode;
  messageCount: number;
  lastPreview: string;
  lastMessageAt: string;
}

const MODES: { id: StudyMode; label: string; short: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "simple", label: "Explain simply", short: "Simple", icon: BookOpen },
  { id: "step_by_step", label: "Step-by-step solution", short: "Step-by-step", icon: ListOrdered },
  { id: "hint", label: "Hint only", short: "Hint", icon: Lightbulb },
  { id: "quiz", label: "Quiz me", short: "Quiz", icon: HelpCircle },
];

const SUBJECTS = ["General", "DSA", "DBMS", "OS", "CN", "OOP", "Maths", "Aptitude"] as const;

const STARTER_PROMPTS = [
  { subject: "DSA", mode: "step_by_step" as StudyMode, text: "Explain Dijkstra's algorithm with a dry run, proof sketch, and Python code." },
  { subject: "DBMS", mode: "simple" as StudyMode, text: "Explain 1NF, 2NF, 3NF, and BCNF with one simple table example." },
  { subject: "OS", mode: "step_by_step" as StudyMode, text: "Compare Deadlock Prevention, Avoidance (Banker's Algorithm), and Detection." },
  { subject: "CN", mode: "quiz" as StudyMode, text: "Quiz me on TCP 3-way handshake, congestion control, and subnetting." },
  { subject: "Maths", mode: "hint" as StudyMode, text: "Give me a hint to evaluate $\\int_0^1 x^2 e^x \\, dx$ using integration by parts." },
  { subject: "Aptitude", mode: "step_by_step" as StudyMode, text: "A train 150m long passes a pole in 15s and a platform in 25s. Find platform length." },
];

const getApiBase = () => {
  if (typeof window !== "undefined") {
    if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
    if (window.location.hostname !== "localhost") return "/api";
  }
  return process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
};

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

export default function AssistantPage() {
  const { user, updateUser } = useAuth();

  // History state
  const [chats, setChats] = React.useState<ChatSummary[]>([]);
  const [historyLoading, setHistoryLoading] = React.useState(true);
  const [historyError, setHistoryError] = React.useState("");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [mobileHistoryOpen, setMobileHistoryOpen] = React.useState(false);

  // Active chat state
  const [activeChatId, setActiveChatId] = React.useState<string | null>(null);
  const [chatTitle, setChatTitle] = React.useState("New Study Chat");
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [threadLoading, setThreadLoading] = React.useState(false);
  const [threadError, setThreadError] = React.useState("");

  // Composer state
  const [input, setInput] = React.useState("");
  const [mode, setMode] = React.useState<StudyMode>("step_by_step");
  const [subject, setSubject] = React.useState<string>("General");
  const [streaming, setStreaming] = React.useState(false);
  const [streamError, setStreamError] = React.useState("");
  const [copiedIdx, setCopiedIdx] = React.useState<number | null>(null);

  // Storage & photo modal state
  const [blobConfigured, setBlobConfigured] = React.useState(false);
  const [photoOpen, setPhotoOpen] = React.useState(false);

  const abortRef = React.useRef<AbortController | null>(null);
  const bottomRef = React.useRef<HTMLDivElement | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);

  const fetchChats = React.useCallback(async (q = "") => {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const { data } = await api.get("/assistant/chats", { params: q ? { q } : undefined });
      setChats(data.chats || []);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Could not load chat history.";
      setHistoryError(msg);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  React.useEffect(() => {
    api
      .get("/assistant/storage-status")
      .then((r) => setBlobConfigured(Boolean(r.data?.blobConfigured)))
      .catch(() => {});
  }, []);

  // Debounced history search
  React.useEffect(() => {
    const t = setTimeout(() => {
      fetchChats(searchQuery.trim());
    }, 220);
    return () => clearTimeout(t);
  }, [searchQuery, fetchChats]);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: streaming ? "auto" : "smooth" });
  }, [messages, streaming]);

  const startNewChat = () => {
    if (abortRef.current) abortRef.current.abort();
    setStreaming(false);
    setActiveChatId(null);
    setChatTitle("New Study Chat");
    setMessages([]);
    setThreadError("");
    setStreamError("");
    setMobileHistoryOpen(false);
    inputRef.current?.focus();
  };

  const openChat = async (id: string) => {
    if (abortRef.current) abortRef.current.abort();
    setStreaming(false);
    setThreadLoading(true);
    setThreadError("");
    setStreamError("");
    setMobileHistoryOpen(false);
    try {
      const { data } = await api.get(`/assistant/chats/${id}`);
      const c = data.chat;
      setActiveChatId(c._id);
      setChatTitle(c.title || "Study Chat");
      setSubject(c.subject || "General");
      setMode(c.mode || "step_by_step");
      setMessages(c.messages || []);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Could not load this conversation.";
      setThreadError(msg);
    } finally {
      setThreadLoading(false);
    }
  };

  const deleteChat = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.delete(`/assistant/chats/${id}`);
      setChats((prev) => prev.filter((c) => c._id !== id));
      if (activeChatId === id) {
        startNewChat();
      }
      toast.success("Chat deleted");
    } catch {
      toast.error("Failed to delete chat");
    }
  };

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const streamMessage = async ({
    text,
    nextMode = mode,
    nextSubject = subject,
    imageUrl = "",
    previewDataUrl = "",
    extractedText = "",
    regenerate = false,
  }: {
    text: string;
    nextMode?: StudyMode;
    nextSubject?: string;
    imageUrl?: string;
    previewDataUrl?: string;
    extractedText?: string;
    regenerate?: boolean;
  }) => {
    if (streaming) return;
    setStreamError("");

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    if (regenerate) {
      setMessages((prev) => {
        const copy = [...prev];
        if (copy.length > 0 && copy[copy.length - 1].role === "model") {
          copy.pop();
        }
        return [...copy, { role: "model", content: "", mode: nextMode }];
      });
    } else {
      setMessages((prev) => [
        ...prev,
        {
          role: "user",
          content: text || "Please solve the question extracted from my image.",
          mode: nextMode,
          imageUrl,
          previewDataUrl,
          extractedText,
        },
        { role: "model", content: "", mode: nextMode },
      ]);
      setInput("");
    }

    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("nexora_token") : null;
      const response = await fetch(`${getApiBase()}/assistant/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          chatId: activeChatId || undefined,
          message: text,
          mode: nextMode,
          subject: nextSubject,
          imageUrl,
          extractedText,
          regenerate,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        let message = `Request failed (${response.status})`;
        try {
          const json = await response.json();
          if (json?.message) message = json.message;
        } catch {
          // ignore parse error
        }
        throw new Error(message);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const processBlock = (block: string) => {
        const lines = block.split("\n");
        let eventName = "message";
        let dataLine = "";
        for (const line of lines) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
        }
        if (!dataLine) return;

        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(dataLine);
        } catch {
          return;
        }

        if (eventName === "meta") {
          if (typeof payload.chatId === "string") setActiveChatId(payload.chatId);
          if (typeof payload.title === "string") setChatTitle(payload.title);
        } else if (eventName === "chunk" && typeof payload.text === "string") {
          const delta = payload.text;
          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last && last.role === "model") {
              copy[copy.length - 1] = { ...last, content: last.content + delta };
            }
            return copy;
          });
        } else if (eventName === "done") {
          if (typeof payload.chatId === "string") setActiveChatId(payload.chatId);
          if (typeof payload.title === "string") setChatTitle(payload.title);
          const pts = Number(payload.pointsAwarded || 0);
          if (pts > 0 && user) {
            updateUser({ points: (user.points || 0) + pts });
            toast.success(`+${pts} pts earned for studying!`);
          }
          fetchChats(searchQuery.trim());
        } else if (eventName === "error") {
          const msg = typeof payload.message === "string" ? payload.message : "Streaming error.";
          setStreamError(msg);
          toast.error(msg);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          if (part.trim()) processBlock(part);
        }
      }
      if (buffer.trim()) processBlock(buffer);
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        toast.info("Stopped generating.");
      } else {
        const msg = err instanceof Error ? err.message : "Failed to reach AI Study Assistant.";
        setStreamError(msg);
        toast.error(msg);
        // Remove empty trailing assistant bubble if nothing streamed
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.role === "model" && !last.content.trim()) {
            copy.pop();
          }
          return copy;
        });
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    streamMessage({ text: trimmed });
  };

  const handlePhotoConfirm = (payload: PhotoSolvePayload) => {
    setSubject(payload.detectedSubject || subject);
    streamMessage({
      text: payload.userPrompt,
      nextSubject: payload.detectedSubject || subject,
      imageUrl: payload.imageUrl,
      previewDataUrl: payload.previewDataUrl,
      extractedText: payload.extractedText,
    });
  };

  const handleCopyMessage = async (content: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      toast.error("Could not copy text");
    }
  };

  const canRegenerate =
    !streaming &&
    messages.length >= 2 &&
    messages[messages.length - 1]?.role === "model" &&
    Boolean(activeChatId);

  const historyPanelContent = (
    <div className="flex h-full flex-col bg-card/60">
      <div className="p-3.5 border-b border-border space-y-2.5">
        <Button onClick={startNewChat} className="w-full justify-start" size="sm">
          <MessageSquarePlus className="size-4" />
          New Study Chat
        </Button>
        <div className="relative">
          <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved chats..."
            className="h-9 pl-8 text-xs"
          />
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1">
          {historyLoading ? (
            <div className="p-2">
              <LoadingState rows={4} className="border-0 bg-transparent p-2" />
            </div>
          ) : historyError ? (
            <ErrorState
              title="History unavailable"
              message={historyError}
              onRetry={() => fetchChats(searchQuery.trim())}
              className="m-2 py-6"
            />
          ) : chats.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <History className="size-6 mx-auto text-muted-foreground/60 mb-2" />
              <p className="text-xs font-medium text-muted-foreground">
                {searchQuery ? "No matching chats found" : "No saved chats yet"}
              </p>
              <p className="text-[11px] text-muted-foreground/80 mt-1">
                {searchQuery ? "Try a different keyword" : "Ask your first doubt to start saving history"}
              </p>
            </div>
          ) : (
            chats.map((c) => {
              const isActive = activeChatId === c._id;
              return (
                <div
                  key={c._id}
                  onClick={() => openChat(c._id)}
                  className={cn(
                    "group relative flex flex-col gap-1 rounded-xl px-3 py-2.5 cursor-pointer transition-colors border",
                    isActive
                      ? "bg-primary/10 border-primary/25 text-foreground"
                      : "border-transparent hover:bg-muted/70 text-foreground"
                  )}
                >
                  <div className="flex items-start gap-2">
                    <p className="text-xs font-semibold truncate flex-1">{c.title}</p>
                    <button
                      type="button"
                      onClick={(e) => deleteChat(c._id, e)}
                      className="opacity-0 group-hover:opacity-100 rounded-md p-1 text-muted-foreground hover:bg-destructive/15 hover:text-destructive transition-all cursor-pointer"
                      aria-label="Delete chat"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-medium">
                      {c.subject}
                    </Badge>
                    <span>•</span>
                    <span className="truncate">{relativeTime(c.lastMessageAt)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );

  return (
    <div className="flex flex-col h-[calc(100vh-7.5rem)] min-h-[580px] gap-4">
      {/* Main rounded shell */}
      <div className="flex-1 min-h-0 overflow-hidden rounded-2xl border border-border bg-card shadow-[0_2px_16px_rgba(124,58,237,0.06)]">
        <ResizablePanelGroup orientation="horizontal">
          {/* Desktop History Sidebar */}
          <ResizablePanel
            defaultSize={24}
            minSize={18}
            maxSize={34}
            className="hidden lg:block border-r border-border"
          >
            {historyPanelContent}
          </ResizablePanel>

          <ResizableHandle withHandle className="hidden lg:flex" />

          {/* Chat Workspace */}
          <ResizablePanel defaultSize={76} minSize={50}>
            <div className="flex h-full flex-col">
              {/* Top Controls Bar */}
              <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 bg-card/80">
                <Button
                  variant="outline"
                  size="sm"
                  className="lg:hidden h-8"
                  onClick={() => setMobileHistoryOpen(true)}
                >
                  <History className="size-3.5" />
                  Chats
                </Button>

                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div
                    className="size-8 shrink-0 rounded-xl flex items-center justify-center text-white shadow-sm"
                    style={{ background: "var(--gradient-primary)" }}
                  >
                    <Sparkles className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-sm font-bold truncate">{chatTitle}</h1>
                    <p className="text-[11px] text-muted-foreground truncate">
                      DSA, DBMS, OS, CN, OOP, Maths & Aptitude
                    </p>
                  </div>
                </div>

                {/* Subject Selector */}
                <Select value={subject} onValueChange={setSubject}>
                  <SelectTrigger className="w-[120px] h-8 text-xs">
                    <SelectValue placeholder="Subject" />
                  </SelectTrigger>
                  <SelectContent>
                    {SUBJECTS.map((s) => (
                      <SelectItem key={s} value={s} className="text-xs">
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Study Mode Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto border-b border-border px-4 py-2 bg-muted/25 scrollbar-thin">
                <span className="text-[11px] font-medium text-muted-foreground mr-1 shrink-0">
                  Mode:
                </span>
                {MODES.map((m) => {
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap transition-all border cursor-pointer",
                        active
                          ? "bg-primary text-primary-foreground border-primary shadow-sm"
                          : "bg-card text-muted-foreground border-border hover:text-foreground hover:border-primary/40"
                      )}
                    >
                      <m.icon className="size-3.5" />
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {/* Messages Area */}
              <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-6 py-5 space-y-5 scrollbar-thin">
                {threadLoading ? (
                  <div className="max-w-3xl mx-auto space-y-4">
                    <LoadingState label="Loading conversation..." rows={4} />
                    <LoadingState label="Loading messages..." rows={3} />
                  </div>
                ) : threadError ? (
                  <div className="max-w-lg mx-auto pt-10">
                    <ErrorState
                      title="Could not load chat"
                      message={threadError}
                      onRetry={() => activeChatId && openChat(activeChatId)}
                    />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="max-w-3xl mx-auto py-4 space-y-6">
                    <EmptyState
                      icon={Sparkles}
                      title="Ask any academic or placement doubt"
                      description="Choose a study mode above, type your question, or snap a photo of printed or handwritten notes. Replies stream with Markdown, LaTeX equations, and highlighted code."
                      action={
                        <Button variant="outline" size="sm" onClick={() => setPhotoOpen(true)}>
                          <Camera className="size-4 text-primary" />
                          Scan a Question Photo
                        </Button>
                      }
                    />

                    <div>
                      <p className="text-xs font-semibold text-muted-foreground mb-2.5 px-1">
                        Try a starter prompt
                      </p>
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {STARTER_PROMPTS.map((p) => (
                          <button
                            key={p.text}
                            type="button"
                            onClick={() => {
                              setSubject(p.subject);
                              setMode(p.mode);
                              streamMessage({
                                text: p.text,
                                nextSubject: p.subject,
                                nextMode: p.mode,
                              });
                            }}
                            className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-primary/40 hover:bg-primary/5 cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5">
                              <Badge variant="secondary" className="text-[10px] px-2 py-0">
                                {p.subject}
                              </Badge>
                              <Badge variant="outline" className="text-[10px] px-2 py-0">
                                {MODES.find((m) => m.id === p.mode)?.short}
                              </Badge>
                            </div>
                            <p className="text-xs text-foreground/90 leading-snug">{p.text}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="max-w-4xl mx-auto space-y-5">
                    {messages.map((msg, idx) => {
                      const isUser = msg.role === "user";
                      const isLastModel =
                        !isUser && idx === messages.length - 1;
                      return (
                        <div
                          key={msg._id || idx}
                          className={cn("flex gap-3", isUser && "flex-row-reverse")}
                        >
                          <div
                            className={cn(
                              "size-8 shrink-0 rounded-xl flex items-center justify-center mt-0.5",
                              isUser
                                ? "bg-muted text-foreground"
                                : "text-white shadow-sm"
                            )}
                            style={isUser ? undefined : { background: "var(--gradient-primary)" }}
                          >
                            {isUser ? <User className="size-4" /> : <Bot className="size-4" />}
                          </div>

                          <div
                            className={cn(
                              "min-w-0 rounded-2xl border px-4 py-3",
                              isUser
                                ? "max-w-[82%] bg-primary/10 border-primary/20 text-foreground"
                                : "flex-1 max-w-[90%] bg-card border-border text-foreground shadow-xs"
                            )}
                          >
                            {/* Photo attachment preview */}
                            {(msg.previewDataUrl || msg.imageUrl) && (
                              <div className="mb-2.5">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={msg.previewDataUrl || msg.imageUrl}
                                  alt="Uploaded question"
                                  className="max-h-52 rounded-xl border border-border object-contain bg-white"
                                />
                              </div>
                            )}

                            {/* User-confirmed OCR text */}
                            {msg.extractedText && (
                              <Accordion type="single" collapsible className="mb-2 rounded-xl border border-border bg-card/70 px-3">
                                <AccordionItem value="ocr" className="border-0">
                                  <AccordionTrigger className="py-2 text-xs font-medium text-muted-foreground hover:no-underline">
                                    Extracted question text
                                  </AccordionTrigger>
                                  <AccordionContent className="pb-2.5">
                                    <pre className="whitespace-pre-wrap font-mono text-[11px] text-foreground/90 leading-relaxed">
                                      {msg.extractedText}
                                    </pre>
                                  </AccordionContent>
                                </AccordionItem>
                              </Accordion>
                            )}

                            {isUser ? (
                              <p className="text-sm whitespace-pre-wrap leading-relaxed">
                                {msg.content}
                              </p>
                            ) : msg.content ? (
                              <MarkdownMessage content={msg.content} />
                            ) : (
                              <div className="flex items-center gap-2 py-1 text-xs text-muted-foreground">
                                <span className="size-2 rounded-full bg-primary animate-pulse" />
                                Thinking...
                              </div>
                            )}

                            {/* Model action bar */}
                            {!isUser && msg.content && (
                              <div className="mt-2.5 pt-2 border-t border-border/60 flex items-center gap-1.5">
                                <Badge variant="outline" className="text-[10px] px-2 py-0">
                                  {MODES.find((m) => m.id === msg.mode)?.short || "Tutor"}
                                </Badge>
                                <div className="ml-auto flex items-center gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs text-muted-foreground"
                                    onClick={() => handleCopyMessage(msg.content, idx)}
                                  >
                                    {copiedIdx === idx ? (
                                      <>
                                        <Check className="size-3.5 text-emerald-500" />
                                        Copied
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="size-3.5" />
                                        Copy
                                      </>
                                    )}
                                  </Button>
                                  {isLastModel && canRegenerate && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 px-2 text-xs text-muted-foreground"
                                      onClick={() => streamMessage({ text: "", regenerate: true })}
                                    >
                                      <RefreshCw className="size-3.5" />
                                      Regenerate
                                    </Button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {streamError && (
                      <ErrorState
                        title="Response interrupted"
                        message={streamError}
                        onRetry={
                          activeChatId
                            ? () => streamMessage({ text: "", regenerate: true })
                            : undefined
                        }
                        className="py-5"
                      />
                    )}

                    <div ref={bottomRef} />
                  </div>
                )}
              </div>

              {/* Composer */}
              <div className="border-t border-border bg-card/85 p-3 md:p-4">
                <div className="max-w-4xl mx-auto flex items-end gap-2">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => setPhotoOpen(true)}
                        disabled={streaming}
                        className="size-10 shrink-0 rounded-xl border-border hover:border-primary/40 hover:text-primary"
                        aria-label="Upload or take a photo of a question"
                      >
                        <Camera className="size-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Take or upload question photo</TooltipContent>
                  </Tooltip>

                  <Textarea
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder="Ask a doubt in DSA, DBMS, OS, CN, OOP, Maths, or Aptitude... (Enter to send, Shift+Enter for new line)"
                    className="min-h-10 max-h-36 flex-1 resize-none py-2.5"
                    rows={1}
                    disabled={streaming}
                  />

                  {streaming ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      onClick={stopStreaming}
                      className="size-10 shrink-0 rounded-xl"
                      aria-label="Stop generating"
                    >
                      <Square className="size-4 fill-current" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="icon"
                      onClick={handleSend}
                      disabled={!input.trim()}
                      className="size-10 shrink-0 rounded-xl"
                      aria-label="Send message"
                    >
                      <Send className="size-4" />
                    </Button>
                  )}
                </div>
                <p className="max-w-4xl mx-auto mt-1.5 text-[10px] text-muted-foreground text-center">
                  AI can make mistakes — verify critical calculations. It will tell you when it is unsure.
                </p>
              </div>
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>

      {/* Mobile History Sheet */}
      <Sheet open={mobileHistoryOpen} onOpenChange={setMobileHistoryOpen}>
        <SheetContent side="left" className="w-[18rem] p-0" showCloseButton={false}>
          <SheetHeader className="sr-only">
            <SheetTitle>Study Chat History</SheetTitle>
            <SheetDescription>Search and reopen past conversations</SheetDescription>
          </SheetHeader>
          {historyPanelContent}
        </SheetContent>
      </Sheet>

      {/* Photo Capture / Crop / Rotate / Editable OCR Modal */}
      <PhotoUploadDialog
        open={photoOpen}
        onOpenChange={setPhotoOpen}
        blobConfigured={blobConfigured}
        onConfirm={handlePhotoConfirm}
      />
    </div>
  );
}
