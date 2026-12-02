import { NextResponse } from "next/server";
import {
  listCampaigns,
  saveCampaignDraft,
} from "../../../../backend/controllers/campaignController.js";
import { errorResponse, parseJsonBody } from "../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../backend/utils/requireAdmin.js";

export async function GET(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    return NextResponse.json(await listCampaigns());
  } catch (error) {
    const result = errorResponse(error, "Could not load campaigns.");
    return NextResponse.json(result.body, { status: result.status });
  }
}

export async function POST(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    return NextResponse.json(
      await saveCampaignDraft(await parseJsonBody(request)),
      { status: 201 },
    );
  } catch (error) {
    const result = errorResponse(error, "Could not save campaign draft.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
