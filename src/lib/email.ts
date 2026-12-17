/**
 * Whether confirmation and reset emails can go out. Signing in with an email
 * and password is only offered when they can (src/lib/auth.ts).
 * EMAIL_TO_CONSOLE=true prints them in the server's terminal, for testing:
 * never set it on a hosted server, where sign-in links would end up in the logs.
 */
export function canSendEmail(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM) || process.env.EMAIL_TO_CONSOLE === "true";
}

/** Sends a plain-text email through Resend. */
export async function sendEmail({ to, subject, text }: { to: string; subject: string; text: string }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) {
    if (!canSendEmail()) throw new Error("Email isn't set up: RESEND_API_KEY and EMAIL_FROM are required");
    console.log(`\n[email to ${to}] ${subject}\n${text}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, text }),
  });
  if (!res.ok) throw new Error(`Sending email failed (${res.status})`);
}
