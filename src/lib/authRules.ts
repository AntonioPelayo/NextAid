// Shared by the server and the sign-in forms.

export const MIN_PASSWORD_LENGTH = 10;

/** Where to go after signing in: only paths on this site, never another one. */
export function safeNext(next: string | string[] | undefined): string {
  return typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/workouts";
}
