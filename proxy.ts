import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

import { readConfig } from "@/lib/config";
import { verifyPrintToken } from "@/lib/reports/print-token";

const PRINT_PAGE = "/internal/report-print";

/**
 * Optimistic check only: visitors without a session cookie go to the login
 * page. Every page, action and route handler still checks the session itself.
 * The print page needs no session but a valid print token; without one it is
 * answered 404 here, before streaming starts (the page checks again).
 */
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === PRINT_PAGE) {
    const token = request.nextUrl.searchParams.get("token");
    const valid = token !== null && verifyPrintToken(token, readConfig().reportSigningKey, new Date()) !== null;
    return valid ? NextResponse.next() : new NextResponse("Not found", { status: 404 });
  }
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Not for the login and set-password pages, the simulated Store System, or
  // static files.
  matcher: [
    "/((?!login|set-password|api/sim|_next/static|_next/image|favicon\\.ico|.*\\.(?:png|svg|ico|jpg|webp)$).*)",
  ],
};
