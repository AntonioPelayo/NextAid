// Who may create an account. INVITED_EMAILS is a comma-separated list, or `*`
// for open sign-up. Unset, sign-up is closed in production and open in development.

type Env = { invited?: string; isProduction: boolean };
const fromEnv = (): Env => ({
  invited: process.env.INVITED_EMAILS,
  isProduction: process.env.NODE_ENV === "production",
});

export function signUpIsOpen({ invited, isProduction } = fromEnv()): boolean {
  return invited?.trim() ? invited.trim() === "*" : !isProduction;
}

export function canSignUp(email: string | null | undefined, env = fromEnv()): boolean {
  if (signUpIsOpen(env)) return true;
  const list = (env.invited ?? "").split(",").map((e) => e.trim().toLowerCase());
  return Boolean(email?.trim()) && list.includes(email!.trim().toLowerCase());
}
