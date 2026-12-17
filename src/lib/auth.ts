import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { canSendEmail, sendEmail } from "@/lib/email";
import { MIN_PASSWORD_LENGTH } from "@/lib/authRules";
import { canSignUp } from "@/lib/invites";
import { prisma } from "@/lib/prisma";

// Accounts: Google once its credentials are set, and email and password once
// emails can be sent (see .env.example).
// BETTER_AUTH_URL and BETTER_AUTH_SECRET are required in production.

const google =
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET }
    : null;

export const googleEnabled = google != null;
export const emailEnabled = canSendEmail();

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "sqlite" }),
  session: { expiresIn: 60 * 60 * 24 * 60 },
  emailAndPassword: {
    enabled: emailEnabled,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your NextAid password",
        text: `Choose a new password:\n\n${url}\n\nThe link works for one hour. If you didn't ask for this, ignore this email.`,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true, // a lost or expired link is replaced by signing in again
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Confirm your email for NextAid",
        text: `Confirm your email to finish creating your NextAid account:\n\n${url}\n\nThe link works for one hour. If you didn't sign up, ignore this email.`,
      });
    },
  },
  socialProviders: google ? { google } : {},
  account: {
    accountLinking: {
      // Someone could sign up with an address that isn't theirs and wait for
      // its owner to arrive through Google. Only join accounts whose email was confirmed.
      requireLocalEmailVerified: true,
    },
  },
  user: {
    // Runs for new accounts from both email and Google. Google shows the message; for email the
    // answer looks like any other sign-up (see AuthForm), so it can't be used to probe the list.
    validateUserInfo: ({ user, source }) => {
      if (source.action === "create-user" && !canSignUp(user.email)) {
        return {
          error: "not_invited",
          errorDescription: "NextAid is invite-only for now, and this email isn't on the list.",
        };
      }
    },
  },
  onAPIError: { errorURL: "/sign-in" },
  rateLimit: { storage: "database" },
  plugins: [nextCookies()], // must be last
});
