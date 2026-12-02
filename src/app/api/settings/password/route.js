import { NextResponse } from "next/server";
import { changeAdminPassword } from "../../../../../backend/utils/adminAuth.js";
import { errorResponse, parseJsonBody } from "../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../backend/utils/requireAdmin.js";

export async function POST(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const body = await parseJsonBody(request);
    const result = await changeAdminPassword(body?.currentPassword, body?.newPassword);
    return NextResponse.json(result);
  } catch (error) {
    const result = errorResponse(error, "Could not change the admin password.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
