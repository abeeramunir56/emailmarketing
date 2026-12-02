import { NextResponse } from "next/server";
import {
  addSubscriber,
  listSubscribers,
} from "../../../../backend/controllers/subscriberController.js";
import { errorResponse, parseJsonBody } from "../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../backend/utils/requireAdmin.js";

export async function GET(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { searchParams } = new URL(request.url);
    const result = await listSubscribers({
      search: searchParams.get("search") || "",
      status: searchParams.get("status") || "all",
      tag: searchParams.get("tag") || "",
    });
    return NextResponse.json(result);
  } catch (error) {
    const result = errorResponse(error, "Could not load subscribers.");
    return NextResponse.json(result.body, { status: result.status });
  }
}

export async function POST(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const result = await addSubscriber(await parseJsonBody(request));
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const result = errorResponse(error, "Could not add subscriber.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
