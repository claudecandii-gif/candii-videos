"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import * as tus from "tus-js-client";
import { CheckCircle2, ChevronDown, FileVideo, UploadCloud, X } from "lucide-react";
import { createClient } from "@/lib/supabase/browser";
import { env } from "@/lib/env";
import { Alert, Button, ButtonLink, Card, Field, Input, Select, Textarea, cn } from "../ui";
import { CONTENT_TYPES, LANGUAGES, MAX_VIDEO_BYTES, VIDEO_EXTENSIONS, VIDEO_MIME_TYPES } from "@/lib/domain";
import { createCreative, discardUpload } from "@/app/(app)/creatives/actions";
import { fileSize, duration as fmtDuration } from "@/lib/format";
import { todayIso } from "@/lib/dates";

interface Probe {
  duration: number | null;
  width: number | null;
  height: number | null;
  thumb: Blob | null;
}

/** Reads duration / size and grabs a frame as the thumbnail, entirely in the browser. */
async function probeVideo(file: File): Promise<Probe> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  const wait = (ev: string, ms = 15000) =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("timeout")), ms);
      video.addEventListener(ev, () => { clearTimeout(t); resolve(); }, { once: true });
      video.addEventListener("error", () => { clearTimeout(t); reject(new Error("unsupported")); }, { once: true });
    });
  try {
    await wait("loadedmetadata");
    const out: Probe = {
      duration: Number.isFinite(video.duration) ? Math.round(video.duration * 100) / 100 : null,
      width: video.videoWidth || null,
      height: video.videoHeight || null,
      thumb: null,
    };
    try {
      video.currentTime = Math.min(1, (video.duration || 2) * 0.15);
      await wait("seeked", 10000);
      const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
      out.thumb = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    } catch {
      /* codec the browser cannot decode (e.g. some HEVC .mov): no thumbnail */
    }
    return out;
  } catch {
    return { duration: null, width: null, height: null, thumb: null };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function extOf(name: string) {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

function validateFile(file: File): string | null {
  const ext = extOf(file.name);
  if (!VIDEO_EXTENSIONS.includes(ext) && !VIDEO_MIME_TYPES.includes(file.type)) {
    return `"${file.name}" is not a supported video. Use MP4, MOV, WebM, M4V or MKV.`;
  }
  if (file.size > MAX_VIDEO_BYTES) return `This file is ${fileSize(file.size)}; the limit is ${fileSize(MAX_VIDEO_BYTES)}.`;
  if (file.size === 0) return "This file is empty.";
  return null;
}

function mimeFor(file: File) {
  if (file.type && file.type.startsWith("video/")) return file.type;
  return ({ mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", m4v: "video/x-m4v", mkv: "video/x-matroska", mpeg: "video/mpeg", mpg: "video/mpeg" } as Record<string, string>)[extOf(file.name)] ?? "video/mp4";
}

function titleFromFilename(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

type Phase = "idle" | "uploading" | "saving" | "done" | "error";

export function UploadForm({
  products,
  angles,
  parents,
}: {
  products: { id: string; name: string; code: string }[];
  angles: string[];
  parents: { id: string; creative_code: string; name: string }[];
}) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [probe, setProbe] = useState<Probe | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [productId, setProductId] = useState("");
  const [angle, setAngle] = useState("");
  const [customAngle, setCustomAngle] = useState("");
  const [more, setMore] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; code: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const uploadRef = useRef<tus.Upload | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const idRef = useRef<string>("");

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  async function choose(f: File | undefined | null) {
    if (!f) return;
    const err = validateFile(f);
    setFileError(err);
    if (err) return;
    setFile(f);
    setProbe(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(f));
    if (!name) setName(titleFromFilename(f.name));
    setProbe(await probeVideo(f));
  }

  const busy = phase === "uploading" || phase === "saving";
  const thumbUrl = useMemo(() => (probe?.thumb ? URL.createObjectURL(probe.thumb) : null), [probe]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) return setFileError("Choose a video file");
    if (!productId) return setError("Choose the product");
    const finalAngle = angle === "__custom" ? customAngle.trim() : angle;
    const fd = new FormData(e.currentTarget);
    setError(null);
    setPhase("uploading");
    setProgress(0);

    const supabase = createClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setPhase("error");
      return setError("Your session expired. Sign in again.");
    }
    const id = crypto.randomUUID();
    idRef.current = id;
    const ext = VIDEO_EXTENSIONS.includes(extOf(file.name)) ? extOf(file.name) : "mp4";
    const videoPath = `${id}/video.${ext}`;
    const contentType = mimeFor(file);

    try {
      // 1. Resumable upload straight to private storage (6 MB chunks, retries, progress).
      await new Promise<void>((resolve, reject) => {
        const upload = new tus.Upload(file, {
          endpoint: `${env.supabaseUrl}/storage/v1/upload/resumable`,
          retryDelays: [0, 2000, 5000, 10000, 20000],
          headers: { authorization: `Bearer ${token}`, apikey: env.supabaseAnonKey, "x-upsert": "false" },
          uploadDataDuringCreation: true,
          removeFingerprintOnSuccess: true,
          metadata: { bucketName: "creatives", objectName: videoPath, contentType, cacheControl: "3600" },
          chunkSize: 6 * 1024 * 1024,
          onError: (err) => reject(err),
          onProgress: (sent, total) => setProgress(Math.round((sent / total) * 100)),
          onSuccess: () => resolve(),
        });
        uploadRef.current = upload;
        upload.start();
      });

      // 2. Thumbnail (best effort).
      let thumbPath: string | null = null;
      if (probe?.thumb) {
        const { error: tErr } = await supabase.storage.from("creatives").upload(`${id}/thumbnail.jpg`, probe.thumb, { contentType: "image/jpeg", upsert: false });
        if (!tErr) thumbPath = `${id}/thumbnail.jpg`;
      }

      // 3. Create the creative record (server assigns the Creative ID).
      setPhase("saving");
      const tags = String(fd.get("tags") ?? "").split(",").map((t) => t.trim()).filter(Boolean);
      const res = await createCreative({
        id,
        product_id: productId,
        name,
        angle: finalAngle || null,
        hook: fd.get("hook"),
        content_type: fd.get("content_type"),
        creator_name: fd.get("creator_name"),
        editor_name: fd.get("editor_name"),
        language: fd.get("language"),
        campaign_brief: fd.get("campaign_brief"),
        notes: fd.get("notes"),
        received_at: String(fd.get("received_at") || todayIso()),
        tags,
        parent_creative_id: fd.get("parent_creative_id") || null,
        video_path: videoPath,
        thumbnail_path: thumbPath,
        original_filename: file.name,
        file_size: file.size,
        mime_type: contentType,
        duration_seconds: probe?.duration ?? null,
        width: probe?.width ?? null,
        height: probe?.height ?? null,
      });
      if (!res.ok) throw new Error(res.error);
      setResult(res.data!);
      setPhase("done");
    } catch (err) {
      setPhase("error");
      const msg = err instanceof Error ? err.message : String(err);
      setError(/413|too large|maximum allowed size/i.test(msg) ? "The file is larger than the storage limit set in Supabase. Ask the admin to raise it." : `Upload failed: ${msg}`);
      void discardUpload(id);
    }
  }

  function cancel() {
    uploadRef.current?.abort(true);
    if (idRef.current) void discardUpload(idRef.current);
    setPhase("idle");
    setProgress(0);
  }

  function reset() {
    setFile(null);
    setProbe(null);
    setPreviewUrl(null);
    setName("");
    setAngle("");
    setCustomAngle("");
    setPhase("idle");
    setResult(null);
    setError(null);
    formRef.current?.reset();
  }

  if (phase === "done" && result) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <CheckCircle2 className="mx-auto size-10 text-good" aria-hidden />
        <h2 className="mt-3 text-lg font-semibold">Creative uploaded</h2>
        <p className="mt-1 text-sm text-ink-2">It is in the Creative Library as</p>
        <p className="mt-2 font-mono text-2xl font-semibold text-brand">{result.code}</p>
        <p className="mt-3 text-sm text-ink-2">Use this ID at the start of the Meta ad name (e.g. <span className="font-mono">{result.code} | {name} | Test 01</span>) so performance attaches automatically.</p>
        <div className="mt-6 flex justify-center gap-2">
          <ButtonLink href={`/creatives/${result.id}`}>View creative</ButtonLink>
          <Button variant="secondary" onClick={reset}>Upload another</Button>
        </div>
      </Card>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      {/* file */}
      <div>
        {!file ? (
          <label
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void choose(e.dataTransfer.files?.[0]); }}
            className={cn(
              "flex aspect-[4/5] max-h-[560px] w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed bg-surface p-6 text-center transition-colors",
              dragging ? "border-accent bg-info-soft" : "border-line hover:border-ink-3",
            )}
          >
            <UploadCloud className="size-10 text-ink-3" aria-hidden />
            <span className="mt-3 font-medium">Drop the video here, or tap to choose</span>
            <span className="mt-1 text-sm text-ink-3">MP4, MOV, WebM, M4V, MKV · up to {fileSize(MAX_VIDEO_BYTES)}</span>
            <input type="file" accept="video/*,.mov,.mp4,.m4v,.mkv,.webm" className="sr-only" onChange={(e) => void choose(e.target.files?.[0])} />
          </label>
        ) : (
          <Card className="overflow-hidden">
            <video src={previewUrl ?? undefined} controls playsInline className="aspect-[4/5] max-h-[560px] w-full bg-ink object-contain" />
            <div className="flex items-center gap-3 p-3">
              <FileVideo className="size-5 shrink-0 text-ink-3" aria-hidden />
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium">{file.name}</p>
                <p className="text-xs text-ink-3">
                  {fileSize(file.size)} · {probe ? (probe.duration !== null ? fmtDuration(probe.duration) : "duration unknown") : "reading…"}
                  {probe?.width ? ` · ${probe.width}×${probe.height}` : ""}
                </p>
              </div>
              {thumbUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl} alt="Generated thumbnail" className="h-12 w-10 rounded object-cover" title="Generated thumbnail" />
              )}
              {!busy && (
                <button type="button" onClick={() => { setFile(null); setPreviewUrl(null); setProbe(null); }} className="rounded-md p-1.5 text-ink-3 hover:bg-line-2" aria-label="Remove file">
                  <X className="size-4" />
                </button>
              )}
            </div>
            {probe && !probe.thumb && (
              <p className="border-t border-line-2 px-3 py-2 text-xs text-warn">This browser cannot decode this video&apos;s codec, so no thumbnail was generated. The original file is still stored and downloadable.</p>
            )}
          </Card>
        )}
        {fileError && <p className="mt-2 text-sm text-bad">{fileError}</p>}
      </div>

      {/* details */}
      <Card className="p-5 sm:p-6">
        <div className="space-y-4">
          <Field label="Creative name" required>
            <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} placeholder="e.g. Doctor Explains Glow" />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium">Product <span className="text-bad">*</span></legend>
            <div className="grid grid-cols-3 gap-2">
              {products.map((p) => (
                <label key={p.id} className={cn("cursor-pointer rounded-lg border px-3 py-2.5 text-center text-sm font-medium transition-colors", productId === p.id ? "border-ink bg-ink text-white" : "border-line hover:border-ink-3")}>
                  <input type="radio" name="product" value={p.id} className="sr-only" checked={productId === p.id} onChange={() => setProductId(p.id)} />
                  {p.name.replace(/^Candii /, "")}
                  <span className={cn("block text-[11px] font-normal", productId === p.id ? "text-white/70" : "text-ink-3")}>CND-{p.code}-…</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Creative angle">
            <Select value={angle} onChange={(e) => setAngle(e.target.value)}>
              <option value="">Choose an angle (optional)</option>
              {angles.map((a) => <option key={a}>{a}</option>)}
              <option value="__custom">+ Add a new angle…</option>
            </Select>
          </Field>
          {angle === "__custom" && (
            <Field label="New angle name">
              <Input value={customAngle} onChange={(e) => setCustomAngle(e.target.value)} maxLength={60} required />
            </Field>
          )}
          <Field label="Notes" hint="Anything the ads team should know">
            <Textarea name="notes" rows={2} maxLength={5000} />
          </Field>

          <button type="button" onClick={() => setMore(!more)} className="flex items-center gap-1 text-sm font-medium text-ink-2 hover:text-ink" aria-expanded={more}>
            <ChevronDown className={cn("size-4 transition-transform", more && "rotate-180")} /> More details (optional)
          </button>
          <div className={cn("grid gap-4 sm:grid-cols-2", !more && "hidden")}>
            <Field label="Hook" className="sm:col-span-2"><Input name="hook" maxLength={500} placeholder="First 3 seconds" /></Field>
            <Field label="Content type">
              <Select name="content_type" defaultValue=""><option value="">—</option>{CONTENT_TYPES.map((c) => <option key={c}>{c}</option>)}</Select>
            </Field>
            <Field label="Language">
              <Select name="language" defaultValue=""><option value="">—</option>{LANGUAGES.map((c) => <option key={c}>{c}</option>)}</Select>
            </Field>
            <Field label="Creator / influencer"><Input name="creator_name" maxLength={120} /></Field>
            <Field label="Editor"><Input name="editor_name" maxLength={120} /></Field>
            <Field label="Date received"><Input type="date" name="received_at" defaultValue={todayIso()} max={todayIso()} /></Field>
            <Field label="Tags" hint="Comma separated"><Input name="tags" placeholder="summer, hindi, 9:16" /></Field>
            <Field label="Edited version of" hint="Link a variant to its original creative" className="sm:col-span-2">
              <Select name="parent_creative_id" defaultValue="">
                <option value="">Not a variant</option>
                {parents.map((p) => <option key={p.id} value={p.id}>{p.creative_code} — {p.name}</option>)}
              </Select>
            </Field>
            <Field label="Campaign brief / reference" className="sm:col-span-2"><Textarea name="campaign_brief" rows={2} maxLength={2000} /></Field>
          </div>

          {error && <Alert tone="bad">{error}</Alert>}

          {busy ? (
            <div className="space-y-2" aria-live="polite">
              <div className="flex justify-between text-sm">
                <span className="font-medium">{phase === "saving" ? "Saving creative…" : "Uploading video…"}</span>
                <span className="tabular text-ink-2">{progress}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-info-soft" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress}%` }} />
              </div>
              {phase === "uploading" && <Button type="button" variant="ghost" size="sm" onClick={cancel}>Cancel upload</Button>}
              <p className="text-xs text-ink-3">Keep this page open until the upload finishes. Interrupted uploads resume automatically.</p>
            </div>
          ) : (
            <Button type="submit" variant="brand" size="lg" className="w-full" disabled={!file || !productId || !name.trim()}>
              <UploadCloud className="size-4" /> Upload creative
            </Button>
          )}
          <p className="text-xs text-ink-3">The Creative ID, thumbnail, upload date and your name are recorded automatically. <Link href="/creatives" className="underline">Back to library</Link></p>
        </div>
      </Card>
    </form>
  );
}
