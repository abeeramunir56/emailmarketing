import { NextResponse } from "next/server";
import { importSubscribers } from "../../../../../backend/controllers/subscriberController.js";
import { errorResponse, parseJsonBody } from "../../../../../backend/utils/http.js";
import { requireAdmin } from "../../../../../backend/utils/requireAdmin.js";

export async function POST(request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const contentType = request.headers.get("content-type") || "";
    let csv;
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      csv = typeof file?.text === "function" ? await file.text() : formData.get("csv");
    } else {
      const payload = await parseJsonBody(request);
      csv = payload && typeof payload === "object" ? payload.csv : undefined;
    }
    if (typeof csv !== "string") {
      return NextResponse.json({ error: "Provide CSV text or a CSV file." }, { status: 400 });
    }
    return NextResponse.json(await importSubscribers(csv), { status: 201 });
  } catch (error) {
    const result = errorResponse(error, "Could not import subscribers.");
    return NextResponse.json(result.body, { status: result.status });
  }
}
