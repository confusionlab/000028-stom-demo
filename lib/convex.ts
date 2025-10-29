import { ConvexHttpClient } from "convex/browser";

// Initialize Convex client
// The deployment URL will be set via environment variable after you log in
export const convex = new ConvexHttpClient(
  process.env.NEXT_PUBLIC_CONVEX_URL || ""
);

