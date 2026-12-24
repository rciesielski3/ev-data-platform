import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

const safeEqual = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return left.length === right.length && timingSafeEqual(left, right);
};

export const isCronAuthorized = (request: Request) => {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return process.env.NODE_ENV !== "production";
  }

  return safeEqual(
    request.headers.get("authorization") ?? "",
    `Bearer ${cronSecret}`,
  );
};

export const unauthorizedResponse = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401 });
