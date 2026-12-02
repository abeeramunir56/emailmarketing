import { getSupabaseClient } from "../config/db.js";
import { HttpError } from "../utils/http.js";
import { decryptSecret, encryptSecret } from "../utils/secretEncryption.js";
import { isValidEmail, normalizeEmail } from "../utils/validator.js";
import { createGmailTransporter } from "../config/mailer.js";

const GMAIL_KEY = "gmail_config";
const FOLLOWUP_KEY = "followup_config";
const PROFILE_KEY = "workspace_profile";

export const DEFAULT_FOLLOWUP_SETTINGS = {
  enabled: false,
  delayValue: 3,
  delayUnit: "days",
  subject: "Re: {{subject}}",
  body: "Hi {{name}},\n\nJust following up on my previous email. I’d be happy to answer any questions.\n\nBest,\n{{senderName}}",
  maxFollowups: 1,
};

function sanitizeFollowups(value = {}) {
  return {
    ...DEFAULT_FOLLOWUP_SETTINGS,
    ...value,
    enabled: value.enabled === true,
    delayValue: Number(value.delayValue ?? DEFAULT_FOLLOWUP_SETTINGS.delayValue),
    delayUnit: value.delayUnit === "hours" ? "hours" : "days",
    subject: String(value.subject ?? DEFAULT_FOLLOWUP_SETTINGS.subject),
    body: String(value.body ?? DEFAULT_FOLLOWUP_SETTINGS.body),
    maxFollowups: Number(value.maxFollowups ?? DEFAULT_FOLLOWUP_SETTINGS.maxFollowups),
  };
}

async function getSetting(key) {
  const { data, error } = await getSupabaseClient()
    .from("app_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") {
      throw new HttpError("Supabase settings schema is missing. Run backend/models/schema.sql.", 503);
    }
    throw error;
  }
  return data?.value ?? null;
}

async function saveSetting(key, value) {
  const { error } = await getSupabaseClient()
    .from("app_settings")
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") {
      throw new HttpError("Supabase settings schema is missing. Run backend/models/schema.sql.", 503);
    }
    throw error;
  }
}

export async function getGmailCredentials() {
  const [configured, profile] = await Promise.all([
    getSetting(GMAIL_KEY),
    getSetting(PROFILE_KEY),
  ]);
  const storedPassword = configured?.encryptedPassword
    ? decryptSecret(configured.encryptedPassword)
    : "";
  const user = configured?.email || process.env.GMAIL_USER || "";
  const password = storedPassword || process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "") || "";
  return {
    user: normalizeEmail(user),
    password,
    senderName: configured?.senderName || profile?.adminDisplayName || process.env.GMAIL_FROM_NAME || "",
    replyTo: profile?.contactEmail || "",
    source: storedPassword ? "dashboard" : (user && password ? "environment" : "none"),
  };
}

export async function getApplicationSettings() {
  const [gmailConfig, followupConfig, profileConfig] = await Promise.all([
    getSetting(GMAIL_KEY),
    getSetting(FOLLOWUP_KEY),
    getSetting(PROFILE_KEY),
  ]);
  const environmentConfigured = Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
  const hasSavedPassword = Boolean(gmailConfig?.encryptedPassword);
  const resendConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
  return {
    gmail: {
      senderName: gmailConfig?.senderName || profileConfig?.adminDisplayName ||
        process.env.GMAIL_FROM_NAME || "",
      email: gmailConfig?.email || process.env.GMAIL_USER || "",
      hasAppPassword: hasSavedPassword || environmentConfigured,
      source: hasSavedPassword ? "dashboard" : (environmentConfigured ? "environment" : "none"),
      provider: hasSavedPassword || environmentConfigured
        ? "Gmail"
        : (resendConfigured ? "Resend fallback" : "Simulated"),
    },
    followups: sanitizeFollowups(followupConfig || {}),
    profile: {
      workspaceName: profileConfig?.workspaceName || "MailPulse workspace",
      tagline: profileConfig?.tagline || "Campaign studio",
      adminDisplayName: profileConfig?.adminDisplayName ||
        gmailConfig?.senderName || process.env.GMAIL_FROM_NAME || "",
      contactEmail: profileConfig?.contactEmail || gmailConfig?.email ||
        process.env.GMAIL_USER || "",
    },
  };
}

