/**
 * Sends a plain-text email through Resend. Without RESEND_API_KEY, development
 * prints the message in the server's terminal instead; production refuses, so
 * sign-in links never end up in its logs (EMAIL_TO_CONSOLE=true overrides that
 * for local production builds).
 */
export async function sendEmail({ to, subject, text }: { to: string; subject: string; text: string }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) {
    if (process.env.NODE_ENV === "production" && process.env.EMAIL_TO_CONSOLE !== "true") {
      throw new Error("Email isn't set up: RESEND_API_KEY and EMAIL_FROM are required");
    }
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
