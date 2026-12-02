import { createMailer } from "../config/mailer.js";
import { createId, getSupabaseClient } from "../config/db.js";
import { getApplicationSettings, getGmailCredentials } from "./settingsController.js";
import { HttpError, isMissingColumnError } from "../utils/http.js";
import { fetchAllRows } from "../utils/paginate.js";
import {
  createOneClickUnsubscribeUrl,
  createUnsubscribeUrl,
} from "../utils/unsubscribe.js";
import { isValidEmail, normalizeEmail } from "../utils/validator.js";

const MAX_CAMPAIGN_LENGTH = 20000;
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const SCHEMA_MESSAGE = "Supabase campaign schema is out of date. Run backend/models/schema.sql and try again.";

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function personalize(text, subscriber) {
  return text
    .replaceAll("{{name}}", subscriber.name || "there")
    .replaceAll("{{email}}", subscriber.email);
}

function toEmailHtml(body, subscriber, unsubscribeUrl) {
  const content = personalize(body, subscriber)
    .split(/\r?\n/)
    .map((line) => (line ? `<p>${escapeHtml(line)}</p>` : "<p>&nbsp;</p>"))
    .join("\n");
  const footer = unsubscribeUrl
    ? `You’re receiving this email because you subscribed to our updates. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a>`
    : "This is a test preview. A live campaign includes an unsubscribe link.";
  return `${content}<hr><p style="color:#777;font-size:12px">${footer}</p>`;
}

function mapCampaign(row) {
  const sent = row.sent_count ?? row.sent ?? 0;
  const failed = row.failed_count ?? row.failed ?? 0;
  return {
    id: row.id,
    campaignName: row.campaign_name,
    subject: row.subject,
    fromName: row.from_name,
    body: row.body,
    recipients: row.recipients ?? 0,
    sent,
    failed,
    sentCount: sent,
    failedCount: failed,
    status: row.status || "sent",
    targetTag: row.target_tag || "",
    mode: row.mode || "simulated",
    createdAt: row.created_at,
  };
}

function validateCampaign(input = {}, { allowIncomplete = false } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) input = {};
  const campaignName = String(input.campaignName ?? "").trim();
  const subject = String(input.subject ?? "").trim();
  const body = String(input.body ?? "").trim();
  const fromName = String(input.fromName ?? "").trim();
  const targetTag = String(input.targetTag ?? "").trim();

  if (!campaignName || (!allowIncomplete && (!subject || !body))) {
    throw new HttpError("Campaign name, subject, and email content are required.");
  }
  if (campaignName.length > 120 || subject.length > 200 ||
      fromName.length > 100 || body.length > MAX_CAMPAIGN_LENGTH ||
      targetTag.length > 80) {
    throw new HttpError("Campaign fields exceed their allowed length.");
  }
  return { campaignName, subject, body, fromName, targetTag };
}

function campaignRow(campaign, status) {
  return {
    id: campaign.id,
    campaign_name: campaign.campaignName,
    subject: campaign.subject,
    from_name: campaign.fromName,
    body: campaign.body,
    recipients: campaign.recipients,
    sent_count: campaign.sent,
    failed_count: campaign.failed,
    status,
    target_tag: campaign.targetTag || null,
    mode: campaign.mode,
    created_at: campaign.createdAt,
  };
}

function legacyCampaignRow(campaign) {
  return {
    id: campaign.id,
    campaign_name: campaign.campaignName,
    subject: campaign.subject,
    from_name: campaign.fromName,
    body: campaign.body,
    recipients: campaign.recipients,
    sent: campaign.sent,
    failed: campaign.failed,
    mode: campaign.mode,
    created_at: campaign.createdAt,
  };
}

async function saveSentCampaign(supabase, campaign, existingDraft) {
  const modernRow = campaignRow(campaign, "sent");
  const { data, error } = existingDraft
    ? await supabase.from("campaigns")
      .update(modernRow)
      .eq("id", existingDraft)
      .eq("status", "draft")
      .select("*")
      .maybeSingle()
    : await supabase.from("campaigns").insert(modernRow).select("*").single();

  if (!error) {
    if (!data) throw new HttpError("Draft not found.", 404);
    return data;
  }
  if (!isMissingColumnError(error) || existingDraft) throw error;

  const { data: legacyData, error: legacyError } = await supabase
    .from("campaigns")
    .insert(legacyCampaignRow(campaign))
    .select("*")
    .single();
  if (legacyError) throw legacyError;
  return legacyData;
}

export async function listCampaigns() {
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows(
    supabase.from("campaigns").select("*").order("created_at", { ascending: false }),
  );
  return { campaigns: rows.map(mapCampaign) };
}