export async function saveApplicationSettings(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError("Settings must be an object.");
  }

  let gmailToSave;
  let gmailForValidation;
  let followupsToSave;
  let profileToSave;

  if (input.gmail !== undefined) {
    const gmail = input.gmail;
    if (!gmail || typeof gmail !== "object" || Array.isArray(gmail)) {
      throw new HttpError("Gmail settings must be an object.");
    }
    const email = normalizeEmail(gmail.email);
    const senderName = String(gmail.senderName ?? "").trim();
    const appPassword = String(gmail.appPassword ?? "").replace(/\s/g, "");
    if (email && !isValidEmail(email)) throw new HttpError("Enter a valid Gmail address.");
    if (senderName.length > 120) throw new HttpError("Sender display name must be 120 characters or fewer.");
    if (appPassword && !/^[a-zA-Z0-9]{16}$/.test(appPassword)) {
      throw new HttpError("Google App Password must contain 16 letters or digits.");
    }

    const current = await getSetting(GMAIL_KEY) || {};
    const savedCredentials = await getGmailCredentials();
    if (gmail.disconnect === true) {
      gmailToSave = { senderName: "", email: "", encryptedPassword: "" };
      gmailForValidation = {
        user: normalizeEmail(process.env.GMAIL_USER),
        password: process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "") || "",
      };
    } else {
      if (appPassword && !email) throw new HttpError("Enter the Gmail address for this app password.");
      if (!appPassword && email && email !== savedCredentials.user) {
        throw new HttpError("Enter a new App Password when changing the connected Gmail address.");
      }
      const encryptedPassword = appPassword
        ? encryptSecret(appPassword)
        : (current.encryptedPassword || "");
      gmailToSave = { senderName, email, encryptedPassword };
      gmailForValidation = {
        user: email || savedCredentials.user,
        password: appPassword || savedCredentials.password,
      };
    }
  }

  if (input.followups !== undefined) {
    const followups = input.followups;
    if (!followups || typeof followups !== "object" || Array.isArray(followups)) {
      throw new HttpError("Follow-up settings must be an object.");
    }
    const normalized = sanitizeFollowups(followups);
    if (!Number.isInteger(normalized.delayValue) ||
        normalized.delayValue < 1 || normalized.delayValue > 365) {
      throw new HttpError("Follow-up delay must be from 1 to 365.");
    }
    if (!Number.isInteger(normalized.maxFollowups) ||
        normalized.maxFollowups < 1 || normalized.maxFollowups > 5) {
      throw new HttpError("Maximum follow-ups must be from 1 to 5.");
    }
    if (!normalized.subject.trim() || normalized.subject.length > 200 ||
        !normalized.body.trim() || normalized.body.length > 20000) {
      throw new HttpError("Follow-up subject and body are required and must be within the allowed length.");
    }
    if (normalized.enabled) {
      const gmail = gmailForValidation || await getGmailCredentials();
      if (!gmail.user || !gmail.password) {
        throw new HttpError("Connect Gmail before enabling automated follow-ups.");
      }
    }
    followupsToSave = normalized;
  }

  if (input.profile !== undefined) {
    const profile = input.profile;
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
      throw new HttpError("Profile settings must be an object.");
    }
    profileToSave = {
      workspaceName: String(profile.workspaceName ?? "").trim(),
      tagline: String(profile.tagline ?? "").trim(),
      adminDisplayName: String(profile.adminDisplayName ?? "").trim(),
      contactEmail: normalizeEmail(profile.contactEmail),
    };
    if (!profileToSave.workspaceName || profileToSave.workspaceName.length > 80) {
      throw new HttpError("Workspace name is required and must be 80 characters or fewer.");
    }
    if (profileToSave.tagline.length > 100 ||
        profileToSave.adminDisplayName.length > 120) {
      throw new HttpError("Tagline or sender display name exceeds its allowed length.");
    }
    if (profileToSave.contactEmail && !isValidEmail(profileToSave.contactEmail)) {
      throw new HttpError("Enter a valid reply-to/contact email address.");
    }
  }

  if (gmailToSave) await saveSetting(GMAIL_KEY, gmailToSave);
  if (followupsToSave) await saveSetting(FOLLOWUP_KEY, followupsToSave);
  if (profileToSave) await saveSetting(PROFILE_KEY, profileToSave);
  return getApplicationSettings();
}

export async function testGmailConnection(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new HttpError("Gmail settings must be an object.");
  }
  const user = normalizeEmail(input.email);
  const password = String(input.appPassword ?? "").replace(/\s/g, "");
  const senderName = String(input.senderName ?? "").trim();
  if (user && !isValidEmail(user)) throw new HttpError("Enter a valid Gmail address.");
  if (senderName.length > 120) throw new HttpError("Sender display name must be 120 characters or fewer.");
  const saved = await getGmailCredentials();
  const credentials = {
    user: user || saved.user,
    password: password || saved.password,
    senderName: senderName || saved.senderName,
  };
  if (!credentials.user || !credentials.password) {
    throw new HttpError("Enter a Gmail address and 16-character Google App Password.");
  }
  try {
    const transporter = createGmailTransporter(credentials);
    try {
      await transporter.verify();
    } finally {
      transporter.close();
    }
    return { connected: true, email: credentials.user };
  } catch {
    throw new HttpError("Gmail could not authenticate. Check the address, App Password, and Google account settings.", 400);
  }
}
