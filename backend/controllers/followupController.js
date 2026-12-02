import { ImapFlow } from "imapflow";
import { createId, getSupabaseClient } from "../config/db.js";
import { createMailer } from "../config/mailer.js";
import { getApplicationSettings, getGmailCredentials } from "./settingsController.js";
import { fetchAllRows } from "../utils/paginate.js";
import { createOneClickUnsubscribeUrl, createUnsubscribeUrl } from "../utils/unsubscribe.js";
import { isMissingColumnError } from "../utils/http.js";

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function fillTemplate(text, subscriber, campaign, senderName) {
  return text
    .replaceAll("{{name}}", subscriber.name || "there")
    .replaceAll("{{email}}", subscriber.email)
    .replaceAll("{{subject}}", campaign.subject || "")
    .replaceAll("{{campaignName}}", campaign.campaign_name || "")
    .replaceAll("{{senderName}}", senderName || "The team");
}

async function getActiveSubscribers(supabase, queue) {
  const ids = [...new Set(queue.map((item) => item.subscriber_id).filter(Boolean))];
  if (!ids.length) return new Map();
  let rows;
  try {
    rows = await fetchAllRows(supabase.from("subscribers")
      .select("id,name,email,subscribed,status")
      .in("id", ids)
      .eq("status", "subscribed"));
  } catch (error) {
    if (!isMissingColumnError(error)) throw error;
    rows = await fetchAllRows(supabase.from("subscribers")
      .select("id,name,email,subscribed")
      .in("id", ids)
      .eq("subscribed", true));
  }
  return new Map(rows.map((row) => [row.id, row]));
}

async function checkReplies(gmail, queue, sentMessageIds) {
  const earliest = queue.reduce(
    (date, row) => Math.min(date, new Date(row.initial_sent_at).getTime()),
    Date.now(),
  );
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: gmail.user, pass: gmail.password },
    logger: false,
    socketTimeout: 30000,
  });
  const replies = new Set();
  let lock;
  try {
    await client.connect();
    lock = await client.getMailboxLock("INBOX");
    const uids = await client.search({ since: new Date(earliest) }, { uid: true });
    if (uids && uids.length) {
      for await (const message of client.fetch(uids.join(","), {
        uid: true,
        envelope: true,
        internalDate: true,
        headers: ["in-reply-to", "references"],
      }, { uid: true })) {
        const from = (message.envelope?.from || [])
          .map((address) => address.address?.toLowerCase())
          .filter(Boolean);
        const receivedAt = new Date(message.internalDate || message.envelope?.date || 0).getTime();
        const headers = message.headers?.toString("utf8") || "";
        const references = [
          message.envelope?.inReplyTo || "",
          ...((headers.match(/^(?:in-reply-to|references):[^\r\n]*(?:\r?\n[ \t][^\r\n]*)*/gim) || [])),
        ].join(" ").toLowerCase();
        for (const row of queue) {
          const messageId = sentMessageIds.get(row.campaign_log_id)?.toLowerCase();
          const referencesOriginal = messageId
            ? references.includes(messageId.replace(/[<>]/g, ""))
            : true;
          if (receivedAt >= new Date(row.initial_sent_at).getTime() &&
              from.includes(row.email.toLowerCase()) && referencesOriginal) {
            replies.add(row.id);
          }
        }
      }
    }
  } finally {
    lock?.release();
    if (client.usable) await client.logout();
  }
  return replies;
}

export async function markFollowupReplied(campaignId, logId) {
  const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if (!uuidPattern.test(campaignId) || !uuidPattern.test(logId)) {
    return { updated: false };
  }
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("follow_up_queue")
    .update({
      replied: true,
      replied_at: new Date().toISOString(),
      status: "replied",
      last_error: null,
    })
    .eq("campaign_id", campaignId)
    .eq("campaign_log_id", logId)
    .neq("status", "completed")
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) return { updated: false };
  return { updated: true };
}

