"use client";

/**
 * Autofill control centre (§35 / §19.3): the one editable home for what the
 * extension uses: files, remembered answers, personal details and own replies.
 */
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Save, ShieldCheck, Sparkles, Trash2, Upload } from "lucide-react";
import { appFetch } from "@/lib/api";
import { qk } from "@/lib/queries";
import { Button, Card, Input, Label, Skeleton } from "@/components/ui/base";
import { ErrorState, InlineBanner } from "@/components/ui/feedback";
import { Portal } from "@/components/ui/modal";
import { FilesCard, readBase64, uploadDocument } from "@/components/autofill/files-card";
import { SavedAnswersCard } from "@/components/autofill/saved-answers-card";
import { toast } from "@/hooks/use-toast";

type Profile = {
  identity: Record<string, string> & { links?: Record<string, string>; autofill_answers?: Answer[] };
  aliases: Record<string, string[]>;
  version: number;
  education?: { school?: string; degree?: string; field?: string }[];
};
type Schema = {
  fields: { key: string; aliases: string[]; value: string | null; visible: boolean }[];
};
type Answer = { match: string; answer: string };

/** The exact questions job forms keep asking - grouped the way application forms lay them out. */
const ANSWER_GROUPS: { title: string; note?: string; keys: [string, string][] }[] = [
  {
    title: "Basic info",
    keys: [
      ["first_name", "First name"],
      ["middle_name", "Middle name"],
      ["last_name", "Last name"],
      ["preferred_name", "Preferred name"],
      ["salutation", "Title (Mr, Ms, Dr…)"],
      ["date_of_birth", "Date of birth"],
      ["marital_status", "Marital status"],
      ["gender", "Gender"],
      ["pronouns", "Pronouns"],
      ["nationality", "Nationality"],
      ["state_of_origin", "State of origin"],
      ["lga", "Local government area"],
      ["languages", "Languages you speak"],
      ["drivers_license", "Driver’s licence (Yes/No)"],
      ["religion", "Religion"],
      ["hobbies", "Hobbies / interests"],
      ["headline", "Headline"],
      ["heard_about", "How did you hear about this job?"],
    ],
  },
  {
    title: "Contact",
    keys: [
      ["email", "Email"],
      ["phone", "Phone"],
      ["location", "Location"],
      ["street", "Street / address"],
      ["city", "City"],
      ["state", "State / province"],
      ["country", "Country"],
      ["zip", "Zip / postal code"],
    ],
  },
  {
    title: "Work",
    keys: [
      ["notice_period", "Notice period"],
      ["start_date", "Earliest start date"],
      ["work_mode", "Remote, hybrid or on-site"],
      ["nysc", "NYSC status"],
      ["work_authorization", "Legally authorized to work (Yes/No)"],
      ["sponsorship", "Requires visa sponsorship (Yes/No)"],
      ["relocation", "Office / relocation answer"],
    ],
  },
  {
    title: "Education",
    keys: [
      ["degree", "Highest qualification / degree"],
      ["field_of_study", "Field of study"],
      ["school", "Institution attended"],
      ["grade", "Grade / degree class"],
      ["cgpa", "CGPA"],
      ["graduation_year", "Graduation year"],
      ["other_qualifications", "Other qualifications"],
    ],
  },
  {
    title: "Experience",
    keys: [
      ["experience_years", "Experience (years)"],
      ["experience_months", "Experience (months)"],
      ["current_employer", "Current employer"],
      ["current_job_role", "Current job role"],
      ["current_responsibilities", "Job responsibilities (current)"],
      ["previous_employer", "Previous employer"],
      ["previous_job_role", "Previous job role"],
      ["previous_responsibilities", "Job responsibilities (previous)"],
    ],
  },
  {
    title: "Remuneration",
    keys: [
      ["current_salary", "Current salary (per annum)"],
      ["salary_expectation", "Expected salary"],
    ],
  },
  {
    title: "Equal opportunity questions",
    note: "Leave these empty and the extension picks “prefer not to answer” where the form offers it.",
    keys: [
      ["veteran", "Military veteran (Yes/No)"],
      ["disability", "Disability (Yes/No)"],
      ["race", "Race / ethnicity"],
      ["hispanic", "Hispanic or Latino (Yes/No)"],
    ],
  },
  {
    title: "References",
    keys: [
      ["referee1_name", "Referee 1 name"],
      ["referee1_email", "Referee 1 email"],
      ["referee1_phone", "Referee 1 phone"],
      ["referee1_address", "Referee 1 address"],
      ["referee2_name", "Referee 2 name"],
      ["referee2_email", "Referee 2 email"],
      ["referee2_phone", "Referee 2 phone"],
      ["referee2_address", "Referee 2 address"],
    ],
  },
];
const ANSWER_KEYS: [string, string][] = ANSWER_GROUPS.flatMap((g) => g.keys);

