import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  hasAdminPasswordConfigured,
  isAdminAuthConfigured,
  isAdminAuthenticated,
} from "../../../../../backend/utils/adminAuth.js";

export async function GET(request) {
  await cookies();
  const configured = isAdminAuthConfigured() && await hasAdminPasswordConfigured();
  return NextResponse.json(
    {
      configured,
      authenticated: configured && isAdminAuthenticated(request),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
