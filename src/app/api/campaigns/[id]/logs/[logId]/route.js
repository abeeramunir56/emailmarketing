import { NextResponse } from "next/server";
import { markFollowupReplied } from "../../../../../../../backend/controllers/followupController.js";
import { errorResponse } from "../../../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../../../backend/utils/requireAdmin.js";

export async function PATCH(request, { params }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id, logId } = await params;
    return NextResponse.json(await markFollowupReplied(id, logId));
  } catch (error) {
    const result = errorResponse(error, "Could not mark recipient as replied.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
