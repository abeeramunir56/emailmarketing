import { createHmac, timingSafeEqual } from "node:crypto";
import { normalizeEmail } from "./validator.js";

function getSigningKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY must be configured.");
  return key;
}

export function createUnsubscribeToken(email) {
  return createHmac("sha256", getSigningKey())
    .update(normalizeEmail(email))
    .digest("base64url");
}

export function verifyUnsubscribeToken(email, token) {
  if (typeof token !== "string" || !token) return false;
  const expected = Buffer.from(createUnsubscribeToken(email));
  const provided = Buffer.from(token);
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

export function createUnsubscribeUrl(email, origin) {
  const url = new URL("/unsubscribe", origin);
  url.searchParams.set("email", normalizeEmail(email));
  url.searchParams.set("token", createUnsubscribeToken(email));
  return url.toString();
}

export function createOneClickUnsubscribeUrl(email, origin) {
  const url = new URL("/api/unsubscribe", origin);
  url.searchParams.set("email", normalizeEmail(email));
  url.searchParams.set("token", createUnsubscribeToken(email));
  return url.toString();
}
