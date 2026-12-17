import type { Metadata } from "next";
import AuthForm from "@/components/AuthForm";

// The token in the address is enough to take over the account until it's used.
export const metadata: Metadata = { title: "New password · NextAid", referrer: "no-referrer" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { token } = await searchParams;
  return typeof token === "string" ? (
    <AuthForm mode="reset" next="/workouts" token={token} />
  ) : (
    <AuthForm mode="forgot" next="/workouts" urlError="invalid_token" />
  );
}
