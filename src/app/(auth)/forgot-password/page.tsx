import type { Metadata } from "next";
import AuthForm from "@/components/AuthForm";

export const metadata: Metadata = { title: "Reset password · NextAid" };

export default function ForgotPasswordPage() {
  return <AuthForm mode="forgot" next="/workouts" />;
}
