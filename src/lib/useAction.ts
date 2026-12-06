"use client";

import { useCallback, useState } from "react";
import { errorMessage } from "./errors";

/**
 * Wraps a mutation call with pending and error state, so buttons can show
 * progress, disable themselves and surface the server's message.
 */
export function useAction<Args extends unknown[], Result>(fn: (...args: Args) => Promise<Result>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Resolves true if the call succeeded; otherwise `error` holds a readable message. */
  const run = useCallback(
    async (...args: Args): Promise<boolean> => {
      setPending(true);
      setError(null);
      try {
        await fn(...args);
        return true;
      } catch (e) {
        setError(errorMessage(e));
        return false;
      } finally {
        setPending(false);
      }
    },
    [fn],
  );

  return { run, pending, error, setError };
}
