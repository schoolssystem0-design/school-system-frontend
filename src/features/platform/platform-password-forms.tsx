"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Field } from "@/components/app/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NewPasswordFields } from "@/features/auth/password-forms";
import { errorMessage } from "@/lib/api/client";
import { platform } from "@/lib/api/endpoints";

const signInLink = <Link href="/platform/sign-in" />;

/** Super admin "forgot password": the same message for any address, so it never reveals which accounts exist. */
export function PlatformForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const send = useMutation({ mutationFn: () => platform.requestPasswordReset(email.trim()) });
  if (send.isSuccess) {
    return (
      <div className="flex flex-col gap-4">
        <Alert role="status">
          <AlertDescription>
            If that address belongs to the platform owner, a reset link is on its way. It is valid for 30 minutes.
          </AlertDescription>
        </Alert>
        <Button render={signInLink}>Back to sign in</Button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      {send.error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{errorMessage(send.error)}</AlertDescription>
        </Alert>
      )}
      <Field id="pf-email" label="Email">
        <Input id="pf-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)}
          required autoFocus />
      </Field>
      <Button type="submit" disabled={send.isPending}>
        {send.isPending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}

export function PlatformResetPasswordForm() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const save = useMutation({ mutationFn: () => platform.confirmPasswordReset(token, password) });
  if (save.isSuccess) {
    return (
      <div className="flex flex-col gap-4">
        <Alert role="status">
          <AlertDescription>Your password has been changed. Sign in with your new password.</AlertDescription>
        </Alert>
        <Button render={signInLink}>Go to sign in</Button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (password === confirm) save.mutate();
      }}
    >
      {!token && (
        <Alert variant="destructive">
          <AlertDescription>This link is incomplete. Open the full link from your email.</AlertDescription>
        </Alert>
      )}
      {save.error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{errorMessage(save.error)}</AlertDescription>
        </Alert>
      )}
      <NewPasswordFields min={12} password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} />
      <Button type="submit" disabled={save.isPending || !token}>
        {save.isPending ? "Saving…" : "Change password"}
      </Button>
    </form>
  );
}
