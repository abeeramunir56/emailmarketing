import { NextResponse } from "next/server";
import {
  deleteCampaignDraft,
  saveCampaignDraft,
} from "../../../../../backend/controllers/campaignController.js";
import { errorResponse, parseJsonBody } from "../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../backend/utils/requireAdmin.js";

export async function PATCH(request, { params }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    return NextResponse.json(
      await saveCampaignDraft(await parseJsonBody(request), id),
    );
  } catch (error) {
    const result = errorResponse(error, "Could not update campaign draft.");
    return NextResponse.json(result.body, { status: result.status });
  }
}

export async function DELETE(request, { params }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    return NextResponse.json(await deleteCampaignDraft(id));
  } catch (error) {
    const result = errorResponse(error, "Could not delete campaign draft.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
