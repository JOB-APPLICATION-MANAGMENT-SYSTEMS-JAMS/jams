"use client";

import * as React from "react";
import { appFetch } from "@/lib/api";
import { toast } from "@/hooks/use-toast";

/** Boards answer at their own pace, so results are read again a few times as they arrive. */
const LOOK_AGAIN = [4_000, 9_000, 16_000, 25_000];

export function useBoardRefresh(onResults: () => void) {
  const [refreshing, setRefreshing] = React.useState(false);
  const timers = React.useRef<ReturnType<typeof setTimeout>[]>([]);
  const latest = React.useRef(onResults);
  React.useEffect(() => {
    latest.current = onResults;
  });
  React.useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await appFetch("/jobs/refresh", { method: "POST", body: {}, _auth: true });
    } catch {
      setRefreshing(false);
      return toast("The job boards could not be searched. Try again in a moment.", "error");
    }
    timers.current.forEach(clearTimeout);
    timers.current = LOOK_AGAIN.map((after, i) =>
      setTimeout(() => {
        latest.current();
        if (i === LOOK_AGAIN.length - 1) setRefreshing(false);
      }, after)
    );
  };
  return { refreshing, refresh };
}