const LINK_KEYS = [
  ["linkedin", "LinkedIn URL"],
  ["github", "GitHub URL"],
  ["facebook", "Facebook URL"],
  ["twitter", "X (Twitter) URL"],
  ["website", "Website / portfolio"],
] as const;

export default function AutofillPage() {
  const profile = useQuery<Profile>({ queryKey: qk.profile(), queryFn: () => appFetch("/profile", { _auth: true }) });
  const schema = useQuery<Schema>({
    queryKey: ["autofill", "schema"],
    queryFn: () => appFetch("/autofill/schema", { _auth: true }),
    staleTime: 60_000,
  });

  const client = useQueryClient();
  const [ready, setReady] = React.useState(false);
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [links, setLinks] = React.useState<Record<string, string>>({});
  const [custom, setCustom] = React.useState<Answer[]>([]);
  const [aliasText, setAliasText] = React.useState<Record<string, string>>({});

  // seed the form once the profile lands (adjust-during-render, not an effect:
  // a single render with data beats effect → setState → second render)
  if (profile.data && !ready) {
    const id = profile.data.identity ?? {};
    // education lives in its own table - show the saved row when identity has no answer yet
    const e0 = (profile.data.education ?? [])[0];
    const a: Record<string, string> = {};
    for (const [k] of ANSWER_KEYS) {
      let v: string | undefined = id[k];
      if ((v == null || v === "") && e0) v = k === "school" ? e0.school : k === "degree" ? e0.degree : k === "field_of_study" ? e0.field : v;
      a[k] = v == null ? "" : String(v);
    }
    setAnswers(a);
    setLinks({ ...(id.links ?? {}) });
    setCustom(Array.isArray(id.autofill_answers) ? id.autofill_answers : []);
    const at: Record<string, string> = {};
    for (const [k, v] of Object.entries(profile.data.aliases ?? {})) at[k] = (v as string[]).join(", ");
    setAliasText(at);
    setReady(true);
  }

  const save = useMutation({
    mutationFn: () => {
      const identity: Record<string, unknown> = {};
      for (const [k] of ANSWER_KEYS) identity[k] = (answers[k] ?? "").trim();
      identity.links = links;
      identity.autofill_answers = custom.filter((c) => c.match.trim() && c.answer.trim());
      const aliases: Record<string, string[]> = {};
      for (const [k, raw] of Object.entries(aliasText)) {
        const list = String(raw)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (list.length) aliases[k] = list;
      }
      return appFetch("/profile", { method: "PUT", body: { identity, aliases }, _auth: true });
    },
    meta: { invalidates: [["profile"], ["autofill", "schema"], ["cvs"], ["jobs"], ["analytics"]], errorFallback: "Save failed" },
    onSuccess: () => toast("Saved. The extension uses these on the next fill", "success"),
  });

  /* Resume → answers: parse on the server, fill the DRAFT here, human saves. */
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const base64 = await readBase64(file);
      // the same file is what the extension should attach, so keep it as well
      uploadDocument("resume", file).then(
        () => client.invalidateQueries({ queryKey: qk.documents() }),
        () => toast("Your details were read, but the file itself was not kept. Add it under Files to attach.", "info")
      );
      return appFetch<{ identity: Record<string, string> & { links?: Record<string, string> }; warnings: string[] }>("/autofill/parse-resume", {
        method: "POST",
        body: { filename: file.name, content_base64: base64 },
        _auth: true,
      });
    },
    onSuccess: (data, file) => {
      const { links: importedLinks, ...rest } = data.identity ?? {};
      setAnswers((a) => ({ ...a, ...rest }));
      if (importedLinks) setLinks((l) => ({ ...l, ...importedLinks }));
      const n = [...Object.values(rest), ...Object.values(importedLinks ?? {})].filter((v) => v && String(v).trim()).length;
      toast(`Read ${n} detail${n === 1 ? "" : "s"} from ${file.name}. Check them below, then press Save.`, "success");
      const notes = (data.warnings ?? []).join(" ");
      if (notes) toast(notes, "info");
    },
    meta: { errorFallback: "Couldn’t read that file" },
  });

  const onPickResume = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file after a fix
    if (!file) return;
    if (!/\.(pdf|txt|md|rtf)$/i.test(file.name)) {
      return toast("Only PDF and text files can be read. Add a Word file under Files to attach instead.", "error");
    }
    if (file.size > 3 * 1024 * 1024) {
      return toast("That resume is over 3 MB. Export a smaller PDF and try again.", "error");
    }
    upload.mutate(file);
  };

  if (profile.isPending || !ready) return <Skeleton className="h-[60vh] w-full" />;
  if (profile.error) return <ErrorState error={profile.error} onRetry={() => profile.refetch()} />;

  const aliasKeys = (schema.data?.fields ?? []).filter((f) => !f.key.startsWith("custom.")).map((f) => f.key);

  return (
    <>
      {/* pb clears the phone-only save dock below */}
      <div className="grid gap-5 pb-24 xl:grid-cols-[1fr_320px] xl:pb-0">
        <div className="space-y-5">
        <FilesCard />
        <SavedAnswersCard />

        {/* resume import */}
        <Card className="p-5">
          <Section icon={<Upload className="h-4 w-4" />} title="Fill these details from your resume" />
          <p className="-mt-2 mb-3 text-sm text-muted-foreground">
            JAMS reads your name, contact details, links and education out of it. Check them below, then press <strong>Save details</strong>.
          </p>
          <Label htmlFor="resume-file">Choose your resume (PDF or text, up to 3 MB)</Label>
          <Input
            id="resume-file"
            type="file"
            accept=".pdf,.txt,.md,.rtf"
            disabled={upload.isPending}
            onChange={onPickResume}
            className="mt-1 file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-1.5 file:font-medium file:text-foreground file:text-sm"
          />
          {upload.isPending && <p className="mt-2 text-sm text-muted-foreground">Reading your resume…</p>}
        </Card>

        {/* application answers */}
        <Card className="p-5">
          <Section icon={<Sparkles className="h-4 w-4" />} title="Your details" />
          <p className="-mt-2 mb-4 text-sm text-muted-foreground">
            Every answer here is used as written. Where something is missing, the extension makes a sensible guess and asks you to check it.
          </p>
          {ANSWER_GROUPS.map((g) => (
            <div key={g.title} className="mb-5 last:mb-0">
              <h3 className="mb-2.5 text-sm font-semibold">{g.title}</h3>
              {g.note && <p className="-mt-1.5 mb-2.5 text-xs text-muted-foreground">{g.note}</p>}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {g.keys.map(([k, label]) => (
                  <Field key={k} label={label}>
                    <Input value={answers[k] ?? ""} onChange={(e) => setAnswers({ ...answers, [k]: e.target.value })} />
                  </Field>
                ))}
              </div>
            </div>
          ))}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {LINK_KEYS.map(([k, label]) => (
              <Field key={k} label={label}>
                <Input value={links[k] ?? ""} onChange={(e) => setLinks({ ...links, [k]: e.target.value })} placeholder={`https://${k}.com/…`} />
              </Field>
            ))}
          </div>
        </Card>

        {/* custom Q&A */}
        <Card className="p-5">
          <Section icon={<Plus className="h-4 w-4" />} title="Your own replies" />
          <p className="-mt-2 mb-3 text-sm text-muted-foreground">
            When a question contains your words, your reply is used exactly as you wrote it. For example, <strong>how did you hear about this job</strong> → <strong>LinkedIn</strong>.
          </p>
          <div className="space-y-2">
            {custom.map((c, i) => (
              <div key={i} className="flex flex-wrap items-end gap-2">
                <Field label="When the question contains" className="min-w-[220px] flex-1">
                  <Input
                    value={c.match}
                    placeholder="e.g. require sponsorship for employment visa"
                    onChange={(e) => setCustom(custom.map((x, j) => (j === i ? { ...x, match: e.target.value } : x)))}
                  />
                </Field>
                <Field label="Answer with" className="min-w-[180px] flex-1">
                  <Input
                    value={c.answer}
                    placeholder="e.g. No"
                    onChange={(e) => setCustom(custom.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))}
                  />
                </Field>
                <button
                  className="mb-1 grid h-9 w-9 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:text-destructive"
                  onClick={() => setCustom(custom.filter((_, j) => j !== i))}
                  aria-label="Remove answer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {custom.length === 0 && <InlineBanner tone="info" title="No replies yet">Add one for any question you answer on every application.</InlineBanner>}
          </div>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => setCustom([...custom, { match: "", answer: "" }])}>
            <Plus className="h-3.5 w-3.5" /> Add reply
          </Button>
        </Card>

        {/* aliases */}
        <Card className="p-5">
          <Section icon={<ShieldCheck className="h-4 w-4" />} title="Other names for a field" />
          <p className="-mt-2 mb-3 text-sm text-muted-foreground">
            If a form uses a name the extension does not recognise, add it here. Separate several with commas.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {aliasKeys.map((k) => (
              <Field key={k} label={k.replace(/^(identity|posting)\./, "").replace(/[_.]/g, " ")}>
                <Input
                  value={aliasText[k] ?? ""}
                  placeholder="comma, separated, alternatives"
                  onChange={(e) => setAliasText({ ...aliasText, [k]: e.target.value })}
                />
              </Field>
            ))}
            {aliasKeys.length === 0 && <p className="text-sm text-muted-foreground">These could not be loaded. Everything else on this page still saves.</p>}
          </div>
        </Card>
      </div>

      {/* side rail */}
      <div className="space-y-5">
        <Card className="sticky top-24 p-5">
          <Button className="w-full" onClick={() => save.mutate()} disabled={save.isPending}>
            <Save className="h-4 w-4" /> {save.isPending ? "Saving…" : "Save details"}
          </Button>
          <ul className="mt-4 list-disc space-y-2 pl-4 text-xs text-muted-foreground">
            <li>The extension fills the whole form, then shows you what it guessed.</li>
            <li>Passwords, cards, BVN, NIN and codes are never filled or stored.</li>
            <li>It never submits. You press apply yourself.</li>
          </ul>
        </Card>
        </div>
      </div>

      {/* Phones: ~70 fields make this page ~10 screens deep, so the primary action
          rides the bottom of the viewport instead of hiding at the very end.
          Portalled out of <main>, whose route-fade transform would otherwise become
          its containing block. */}
      <Portal>
        <div className="fixed inset-x-0 bottom-[var(--tabbar)] z-20 border-t border-border bg-card/95 px-4 py-3 backdrop-blur-md xl:hidden">
          <Button className="w-full" onClick={() => save.mutate()} disabled={save.isPending}>
            <Save className="h-4 w-4" /> {save.isPending ? "Saving…" : "Save details"}
          </Button>
        </div>
      </Portal>
    </>
  );
}

function Section({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <h2 className="eyebrow mb-4 flex items-center gap-2">
      <span className="text-primary">{icon}</span>
      {title}
    </h2>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}
