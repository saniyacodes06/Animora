// NEXT_PUBLIC_* values are visible in the browser. Only public, non-secret config goes here.
// Next.js inlines this value at build time, so it must be referenced directly like this.
export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
