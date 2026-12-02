import { NextResponse } from "next/server";
import {
  getApplicationSettings,
  saveApplicationSettings,
} from "../../../../backend/controllers/settingsController.js";
import { errorResponse, parseJsonBody } from "../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../backend/utils/requireAdmin.js";

export async function GET(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    return NextResponse.json(await getApplicationSettings(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const result = errorResponse(error, "Could not load settings.");
    return NextResponse.json(result.body, { status: result.status });
  }
}

export async function PUT(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    return NextResponse.json(await saveApplicationSettings(await parseJsonBody(request)));
  } catch (error) {
    const result = errorResponse(error, "Could not save settings.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
