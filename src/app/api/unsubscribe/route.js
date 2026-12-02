import { NextResponse } from "next/server";
import { getSupabaseClient } from "../../../../backend/config/db.js";
import { errorResponse, HttpError, isMissingColumnError, parseJsonBody } from "../../../../backend/utils/http.js";
import { verifyUnsubscribeToken } from "../../../../backend/utils/unsubscribe.js";
import { isValidEmail, normalizeEmail } from "../../../../backend/utils/validator.js";

export async function POST(request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let payload = {};
    if (contentType.includes("application/json")) {
      payload = await parseJsonBody(request);
    } else if (contentType.includes("application/x-www-form-urlencoded")) {
      payload = Object.fromEntries(new URLSearchParams(await request.text()));
    }
    const query = new URL(request.url).searchParams;
    const email = (payload && typeof payload === "object" ? payload.email : undefined) ||
      query.get("email");
    const token = (payload && typeof payload === "object" ? payload.token : undefined) ||
      query.get("token");
    const normalizedEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedEmail) ||
        !verifyUnsubscribeToken(normalizedEmail, token)) {
      throw new HttpError("This unsubscribe link is invalid or has expired.", 400);
    }

    let result = await getSupabaseClient()
      .from("subscribers")
      .update({ subscribed: false, status: "unsubscribed" })
      .eq("email", normalizedEmail);
    if (isMissingColumnError(result.error)) {
      result = await getSupabaseClient()
        .from("subscribers")
        .update({ subscribed: false })
        .eq("email", normalizedEmail);
    }
    if (result.error) throw result.error;
    return NextResponse.json({ unsubscribed: true });
  } catch (error) {
    const result = errorResponse(error, "Could not update your subscription.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
