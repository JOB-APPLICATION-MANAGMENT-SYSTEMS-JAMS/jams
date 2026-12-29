"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Award, BriefcaseBusiness, HardHat, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { appFetch } from "@/lib/api";
import type { ProProfile } from "@/features/higher-as/types";
import { AutoSummary, CredentialStatusBadge, dateOrDash, dayRate, RatingBlock, VerificationNote } from "@/features/higher-as/ui";
import { Badge, Card, Skeleton, buttonClass } from "@/components/ui/base";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader, PageShell } from "@/components/ui/layout";
import { fmt } from "@/lib/utils";

type PublicProfile = Omit<
  ProProfile,
  "user_id" | "saved" | "is_owner" | "can_review" | "reviewable_engagement" | "my_review" | "is_admin"
>;

export default function PublicPortfolioPage() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id ?? "");
  const portfolio = useQuery<PublicProfile>({
    queryKey: ["higher-as", "public", id],
    queryFn: () => appFetch(`/higher-as/public/${encodeURIComponent(id)}`, { _auth: false }),
    enabled: !!id,
    staleTime: 60_000,
  });

  if (portfolio.isPending) {
    return <PageShell><Skeleton className="h-36 w-full" /><Skeleton className="h-64 w-full" /></PageShell>;
  }
  if (portfolio.error || !portfolio.data) {
    return <PageShell><ErrorState error={portfolio.error} onRetry={() => portfolio.refetch()} /></PageShell>;
  }

  const profile = portfolio.data;
  const rate = dayRate(profile.day_rate_min, profile.day_rate_max, profile.currency);
  const verified = profile.credentials.filter((credential) => credential.status === "verified");

  return (
    <PageShell>
      <Link href="/" className="inline-flex items-center gap-2 text-sm font-extrabold tracking-tight text-foreground">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-ember/15 text-ember-deep dark:text-ember-soft">J</span>
        JAMS <span className="text-xs font-medium text-muted-foreground">Higher As</span>
      </Link>
      <PageHeader
        eyebrow="JAMS · vocational portfolio"
        icon={<HardHat className="h-3.5 w-3.5" />}
        title={profile.display_name}
        description={profile.headline || `${profile.trade_label}${profile.city ? ` · ${profile.city}` : ""}`}
        actions={<Link className={buttonClass("azure", "sm")} href={`/auth/login?redirect=${encodeURIComponent(`/higher-as/${profile.id}`)}`}>Sign in to contact</Link>}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,0.8fr)]">
        <div className="space-y-5">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start gap-3">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-ember/15 font-display text-lg font-extrabold text-ember-deep dark:text-ember-soft">
                {profile.display_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-xl font-extrabold">{profile.display_name}</h1>
                  {profile.available && <Badge tone="mint">Available</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{profile.trade_label}{profile.city ? ` · ${profile.city}` : ""}{profile.years_experience != null ? ` · ${profile.years_experience} years` : ""}</p>
                {(profile.service_area || rate) && <p className="mt-1 text-xs text-muted-foreground">{[profile.service_area && `Covers ${profile.service_area}`, rate].filter(Boolean).join(" · ")}</p>}
              </div>
            </div>
            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">{profile.summary || "This professional has not added an introduction yet."}</p>
            <p className="mt-3 border-t border-border pt-3 text-[11px] text-muted-foreground">This introduction and skill list are self-declared by the professional.</p>
          </Card>

          <section aria-labelledby="portfolio-projects">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="portfolio-projects" className="eyebrow flex items-center gap-1.5"><BriefcaseBusiness className="h-3.5 w-3.5" /> Projects and services</h2>
              <span className="text-[11px] text-muted-foreground">{profile.posts.length} item{profile.posts.length === 1 ? "" : "s"}</span>
            </div>
            {profile.posts.length === 0 ? (
              <EmptyState title="No projects published" description="This professional has not shared work samples yet." />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {profile.posts.map((post) => {
                  const before = post.images.filter((image) => image.stage === "before");
                  const after = post.images.filter((image) => image.stage === "after");
                  const gallery = post.images.filter((image) => image.stage === "gallery");
                  return (
                    <Card key={post.id} className="overflow-hidden">
                      {(before.length > 0 || after.length > 0) && (
                        <div className="grid grid-cols-2 gap-1">
                          {[{ image: before[0], label: "Before" }, { image: after[0], label: "After" }].map(({ image, label }) => (
                            <figure key={label} className="min-w-0">
                              {image ? (
                                <div role="img" aria-label={`${label} photo for ${post.title}`} className="h-36 bg-cover bg-center" style={{ backgroundImage: `url("${image.url}")` }} />
                              ) : (
                                <div className="grid h-36 place-items-center bg-muted text-[11px] text-muted-foreground">No {label.toLowerCase()} photo</div>
                              )}
                              <figcaption className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</figcaption>
                            </figure>
                          ))}
                        </div>
                      )}
                      {before.length === 0 && after.length === 0 && post.image_url && (
                        <div role="img" aria-label={`Work sample: ${post.title}`} className="h-40 bg-cover bg-center" style={{ backgroundImage: `url("${post.image_url}")` }} />
                      )}
                      <div className="space-y-2 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-sm font-bold">{post.title}</h3>
                          <Badge tone="neutral" className="shrink-0 capitalize">{post.kind}</Badge>
                        </div>
                        {post.body && <p className="text-[13px] leading-relaxed text-muted-foreground">{post.body}</p>}
                        {post.auto_summary && <AutoSummary text={post.auto_summary} />}
                        {gallery.length > 0 && (
                          <div className="grid grid-cols-3 gap-1">
                            {gallery.map((image) => (
                              <div key={image.id} role="img" aria-label={`Additional photo for ${post.title}`} className="h-20 rounded-lg bg-cover bg-center" style={{ backgroundImage: `url("${image.url}")` }} />
                            ))}
                          </div>
                        )}
                        {post.tags.length > 0 && <p className="text-[11px] text-muted-foreground">{post.tags.join(" · ")}</p>}
                        <p className="text-[10px] text-muted-foreground">{fmt.date(post.created_at)}</p>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          <Card className="p-4 sm:p-5">
            <h2 className="eyebrow flex items-center gap-1.5"><Award className="h-3.5 w-3.5" /> Customer feedback</h2>
            <div className="mt-3"><RatingBlock rating={profile.rating} /></div>
            {profile.reviews.length === 0 ? <p className="mt-3 text-xs text-muted-foreground">No customer reviews yet.</p> : (
              <ul className="mt-4 space-y-3">
                {profile.reviews.filter((review) => !review.hidden).map((review) => (
                  <li key={review.id} className="border-t border-border pt-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold">{review.customer_name}</span>
                      <span className="text-muted-foreground">{review.rating}/5 · {review.verified ? "confirmed job" : "unverified feedback"}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed">{review.body}</p>
                    {review.response && <p className="mt-2 border-l-2 border-ember/50 pl-2 text-xs text-muted-foreground">Professional&apos;s reply: {review.response}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <aside className="space-y-4">
          <Card className="p-4">
            <h2 className="eyebrow">Self-declared skills</h2>
            {profile.specializations.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">No specializations listed.</p> : (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {profile.specializations.map((skill) => <Badge key={skill} tone="neutral">{skill}</Badge>)}
              </div>
            )}
            <p className="mt-3 text-[10px] text-muted-foreground">Skills listed here are claims by the professional, not JAMS verification.</p>
          </Card>

          <Card className="p-4">
            <h2 className="eyebrow flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> JAMS competency</h2>
            {profile.competency ? (
              <>
                <p className="mt-2 font-display text-3xl font-extrabold">{profile.competency.score}<span className="text-sm text-muted-foreground"> / 100</span></p>
                <p className="text-[11px] text-muted-foreground">AI assessment {profile.competency.ai_score}/100 · independent expert {profile.competency.expert_score}/100</p>
                <p className="mt-2 text-xs leading-relaxed">{profile.competency.expert_note}</p>
                <p className="mt-2 text-[10px] text-muted-foreground">{profile.competency.methodology}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">Expert reviewed {dateOrDash(profile.competency.reviewed_at)}</p>
              </>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">No independently reviewed competency rating yet. An AI assessment alone is not displayed as proof of professional competence.</p>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="eyebrow">Submitted qualifications</h2>
            {profile.credentials.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">No credentials submitted.</p> : (
              <ul className="mt-3 space-y-2">
                {profile.credentials.map((credential) => (
                  <li key={credential.id} className="rounded-xl border border-border p-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div><p className="text-xs font-semibold">{credential.title}</p><p className="text-[10px] text-muted-foreground">{[credential.issuer, credential.kind].filter(Boolean).join(" · ")}</p></div>
                      <CredentialStatusBadge status={credential.status} />
                    </div>
                    {credential.reviewed_at && <p className="mt-1 text-[10px] text-muted-foreground">Reviewed {dateOrDash(credential.reviewed_at)}</p>}
                  </li>
                ))}
              </ul>
            )}
            {verified.length > 0 && <VerificationNote className="mt-3 border-t border-border pt-2.5" />}
          </Card>

          {(profile.city || profile.service_area) && (
            <Card className="flex items-start gap-2 p-4 text-xs text-muted-foreground">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{[profile.city, profile.service_area].filter(Boolean).join(" · ")}</span>
            </Card>
          )}
          <Card className="p-4 text-xs text-muted-foreground">
            <Sparkles className="mb-2 h-4 w-4 text-ember-deep dark:text-ember-soft" />
            Assessment results, independent expert evaluation, customer reviews, and submitted credentials are separate signals. None guarantees a future job outcome.
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}
