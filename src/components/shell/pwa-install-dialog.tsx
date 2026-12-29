"use client";

import * as React from "react";
import { Download, Smartphone, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/base";

type InstallChoice = { outcome: "accepted" | "dismissed"; platform: string };

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
}

export function PwaInstallDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [installPrompt, setInstallPrompt] = React.useState<BeforeInstallPromptEvent | null>(null);
  const [appInstalled, setAppInstalled] = React.useState(false);
  const [isInstalling, setIsInstalling] = React.useState(false);
  const [error, setError] = React.useState("");
  const isInstalled =
    appInstalled ||
    (typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true));
  const isIos =
    typeof navigator !== "undefined" &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

  React.useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setAppInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) return;
    setError("");
    setIsInstalling(true);
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") setAppInstalled(true);
    } catch (installError) {
      console.error("Unable to start the JAMS installation prompt.", installError);
      setError("The install prompt could not be opened. Try your browser's install option instead.");
    } finally {
      setIsInstalling(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} label="Download JAMS" className="max-w-md">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-ember/15 text-ember-deep dark:text-ember-soft">
          <Smartphone className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold">Download JAMS</p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Add JAMS to your device. Previously opened public professional portfolios can be viewed offline; private account information and actions stay online.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-5 rounded-2xl border border-border bg-muted/50 p-4 text-sm leading-relaxed text-muted-foreground">
        {isInstalled ? (
          <p role="status" className="font-medium text-foreground">JAMS is already installed on this device.</p>
        ) : installPrompt ? (
          <p>Select <strong className="text-foreground">Install app</strong> to add JAMS to your device.</p>
        ) : isIos ? (
          <p>
            In Safari, tap <strong className="text-foreground">Share</strong>, then{" "}
            <strong className="text-foreground">Add to Home Screen</strong>.
          </p>
        ) : (
          <p>
            Open your browser menu and choose <strong className="text-foreground">Install app</strong> or{" "}
            <strong className="text-foreground">Add to Home Screen</strong>.
          </p>
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onClose}>
          {isInstalled ? "Done" : "Close"}
        </Button>
        {installPrompt && !isInstalled && (
          <Button size="sm" onClick={() => void install()} disabled={isInstalling}>
            <Download className="h-4 w-4" />
            {isInstalling ? "Opening…" : "Install app"}
          </Button>
        )}
      </div>
    </Modal>
  );
}
