import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/app/auth-card";
import { PlatformResetPasswordForm } from "@/features/platform/platform-password-forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Page() {
  return (
    <AuthCard title="Choose a new password" description="For the platform owner account.">
      <Suspense>
        <PlatformResetPasswordForm />
      </Suspense>
    </AuthCard>
  );
}
