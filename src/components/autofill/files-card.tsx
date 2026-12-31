"use client";

/** The files the extension attaches: one default per kind, replaceable at any time. */
import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, FileText, Paperclip, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Skeleton } from "@/components/ui/display";
import { ConfirmDialog, ErrorState } from "@/components/ui/feedback";
import { Label, Select } from "@/components/ui/input";
import { appFetch } from "@/lib/api";
import { qk } from "@/lib/queries";
import { toast } from "@/hooks/use-toast";

type Doc = { id: string; kind: string; filename: string; size_bytes: number; is_default: boolean; created_at: string };

const KINDS: [string, string][] = [
  ["resume", "Resume / CV"],
  ["cover_letter", "Cover letter"],
  ["transcript", "Transcript"],
  ["certificate", "Certificate"],
  ["portfolio", "Portfolio"],
  ["photo", "Passport photo"],
  ["other", "Other"],
];
const kindLabel = (k: string) => KINDS.find(([v]) => v === k)?.[1] ?? "Other";
const MAX_BYTES = 3 * 1024 * 1024;

export const readBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Couldn’t read that file"));
    reader.readAsDataURL(file);
  });

export const uploadDocument = async (kind: string, file: File) =>
  appFetch<Doc>("/autofill/documents", { method: "POST", body: { kind, filename: file.name, content_base64: await readBase64(file) }, _auth: true });

export function FilesCard() {
  const docs = useQuery<{ items: Doc[] }>({ queryKey: qk.documents(), queryFn: () => appFetch("/autofill/documents", { _auth: true }) });
  const [kind, setKind] = React.useState("resume");
  const [removing, setRemoving] = React.useState<Doc | null>(null);
  const picker = React.useRef<HTMLInputElement>(null);
  const invalidates = [["autofill", "documents"]];

  const upload = useMutation({
    mutationFn: (file: File) => uploadDocument(kind, file),
    onSuccess: (d) => toast(`${d.filename} will be attached from now on`, "success"),
    meta: { invalidates, errorFallback: "Couldn’t save that file" },
  });
  const makeDefault = useMutation({
    mutationFn: (id: string) => appFetch(`/autofill/documents/${id}/default`, { method: "POST", _auth: true }),
    meta: { invalidates, errorFallback: "Couldn’t change the file" },
  });
  const remove = useMutation({
    mutationFn: (id: string) => appFetch(`/autofill/documents/${id}`, { method: "DELETE", _auth: true }),
    meta: { invalidates, errorFallback: "Couldn’t delete that file" },
  });

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_BYTES) return toast("That file is over 3 MB. Export a smaller one and try again.", "error");
    upload.mutate(file);
  };

  return (
    <Card className="p-5">
      <h2 className="eyebrow mb-2 flex items-center gap-2">
        <Paperclip className="h-4 w-4 text-primary" /> Files to attach
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">
        The extension uploads these for you. Without a cover letter here, one is written for each job. Without a resume, a plain one is made from your profile.
      </p>

      {docs.isPending ? (
        <Skeleton className="h-14 w-full" />
      ) : docs.error ? (
        <ErrorState error={docs.error} onRetry={() => docs.refetch()} />
      ) : (
        <ul className="divide-y divide-border">
          {docs.data.items.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-2.5">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{d.filename}</p>
                <p className="text-xs text-muted-foreground">
                  {kindLabel(d.kind)} · {Math.max(1, Math.round(d.size_bytes / 1024))} KB
                </p>
              </div>
              {d.is_default ? (
                <Badge tone="mint">
                  <Check className="h-3 w-3" /> In use
                </Badge>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => makeDefault.mutate(d.id)} disabled={makeDefault.isPending}>
                  Use this one
                </Button>
              )}
              <button type="button" onClick={() => setRemoving(d)} aria-label={`Delete ${d.filename}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:text-destructive">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
          {!docs.data.items.length && <li className="py-2 text-sm text-muted-foreground">No files yet. Add your resume first, since almost every form asks for it.</li>}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div className="min-w-[170px] flex-1 sm:flex-none">
          <Label htmlFor="file-kind">Type of file</Label>
          <Select id="file-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </div>
        <input ref={picker} type="file" hidden accept=".pdf,.doc,.docx,.rtf,.txt,.png,.jpg,.jpeg" onChange={onPick} />
        <Button variant="outline" onClick={() => picker.current?.click()} disabled={upload.isPending}>
          {upload.isPending ? "Uploading…" : "Choose a file"}
        </Button>
      </div>

      <ConfirmDialog
        open={!!removing}
        title="Delete this file?"
        description={removing ? `${removing.filename} will no longer be attached to applications. This cannot be undone.` : undefined}
        confirmLabel="Delete file"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) remove.mutate(removing.id);
          setRemoving(null);
        }}
      />
    </Card>
  );
}
