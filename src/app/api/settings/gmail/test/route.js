import { NextResponse } from "next/server";
import { testGmailConnection } from "../../../../../../backend/controllers/settingsController.js";
import { errorResponse, parseJsonBody } from "../../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../../backend/utils/requireAdmin.js";

export async function POST(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const result = await testGmailConnection(await parseJsonBody(request));
    return NextResponse.json(result);
  } catch (error) {
    const result = errorResponse(error, "Could not connect to Gmail.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
