import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { getSupabaseClient } from "../config/db.js";
import { HttpError } from "./http.js";

export const ADMIN_COOKIE = "mailpulse_session";
const SESSION_SECONDS = 12 * 60 * 60;

function getSessionSecret() {
  return process.env.MAILPULSE_SESSION_SECRET;
}

export function isAdminAuthConfigured() {
  return Boolean(
    ((process.env.MAILPULSE_ADMIN_PASSWORD &&
      process.env.MAILPULSE_ADMIN_PASSWORD.length >= 16) ||
      (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)) &&
    getSessionSecret()?.length >= 32,
  );
}

export async function hasAdminPasswordConfigured() {
  const storedHash = await getStoredPasswordHash();
  return Boolean(storedHash || (
    process.env.MAILPULSE_ADMIN_PASSWORD &&
    process.env.MAILPULSE_ADMIN_PASSWORD.length >= 16
  ));
}

function sign(expiration) {
  return createHmac("sha256", getSessionSecret())
    .update(`mailpulse-admin:${expiration}`)
    .digest("base64url");
}

export function createAdminSession() {
  const expiration = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return `${expiration}.${sign(expiration)}`;
}

export function verifyAdminSession(token) {
  if (!isAdminAuthConfigured() || typeof token !== "string") return false;
  const [expirationText, suppliedSignature, ...extra] = token.split(".");
  const expiration = Number(expirationText);
  if (extra.length || !Number.isSafeInteger(expiration) ||
      expiration <= Math.floor(Date.now() / 1000) ||
      expiration > Math.floor(Date.now() / 1000) + SESSION_SECONDS) {
    return false;
  }
  const expected = Buffer.from(sign(expiration));
  const supplied = Buffer.from(suppliedSignature || "");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function isAdminAuthenticated(request) {
  const cookie = request.headers.get("cookie") || "";
  const token = cookie.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_COOKIE}=`))
    ?.slice(ADMIN_COOKIE.length + 1);
  return verifyAdminSession(token || "");
}

async function getStoredPasswordHash() {
  try {
    const { data, error } = await getSupabaseClient()
      .from("app_settings")
      .select("value")
      .eq("key", "admin_password")
      .maybeSingle();
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") return null;
      throw error;
    }
    return typeof data?.value === "string" ? data.value : null;
  } catch (error) {
    if (error?.message?.includes("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY")) {
      return null;
    }
    throw error;
  }
}

function verifyStoredOrEnvironmentPassword(password) {
  const configured = process.env.MAILPULSE_ADMIN_PASSWORD || "";
  const supplied = typeof password === "string" ? password : "";
  const expected = Buffer.from(configured);
  const actual = Buffer.from(supplied);
  return expected.length > 0 &&
    expected.length === actual.length &&
    timingSafeEqual(expected, actual);
}

export async function verifyAdminPassword(password) {
  const storedHash = await getStoredPasswordHash();
  const supplied = typeof password === "string" ? password : "";
  if (storedHash) {
    const [algorithm, salt, hash] = storedHash.split("$");
    if (algorithm !== "scrypt" || !salt || !hash) return false;
    const expected = Buffer.from(hash, "base64url");
    if (expected.length !== 64 || supplied.length < 16 || supplied.length > 256) return false;
    const actual = scryptSync(supplied, Buffer.from(salt, "base64url"), expected.length);
    return expected.length > 0 && expected.length === actual.length &&
      timingSafeEqual(expected, actual);
  }
  return verifyStoredOrEnvironmentPassword(supplied);
}

export async function changeAdminPassword(currentPassword, newPassword) {
  const supplied = typeof newPassword === "string" ? newPassword : "";
  if (supplied.length < 16 || supplied.length > 256) {
    throw new HttpError("New admin password must be between 16 and 256 characters.");
  }
  if (!await verifyAdminPassword(currentPassword)) {
    throw new HttpError("Current admin password is incorrect.");
  }
  const salt = randomBytes(16);
  const hash = scryptSync(supplied, salt, 64);
  const value = `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
  const { error } = await getSupabaseClient()
    .from("app_settings")
    .upsert({ key: "admin_password", value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") {
      throw new HttpError("Supabase settings schema is missing. Run backend/models/schema.sql.", 503);
    }
    throw error;
  }
  return { changed: true };
}

export function sessionCookie(request, token, maxAge = SESSION_SECONDS) {
  const forwardedProtocol = request.headers.get("x-forwarded-proto");
  const secure = forwardedProtocol === "https" ||
    (!forwardedProtocol && new URL(request.url).protocol === "https:");
  return [
    `${ADMIN_COOKIE}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${maxAge}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}
