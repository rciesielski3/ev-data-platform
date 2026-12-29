import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const hasDashboardAccess = (request: NextRequest) => {
  const password = process.env.DASHBOARD_PASSWORD;
  const [scheme, encoded] = request.headers.get("authorization")?.split(" ") ?? [];
  if (!password || scheme !== "Basic" || !encoded) return false;

  try {
    const credentials = atob(encoded);
    return credentials.slice(credentials.indexOf(":") + 1) === password;
  } catch {
    return false;
  }
};

export function middleware(request: NextRequest) {
  const url = request.nextUrl.clone();

  // Redirect HTTP to HTTPS
  if (url.protocol === "http:") {
    url.protocol = "https";
    return NextResponse.redirect(url, { status: 301 });
  }

  // Redirect www to non-www
  if (url.hostname.startsWith("www.")) {
    url.hostname = url.hostname.replace(/^www\./, "");
    return NextResponse.redirect(url, { status: 301 });
  }

  if (url.pathname.startsWith("/dashboard") && !hasDashboardAccess(request)) {
    return new NextResponse("Authentication required", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="EVSource dashboard", charset="UTF-8"' },
    });
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/:path*",
};