export async function runDueFollowups(origin) {
  const [gmail, settings] = await Promise.all([
    getGmailCredentials(),
    getApplicationSettings(),
  ]);
  if (!settings.followups.enabled) {
    return { checked: 0, replied: 0, sent: 0, failed: 0, skipped: 0, disabled: true };
  }
  if (!gmail.user || !gmail.password) {
    throw new Error("Connect a Gmail account to check replies and send follow-ups.");
  }
  const supabase = getSupabaseClient();
  const queue = await fetchAllRows(supabase.from("follow_up_queue")
    .select("*")
    .eq("status", "pending")
    .eq("replied", false)
    .order("initial_sent_at", { ascending: true }));
  if (!queue.length) {
    return { checked: 0, replied: 0, sent: 0, failed: 0, skipped: 0, disabled: false };
  }

  const { data: originalLogs, error: originalLogsError } = await supabase
    .from("campaign_logs")
    .select("id,provider_id")
    .in("id", queue.map((item) => item.campaign_log_id));
  if (originalLogsError) throw originalLogsError;
  const sentMessageIds = new Map(originalLogs.map((row) => [row.id, row.provider_id]));
  const replies = await checkReplies(gmail, queue, sentMessageIds);
  for (const id of replies) {
    const { error } = await supabase.from("follow_up_queue")
      .update({ replied: true, replied_at: new Date().toISOString(), status: "replied" })
      .eq("id", id)
      .eq("status", "pending");
    if (error) throw error;
  }

  const remaining = queue.filter((item) => !replies.has(item.id));
  const activeSubscribers = await getActiveSubscribers(supabase, remaining);
  const delayMs = settings.followups.delayValue *
    (settings.followups.delayUnit === "hours" ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000);
  const now = Date.now();
  for (const item of remaining) {
    if (item.follow_up_count >= settings.followups.maxFollowups ||
        !activeSubscribers.has(item.subscriber_id)) {
      const { error } = await supabase.from("follow_up_queue")
        .update({
          status: "completed",
          last_error: activeSubscribers.has(item.subscriber_id)
            ? null
            : "Recipient is unsubscribed or no longer exists.",
        })
        .eq("id", item.id)
        .eq("status", "pending");
      if (error) throw error;
    }
  }
  const due = remaining.filter((item) => {
    const lastSentAt = item.follow_up_sent_at || item.initial_sent_at;
    const reachedLimit = item.follow_up_count >= settings.followups.maxFollowups;
    return !reachedLimit && activeSubscribers.has(item.subscriber_id) &&
      now - new Date(lastSentAt).getTime() >= delayMs;
  });
  const skipped = remaining.length - due.length;
  const campaigns = await Promise.all([...new Set(due.map((item) => item.campaign_id))]
    .map(async (campaignId) => {
      const { data, error } = await supabase.from("campaigns")
        .select("id,campaign_name,subject,from_name")
        .eq("id", campaignId)
        .maybeSingle();
      if (error) throw error;
      return [campaignId, data];
    }));
  const campaignById = new Map(campaigns.filter(([, campaign]) => campaign));
  const mailer = createMailer({ gmail });
  const results = { checked: queue.length, replied: replies.size, sent: 0, failed: 0, skipped };
  try {
    for (const item of due) {
      const subscriber = activeSubscribers.get(item.subscriber_id);
      const campaign = campaignById.get(item.campaign_id);
      if (!subscriber || !campaign) {
        results.skipped += 1;
        continue;
      }

      const currentRecipient = await getActiveSubscribers(supabase, [item]);
      if (!currentRecipient.has(item.subscriber_id)) {
        const { error } = await supabase.from("follow_up_queue")
          .update({
            status: "completed",
            last_error: "Recipient is unsubscribed or no longer exists.",
          })
          .eq("id", item.id)
          .eq("status", "pending");
        if (error) throw error;
        results.skipped += 1;
        continue;
      }

      const claim = await supabase.from("follow_up_queue")
        .update({ status: "sending", last_error: null })
        .eq("id", item.id)
        .eq("status", "pending")
        .eq("replied", false)
        .select("id")
        .maybeSingle();
      if (claim.error) throw claim.error;
      if (!claim.data) {
        results.skipped += 1;
        continue;
      }

      const unsubscribeUrl = createUnsubscribeUrl(subscriber.email, origin);
      const oneClickUrl = createOneClickUnsubscribeUrl(subscriber.email, origin);
      const subject = fillTemplate(settings.followups.subject, subscriber, campaign, campaign.from_name);
      const body = fillTemplate(settings.followups.body, subscriber, campaign, campaign.from_name);
      const html = `${body.split(/\r?\n/).map((line) => line
        ? `<p>${escapeHtml(line)}</p>`
        : "<p>&nbsp;</p>").join("\n")}<hr><p style="color:#777;font-size:12px">You’re receiving this email because you subscribed to our updates. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p>`;

      const result = await mailer.send({
        to: subscriber.email,
        subject,
        html,
        fromName: campaign.from_name || gmail.senderName,
        replyTo: gmail.replyTo,
        headers: {
          "List-Unsubscribe": `<${oneClickUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      });
      if (!result.success) {
        results.failed += 1;
        const { error } = await supabase.from("follow_up_queue")
          .update({ status: "pending", last_error: result.error || "Gmail send failed." })
          .eq("id", item.id)
          .eq("status", "sending");
        if (error) throw error;
        continue;
      }

      const sentAt = new Date().toISOString();
      const { error: logError } = await supabase.from("campaign_logs").insert({
        id: createId(),
        campaign_id: item.campaign_id,
        subscriber_id: item.subscriber_id,
        email: subscriber.email,
        status: "sent",
        mode: "live",
        provider_id: result.id || null,
        error: null,
        created_at: sentAt,
        is_follow_up: true,
      });
      if (logError) throw logError;

      const followupCount = item.follow_up_count + 1;
      const nextStatus = followupCount >= settings.followups.maxFollowups
        ? "completed"
        : "pending";
      const { error: updateError } = await supabase.from("follow_up_queue")
        .update({
          follow_up_sent_at: sentAt,
          follow_up_count: followupCount,
          status: nextStatus,
          last_error: null,
        })
        .eq("id", item.id)
        .eq("status", "sending");
      if (updateError) throw updateError;
      results.sent += 1;
    }
  } finally {
    mailer.close();
  }

  return results;
}
