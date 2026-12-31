"use client";

/** Answers approved from the extension's panel: reviewable, editable, removable. */
import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MessageSquareText, Trash2 } from "lucide-react";
import { Card, Skeleton } from "@/components/ui/display";
import { ErrorState } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { appFetch } from "@/lib/api";
import { qk } from "@/lib/queries";
import { toast } from "@/hooks/use-toast";

type Saved = { id: string; question: string; answer: string; host: string | null };
const PAGE = 8;

export function SavedAnswersCard() {
  const saved = useQuery<{ items: Saved[] }>({ queryKey: qk.savedAnswers(), queryFn: () => appFetch("/autofill/answers", { _auth: true }) });
  const [shown, setShown] = React.useState(PAGE);
  const items = saved.data?.items ?? [];

  return (
    <Card className="p-5">
      <h2 className="eyebrow mb-2 flex items-center gap-2">
        <MessageSquareText className="h-4 w-4 text-primary" /> Remembered answers
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">Answers you approved after a fill. They are used the next time a form asks the same thing, even in different words.</p>
      {saved.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : saved.error ? (
        <ErrorState error={saved.error} onRetry={() => saved.refetch()} />
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet. Fill an application with the extension, then choose “Yes, save them”.</p>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {items.slice(0, shown).map((a) => (
              <AnswerRow key={`${a.id}:${a.answer}`} item={a} />
            ))}
          </ul>
          {items.length > shown && (
            <Button size="sm" variant="outline" className="mt-3" onClick={() => setShown(shown + 20)}>
              Show more ({items.length - shown})
            </Button>
          )}
        </>
      )}
    </Card>
  );
}

function AnswerRow({ item }: { item: Saved }) {
  const [draft, setDraft] = React.useState(item.answer);
  const invalidates = [["autofill", "answers"]];
  const save = useMutation({
    mutationFn: () => appFetch(`/autofill/answers/${item.id}`, { method: "PUT", body: { answer: draft.trim() }, _auth: true }),
    onSuccess: () => toast("Answer updated", "success"),
    meta: { invalidates, errorFallback: "Couldn’t update that answer" },
  });
  const remove = useMutation({
    mutationFn: () => appFetch(`/autofill/answers/${item.id}`, { method: "DELETE", _auth: true }),
    meta: { invalidates, errorFallback: "Couldn’t remove that answer" },
  });
  const changed = draft.trim() !== item.answer && !!draft.trim();
  const id = `answer-${item.id}`;
  const props = { id, value: draft, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value) };
  // {{company}} is how a letter written for one employer is kept for the next
  const question = item.question.replace(/\{\{(\w+)\}\}/g, "the $1");
  return (
    <li className="py-3">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium break-words">
        {question}
      </label>
      <div className="flex items-start gap-2">
        {item.answer.length > 70 ? <Textarea {...props} /> : <Input {...props} />}
        {changed && (
          <Button size="sm" className="mt-1 shrink-0" onClick={() => save.mutate()} disabled={save.isPending}>
            Save
          </Button>
        )}
        <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} aria-label={`Forget the answer to ${question}`} className="grid h-10 w-9 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:text-destructive">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}
