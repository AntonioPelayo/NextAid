import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { emailEnabled, googleEnabled } from "@/lib/auth";
import { signUpIsOpen } from "@/lib/invites";
import { safeNext } from "@/lib/authRules";
import { getUser } from "@/lib/session";

export const metadata: Metadata = { title: "Create account · NextAid" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { next, error } = await searchParams;
  if (await getUser()) redirect(safeNext(next));
  return (
    <AuthForm
      mode="sign-up"
      next={safeNext(next)}
      googleEnabled={googleEnabled}
      emailEnabled={emailEnabled}
      inviteOnly={!signUpIsOpen()}
      urlError={typeof error === "string" ? error : undefined}
    />
  );
}
