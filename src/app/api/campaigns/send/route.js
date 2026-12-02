import { NextResponse } from "next/server";
import { sendCampaign } from "../../../../../backend/controllers/campaignController.js";
import { errorResponse, parseJsonBody } from "../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../backend/utils/requireAdmin.js";

export async function POST(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
    const result = await sendCampaign(await parseJsonBody(request), origin);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const result = errorResponse(error, "Could not send campaign.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
