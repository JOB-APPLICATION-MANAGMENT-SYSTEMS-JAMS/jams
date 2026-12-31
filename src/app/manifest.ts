import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    // the address first installs were made with: changing it would orphan them
    id: "/dashboard",
    name: "JAMS - Job Application Management System",
    short_name: "JAMS",
    description: "Your job search command centre.",
    start_url: "/discover",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    background_color: "#f5f6f8",
    theme_color: "#f5f6f8",
    categories: ["productivity", "business"],
    shortcuts: [
      { name: "Tracker", url: "/tracker" },
      { name: "Find roles", url: "/discover/roles" },
      { name: "Save a job", url: "/capture" },
    ],
    icons: [
      {
        src: "/pwa-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/pwa-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
