import { useState } from "react";
import { AuthLayout } from "../layout/adapter/presentation/AuthLayout";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import type { Actor } from "../shared/domain/types";
import { SessionCreateForm } from "./adapter/presentation/SessionCreateForm";
import { TwoFactorChallengeForm } from "./adapter/presentation/TwoFactorChallengeForm";

export function SessionCreatePage({
  onSignIn,
}: {
  onSignIn: (actor: Actor) => void;
}) {
  const login = useMutation<{ email: string; password: string }>(
    async (input) => {
      const result = await apiRequest<
        Actor | { step: "two_factor"; challengeToken: string }
      >("POST", "/api/auth/login", input);
      if ("step" in result) {
        setChallenge(result.challengeToken);
      } else {
        onSignIn(result);
      }
      return null;
    },
  );
  const [challenge, setChallenge] = useState<string | null>(null);
  const secondFactor = useMutation<{ code?: string; recoveryCode?: string }>(
    async (input) => {
      onSignIn(
        await apiRequest<Actor>("POST", "/api/auth/two-factor", {
          challengeToken: challenge,
          ...input,
        }),
      );
      return null;
    },
  );
  return (
    <AuthLayout title="ログイン">
      {challenge ? (
        <TwoFactorChallengeForm
          pending={secondFactor.pending}
          failure={secondFactor.failure}
          onSubmit={secondFactor.submit}
        />
      ) : (
        <SessionCreateForm
          pending={login.pending}
          failure={login.failure}
          onSubmit={login.submit}
        />
      )}
    </AuthLayout>
  );
}
