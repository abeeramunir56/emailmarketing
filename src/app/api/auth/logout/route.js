import { NextResponse } from "next/server";
import { sessionCookie } from "../../../../../backend/utils/adminAuth.js";

export async function POST(request) {
  const response = NextResponse.json({ authenticated: false });
  response.headers.set("Set-Cookie", sessionCookie(request, "", 0));
  return response;
}
