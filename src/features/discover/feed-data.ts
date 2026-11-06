/**
 * Seeded feed content for the redesigned Discover surface.
 *
 * The community feed (problems, open roles, finished work and testimonials) has
 * no backend table yet, so it ships as clearly-typed demo rows - the same call
 * the events and platform-job pages already make. Profile identity, matched
 * roles and events on the same screen stay live.
 */
export type FeedPostKind = "problem" | "role" | "work" | "testimonial";

export type FeedPost = {
  id: string;
  kind: FeedPostKind;
  author: string;
  authorRole?: string;
  avatarTone: "orange" | "sand" | "green" | "slate";
  meta: string;
  status?: { label: string; tone: "urgent" | "open" };
  title: string;
  body: string;
  media?: { kind: "images"; count: number } | { kind: "video" };
  tags: string[];
  likes: number;
  comments: number;
  shares: number;
  saved?: boolean;
  cta: { label: string; href: string; variant: "primary" | "outline" };
};

export const FEED_POSTS: FeedPost[] = [
  {
    id: "problem-burst-pipe",
    kind: "problem",
    author: "Amaka Obi",
    authorRole: "Hirer",
    avatarTone: "orange",
    meta: "Posted 2 hours ago · Port Harcourt",
    status: { label: "Urgent", tone: "urgent" },
    title: "Burst pipe under the kitchen sink, need a plumber today",
    body: "Water is leaking behind the cabinet. I need someone who can come this afternoon and fix the joint properly.",
    media: { kind: "images", count: 4 },
    tags: ["Plumber", "GRA Phase 2"],
    likes: 24,
    comments: 8,
    shares: 2,
    cta: { label: "Apply Now", href: "/discover/problems", variant: "primary" },
  },
  {
    id: "role-industrial-electrician",
    kind: "role",
    author: "Carveo HR Team",
    authorRole: "Verified Company",
    avatarTone: "sand",
    meta: "Open role · Warri, Delta State",
    title: "Industrial Electrician, 6-month contract",
    body: "Maintenance and installation work on a live site. Verified certificates required.",
    tags: ["Electrician", "Contract", "₦100k - ₦200k"],
    likes: 41,
    comments: 12,
    shares: 5,
    saved: true,
    cta: { label: "Apply Now", href: "/discover/roles", variant: "primary" },
  },
  {
    id: "work-solar-inverter",
    kind: "work",
    author: "Chidibe",
    authorRole: "Verified",
    avatarTone: "green",
    meta: "Finished work · Abuja",
    title: "Installing a solar inverter, start to finish",
    body: "A walkthrough of the wiring, safety checks and final test on a home install.",
    media: { kind: "video" },
    tags: ["Solar Installer", "Home Install"],
    likes: 123,
    comments: 23,
    shares: 9,
    saved: true,
    cta: { label: "Hire Chidi", href: "/discover/roles", variant: "primary" },
  },
  {
    id: "testimonial-rewiring",
    kind: "testimonial",
    author: "Tunde Bello",
    avatarTone: "orange",
    meta: "Testimonial · Ikeja, Lagos",
    title: "Three-phase rewiring finished on schedule",
    body: "Clean work, clear communication, and the inspection passed first time. Would hire again.",
    media: { kind: "images", count: 2 },
    tags: ["Verified", "Electrician"],
    likes: 24,
    comments: 8,
    shares: 2,
    cta: { label: "View Profile", href: "/discover/roles?mode=people", variant: "outline" },
  },
];

export const MATCHED_ROLES = [
  { title: "Industrial Electrician", meta: "Warri · Contract" },
  { title: "Software Engineer", meta: "Port Harcourt · Full-time" },
  { title: "Solar Technician", meta: "Lagos · Contract" },
];

/** Rail event, flattened so the sidebar does not depend on the events API. */
export type RailEvent = {
  id: string;
  label: string;
  title: string;
  date: string;
  city: string;
  status: string;
  tone: "green" | "orange";
};

export const FALLBACK_RAIL_EVENTS: RailEvent[] = [
  { id: "rail-1", label: "Training", title: "Solar Installation Workshop", date: "Sat 14 Nov · 10:00 AM", city: "Port Harcourt", status: "Free", tone: "green" },
  { id: "rail-2", label: "Program", title: "Apprenticeship Program Intake", date: "Tue 24 Nov · 9:00 AM", city: "Lagos", status: "Open", tone: "orange" },
  { id: "rail-3", label: "Training", title: "Electrical Safety Certification", date: "Tue 3 Dec · 10:00 AM", city: "Abuja", status: "₦15,000", tone: "orange" },
];

export const PROFILE_FALLBACK = {
  name: "Emeka Nwosu",
  trade: "Electrician",
  city: "Port Harcourt",
  matches: 12,
  saved: 5,
  rating: 4.8,
  strength: 80,
};
