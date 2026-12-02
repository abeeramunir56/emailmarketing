import { NextResponse } from "next/server";
import { runDueFollowups } from "../../../../../backend/controllers/followupController.js";
import { errorResponse } from "../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../backend/utils/requireAdmin.js";

export async function POST(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
    return NextResponse.json(await runDueFollowups(origin));
  } catch (error) {
    const result = errorResponse(error, "Could not check replies or send follow-ups.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
