import { runBuildVerification } from './src/lib/config/verify-secrets-build';

// Verify secrets before build
runBuildVerification();

import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { securityHeaders } from "./src/lib/security/headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Streamed metadata lands in <body> for Googlebot, which then ignores the canonical.
  htmlLimitedBots: /.*/,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "ev-data-platform.vercel.app" }],
        destination: "https://evsource.pl/:path*",
        permanent: true,
      },
    ];
  },
  outputFileTracingIncludes: {
    "/operators/[slug]/opengraph-image": ["./src/lib/og/inter-600.woff"],
    "/stations/[id]/opengraph-image": ["./src/lib/og/inter-600.woff"],
  },
};

export default withNextIntl(nextConfig);
