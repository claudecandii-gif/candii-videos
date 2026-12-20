"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Pencil } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { Alert, Button, Field, Input, Select, Textarea } from "../ui";
import { addNote, getDownloadUrl, updateCreative, updateCreativeStatus } from "@/app/(app)/creatives/actions";
import { CONTENT_TYPES, CREATIVE_STATUSES, CREATIVE_STATUS_LABELS, LANGUAGES, NOTE_TYPES, REVIEW_STATUSES, type CreativeStatus } from "@/lib/domain";

export function StatusChanger({ id, status, canOutcome }: { id: string; status: CreativeStatus; canOutcome: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const options = canOutcome ? CREATIVE_STATUSES : REVIEW_STATUSES.includes(status) ? REVIEW_STATUSES : [];
  if (!options.length) return null;
  return (
    <div>
      <label className="sr-only" htmlFor="status">Change status</label>
      <Select
        id="status"
        value={status}
        disabled={pending}
        className="h-9 w-auto min-w-44"
        onChange={(e) =>
          start(async () => {
            setError(null);
            const r = await updateCreativeStatus(id, e.target.value);
            if (!r.ok) setError(r.error);
            router.refresh();
          })
        }
      >
        {options.map((s) => <option key={s} value={s}>{CREATIVE_STATUS_LABELS[s]}</option>)}
      </Select>
      {error && <p className="mt-1 text-xs text-bad">{error}</p>}
    </div>
  );
}

export function DownloadButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const r = await getDownloadUrl(id);
          setBusy(false);
          if (r.ok) window.location.href = r.data!.url;
          else setError(r.error);
        }}
      >
        <Download className="size-4" /> {busy ? "Preparing…" : "Download original"}
      </Button>
      {error && <span className="text-xs text-bad">{error}</span>}
    </>
  );
}

export interface EditableCreative {
  id: string;
  video_url?: string | null;
  name: string;
  angle: string | null;
  hook: string | null;
  content_type: string | null;
  creator_name: string | null;
  editor_name: string | null;
  language: string | null;
  campaign_brief: string | null;
  notes: string | null;
  received_at: string;
  tags: string[];
  parent_creative_id: string | null;
}

export function EditCreativeDialog({ creative, angles, parents }: { creative: EditableCreative; angles: string[]; parents: { id: string; creative_code: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="secondary" size="sm"><Pencil className="size-4" /> Edit details</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/40" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-2xl bg-surface p-6 shadow-xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-2xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl">
          <Dialog.Title className="text-lg font-semibold">Edit creative details</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-ink-2">The Creative ID, product and video never change. Upload an edited video as a new creative and link it as a variant.</Dialog.Description>
          <form
            className="mt-5 grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              start(async () => {
                const r = await updateCreative(creative.id, {
                  name: fd.get("name"),
                  angle: fd.get("angle_custom") || fd.get("angle"),
                  hook: fd.get("hook"),
                  content_type: fd.get("content_type"),
                  creator_name: fd.get("creator_name"),
                  editor_name: fd.get("editor_name"),
                  language: fd.get("language"),
                  campaign_brief: fd.get("campaign_brief"),
                  notes: fd.get("notes"),
                  received_at: fd.get("received_at"),
                  tags: String(fd.get("tags") ?? "").split(",").map((t) => t.trim()).filter(Boolean),
                  parent_creative_id: fd.get("parent_creative_id") || null,
                  ...(creative.video_url ? { video_url: String(fd.get("video_url") ?? "") } : {}),
                });
                if (!r.ok) return setError(r.error);
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <Field label="Creative name" required className="sm:col-span-2"><Input name="name" defaultValue={creative.name} required maxLength={200} /></Field>
            {creative.video_url && (
              <Field label="Video link" required className="sm:col-span-2" hint="Fix a broken share link. It must point to the same video.">
                <Input name="video_url" type="url" defaultValue={creative.video_url} required maxLength={2000} />
              </Field>
            )}
            <Field label="Angle">
              <Select name="angle" defaultValue={creative.angle ?? ""}><option value="">—</option>{angles.map((a) => <option key={a}>{a}</option>)}</Select>
            </Field>
            <Field label="…or a new angle"><Input name="angle_custom" maxLength={60} placeholder="Custom angle" /></Field>
            <Field label="Hook" className="sm:col-span-2"><Input name="hook" defaultValue={creative.hook ?? ""} maxLength={500} /></Field>
            <Field label="Content type">
              <Select name="content_type" defaultValue={creative.content_type ?? ""}><option value="">—</option>{CONTENT_TYPES.map((c) => <option key={c}>{c}</option>)}</Select>
            </Field>
            <Field label="Language">
              <Select name="language" defaultValue={creative.language ?? ""}><option value="">—</option>{LANGUAGES.map((c) => <option key={c}>{c}</option>)}</Select>
            </Field>
            <Field label="Creator / influencer"><Input name="creator_name" defaultValue={creative.creator_name ?? ""} maxLength={120} /></Field>
            <Field label="Editor"><Input name="editor_name" defaultValue={creative.editor_name ?? ""} maxLength={120} /></Field>
            <Field label="Date received"><Input type="date" name="received_at" defaultValue={creative.received_at} required /></Field>
            <Field label="Tags" hint="Comma separated"><Input name="tags" defaultValue={creative.tags.join(", ")} /></Field>
            <Field label="Edited version of" className="sm:col-span-2">
              <Select name="parent_creative_id" defaultValue={creative.parent_creative_id ?? ""}>
                <option value="">Not a variant</option>
                {parents.filter((p) => p.id !== creative.id).map((p) => <option key={p.id} value={p.id}>{p.creative_code} — {p.name}</option>)}
              </Select>
            </Field>
            <Field label="Campaign brief / reference" className="sm:col-span-2"><Textarea name="campaign_brief" defaultValue={creative.campaign_brief ?? ""} maxLength={2000} /></Field>
            <Field label="Creative notes" className="sm:col-span-2"><Textarea name="notes" defaultValue={creative.notes ?? ""} maxLength={5000} /></Field>
            {error && <Alert tone="bad" className="sm:col-span-2">{error}</Alert>}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Dialog.Close asChild><Button type="button" variant="ghost">Cancel</Button></Dialog.Close>
              <Button disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function NoteForm({ creativeId, deployments }: { creativeId: string; deployments: { id: string; label: string }[] }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [type, setType] = useState("observation");
  const [dep, setDep] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addNote(creativeId, note, type, dep || null);
          if (!r.ok) return setError(r.error);
          setNote("");
          setError(null);
          router.refresh();
        });
      }}
    >
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Strong hook, but poor purchase conversion. Try a new opening." rows={3} maxLength={5000} aria-label="New note" />
      <div className="flex flex-wrap gap-2">
        <Select value={type} onChange={(e) => setType(e.target.value)} className="h-9 w-auto" aria-label="Note type">
          {Object.entries(NOTE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        {deployments.length > 0 && (
          <Select value={dep} onChange={(e) => setDep(e.target.value)} className="h-9 w-auto max-w-56" aria-label="About deployment">
            <option value="">Whole creative</option>
            {deployments.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </Select>
        )}
        <Button size="sm" className="ml-auto h-9" disabled={pending || !note.trim()}>{pending ? "Adding…" : "Add note"}</Button>
      </div>
      {error && <p className="text-xs text-bad">{error}</p>}
    </form>
  );
}
