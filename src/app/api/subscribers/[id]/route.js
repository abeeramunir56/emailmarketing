import { NextResponse } from "next/server";
import {
  deleteSubscriber,
  updateSubscriber,
} from "../../../../../backend/controllers/subscriberController.js";
import { errorResponse, parseJsonBody } from "../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../backend/utils/requireAdmin.js";

export async function PATCH(request, { params }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const result = await updateSubscriber(id, await parseJsonBody(request));
    return NextResponse.json(result);
  } catch (error) {
    const result = errorResponse(error, "Could not update subscriber.");
    return NextResponse.json(result.body, { status: result.status });
  }
}

export async function DELETE(request, { params }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    return NextResponse.json(await deleteSubscriber(id));
  } catch (error) {
    const result = errorResponse(error, "Could not delete subscriber.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
