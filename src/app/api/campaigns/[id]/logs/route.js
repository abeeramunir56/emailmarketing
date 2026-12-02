import { NextResponse } from "next/server";
import { listCampaignLogs } from "../../../../../../backend/controllers/campaignController.js";
import { errorResponse } from "../../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../../backend/utils/requireAdmin.js";

export async function GET(request, { params }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    return NextResponse.json(await listCampaignLogs(id));
  } catch (error) {
    const result = errorResponse(error, "Could not load campaign delivery logs.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
