import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function encryptionKey() {
  const secret = process.env.MAILPULSE_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("MAILPULSE_SESSION_SECRET (at least 32 characters) is required to encrypt Gmail credentials.");
  }
  return createHash("sha256").update(secret).digest();
}

export function encryptSecret(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1:${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptSecret(value) {
  const [version, ivText, tagText, encryptedText, ...extra] = String(value).split(":");
  if (version !== "v1" || !ivText || !tagText || !encryptedText || extra.length) {
    throw new Error("Stored Gmail credentials are invalid. Reconnect your Gmail account.");
  }
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(ivText, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedText, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("Could not decrypt saved Gmail credentials. Check MAILPULSE_SESSION_SECRET and reconnect Gmail.");
  }
}
