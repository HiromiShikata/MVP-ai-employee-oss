import { useState } from "react";
import { PageHeading } from "../shared/adapter/presentation/PageHeading";
import { apiRequest } from "../shared/adapter/repository/apiClient";
import { useMutation } from "../shared/adapter/repository/useMutation";
import type { Actor } from "../shared/domain/types";
import { PasswordChangeForm } from "./adapter/presentation/PasswordChangeForm";
import { ProfileForm } from "./adapter/presentation/ProfileForm";
import { TwoFactorSettings } from "./adapter/presentation/TwoFactorSettings";

export function ProfilePage({
  actor,
  onActorChange,
}: {
  actor: Actor;
  onActorChange: (actor: Actor) => void;
}) {
  const [setup, setSetup] = useState<{
    secret: string;
    otpauthUri: string;
  } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const profile = useMutation<string>(async (name) => {
    onActorChange(await apiRequest<Actor>("PUT", "/api/profile", { name }));
    return "保存しました";
  });
  const password = useMutation<{
    currentPassword: string;
    newPassword: string;
  }>(async (input) => {
    await apiRequest("PUT", "/api/profile/password", input);
    return "パスワードを変更しました";
  });
  const uploadPhoto = useMutation<File>(async (file) => {
    const form = new FormData();
    form.append("file", file);
    await apiRequest("PUT", "/api/profile/photo", form);
    return null;
  });
  const twoFactor = useMutation<{
    action: "confirm" | "disable";
    code: string;
  }>(async (input) => {
    if (input.action === "confirm") {
      const result = await apiRequest<{ recoveryCodes: string[] }>(
        "POST",
        "/api/profile/two-factor/confirm",
        { code: input.code },
      );
      setRecoveryCodes(result.recoveryCodes);
      setSetup(null);
      return `有効にしました。リカバリーコード: ${result.recoveryCodes.join(" ")}`;
    }
    await apiRequest("DELETE", "/api/profile/two-factor", { code: input.code });
    return "無効にしました";
  });
  return (
    <>
      <PageHeading title="プロフィール" />
      <ProfileForm
        name={actor.name}
        email={actor.email}
        pending={profile.pending}
        failure={profile.failure}
        message={profile.message}
        onSubmit={profile.submit}
        onPhotoChange={uploadPhoto.submit}
      />
      <PasswordChangeForm
        pending={password.pending}
        failure={password.failure}
        message={password.message}
        onSubmit={password.submit}
      />
      <TwoFactorSettings
        setup={setup}
        pending={twoFactor.pending}
        failure={twoFactor.failure}
        message={twoFactor.message}
        recoveryCodes={recoveryCodes}
        onStart={async () => {
          try {
            setSetup(
              await apiRequest<{ secret: string; otpauthUri: string }>(
                "POST",
                "/api/profile/two-factor/setup",
              ),
            );
          } catch {
            return;
          }
        }}
        onConfirm={(code) => twoFactor.submit({ action: "confirm", code })}
        onDisable={(code) => twoFactor.submit({ action: "disable", code })}
      />
    </>
  );
}
