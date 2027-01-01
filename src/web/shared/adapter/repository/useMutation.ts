import { useCallback, useState } from "react";

import type { FormFailure } from "../../domain/types";

export function useMutation<Input>(
  run: (input: Input) => Promise<string | null>,
) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<FormFailure | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const submit = useCallback(
    async (input: Input) => {
      setPending(true);
      setFailure(null);
      setMessage(null);
      try {
        setMessage(await run(input));
      } catch (error) {
        const apiError =
          error !== null &&
          typeof error === "object" &&
          "rows" in error &&
          Array.isArray(error.rows)
            ? error.rows
            : [];
        setFailure({
          message: error instanceof Error ? error.message : String(error),
          rows: apiError,
        });
      } finally {
        setPending(false);
      }
    },
    [run],
  );
  return { pending, failure, message, submit };
}
