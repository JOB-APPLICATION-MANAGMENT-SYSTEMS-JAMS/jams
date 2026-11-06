import { redirect } from "next/navigation";

/**
 * The dashboard and the tracker were two readings of the same rows: a KPI wall in
 * one, the pipeline board in the other, both claiming to be the home screen.
 * Discover is the home surface now. Old links, bookmarks and the `g d` chord keep
 * working through this redirect.
 */
export default function DashboardPage() {
  redirect("/discover");
}