export async function saveCampaignDraft(input = {}, campaignId = null) {
  const details = validateCampaign(input, { allowIncomplete: true });
  if (campaignId && !UUID_PATTERN.test(campaignId)) {
    throw new HttpError("Draft not found.", 404);
  }
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();
  const campaign = {
    id: campaignId || createId(),
    ...details,
    recipients: 0,
    sent: 0,
    failed: 0,
    mode: null,
    createdAt: now,
  };
  const row = campaignRow(campaign, "draft");
  const result = campaignId
    ? await supabase.from("campaigns")
      .update(row)
      .eq("id", campaignId)
      .eq("status", "draft")
      .select("*")
      .maybeSingle()
    : await supabase.from("campaigns").insert(row).select("*").single();
  if (result.error) {
    if (isMissingColumnError(result.error)) {
      throw new HttpError(SCHEMA_MESSAGE, 503);
    }
    throw result.error;
  }
  if (!result.data) throw new HttpError("Draft not found.", 404);
  return { campaign: mapCampaign(result.data) };
}

export async function deleteCampaignDraft(campaignId) {
  if (!UUID_PATTERN.test(campaignId)) throw new HttpError("Draft not found.", 404);
  const { data, error } = await getSupabaseClient()
    .from("campaigns")
    .delete()
    .eq("id", campaignId)
    .eq("status", "draft")
    .select("id")
    .maybeSingle();
  if (error) {
    if (isMissingColumnError(error)) throw new HttpError(SCHEMA_MESSAGE, 503);
    throw error;
  }
  if (!data) throw new HttpError("Draft not found.", 404);
  return { deleted: true };
}

export async function listCampaignLogs(campaignId) {
  if (!UUID_PATTERN.test(campaignId)) throw new HttpError("Campaign not found.", 404);
  const supabase = getSupabaseClient();
  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", campaignId)
    .maybeSingle();
  if (campaignError) throw campaignError;
  if (!campaign) throw new HttpError("Campaign not found.", 404);

  const rows = await fetchAllRows(
    supabase.from("campaign_logs").select("*")
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: false }),
  );
  const queueRows = await fetchAllRows(
    supabase.from("follow_up_queue")
      .select("campaign_log_id,replied,follow_up_count,status,last_error")
      .eq("campaign_id", campaignId),
  );
  const followupByLogId = new Map(queueRows.map((row) => [row.campaign_log_id, row]));
  return {
    logs: rows.map((row) => ({
      id: row.id,
      campaignId: row.campaign_id,
      subscriberId: row.subscriber_id,
      email: row.email,
      status: row.status === "sent" && row.mode === "simulated" ? "simulated" : row.status,
      mode: row.mode,
      providerId: row.provider_id,
      error: row.error,
      isFollowUp: row.is_follow_up,
      replied: followupByLogId.get(row.id)?.replied ?? false,
      canMarkReplied: followupByLogId.has(row.id) &&
        followupByLogId.get(row.id)?.status !== "completed" &&
        !followupByLogId.get(row.id)?.replied,
      followUpCount: followupByLogId.get(row.id)?.follow_up_count ?? 0,
      followUpStatus: followupByLogId.get(row.id)?.status || null,
      followUpError: followupByLogId.get(row.id)?.last_error || null,
      createdAt: row.created_at,
    })),
  };
}

