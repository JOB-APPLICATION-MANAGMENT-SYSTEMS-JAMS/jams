"use client";

/** One broken view never takes the navigation with it: the shell stays, this explains. */
import * as React from "react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  React.useEffect(() => console.error(error), [error]);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-20 text-center">
      <h1 className="text-xl font-bold">This page stopped working</h1>
      <p className="mt-2 text-sm text-muted-foreground">Your data is safe. Load the page again, and if it keeps happening, try another section for now.</p>
      <Button className="mt-5" onClick={reset}>
        Load it again
      </Button>
      {error.digest && <p className="mt-4 text-xs text-muted-foreground">Reference {error.digest}</p>}
    </div>
  );
}
