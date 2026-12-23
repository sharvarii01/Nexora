"use client";

import * as React from "react";
import { upload as blobUpload } from "@vercel/blob/client";
import {
  AlertTriangle,
  Camera,
  Check,
  Crop,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import {
  CropRect,
  FULL_CROP,
  formatBytes,
  renderCroppedRotatedImage,
} from "@/lib/image-utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Step = "choose" | "camera" | "edit" | "review";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_RAW_BYTES = 12 * 1024 * 1024; // raw pick before client compression

export interface PhotoSolvePayload {
  extractedText: string;
  userPrompt: string;
  detectedSubject: string;
  imageUrl: string;
  previewDataUrl: string;
}

export function PhotoUploadDialog({
  open,
  onOpenChange,
  blobConfigured,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  blobConfigured: boolean;
  onConfirm: (payload: PhotoSolvePayload) => void;
}) {
  const [step, setStep] = React.useState<Step>("choose");
  const [rawSrc, setRawSrc] = React.useState<string>("");
  const [rotation, setRotation] = React.useState(0);
  const [crop, setCrop] = React.useState<CropRect>(FULL_CROP);
  const [isDraggingCrop, setIsDraggingCrop] = React.useState(false);
  const [dragStart, setDragStart] = React.useState<{ x: number; y: number } | null>(null);
  const [cameraError, setCameraError] = React.useState<string>("");
  const [cameraFacing, setCameraFacing] = React.useState<"environment" | "user">("environment");
  const [processing, setProcessing] = React.useState(false);
  const [processingLabel, setProcessingLabel] = React.useState("");

  // Review step state
  const [previewDataUrl, setPreviewDataUrl] = React.useState("");
  const [uploadedImageUrl, setUploadedImageUrl] = React.useState("");
  const [compressedBytes, setCompressedBytes] = React.useState(0);
  const [extractedText, setExtractedText] = React.useState("");
  const [detectedSubject, setDetectedSubject] = React.useState("General");
  const [confidence, setConfidence] = React.useState<"high" | "medium" | "low">("medium");
  const [ocrNotes, setOcrNotes] = React.useState("");
  const [extraNote, setExtraNote] = React.useState("");

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const cropStageRef = React.useRef<HTMLDivElement | null>(null);
  const [rotatedPreviewUrl, setRotatedPreviewUrl] = React.useState<string>("");

  const stopCamera = React.useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const resetAll = React.useCallback(() => {
    stopCamera();
    setStep("choose");
    setRawSrc("");
    setRotatedPreviewUrl("");
    setRotation(0);
    setCrop(FULL_CROP);
    setCameraError("");
    setProcessing(false);
    setProcessingLabel("");
    setPreviewDataUrl("");
    setUploadedImageUrl("");
    setCompressedBytes(0);
    setExtractedText("");
    setDetectedSubject("General");
    setConfidence("medium");
    setOcrNotes("");
    setExtraNote("");
  }, [stopCamera]);

  React.useEffect(() => {
    if (!open) {
      resetAll();
    }
    return () => stopCamera();
  }, [open, resetAll, stopCamera]);

  // Re-render rotated preview whenever rawSrc or rotation changes
  React.useEffect(() => {
    let active = true;
    if (!rawSrc || step !== "edit") return;
    renderCroppedRotatedImage(rawSrc, rotation, FULL_CROP, 1200, 0.9)
      .then((res) => {
        if (active) setRotatedPreviewUrl(res.dataUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [rawSrc, rotation, step]);

  const startCamera = async (facing: "environment" | "user" = cameraFacing) => {
    setCameraError("");
    stopCamera();

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera is not supported in this browser. Please upload a photo from your device.");
      setStep("choose");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraFacing(facing);
      setStep("camera");
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      const name = (err as { name?: string })?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraError(
          "Camera permission was denied. Allow camera access in your browser settings, or upload an image from your device below."
        );
      } else {
        setCameraError("Could not access a camera on this device. Please upload an image instead.");
      }
      setStep("choose");
    }
  };

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    stopCamera();
    setRawSrc(dataUrl);
    setRotation(0);
    setCrop(FULL_CROP);
    setStep("edit");
  };

  const handleFileSelected = (file: File | undefined | null) => {
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error("Please select a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_RAW_BYTES) {
      toast.error("Image is too large (max 12 MB before compression).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCameraError("");
        setRawSrc(reader.result);
        setRotation(0);
        setCrop(FULL_CROP);
        setStep("edit");
      }
    };
    reader.readAsDataURL(file);
  };

  // Pointer-driven crop selection on edit stage
  const getRelativePoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = cropStageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelativePoint(e);
    setDragStart(pt);
    setIsDraggingCrop(true);
    setCrop({ x: pt.x, y: pt.y, w: 0.01, h: 0.01 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCrop || !dragStart) return;
    const pt = getRelativePoint(e);
    const x = Math.min(dragStart.x, pt.x);
    const y = Math.min(dragStart.y, pt.y);
    const w = Math.max(0.05, Math.abs(pt.x - dragStart.x));
    const h = Math.max(0.05, Math.abs(pt.y - dragStart.y));
    setCrop({ x, y, w: Math.min(1 - x, w), h: Math.min(1 - y, h) });
  };

  const handlePointerUp = () => {
    if (!isDraggingCrop) return;
    setIsDraggingCrop(false);
    setDragStart(null);
    if (crop.w < 0.08 || crop.h < 0.08) {
      setCrop(FULL_CROP);
    }
  };

  const runOcr = async () => {
    if (!rawSrc) return;
    setProcessing(true);
    try {
      setProcessingLabel("Compressing & cropping image...");
      const processed = await renderCroppedRotatedImage(rawSrc, rotation, crop, 1600, 0.82);
      setPreviewDataUrl(processed.dataUrl);
      setCompressedBytes(processed.blob.size);

      let imageUrl = "";
      if (blobConfigured) {
        try {
          setProcessingLabel("Uploading securely to storage...");
          const token = typeof window !== "undefined" ? localStorage.getItem("nexora_token") : null;
          const base = process.env.NEXT_PUBLIC_API_URL || (window.location.hostname !== "localhost" ? "/api" : "http://localhost:5000/api");
          const uploaded = await blobUpload(`study-question-${Date.now()}.jpg`, processed.blob, {
            access: "private",
            handleUploadUrl: `${base}/assistant/upload-token`,
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          });
          imageUrl = uploaded.url;
        } catch {
          // Graceful fallback to compressed base64 if Blob upload fails
          imageUrl = "";
        }
      }

      setUploadedImageUrl(imageUrl);
      setProcessingLabel("Reading question text with AI vision...");

      const payload = imageUrl
        ? { imageUrl }
        : { imageBase64: processed.dataUrl, mimeType: "image/jpeg" };

      const { data } = await api.post("/assistant/extract-image", payload);
      setExtractedText(data.extractedText || "");
      setDetectedSubject(data.detectedSubject || "General");
      setConfidence(data.confidence || "medium");
      setOcrNotes(data.notes || "");
      setStep("review");
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to read the image. Try cropping closer or taking a clearer photo.";
      toast.error(msg);
    } finally {
      setProcessing(false);
      setProcessingLabel("");
    }
  };

  const handleConfirm = () => {
    if (!extractedText.trim()) {
      toast.error("Please enter or correct the extracted question text.");
      return;
    }
    onConfirm({
      extractedText: extractedText.trim(),
      userPrompt: extraNote.trim(),
      detectedSubject,
      imageUrl: uploadedImageUrl,
      previewDataUrl,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="size-5 text-primary" />
            {step === "choose" && "Add a Photo Question"}
            {step === "camera" && "Take a Photo"}
            {step === "edit" && "Crop & Rotate Question"}
            {step === "review" && "Verify Extracted Text"}
          </DialogTitle>
          <DialogDescription>
            {step === "choose" &&
              "Capture a printed or handwritten question with your camera, or upload from your device."}
            {step === "camera" &&
              "Frame the question clearly in good lighting and tap capture."}
            {step === "edit" &&
              "Drag across the image to crop tightly around the question. Rotate if sideways."}
            {step === "review" &&
              "Review and fix any typos in the text read by AI vision before solving."}
          </DialogDescription>
        </DialogHeader>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            handleFileSelected(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        {/* Step 1: Choose Camera or Upload */}
        {step === "choose" && (
          <div className="space-y-4">
            {cameraError && (
              <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle className="size-4 mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-medium">Camera unavailable</p>
                  <p className="text-xs opacity-90">{cameraError}</p>
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => startCamera("environment")}
                className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-muted/40 p-7 text-center transition-all hover:border-primary/50 hover:bg-primary/5 cursor-pointer"
              >
                <div className="size-12 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-purple-500/20">
                  <Camera className="size-6" />
                </div>
                <div>
                  <p className="font-semibold text-sm">Take Photo</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Uses rear camera on mobile or webcam on desktop
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-muted/40 p-7 text-center transition-all hover:border-primary/50 hover:bg-primary/5 cursor-pointer"
              >
                <div className="size-12 rounded-2xl bg-gradient-to-br from-blue-500 to-cyan-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
                  <ImagePlus className="size-6" />
                </div>
                <div>
                  <p className="font-semibold text-sm">Upload from Device</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    JPEG, PNG, or WebP — auto-compressed before sending
                  </p>
                </div>
              </button>
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
              <span>
                Storage:{" "}
                {blobConfigured ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    Vercel Blob direct upload
                  </span>
                ) : (
                  <span>Compressed inline upload (local fallback)</span>
                )}
              </span>
              <span>Max 4 MB after compression</span>
            </div>
          </div>
        )}

        {/* Step 2: Live Camera */}
        {step === "camera" && (
          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl bg-black aspect-[4/3] flex items-center justify-center border border-border">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-dashed border-white/50" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  stopCamera();
                  setStep("choose");
                }}
              >
                Cancel
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    startCamera(cameraFacing === "environment" ? "user" : "environment")
                  }
                >
                  <RefreshCw className="size-3.5" />
                  Switch Camera
                </Button>
                <Button onClick={captureFrame} size="sm">
                  <Camera className="size-4" />
                  Capture
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Preview, Crop, Rotate & Retake */}
        {step === "edit" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={processing}
                onClick={() => {
                  setRotation((r) => r - 90);
                  setCrop(FULL_CROP);
                }}
              >
                <RotateCcw className="size-3.5" />
                Rotate Left
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={processing}
                onClick={() => {
                  setRotation((r) => r + 90);
                  setCrop(FULL_CROP);
                }}
              >
                <RotateCw className="size-3.5" />
                Rotate Right
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={processing}
                onClick={() => setCrop(FULL_CROP)}
              >
                <Crop className="size-3.5" />
                Reset Crop
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={processing}
                className="ml-auto"
                onClick={() => setStep("choose")}
              >
                <Upload className="size-3.5" />
                Retake / Replace
              </Button>
            </div>

            <div className="flex items-center justify-center rounded-2xl bg-muted/50 border border-border p-3">
              {rotatedPreviewUrl ? (
                <div
                  ref={cropStageRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  className="relative inline-block max-h-[420px] select-none touch-none overflow-hidden rounded-xl cursor-crosshair"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={rotatedPreviewUrl}
                    alt="Question preview"
                    draggable={false}
                    className="max-h-[420px] w-auto object-contain block"
                  />
                  {/* Dimmed crop mask */}
                  <div
                    className="pointer-events-none absolute border-2 border-primary shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
                    style={{
                      left: `${crop.x * 100}%`,
                      top: `${crop.y * 100}%`,
                      width: `${crop.w * 100}%`,
                      height: `${crop.h * 100}%`,
                    }}
                  />
                </div>
              ) : (
                <div className="h-48 flex items-center justify-center text-sm text-muted-foreground gap-2">
                  <Loader2 className="size-4 animate-spin" />
                  Preparing preview...
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {crop.w < 0.99 || crop.h < 0.99
                  ? "Custom crop selected — drag again to adjust."
                  : "Tip: drag on the image to crop around just the question."}
              </p>
              <Button onClick={runOcr} disabled={processing}>
                {processing ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {processingLabel || "Reading..."}
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4" />
                    Read Question
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Review & Edit OCR Text before solving */}
        {step === "review" && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-3">
              {previewDataUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={previewDataUrl}
                  alt="Cropped question"
                  className="size-16 rounded-lg object-cover border border-border shrink-0"
                />
              )}
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary">{detectedSubject}</Badge>
                  <Badge
                    variant={
                      confidence === "high"
                        ? "success"
                        : confidence === "low"
                        ? "destructive"
                        : "warning"
                    }
                  >
                    {confidence} OCR confidence
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">
                    Compressed: {formatBytes(compressedBytes)}
                  </span>
                </div>
                {ocrNotes && (
                  <p className={cn("text-xs text-amber-700 dark:text-amber-300")}>{ocrNotes}</p>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={() => setStep("edit")}>
                Edit Crop
              </Button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Extracted question (edit if anything looks wrong)
              </label>
              <Textarea
                value={extractedText}
                onChange={(e) => setExtractedText(e.target.value)}
                rows={6}
                placeholder="Extracted text will appear here..."
                className="font-mono text-xs leading-relaxed"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Optional follow-up note
              </label>
              <Textarea
                value={extraNote}
                onChange={(e) => setExtraNote(e.target.value)}
                rows={2}
                placeholder="e.g. Solve using dynamic programming, or explain step 2 clearly..."
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" onClick={() => setStep("choose")}>
                Retake
              </Button>
              <Button onClick={handleConfirm}>
                <Check className="size-4" />
                Confirm & Solve
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
