import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { emailEnabled } from "@/lib/auth";

export const metadata: Metadata = { title: "Reset password · NextAid" };

export default function ForgotPasswordPage() {
  if (!emailEnabled) redirect("/sign-in");
  return <AuthForm mode="forgot" next="/workouts" />;
}
