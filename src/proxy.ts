import { clerkMiddleware } from "@clerk/nextjs/server";

// Clerk keeps the session in sync here. Access checks happen where data is
// read: the signed-in layout redirects signed-out visitors, and every Convex
// function verifies the caller's identity and role itself.
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip Next.js internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
