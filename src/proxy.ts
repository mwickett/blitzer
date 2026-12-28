import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Establishes the Clerk session for every request. Sign-in and Circle checks
// live in each page and route (see server/pageAuth.ts), so game detail pages
// stay public spectator views.
export default clerkMiddleware((_auth, request) => {
  // Crawlers request paths such as "/guide%5C" and "/guide%5Cscoring". Vercel
  // reads the backslash as a slash, picks that page, then looks for a module
  // that doesn't exist and answers 500, so show the not-found page. The target
  // must match no page: Vercel serves "/_not-found" itself as a 200.
  if (/%5C/i.test(request.nextUrl.pathname))
    return NextResponse.rewrite(new URL("/no-such-page", request.url));
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
