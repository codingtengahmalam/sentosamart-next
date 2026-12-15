import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic check only: visitors without a session cookie go to the login
 * page. Every page, action and route handler still checks the session itself.
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Not for the login and set-password pages, the simulated Store System, the
  // token-protected print page, or static files.
  matcher: [
    "/((?!login|set-password|api/sim|internal/report-print|_next/static|_next/image|favicon\\.ico|.*\\.(?:png|svg|ico|jpg|webp)$).*)",
  ],
};
