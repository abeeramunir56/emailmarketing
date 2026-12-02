"use client";

import {
  Activity,
  ArrowDownToLine,
  BarChart3,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Eye,
  EyeOff,
  FileUp,
  Filter,
  FlaskConical,
  Inbox,
  LoaderCircle,
  Mail,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const EMPTY_CAMPAIGN = {
  campaignName: "",
  subject: "",
  fromName: "",
  body: "",
  targetTag: "",
};

const TEMPLATES = [
  {
    name: "Welcome Email",
    campaignName: "Welcome to our community",
    subject: "Welcome, {{name}} — we're glad you're here",
    body: "Hi {{name}},\n\nWelcome! We're so glad you joined us. You'll hear from us with useful updates, new ideas, and the occasional surprise.\n\nIn the meantime, just reply to this email if there's anything we can help with.\n\nWarmly,\nThe team",
  },
  {
    name: "Product Launch",
    campaignName: "Product launch announcement",
    subject: "Meet what's new at {{email}}",
    body: "Hi {{name}},\n\nWe've been working on something special, and today it's yours to explore.\n\nOur latest release is designed to make your day a little easier. Take a look at the new features on our website and let us know what you think.\n\nThanks for being part of the journey,\nThe team",
  },
  {
    name: "Monthly Newsletter",
    campaignName: "Monthly newsletter",
    subject: "Your monthly note is here, {{name}}",
    body: "Hi {{name}},\n\nHere's your monthly roundup:\n\n• The latest news from our team\n• A useful idea to try this month\n• What we're working on next\n\nThanks for reading, {{email}}. We hope you find something useful.\n\nSee you next month,\nThe team",
  },
  {
    name: "Promotional Offer",
    campaignName: "A special offer for you",
    subject: "{{name}}, here's a little something for you",
    body: "Hi {{name}},\n\nAs a thank-you for being with us, here's a special offer just for you.\n\nUse code THANKYOU at checkout to save on your next order. This offer is available for a limited time. Visit our website to explore the offer.\n\nEnjoy!\nThe team",
  },
];

const DEFAULT_FOLLOWUPS = {
  enabled: false,
  delayValue: 3,
  delayUnit: "days",
  subject: "Re: {{subject}}",
  body: "Hi {{name}},\n\nJust following up on my previous email. I’d be happy to answer any questions.\n\nBest,\n{{senderName}}",
  maxFollowups: 1,
};

const DEFAULT_PROFILE = {
  workspaceName: "MailPulse workspace",
  tagline: "Campaign studio",
  adminDisplayName: "",
  contactEmail: "",
};

const TABS = [
  { id: "audience", label: "Audience", icon: Users },
  { id: "composer", label: "Campaign composer", icon: Mail },
  { id: "history", label: "Campaigns & drafts", icon: Clock3 },
  { id: "settings", label: "Settings & follow-ups", icon: Settings2 },
];

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function personalize(text, subscriber) {
  return text
    .replaceAll("{{name}}", subscriber.name || "there")
    .replaceAll("{{email}}", subscriber.email || "hello@example.com");
}

function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

function Notice({ notice, onClose }) {
  if (!notice) return null;
  const failed = notice.type === "error";
  return (
    <div className={`notice ${failed ? "notice-error" : "notice-success"}`} role={failed ? "alert" : "status"}>
      {failed ? <CircleHelp size={17} /> : <Check size={17} />}
      <span>{notice.message}</span>
      <button type="button" aria-label="Dismiss notification" onClick={onClose}><X size={15} /></button>
    </div>
  );
}

function StatCard({ label, value, detail, icon: Icon, tone }) {
  return (
    <article className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon size={19} strokeWidth={1.8} /></div>
      <div className="stat-copy">
        <p>{label}</p>
        <div className="stat-value">{value}</div>
        <span>{detail}</span>
      </div>
    </article>
  );
}

function EmptyState({ title, description, action }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Mail size={22} /></div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export default function Home() {
  const [activeTab, setActiveTab] = useState("audience");
  const [subscribers, setSubscribers] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(null);
  const [authStatus, setAuthStatus] = useState("checking");
  const [authBusy, setAuthBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState(null);
  const [campaignForm, setCampaignForm] = useState(EMPTY_CAMPAIGN);
  const [draftId, setDraftId] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [subscriberForm, setSubscriberForm] = useState({ name: "", email: "", tag: "" });
  const [showAddForm, setShowAddForm] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [previewWidth, setPreviewWidth] = useState("desktop");
  const [logCampaign, setLogCampaign] = useState(null);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [gmailSettings, setGmailSettings] = useState({
    senderName: "",
    email: "",
    appPassword: "",
    hasAppPassword: false,
    source: "none",
    provider: "Simulated",
  });
  const [followupSettings, setFollowupSettings] = useState(DEFAULT_FOLLOWUPS);
  const [followupResult, setFollowupResult] = useState(null);
  const [profileSettings, setProfileSettings] = useState(DEFAULT_PROFILE);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGmailPassword, setShowGmailPassword] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const fileInput = useRef(null);
  const noticeTimer = useRef(null);

  const announce = useCallback((type, message) => {
    setNotice({ type, message });
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 5200);
  }, []);

  const request = useCallback(async (url, options = {}) => {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) setAuthStatus("signed-out");
      throw new Error(data.error || "Something went wrong. Please try again.");
    }
    return data;
  }, []);

  const loadSettings = useCallback(async () => {
    const result = await request("/api/settings");
    setGmailSettings((current) => ({
      ...current,
      ...result.gmail,
      appPassword: "",
    }));
    setFollowupSettings({ ...DEFAULT_FOLLOWUPS, ...result.followups });
    setProfileSettings({ ...DEFAULT_PROFILE, ...result.profile });
  }, [request]);

  const refresh = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const [subscriberData, campaignData] = await Promise.all([
        request("/api/subscribers"),
        request("/api/campaigns"),
      ]);
      setSubscribers(subscriberData.subscribers);
      setCampaigns(campaignData.campaigns);
      setDbConnected(true);
      return true;
    } catch (error) {
      setDbConnected(false);
      announce("error", error.message || "Could not load MailPulse data.");
      return false;
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [announce, request]);

  useEffect(() => {
    let active = true;
    const initialLoad = setTimeout(async () => {
      try {
        const session = await request("/api/auth/session");
        if (!active) return;
        if (!session.configured) {
          setAuthStatus("setup");
          setLoading(false);
          return;
        }
        if (!session.authenticated) {
          setAuthStatus("signed-out");
          setLoading(false);
          return;
        }
        setAuthStatus("authenticated");
        await Promise.all([refresh(), loadSettings()]);
      } catch (error) {
        if (!active) return;
        setAuthStatus("setup");
        setLoading(false);
        announce("error", error.message || "Could not check the MailPulse session.");
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(initialLoad);
      clearTimeout(noticeTimer.current);
    };
  }, [announce, loadSettings, refresh, request]);

  const activeSubscribers = useMemo(
    () => subscribers.filter((subscriber) => subscriber.subscribed),
    [subscribers],
  );
  const activeCount = activeSubscribers.length;
  const tags = useMemo(
    () => [...new Set(subscribers.map((subscriber) => subscriber.tag).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
    [subscribers],
  );
  const visibleSubscribers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return subscribers.filter((subscriber) => {
      const matchesQuery = !normalizedQuery ||
        [subscriber.name, subscriber.email, subscriber.tag]
          .some((value) => value?.toLowerCase().includes(normalizedQuery));
      const matchesStatus = statusFilter === "all" ||
        (statusFilter === "active" ? subscriber.subscribed : !subscriber.subscribed);
      return matchesQuery && matchesStatus &&
        (!tagFilter || subscriber.tag === tagFilter);
    });
  }, [query, statusFilter, subscribers, tagFilter]);
  const sentCampaigns = campaigns.filter((campaign) => campaign.status !== "draft");
  const liveCampaigns = sentCampaigns.filter((campaign) => campaign.mode === "live");
  const totalDelivered = liveCampaigns.reduce((sum, campaign) => sum + (campaign.sentCount ?? campaign.sent ?? 0), 0);
  const totalFailed = liveCampaigns.reduce((sum, campaign) => sum + (campaign.failedCount ?? campaign.failed ?? 0), 0);
  const deliveryRate = totalDelivered + totalFailed
    ? Math.round((totalDelivered / (totalDelivered + totalFailed)) * 100)
    : 0;
  const targetRecipients = campaignForm.targetTag
    ? activeSubscribers.filter((subscriber) => subscriber.tag === campaignForm.targetTag).length
    : activeCount;
  const sampleSubscriber = activeSubscribers[0] || {
    name: "Alex Morgan",
    email: "alex@example.com",
  };
  const previewBody = personalize(
    campaignForm.body || "Your thoughtful update starts here...",
    sampleSubscriber,
  );

  const workspaceInitials = profileSettings.workspaceName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("") || "MP";

  async function saveGmailSettings(event) {
    event.preventDefault();
    setBusy("gmail-save");
    try {
      const result = await request("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          gmail: {
            senderName: gmailSettings.senderName,
            email: gmailSettings.email,
            appPassword: gmailSettings.appPassword,
          },
        }),
      });
      setGmailSettings((current) => ({ ...current, ...result.gmail, appPassword: "" }));
      announce("success", "Gmail sender settings saved.");
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function testGmail() {
    setBusy("gmail-test");
    try {
      const result = await request("/api/settings/gmail/test", {
        method: "POST",
        body: JSON.stringify({
          senderName: gmailSettings.senderName,
          email: gmailSettings.email,
          appPassword: gmailSettings.appPassword,
        }),
      });
      announce("success", `Gmail connection verified for ${result.email}.`);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function disconnectGmail() {
    setBusy("gmail-save");
    try {
      const result = await request("/api/settings", {
        method: "PUT",
        body: JSON.stringify({ gmail: { disconnect: true } }),
      });
      setGmailSettings((current) => ({ ...current, ...result.gmail, appPassword: "" }));
      announce("success", result.gmail.source === "environment"
        ? "Saved Gmail account removed. Environment mail settings remain active."
        : "Saved Gmail account disconnected.");
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function saveFollowupSettings(event) {
    event.preventDefault();
    setBusy("followups-save");
    try {
      const result = await request("/api/settings", {
        method: "PUT",
        body: JSON.stringify({ followups: followupSettings }),
      });
      setFollowupSettings({ ...DEFAULT_FOLLOWUPS, ...result.followups });
      announce("success", "Follow-up rules saved.");
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function runFollowups() {
    setBusy("followups-run");
    setFollowupResult(null);
    try {
      const result = await request("/api/followups/run", { method: "POST" });
      setFollowupResult(result);
      announce(
        result.failed ? "error" : "success",
        result.disabled
          ? "Automated follow-ups are disabled."
          : `Checked ${result.checked}; ${result.replied} replies found; ${result.sent} follow-ups sent; ${result.failed} failed; ${result.skipped} skipped.`,
      );
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function markReplied(log) {
    setBusy(`reply-${log.id}`);
    try {
      const result = await request(`/api/campaigns/${log.campaignId}/logs/${log.id}`, { method: "PATCH" });
      if (!result.updated) {
        announce("error", "No follow-up tracking entry exists for this recipient.");
        return;
      }
      setLogs((current) => current.map((item) => item.id === log.id
        ? { ...item, replied: true, canMarkReplied: false, followUpStatus: "replied" }
        : item));
      announce("success", `${log.email} marked as replied; future follow-ups will be skipped.`);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function saveProfileSettings(event) {
    event.preventDefault();
    setBusy("profile-save");
    try {
      const result = await request("/api/settings", {
        method: "PUT",
        body: JSON.stringify({ profile: profileSettings }),
      });
      setProfileSettings({ ...DEFAULT_PROFILE, ...result.profile });
      setGmailSettings((current) => ({
        ...current,
        senderName: result.profile.adminDisplayName || current.senderName,
      }));
      announce("success", "Profile and workspace settings saved.");
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function changeAdminPassword(event) {
    event.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      announce("error", "The new password confirmation does not match.");
      return;
    }
    setBusy("password-change");
    try {
      await request("/api/settings/password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        }),
      });
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      announce("success", "Admin password changed. Use the new password next time you sign in.");
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function addSubscriber(event) {
    event.preventDefault();
    setBusy("add");
    try {
      await request("/api/subscribers", {
        method: "POST",
        body: JSON.stringify(subscriberForm),
      });
      setSubscriberForm({ name: "", email: "", tag: "" });
      setShowAddForm(false);
      announce("success", "Subscriber added to your audience.");
      await refresh(false);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function importSubscribers(text) {
    if (!text.trim()) {
      announce("error", "Add some CSV rows or choose a .csv file first.");
      return;
    }
    setBusy("import");
    try {
      const result = await request("/api/subscribers/import", {
        method: "POST",
        body: JSON.stringify({ csv: text }),
      });
      setCsvText("");
      setShowImport(false);
      announce(
        result.imported > 0 ? "success" : "error",
        `${result.imported} imported · ${result.duplicates} duplicates and ${result.invalid} invalid rows skipped.`,
      );
      await refresh(false);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function handleFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      announce("error", "Choose a .csv file to import.");
      event.target.value = "";
      return;
    }
    try {
      await importSubscribers(await file.text());
    } catch (error) {
      announce("error", error.message || "Could not read that CSV file.");
    } finally {
      event.target.value = "";
    }
  }

  function exportSubscribers() {
    const rows = [
      ["name", "email", "tag", "status", "created_at"],
      ...visibleSubscribers.map((subscriber) => [
        subscriber.name,
        subscriber.email,
        subscriber.tag,
        subscriber.subscribed ? "subscribed" : "unsubscribed",
        subscriber.createdAt,
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "mailpulse-subscribers.csv";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce("success", `Exported ${visibleSubscribers.length} filtered contacts to CSV.`);
  }

  async function toggleSubscriber(subscriber) {
    setBusy(subscriber.id);
    try {
      await request(`/api/subscribers/${subscriber.id}`, {
        method: "PATCH",
        body: JSON.stringify({ subscribed: !subscriber.subscribed }),
      });
      announce("success", `${subscriber.email} ${subscriber.subscribed ? "unsubscribed" : "resubscribed"}.`);
      await refresh(false);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function deleteSubscriber(subscriber) {
    if (!window.confirm(`Permanently remove ${subscriber.email} from your audience?`)) return;
    setBusy(subscriber.id);
    try {
      await request(`/api/subscribers/${subscriber.id}`, { method: "DELETE" });
      announce("success", "Subscriber removed.");
      await refresh(false);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  function applyTemplate(template) {
    setCampaignForm((current) => ({ ...current, ...template }));
    setDraftId("");
    announce("success", `${template.name} template loaded.`);
  }

  function editDraft(draft) {
    setCampaignForm({
      campaignName: draft.campaignName || "",
      subject: draft.subject || "",
      fromName: draft.fromName || "",
      body: draft.body || "",
      targetTag: draft.targetTag || "",
    });
    setDraftId(draft.id);
    setActiveTab("composer");
  }

  async function saveDraft(event) {
    event?.preventDefault();
    if (!campaignForm.campaignName.trim()) {
      announce("error", "Add a campaign name before saving this draft.");
      return;
    }
    setBusy("draft");
    try {
      const result = await request(
        draftId ? `/api/campaigns/${draftId}` : "/api/campaigns",
        {
          method: draftId ? "PATCH" : "POST",
          body: JSON.stringify(campaignForm),
        },
      );
      setDraftId(result.campaign.id);
      announce("success", "Campaign draft saved.");
      await refresh(false);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function sendCampaign(event) {
    event.preventDefault();
    setBusy("send");
    try {
      const result = await request("/api/campaigns/send", {
        method: "POST",
        body: JSON.stringify({ ...campaignForm, campaignId: draftId || undefined }),
      });
      const wording = result.mode === "simulated" ? "simulated" : "delivered";
      announce(
        result.failed ? "error" : "success",
        `${result.sent} ${wording} · ${result.failed} failed${result.mode === "simulated" ? " (preview mode; no Resend API key)." : "."}`,
      );
      setCampaignForm(EMPTY_CAMPAIGN);
      setDraftId("");
      setActiveTab("history");
      await refresh(false);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function sendTestEmail() {
    if (!testEmail.trim()) {
      announce("error", "Enter an address for the test email.");
      return;
    }
    setBusy("test");
    try {
      const result = await request("/api/campaigns/test", {
        method: "POST",
        body: JSON.stringify({ ...campaignForm, testEmail }),
      });
      announce(
        "success",
        result.mode === "simulated"
          ? "Test was simulated. Connect Gmail or configure Resend to deliver an actual test."
          : `Test email sent to ${testEmail}.`,
      );
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function showLogs(campaign) {
    setLogCampaign(campaign);
    setLogs([]);
    setLogsLoading(true);
    try {
      const result = await request(`/api/campaigns/${campaign.id}/logs`);
      setLogs(result.logs);
    } catch (error) {
      announce("error", error.message);
      setLogCampaign(null);
    } finally {
      setLogsLoading(false);
    }
  }

  async function deleteDraft(draft) {
    if (!window.confirm(`Delete the “${draft.campaignName}” draft?`)) return;
    setBusy(draft.id);
    try {
      await request(`/api/campaigns/${draft.id}`, { method: "DELETE" });
      if (draftId === draft.id) {
        setDraftId("");
        setCampaignForm(EMPTY_CAMPAIGN);
      }
      announce("success", "Draft deleted.");
      await refresh(false);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setBusy("");
    }
  }

  async function login(event) {
    event.preventDefault();
    setAuthBusy(true);
    try {
      await request("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      setPassword("");
      setAuthStatus("authenticated");
      announce("success", "You’re signed in.");
      await Promise.all([refresh(), loadSettings()]);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function logout() {
    setAuthBusy(true);
    try {
      await request("/api/auth/logout", { method: "POST" });
      setAuthStatus("signed-out");
      setSubscribers([]);
      setCampaigns([]);
    } catch (error) {
      announce("error", error.message);
    } finally {
      setAuthBusy(false);
    }
  }

  const drafts = campaigns.filter((campaign) => campaign.status === "draft");

  if (authStatus !== "authenticated") {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <div className="auth-brand">
            <span className="brand-mark"><Activity size={21} strokeWidth={2.5} /></span>
            <span>mail<span>pulse</span></span>
          </div>
          {authStatus === "checking" ? (
            <div className="table-loading"><LoaderCircle className="spin" size={18} /> Checking secure session…</div>
          ) : authStatus === "setup" ? (
            <>
              <h1>Finish MailPulse setup</h1>
              <p>Configure <code>MAILPULSE_ADMIN_PASSWORD</code> (16+ characters) and <code>MAILPULSE_SESSION_SECRET</code> (32+ characters) in your server environment, then restart the app.</p>
            </>
          ) : (
            <>
              <h1>Sign in to MailPulse</h1>
              <p>Your audience and campaign tools are protected by a secure admin session.</p>
              <form className="auth-form" onSubmit={login}>
                <label htmlFor="admin-password">Admin password</label>
                <input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
                <button className="button button-primary" disabled={authBusy || !password}>
                  {authBusy ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} Sign in
                </button>
              </form>
            </>
          )}
        </section>
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="MailPulse home">
          <span className="brand-mark"><Activity size={21} strokeWidth={2.5} /></span>
          <span>mail<span>pulse</span></span>
        </Link>
        <div className="workspace-label">EMAIL MARKETING</div>
        <nav className="side-nav" aria-label="Main navigation">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              className={activeTab === id ? "nav-item nav-item-active" : "nav-item"}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {id === "audience" && subscribers.length > 0 && (
                <span className="nav-count">{subscribers.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="plan-card">
            <div className="plan-icon"><Sparkles size={16} /></div>
            <strong>Make every message count</strong>
            <p>Personalize your campaigns and grow a thoughtful audience.</p>
          </div>
          <button type="button" className="profile" onClick={() => setShowProfileModal(true)} aria-label="Open profile and workspace settings">
            <span className="profile-avatar">{workspaceInitials}</span>
            <span><strong>{profileSettings.workspaceName}</strong><small>{profileSettings.tagline || "Workspace settings"}</small></span>
            <Settings2 size={15} />
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>MailPulse</span><span className="crumb-slash">/</span>
            <strong>{TABS.find((tab) => tab.id === activeTab)?.label}</strong>
          </div>
          <div className="topbar-actions">
            <span className={`save-indicator ${dbConnected === false ? "connection-error" : ""}`}><span />{dbConnected === null ? "Connecting to Supabase…" : dbConnected ? "Supabase connected" : "Supabase unavailable"}</span>
            <button type="button" className="sign-out-button" onClick={logout} disabled={authBusy}>Sign out</button>
            <button type="button" className="top-avatar" aria-label="Open profile and workspace settings" onClick={() => setShowProfileModal(true)}>{workspaceInitials}</button>
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-dot" /> EMAIL MARKETING STUDIO</div>
              <h1>{activeTab === "audience" ? "Your audience" : activeTab === "composer" ? (draftId ? "Edit campaign draft" : "Create a campaign") : activeTab === "settings" ? "Sender & follow-up settings" : "Campaigns & drafts"}<span className="wave">✦</span></h1>
              <p>{activeTab === "audience" ? "Manage your subscribers and build relevant segments." : activeTab === "composer" ? "Make something your subscribers will be glad to open." : activeTab === "settings" ? "Connect your sender and control automated follow-ups." : "Review delivery results and pick up a saved draft."}</p>
            </div>
            {activeTab === "audience" && (
              <button type="button" className="button button-primary" onClick={() => setShowAddForm(true)}>
                <Plus size={17} /> Add subscriber
              </button>
            )}
            {activeTab === "composer" && (
              <button type="button" className="button button-primary" onClick={() => document.getElementById("campaign-name")?.focus()}>
                <Plus size={17} /> New campaign
              </button>
            )}
          </section>

          <section className="stats-grid" aria-label="Marketing analytics">
            <StatCard label="Total subscribers" value={subscribers.length.toLocaleString()} detail="All audience contacts" icon={Users} tone="icon-blue" />
            <StatCard label="Active subscribers" value={activeCount.toLocaleString()} detail="Eligible to receive campaigns" icon={Inbox} tone="icon-green" />
            <StatCard label="Unsubscribed" value={(subscribers.length - activeCount).toLocaleString()} detail="Suppressed from campaign sends" icon={Activity} tone="icon-orange" />
            <StatCard label="Campaigns sent" value={sentCampaigns.length.toLocaleString()} detail={`${deliveryRate}% live delivery success`} icon={BarChart3} tone="icon-purple" />
          </section>

          <div className="section-tabs" role="tablist" aria-label="MailPulse sections">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                type="button"
                key={id}
                className={`section-tab ${activeTab === id ? "section-tab-active" : ""}`}
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={16} /> {label}
                {id === "history" && drafts.length > 0 && <span className="tab-count">{drafts.length} drafts</span>}
              </button>
            ))}
          </div>

          {activeTab === "audience" && (
            <section className="panel audience-panel">
              <div className="panel-heading">
                <div><h2>Audience</h2><p>Filter, organize, and export your contacts.</p></div>
                <div className="heading-actions">
                  <button type="button" className="button button-outline" onClick={exportSubscribers} disabled={!visibleSubscribers.length}>
                    <ArrowDownToLine size={16} /> Export CSV
                  </button>
                  <button type="button" className="button button-outline" onClick={() => setShowImport((open) => !open)}>
                    <FileUp size={16} /> Import CSV
                  </button>
                  <button type="button" className="button button-primary button-small" onClick={() => setShowAddForm(true)}>
                    <Plus size={16} /> Add contact
                  </button>
                </div>
              </div>

              {showAddForm && (
                <form className="inline-form add-form" onSubmit={addSubscriber}>
                  <div className="form-heading">
                    <strong>Add a subscriber</strong>
                    <button type="button" aria-label="Close form" onClick={() => setShowAddForm(false)}><X size={16} /></button>
                  </div>
                  <div className="form-fields">
                    <label>Name<input value={subscriberForm.name} maxLength={120} onChange={(event) => setSubscriberForm({ ...subscriberForm, name: event.target.value })} placeholder="Alex Morgan" /></label>
                    <label>Email address<input required type="email" value={subscriberForm.email} onChange={(event) => setSubscriberForm({ ...subscriberForm, email: event.target.value })} placeholder="alex@example.com" /></label>
                    <label>Tag <span className="optional">(optional)</span><input value={subscriberForm.tag} maxLength={80} onChange={(event) => setSubscriberForm({ ...subscriberForm, tag: event.target.value })} placeholder="e.g. newsletter" /></label>
                  </div>
                  <div className="form-footer">
                    <span>They’ll be added as an active subscriber.</span>
                    <button className="button button-primary button-small" disabled={busy === "add"}>
                      {busy === "add" ? <LoaderCircle className="spin" size={15} /> : <Plus size={15} />} Add subscriber
                    </button>
                  </div>
                </form>
              )}

              {showImport && (
                <form className="inline-form import-form" onSubmit={(event) => { event.preventDefault(); importSubscribers(csvText); }}>
                  <div className="form-heading">
                    <div><strong>Import contacts</strong><span> Paste CSV rows below or upload a file.</span></div>
                    <button type="button" aria-label="Close import form" onClick={() => setShowImport(false)}><X size={16} /></button>
                  </div>
                  <p className="csv-hint">Format: <code>name,email,tag</code>. A header row is optional. Limit: 5,000 rows.</p>
                  <textarea value={csvText} onChange={(event) => setCsvText(event.target.value)} placeholder={"name,email,tag\nAlex Morgan,alex@example.com,newsletter\nSam Lee,sam@example.com,vip"} rows={4} />
                  <div className="form-footer">
                    <span>
                      <button type="button" className="button button-outline button-small" onClick={() => fileInput.current?.click()} disabled={busy === "import"}>
                        <FileUp size={15} /> Choose .csv file
                      </button>
                      <input ref={fileInput} className="visually-hidden" type="file" accept=".csv,text/csv" onChange={handleFile} />
                    </span>
                    <button className="button button-primary button-small" disabled={busy === "import" || !csvText.trim()}>
                      {busy === "import" ? <LoaderCircle className="spin" size={15} /> : <ArrowDownToLine size={15} />} Import contacts
                    </button>
                  </div>
                </form>
              )}

              <div className="table-toolbar">
                <div className="search-field">
                  <Search size={16} />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search contacts..." aria-label="Search contacts" />
                  {query && <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><X size={14} /></button>}
                </div>
                <div className="filter-group">
                  <label className="filter-select"><Filter size={15} /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by subscription status"><option value="all">All statuses</option><option value="active">Subscribed</option><option value="unsubscribed">Unsubscribed</option></select><ChevronDown size={14} /></label>
                  <label className="filter-select"><select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)} aria-label="Filter by tag"><option value="">All tags</option>{tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}</select><ChevronDown size={14} /></label>
                </div>
              </div>

              <div className="table-wrap">
                <table className="subscriber-table">
                  <thead><tr><th>CONTACT</th><th>TAG</th><th>STATUS</th><th>ADDED</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan="5"><div className="table-loading"><LoaderCircle className="spin" size={18} /> Loading audience…</div></td></tr>
                    ) : visibleSubscribers.length === 0 ? (
                      <tr><td colSpan="5"><EmptyState title={subscribers.length ? "No contacts found" : "Your audience starts here"} description={subscribers.length ? "Try another search or filter." : "Add a subscriber or import your contacts to get started."} action={!subscribers.length && <button type="button" className="button button-outline button-small" onClick={() => setShowImport(true)}><FileUp size={15} /> Import a CSV</button>} /></td></tr>
                    ) : visibleSubscribers.map((subscriber, index) => (
                      <tr key={subscriber.id}>
                        <td><div className="contact-cell"><span className={`contact-avatar avatar-${index % 5}`}>{(subscriber.name || subscriber.email).slice(0, 1).toUpperCase()}</span><span><strong>{subscriber.name || "—"}</strong><small>{subscriber.email}</small></span></div></td>
                        <td>{subscriber.tag ? <span className="tag-pill">{subscriber.tag}</span> : <span className="muted-dash">—</span>}</td>
                        <td><span className={`status-pill ${subscriber.subscribed ? "status-active" : "status-paused"}`} title={subscriber.subscribed ? "Subscribed contacts can receive campaigns and follow-ups." : "Unsubscribed contacts are automatically skipped by campaigns and follow-ups."}><span />{subscriber.subscribed ? "Subscribed" : "Unsubscribed"}</span></td>
                        <td className="date-cell">{formatDate(subscriber.createdAt)}</td>
                        <td><div className="row-actions">
                          <button type="button" title={subscriber.subscribed ? "Unsubscribe" : "Resubscribe"} disabled={busy === subscriber.id} onClick={() => toggleSubscriber(subscriber)}>
                            {busy === subscriber.id ? <LoaderCircle className="spin" size={15} /> : subscriber.subscribed ? "Unsubscribe" : "Resubscribe"}
                          </button>
                          <button type="button" className="delete-action" title="Delete subscriber" aria-label={`Delete ${subscriber.email}`} disabled={busy === subscriber.id} onClick={() => deleteSubscriber(subscriber)}><Trash2 size={15} /></button>
                        </div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="table-footer"><span>Showing <strong>{visibleSubscribers.length}</strong> of <strong>{subscribers.length}</strong> contacts</span><span>Only subscribed contacts receive campaigns</span></div>
            </section>
          )}

          {activeTab === "settings" && (
            <div className="settings-layout">
              <section className="panel settings-panel">
                <div className="panel-heading">
                  <div><h2><ShieldCheck size={16} /> Google Account / Gmail SMTP Sender Settings</h2><p>Connect Gmail for campaign delivery, test email, and follow-ups.</p></div>
                  <span className={`mode-badge ${gmailSettings.hasAppPassword ? "mode-live" : "mode-simulated"}`}><span />{gmailSettings.provider}</span>
                </div>
                <form className="settings-form" onSubmit={saveGmailSettings}>
                  <label>Sender display name
                    <input maxLength={120} value={gmailSettings.senderName} onChange={(event) => setGmailSettings({ ...gmailSettings, senderName: event.target.value })} placeholder="Jamie from MailPulse" />
                  </label>
                  <label>Gmail address
                    <input required type="email" autoComplete="email" value={gmailSettings.email} onChange={(event) => setGmailSettings({ ...gmailSettings, email: event.target.value })} placeholder="you@gmail.com" />
                  </label>
                  <label>Google App Password
                    <span className="secret-input">
                      <input type={showGmailPassword ? "text" : "password"} autoComplete="new-password" minLength={gmailSettings.hasAppPassword ? undefined : 16} maxLength={19} required={!gmailSettings.hasAppPassword} value={gmailSettings.appPassword} onChange={(event) => setGmailSettings({ ...gmailSettings, appPassword: event.target.value })} placeholder={gmailSettings.hasAppPassword ? "Saved securely — blank keeps current password" : "16-character Google App Password"} />
                      <button type="button" className="secret-toggle" aria-label={showGmailPassword ? "Hide app password" : "Show app password"} onClick={() => setShowGmailPassword((visible) => !visible)}>{showGmailPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                    </span>
                  </label>
                  <p className="settings-help">Create an App Password in your Google Account under <strong>Security → 2-Step Verification → App passwords</strong>. It is different from your Google account password. MailPulse encrypts saved passwords in Supabase; the password is never shown again.</p>
                  <p className="settings-source">{gmailSettings.source === "environment" ? "Gmail credentials are currently loaded from server environment variables." : gmailSettings.source === "dashboard" ? "A Gmail account is saved in this workspace." : "No Gmail account is connected. Resend or simulated mode will be used."}</p>
                  <div className="settings-actions">
                    <button type="button" className="button button-outline" disabled={Boolean(busy) || !gmailSettings.email || (!gmailSettings.appPassword && !gmailSettings.hasAppPassword)} onClick={testGmail}>
                      {busy === "gmail-test" ? <LoaderCircle className="spin" size={15} /> : <ShieldCheck size={15} />} Test Connection
                    </button>
                    <div>
                      {gmailSettings.source === "dashboard" && <button type="button" className="button button-outline" disabled={Boolean(busy)} onClick={disconnectGmail}>Disconnect Gmail</button>}
                      <button className="button button-primary" disabled={Boolean(busy)}>
                        {busy === "gmail-save" ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Save Gmail Settings
                      </button>
                    </div>
                  </div>
                </form>
              </section>

              <section className="panel settings-panel">
                <div className="panel-heading">
                  <div><h2><Clock3 size={16} /> Automated Follow-Up Rules</h2><p>Check Gmail for replies before sending follow-ups.</p></div>
                </div>
                <form className="settings-form" onSubmit={saveFollowupSettings}>
                  <label className="setting-toggle">
                    <span><strong>Enable automated follow-ups</strong><small>New live campaign deliveries will be queued for reply checks.</small></span>
                    <input type="checkbox" checked={followupSettings.enabled} onChange={(event) => setFollowupSettings({ ...followupSettings, enabled: event.target.checked })} />
                  </label>
                  <div className="settings-fields">
                    <label>Follow-up delay
                      <span className="field-inline">
                        <input type="number" min="1" max="365" value={followupSettings.delayValue} onChange={(event) => setFollowupSettings({ ...followupSettings, delayValue: Number(event.target.value) })} />
                        <select value={followupSettings.delayUnit} onChange={(event) => setFollowupSettings({ ...followupSettings, delayUnit: event.target.value })}><option value="hours">Hours</option><option value="days">Days</option></select>
                      </span>
                    </label>
                    <label>Max follow-ups per recipient
                      <input type="number" min="1" max="5" value={followupSettings.maxFollowups} onChange={(event) => setFollowupSettings({ ...followupSettings, maxFollowups: Number(event.target.value) })} />
                    </label>
                  </div>
                  <label>Follow-up subject template
                    <input maxLength={200} required value={followupSettings.subject} onChange={(event) => setFollowupSettings({ ...followupSettings, subject: event.target.value })} />
                  </label>
                  <label>Follow-up body template
                    <textarea maxLength={20000} required rows={7} value={followupSettings.body} onChange={(event) => setFollowupSettings({ ...followupSettings, body: event.target.value })} />
                  </label>
                  <p className="settings-help">Supported placeholders: <code>{"{{name}}"}</code>, <code>{"{{email}}"}</code>, <code>{"{{subject}}"}</code>, <code>{"{{campaignName}}"}</code>, and <code>{"{{senderName}}"}</code>. Replies and unsubscribed contacts are always skipped.</p>
                  <div className="automation-note">
                    <span>Due runs check Gmail IMAP before delivery. This action checks replies and processes due follow-ups.</span>
                    <button type="button" className="button button-outline" disabled={Boolean(busy) || !followupSettings.enabled} onClick={runFollowups}>
                      {busy === "followups-run" ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />} Check Replies & Run Due Follow-Ups
                    </button>
                  </div>
                  {followupResult && <p className="run-result">Last run: {followupResult.replied} replies · {followupResult.sent} sent · {followupResult.failed} failed · {followupResult.skipped} skipped.</p>}
                  <div className="settings-actions">
                    <span>Rules are stored in Supabase.</span>
                    <button className="button button-primary" disabled={Boolean(busy)}>
                      {busy === "followups-save" ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Save Follow-Up Settings
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}

          {activeTab === "composer" && (
            <div className="composer-layout">
              <section className="panel composer-panel">
                <div className="panel-heading">
                  <div><h2>Campaign details</h2><p>Choose a template, define your segment, and write your message.</p></div>
                  <span className="draft-badge"><span /> {draftId ? "SAVED DRAFT" : "UNSAVED"}</span>
                </div>
                <form onSubmit={sendCampaign}>
                  <label className="field-label" htmlFor="template-picker">Start with a template</label>
                  <select id="template-picker" className="text-input" value="" onChange={(event) => { const template = TEMPLATES.find((item) => item.name === event.target.value); if (template) applyTemplate(template); }}>
                    <option value="">Choose a ready-to-use template…</option>
                    {TEMPLATES.map((template) => <option key={template.name} value={template.name}>{template.name}</option>)}
                  </select>

                  <label className="field-label" htmlFor="campaign-name">Campaign name</label>
                  <input id="campaign-name" className="text-input" required maxLength={120} value={campaignForm.campaignName} onChange={(event) => setCampaignForm({ ...campaignForm, campaignName: event.target.value })} placeholder="e.g. November product update" />
                  <label className="field-label" htmlFor="campaign-subject">Email subject</label>
                  <input id="campaign-subject" className="text-input" required maxLength={200} value={campaignForm.subject} onChange={(event) => setCampaignForm({ ...campaignForm, subject: event.target.value })} placeholder="What’s on your mind?" />
                  <div className="sender-field">
                    <label className="field-label" htmlFor="from-name">From name <span className="optional">(optional)</span></label>
                    <input id="from-name" className="text-input" maxLength={100} value={campaignForm.fromName} onChange={(event) => setCampaignForm({ ...campaignForm, fromName: event.target.value })} placeholder="Your brand" />
                  </div>
                  <label className="field-label" htmlFor="campaign-target">Send to</label>
                  <select id="campaign-target" className="text-input" value={campaignForm.targetTag} onChange={(event) => setCampaignForm({ ...campaignForm, targetTag: event.target.value })}>
                    <option value="">All active subscribers ({activeCount})</option>
                    {tags.map((tag) => <option key={tag} value={tag}>{tag} segment ({activeSubscribers.filter((subscriber) => subscriber.tag === tag).length})</option>)}
                  </select>
                  <div className="body-label-row"><label className="field-label" htmlFor="campaign-body">Email content</label><span>Personalize with <code>{"{{name}}"}</code> and <code>{"{{email}}"}</code></span></div>
                  <textarea id="campaign-body" className="text-input body-textarea" required maxLength={20000} value={campaignForm.body} onChange={(event) => setCampaignForm({ ...campaignForm, body: event.target.value })} placeholder={"Hi {{name}},\n\nI have some exciting news to share with you..."} rows={10} />
                  <div className="editor-footer"><span><Sparkles size={14} /> Unsubscribe footer is added automatically</span><span>{campaignForm.body.length} / 20,000</span></div>
                  <div className="test-email-row">
                    <label className="field-label" htmlFor="test-email">Send yourself a test</label>
                    <div>
                      <input id="test-email" type="email" value={testEmail} onChange={(event) => setTestEmail(event.target.value)} placeholder="you@example.com" />
                      <button type="button" className="button button-outline button-small" disabled={Boolean(busy) || !campaignForm.subject || !campaignForm.body} onClick={sendTestEmail}>
                        {busy === "test" ? <LoaderCircle className="spin" size={15} /> : <FlaskConical size={15} />} Send test
                      </button>
                    </div>
                  </div>
                  <div className="send-footer">
                    <div><strong>{targetRecipients.toLocaleString()} recipients</strong><span>{campaignForm.targetTag ? `active “${campaignForm.targetTag}” segment` : "all active subscribers"}</span></div>
                    <div className="composer-actions">
                      <button type="button" className="button button-outline" disabled={busy === "draft"} onClick={() => saveDraft()}>
                        {busy === "draft" ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Save draft
                      </button>
                      <button className="button button-primary send-button" disabled={busy === "send" || busy === "draft" || busy === "test" || targetRecipients === 0}>
                        {busy === "send" ? <><LoaderCircle className="spin" size={16} /> Sending…</> : <><Send size={16} /> Send now</>}
                      </button>
                    </div>
                  </div>
                  {targetRecipients === 0 && <p className="send-note">There are no active subscribers in this audience segment.</p>}
                </form>
              </section>

              <aside className="preview-column">
                <div className="preview-heading">
                  <div><h2><Eye size={16} /> Live email preview</h2><p>Personalized with a real subscriber example.</p></div>
                  <div className="preview-width">
                    <button type="button" aria-label="Desktop preview width" aria-pressed={previewWidth === "desktop"} className={previewWidth === "desktop" ? "selected" : ""} onClick={() => setPreviewWidth("desktop")}><Monitor size={15} /></button>
                    <button type="button" aria-label="Mobile preview width" aria-pressed={previewWidth === "mobile"} className={previewWidth === "mobile" ? "selected" : ""} onClick={() => setPreviewWidth("mobile")}><Smartphone size={15} /></button>
                  </div>
                </div>
                <div className={`email-preview ${previewWidth === "mobile" ? "email-preview-mobile" : ""}`}>
                  <div className="email-window-bar"><span /><span /><span /><small>New message</small></div>
                  <div className="email-meta"><span>From</span><strong>{campaignForm.fromName || "MailPulse"} &lt;you@yourbrand.com&gt;</strong></div>
                  <div className="email-meta"><span>To</span><strong>{sampleSubscriber.name} &lt;{sampleSubscriber.email}&gt;</strong></div>
                  <div className="email-subject"><span>Subject</span><strong>{personalize(campaignForm.subject || "Your subject line goes here", sampleSubscriber)}</strong></div>
                  <div className="email-body">{previewBody.split("\n").map((line, index) => <p key={`${index}-${line}`}>{line || "\u00a0"}</p>)}</div>
                  <div className="preview-footer"><Sparkles size={13} /> Personalized for {sampleSubscriber.name}</div>
                  <div className="preview-unsubscribe">You’re receiving this email because you subscribed to our updates. <span>Unsubscribe</span></div>
                </div>
                <div className="preview-tip"><Sparkles size={16} /><p><strong>A little personalization goes a long way.</strong><br />Use <code>{"{{name}}"}</code> or <code>{"{{email}}"}</code> in your message.</p></div>
              </aside>
            </div>
          )}

          {activeTab === "history" && (
            <div className="history-sections">
              <section className="panel history-panel">
                <div className="panel-heading">
                  <div><h2>Saved drafts</h2><p>Pick up where you left off.</p></div>
                  <button type="button" className="button button-primary button-small" onClick={() => { setCampaignForm(EMPTY_CAMPAIGN); setDraftId(""); setActiveTab("composer"); }}><Plus size={16} /> Create campaign</button>
                </div>
                {loading ? <div className="history-loading"><LoaderCircle className="spin" size={19} /> Loading drafts…</div> : drafts.length === 0 ? (
                  <div className="compact-empty">No saved drafts yet.</div>
                ) : (
                  <div className="history-list">
                    {drafts.map((draft) => (
                      <article className="history-item draft-item" key={draft.id}>
                        <div className="history-icon"><Mail size={18} /></div>
                        <div className="history-main"><h3>{draft.campaignName}</h3><p>{draft.subject || "No subject yet"}</p><span>Updated {formatDate(draft.createdAt)} · {draft.targetTag ? `Tag: ${draft.targetTag}` : "All active subscribers"}</span></div>
                        <span className="campaign-status draft-status">Draft</span>
                        <button type="button" className="button button-outline button-small" onClick={() => editDraft(draft)}>Edit</button>
                        <button type="button" className="delete-action" aria-label={`Delete ${draft.campaignName}`} disabled={busy === draft.id} onClick={() => deleteDraft(draft)}>{busy === draft.id ? <LoaderCircle className="spin" size={15} /> : <Trash2 size={15} />}</button>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section className="panel history-panel">
                <div className="panel-heading"><div><h2>Sent campaigns</h2><p>Delivery results and recipient-level activity.</p></div></div>
                {loading ? <div className="history-loading"><LoaderCircle className="spin" size={19} /> Loading campaigns…</div> : sentCampaigns.length === 0 ? (
                  <EmptyState title="No campaigns sent yet" description="Create a campaign to send an update to your subscribers." action={<button type="button" className="button button-primary button-small" onClick={() => { setCampaignForm(EMPTY_CAMPAIGN); setDraftId(""); setActiveTab("composer"); }}><Plus size={15} /> Create campaign</button>} />
                ) : (
                  <div className="history-list">
                    {sentCampaigns.map((campaign) => (
                      <article className="history-item" key={campaign.id}>
                        <div className="history-icon"><Mail size={18} /></div>
                        <div className="history-main"><h3>{campaign.campaignName}</h3><p>{campaign.subject}</p><span>{formatDate(campaign.createdAt)} · {campaign.targetTag ? `Tag: ${campaign.targetTag}` : "All active subscribers"}</span></div>
                        <div className="history-stat"><strong>{campaign.recipients}</strong><span>recipients</span></div>
                        <div className="history-stat"><strong>{campaign.sentCount ?? campaign.sent ?? 0}</strong><span>delivered</span></div>
                        <div className="history-stat"><strong>{campaign.failedCount ?? campaign.failed ?? 0}</strong><span>failed</span></div>
                        <span className={`mode-badge ${campaign.mode === "live" ? "mode-live" : "mode-simulated"}`}><span />{campaign.mode === "live" ? "Live" : "Simulated"}</span>
                        <button type="button" className="button button-outline button-small logs-button" onClick={() => showLogs(campaign)}>View logs</button>
                      </article>
                    ))}
                  </div>
                )}
                {sentCampaigns.length > 0 && <div className="history-footnote"><span><span className="status-dot-green" /> Success rate: {deliveryRate}%</span><span><span className="status-dot-orange" /> Simulated sends are not delivered to real recipients.</span></div>}
              </section>
            </div>
          )}

          <footer className="page-footer"><span>© MailPulse</span><span>Thoughtful email, made personal <span className="footer-heart">✦</span></span><span>Audience data is stored in your configured Supabase project.</span></footer>
        </div>
      </main>

      {logCampaign && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setLogCampaign(null); }}>
          <section className="logs-modal" role="dialog" aria-modal="true" aria-labelledby="logs-title">
            <div className="panel-heading">
              <div><h2 id="logs-title">Delivery logs</h2><p>{logCampaign.campaignName} · {logCampaign.recipients} recipients</p></div>
              <button type="button" className="modal-close" aria-label="Close delivery logs" onClick={() => setLogCampaign(null)}><X size={18} /></button>
            </div>
            {logsLoading ? <div className="history-loading"><LoaderCircle className="spin" size={19} /> Loading delivery logs…</div> : logs.length === 0 ? (
              <div className="compact-empty">No recipient logs are available for this campaign.</div>
            ) : (
              <div className="logs-list">
                {logs.map((log) => (
                  <div className="log-row" key={log.id}>
                    <span className={`log-status log-${log.status}`}>{log.isFollowUp ? "follow-up" : log.status}</span>
                    <strong>{log.email}</strong>
                    <span>{log.error || log.providerId || log.mode}{log.followUpCount ? ` · ${log.followUpCount} follow-up(s)` : ""}</span>
                    {log.canMarkReplied && <button type="button" className="button button-outline button-small" disabled={busy === `reply-${log.id}`} onClick={() => markReplied(log)}>{busy === `reply-${log.id}` ? <LoaderCircle className="spin" size={14} /> : null} Mark replied</button>}
                    {log.replied && <span className="replied-indicator">Replied</span>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      {showProfileModal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowProfileModal(false); }}>
          <section className="profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title">
            <div className="panel-heading">
              <div><h2 id="profile-title">Profile & Workspace Settings</h2><p>Customize your workspace and admin contact details.</p></div>
              <button type="button" className="modal-close" aria-label="Close profile settings" onClick={() => setShowProfileModal(false)}><X size={18} /></button>
            </div>
            <form className="settings-form profile-form" onSubmit={saveProfileSettings}>
              <div className="profile-current">
                <span className="profile-avatar">{workspaceInitials}</span>
                <span><strong>{gmailSettings.email || "No sender connected"}</strong><small>{gmailSettings.provider} · {gmailSettings.source === "none" ? "Not connected" : "Sender account"}</small></span>
              </div>
              <div className="settings-fields">
                <label>Workspace name
                  <input required maxLength={80} value={profileSettings.workspaceName} onChange={(event) => setProfileSettings({ ...profileSettings, workspaceName: event.target.value })} />
                </label>
                <label>Workspace tagline
                  <input maxLength={100} value={profileSettings.tagline} onChange={(event) => setProfileSettings({ ...profileSettings, tagline: event.target.value })} placeholder="Campaign studio" />
                </label>
                <label>Admin / sender display name
                  <input maxLength={120} value={profileSettings.adminDisplayName} onChange={(event) => setProfileSettings({ ...profileSettings, adminDisplayName: event.target.value })} placeholder="Jamie from MailPulse" />
                </label>
                <label>Reply-To / contact email
                  <input type="email" value={profileSettings.contactEmail} onChange={(event) => setProfileSettings({ ...profileSettings, contactEmail: event.target.value })} placeholder="hello@example.com" />
                </label>
              </div>
              <div className="settings-actions">
                <span>Workspace details are stored in Supabase.</span>
                <button className="button button-primary" disabled={Boolean(busy)}>
                  {busy === "profile-save" ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Save Profile
                </button>
              </div>
            </form>

            <form className="settings-form password-form" onSubmit={changeAdminPassword}>
              <div className="profile-section-title"><h3>Change admin login password</h3><span>16 characters minimum</span></div>
              <label>Current password
                <input required type="password" autoComplete="current-password" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} />
              </label>
              <div className="settings-fields">
                <label>New password
                  <input required minLength={16} maxLength={256} type="password" autoComplete="new-password" value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} />
                </label>
                <label>Confirm new password
                  <input required minLength={16} maxLength={256} type="password" autoComplete="new-password" value={passwordForm.confirmPassword} onChange={(event) => setPasswordForm({ ...passwordForm, confirmPassword: event.target.value })} />
                </label>
              </div>
              <div className="settings-actions">
                <span>New password is hashed and saved in Supabase.</span>
                <button className="button button-outline" disabled={Boolean(busy)}>
                  {busy === "password-change" ? <LoaderCircle className="spin" size={15} /> : <ShieldCheck size={15} />} Update Password
                </button>
              </div>
            </form>
            <div className="profile-modal-footer">
              <span>Signed in as admin</span>
              <button type="button" className="button button-outline" disabled={authBusy} onClick={logout}>Sign Out</button>
            </div>
          </section>
        </div>
      )}
      <Notice notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}
