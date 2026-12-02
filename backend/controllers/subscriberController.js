import { createId, getSupabaseClient } from "../config/db.js";
import { HttpError, isMissingColumnError } from "../utils/http.js";
import { fetchAllRows } from "../utils/paginate.js";
import {
  filterDuplicates,
  normalizeEmail,
  parseCsv,
  validateSubscriber,
} from "../utils/validator.js";

const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function mapSubscriber(row) {
  const subscribed = typeof row.subscribed === "boolean"
    ? row.subscribed
    : row.status === "subscribed";
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    tag: row.tag,
    subscribed,
    createdAt: row.created_at,
  };
}

export async function listSubscribers({ search = "", status = "all", tag = "" } = {}) {
  const supabase = getSupabaseClient();
  let query = supabase.from("subscribers").select("*").order("created_at", {
    ascending: false,
  });
  if (tag) query = query.eq("tag", tag);

  if (status === "active" || status === "unsubscribed") {
    query = query.eq("status", status === "active" ? "subscribed" : "unsubscribed");
  }
  let data;
  try {
    data = await fetchAllRows(query);
  } catch (error) {
    if (!isMissingColumnError(error)) throw error;
    let legacyQuery = supabase.from("subscribers").select("*").order("created_at", {
      ascending: false,
    });
    if (tag) legacyQuery = legacyQuery.eq("tag", tag);
    if (status === "active") legacyQuery = legacyQuery.eq("subscribed", true);
    if (status === "unsubscribed") legacyQuery = legacyQuery.eq("subscribed", false);
    data = await fetchAllRows(legacyQuery);
  }

  const normalizedSearch = search.trim().toLowerCase();
  const subscribers = data
    .map(mapSubscriber)
    .filter((subscriber) => !normalizedSearch || [
      subscriber.name,
      subscriber.email,
      subscriber.tag,
    ].some((value) => value?.toLowerCase().includes(normalizedSearch)));
  return { subscribers };
}

export async function addSubscriber(input) {
  const checked = validateSubscriber(input);
  if (!checked.valid) throw new HttpError(checked.error);

  const supabase = getSupabaseClient();
  const existing = await fetchAllRows(supabase
    .from("subscribers")
    .select("email"));
  if (existing.some(
    (subscriber) => normalizeEmail(subscriber.email) === checked.subscriber.email,
  )) {
    throw new HttpError("This email is already in your audience.", 409);
  }

  const row = {
    id: createId(),
    ...checked.subscriber,
    subscribed: true,
    status: "subscribed",
    created_at: new Date().toISOString(),
  };
  let result = await supabase
    .from("subscribers")
    .insert(row)
    .select("*")
    .single();
  if (isMissingColumnError(result.error)) {
    const legacyRow = Object.fromEntries(
      Object.entries(row).filter(([column]) => column !== "status"),
    );
    result = await supabase.from("subscribers").insert(legacyRow).select("*").single();
  }
  if (result.error?.code === "23505") {
    throw new HttpError("This email is already in your audience.", 409);
  }
  if (result.error) throw result.error;
  return { subscriber: mapSubscriber(result.data) };
}

export async function importSubscribers(csv) {
  let parsed;
  try {
    parsed = parseCsv(csv);
  } catch (error) {
    throw new HttpError(error.message);
  }
  if (parsed.valid.length + parsed.invalid.length > 5000) {
    throw new HttpError("Import is limited to 5,000 rows at a time.");
  }

  const supabase = getSupabaseClient();
  const existing = await fetchAllRows(supabase
    .from("subscribers")
    .select("email"));

  const { unique, duplicates: existingDuplicates } = filterDuplicates(
    parsed.valid,
    existing.map((subscriber) => subscriber.email),
  );
  const createdAt = new Date().toISOString();
  const rows = unique.map((subscriber) => ({
    id: createId(),
    ...subscriber,
    subscribed: true,
    status: "subscribed",
    created_at: createdAt,
  }));
  let imported = 0;
  if (rows.length) {
    let result = await supabase
      .from("subscribers")
      .upsert(rows, { onConflict: "email", ignoreDuplicates: true })
      .select("id");
    if (isMissingColumnError(result.error)) {
      const legacyRows = rows.map((row) => Object.fromEntries(
        Object.entries(row).filter(([column]) => column !== "status"),
      ));
      result = await supabase
        .from("subscribers")
        .upsert(legacyRows, { onConflict: "email", ignoreDuplicates: true })
        .select("id");
    }
    if (result.error) throw result.error;
    imported = result.data.length;
  }

  return {
    imported,
    duplicates: existingDuplicates + unique.length - imported,
    invalid: parsed.invalid.length,
    errors: parsed.invalid,
  };
}

export async function updateSubscriber(id, input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) input = {};
  if (typeof input.subscribed !== "boolean" &&
      input.name === undefined && input.tag === undefined) {
    throw new HttpError("Provide a subscription status, name, or tag to update.");
  }
  const name = input.name === undefined ? undefined : String(input.name).trim();
  const tag = input.tag === undefined ? undefined : String(input.tag).trim();
  if (name?.length > 120 || tag?.length > 80) {
    throw new HttpError("Name must be 120 characters or fewer and tag 80 characters or fewer.");
  }

  if (!UUID_PATTERN.test(id)) throw new HttpError("Subscriber not found.", 404);

  const supabase = getSupabaseClient();
  const updates = {};
  if (typeof input.subscribed === "boolean") {
    updates.subscribed = input.subscribed;
    updates.status = input.subscribed ? "subscribed" : "unsubscribed";
  }
  if (name !== undefined) updates.name = name;
  if (tag !== undefined) updates.tag = tag;

  let result = await supabase
    .from("subscribers")
    .update(updates)
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (isMissingColumnError(result.error)) {
    const legacyUpdates = Object.fromEntries(
      Object.entries(updates).filter(([column]) => column !== "status"),
    );
    result = await supabase.from("subscribers")
      .update(legacyUpdates)
      .eq("id", id)
      .select("*")
      .maybeSingle();
  }
  if (result.error) throw result.error;
  if (!result.data) throw new HttpError("Subscriber not found.", 404);
  return { subscriber: mapSubscriber(result.data) };
}

export async function deleteSubscriber(id) {
  if (!UUID_PATTERN.test(id)) throw new HttpError("Subscriber not found.", 404);

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("subscribers")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError("Subscriber not found.", 404);
  return { deleted: true };
}
