"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function UnsubscribePage() {
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let active = true;
    async function unsubscribe() {
      const params = new URLSearchParams(window.location.search);
      const email = params.get("email");
      const token = params.get("token");
      await Promise.resolve();
      if (!email || !token) {
        if (active) setStatus("invalid");
        return;
      }

      try {
        const response = await fetch("/api/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, token }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not update your subscription.");
        if (active) setStatus("done");
      } catch {
        if (active) setStatus("error");
      }
    }

    unsubscribe();
    return () => { active = false; };
  }, []);

  return (
    <main className="unsubscribe-page">
      <div className="unsubscribe-card">
        <Link className="brand unsubscribe-brand" href="/">
          <span className="brand-mark">M</span>
          <span>mail<span>pulse</span></span>
        </Link>
        {status === "loading" && <><h1>Updating your preferences…</h1><p>Please wait a moment.</p></>}
        {status === "done" && <><h1>You’re unsubscribed</h1><p>You won’t receive any more marketing emails from this list.</p></>}
        {status === "invalid" && <><h1>Unsubscribe link unavailable</h1><p>This link is missing the information we need. Use the unsubscribe link from the email you received.</p></>}
        {status === "error" && <><h1>We couldn’t update your preferences</h1><p>Please try the unsubscribe link again, or contact the sender for help.</p></>}
        <Link href="/">Return to MailPulse</Link>
      </div>
    </main>
  );
}
