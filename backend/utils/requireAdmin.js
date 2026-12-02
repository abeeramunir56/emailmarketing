import { NextResponse } from "next/server";
import { isAdminAuthConfigured, isAdminAuthenticated } from "./adminAuth.js";

export function requireAdmin(request) {
  if (!isAdminAuthConfigured()) {
    return NextResponse.json(
      { error: "Set MAILPULSE_ADMIN_PASSWORD and MAILPULSE_SESSION_SECRET before using MailPulse." },
      { status: 503 },
    );
  }
  if (!isAdminAuthenticated(request)) {
    return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  return null;
}