async function deliver(mailer, { to, subject, body, fromName, replyTo, subscriber, test = false }, origin) {
  const unsubscribeUrl = test ? null : createUnsubscribeUrl(subscriber.email, origin);
  const oneClickUrl = test
    ? null
    : createOneClickUnsubscribeUrl(subscriber.email, origin);
  return mailer.send({
    to,
    subject: personalize(subject, subscriber),
    html: toEmailHtml(body, subscriber, unsubscribeUrl),
    fromName,
    replyTo,
    headers: test ? undefined : {
      "List-Unsubscribe": `<${oneClickUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
}

export async function sendTestEmail(input = {}, origin = "http://localhost:3000") {
  if (!input || typeof input !== "object" || Array.isArray(input)) input = {};
  const details = validateCampaign({
    ...input,
    campaignName: input.campaignName || "Test campaign",
  });
  const testEmail = normalizeEmail(input.testEmail);
  if (!isValidEmail(testEmail)) throw new HttpError("Enter a valid test email address.");
  const subscriber = {
    id: "test",
    name: String(input.testName || "Preview recipient").trim(),
    email: testEmail,
  };
  const [gmail, settings] = await Promise.all([
    getGmailCredentials(),
    getApplicationSettings(),
  ]);
  const mailer = createMailer({ gmail });
  let result;
  try {
    result = await deliver(mailer, {
      to: testEmail,
      subject: details.subject,
      body: details.body,
      fromName: details.fromName,
      replyTo: settings.profile.contactEmail,
      subscriber,
      test: true,
    }, origin);
  } finally {
    mailer.close();
  }
  if (!result.success) throw new HttpError(result.error || "Could not send test email.", 502);
  return { sent: true, mode: mailer.mode };
}

export async function sendCampaign(input = {}, origin = "http://localhost:3000") {
  if (!input || typeof input !== "object" || Array.isArray(input)) input = {};
  const details = validateCampaign(input);
  const campaignId = input.campaignId || createId();
  if (!UUID_PATTERN.test(campaignId)) throw new HttpError("Draft not found.", 404);

  const supabase = getSupabaseClient();
  if (input.campaignId) {
    const { data: draft, error: draftError } = await supabase
      .from("campaigns")
      .select("id,status")
      .eq("id", campaignId)
      .maybeSingle();
    if (draftError) {
      if (isMissingColumnError(draftError)) throw new HttpError(SCHEMA_MESSAGE, 503);
      throw draftError;
    }
    if (!draft || draft.status !== "draft") throw new HttpError("Draft not found.", 404);
  }

  let subscriberRows;
  try {
    let subscriberQuery = supabase.from("subscribers").select("*").eq("status", "subscribed");
    if (details.targetTag) subscriberQuery = subscriberQuery.eq("tag", details.targetTag);
    subscriberRows = await fetchAllRows(subscriberQuery);
  } catch (error) {
    if (!isMissingColumnError(error)) throw error;
    let legacyQuery = supabase.from("subscribers").select("*").eq("subscribed", true);
    if (details.targetTag) legacyQuery = legacyQuery.eq("tag", details.targetTag);
    subscriberRows = await fetchAllRows(legacyQuery);
  }
  const recipients = subscriberRows.map((subscriber) => ({
    id: subscriber.id,
    name: subscriber.name,
    email: subscriber.email,
    tag: subscriber.tag,
    subscribed: subscriber.subscribed,
    createdAt: subscriber.created_at,
  }));
  if (!recipients.length) {
    throw new HttpError(details.targetTag
      ? `There are no active subscribers in the “${details.targetTag}” segment.`
      : "There are no active subscribers to receive this campaign.");
  }

  const [gmail, settings] = await Promise.all([
    getGmailCredentials(),
    getApplicationSettings(),
  ]);
  const mailer = createMailer({ gmail });
  const createdAt = new Date().toISOString();
  const logs = [];
  for (const subscriber of recipients) {
    try {
      const result = await deliver(mailer, {
        to: subscriber.email,
        subject: details.subject,
        body: details.body,
        fromName: details.fromName,
        replyTo: settings.profile.contactEmail,
        subscriber,
      }, origin);
      logs.push({
        id: createId(),
        campaignId,
        subscriberId: subscriber.id,
        email: subscriber.email,
        status: result.success ? (mailer.mode === "simulated" ? "simulated" : "sent") : "failed",
        mode: mailer.mode,
        providerId: result.id || null,
        error: result.success ? null : result.error,
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      logs.push({
        id: createId(),
        campaignId,
        subscriberId: subscriber.id,
        email: subscriber.email,
        status: "failed",
        mode: mailer.mode,
        providerId: null,
        error: error instanceof Error ? error.message : "Email delivery failed.",
        createdAt: new Date().toISOString(),
      });
    }
  }

  const sent = logs.filter((log) => log.status === "sent" || log.status === "simulated").length;
  const failed = logs.length - sent;
  const campaign = {
    id: campaignId,
    ...details,
    recipients: recipients.length,
    sent,
    failed,
    mode: mailer.mode,
    createdAt,
  };

  const storedCampaign = await saveSentCampaign(supabase, campaign, input.campaignId);
  const logRows = logs.map((log) => ({
    id: log.id,
    campaign_id: log.campaignId,
    subscriber_id: log.subscriberId,
    email: log.email,
    status: log.status,
    mode: log.mode,
    provider_id: log.providerId,
    error: log.error,
    created_at: log.createdAt,
  }));
  const { error: logsError } = await supabase.from("campaign_logs").insert(logRows);
  if (logsError && isMissingColumnError(logsError)) {
    throw new HttpError(SCHEMA_MESSAGE, 503);
  }
  if (logsError?.code === "23514" && mailer.mode === "simulated") {
    const compatibleRows = logRows.map((row) => ({
      ...row,
      status: row.status === "simulated" ? "sent" : row.status,
    }));
    const { error: compatibilityError } = await supabase
      .from("campaign_logs")
      .insert(compatibleRows);
    if (compatibilityError) throw compatibilityError;
  } else if (logsError) {
    mailer.close();
    throw logsError;
  }

  if (settings.followups.enabled && mailer.provider !== "simulated") {
    const followupRows = logs.filter((log) => log.status === "sent").map((log) => ({
      id: createId(),
      campaign_id: campaignId,
      campaign_log_id: log.id,
      subscriber_id: log.subscriberId,
      email: log.email,
      initial_sent_at: log.createdAt,
      replied: false,
      follow_up_sent_at: null,
      follow_up_count: 0,
      status: "pending",
      last_error: null,
    }));
    if (followupRows.length) {
      const { error: queueError } = await supabase
        .from("follow_up_queue")
        .insert(followupRows);
      if (queueError) {
        mailer.close();
        throw queueError;
      }
    }
  }
  mailer.close();

  return {
    campaign: mapCampaign(storedCampaign),
    sent,
    failed,
    mode: mailer.mode,
  };
}
