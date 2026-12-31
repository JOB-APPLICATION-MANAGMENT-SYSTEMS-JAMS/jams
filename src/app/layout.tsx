import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

// One humanist sans carries the whole product, exactly like the reference.
// JetBrains Mono stays for the few places that print machine-shaped text
// (keyboard hints, code, IDs); it never sets a heading or body sentence.
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: { default: "JAMS", template: "%s | JAMS" },
  description: "Personal, human-in-the-loop command centre for a high-volume job hunt: discovery, tracker, CV studio, cold email, streaks and honest analytics.",
  applicationName: "JAMS",
  icons: {
    apple: "/pwa-icon-192.png",
  },
  appleWebApp: {
    capable: true,
    title: "JAMS",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1216" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // data-scroll-behavior tells Next's router we opted into the CSS smooth scroll,
  // so it can suspend it during route transitions instead of warning about it
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className={`${jakarta.variable} ${jetbrains.variable} min-h-dvh bg-background font-sans text-foreground antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
