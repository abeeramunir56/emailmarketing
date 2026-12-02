import { NextResponse } from "next/server";
import { sendTestEmail } from "../../../../../backend/controllers/campaignController.js";
import { errorResponse, parseJsonBody } from "../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../backend/utils/requireAdmin.js";

export async function POST(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const result = await sendTestEmail(
      await parseJsonBody(request),
      process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin,
    );
    return NextResponse.json(result);
  } catch (error) {
    const result = errorResponse(error, "Could not send test email.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
