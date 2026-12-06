import type { AuthConfig } from "convex/server";

// Convex verifies Clerk-issued JWTs (the "convex" JWT template) against this
// issuer. Set CLERK_JWT_ISSUER_DOMAIN on the deployment:
//   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
