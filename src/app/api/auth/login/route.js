import { NextResponse } from "next/server";
import {
  createAdminSession,
  isAdminAuthConfigured,
  sessionCookie,
  verifyAdminPassword,
} from "../../../../../backend/utils/adminAuth.js";
import { errorResponse, HttpError, parseJsonBody } from "../../../../../backend/utils/http.js";

export async function POST(request) {
  try {
    if (!isAdminAuthConfigured()) {
      throw new HttpError("Set MAILPULSE_ADMIN_PASSWORD and MAILPULSE_SESSION_SECRET before using MailPulse.", 503);
    }
    const payload = await parseJsonBody(request);
    if (!await verifyAdminPassword(payload?.password)) {
      throw new HttpError("Incorrect password.", 401);
    }
    const token = createAdminSession();
    const response = NextResponse.json({ authenticated: true });
    response.headers.set("Set-Cookie", sessionCookie(request, token));
    return response;
  } catch (error) {
    const result = errorResponse(error, "Could not sign in.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
