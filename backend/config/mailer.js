import nodemailer from "nodemailer";
import { Resend } from "resend";

const DEFAULT_FROM = "MailPulse <onboarding@resend.dev>";

function getSender(fromName, fallbackAddress) {
  const configuredFrom = process.env.MAIL_FROM || DEFAULT_FROM;
  const addressMatch = configuredFrom.match(/<([^>]+)>/);
  const address = fallbackAddress || addressMatch?.[1] || configuredFrom;
  const configuredName = addressMatch ? configuredFrom.slice(0, addressMatch.index).trim() : "";
  const safeName = String(fromName || configuredName || "MailPulse")
    .replace(/[\r\n"]/g, "")
    .trim();
  return `${safeName} <${address}>`;
}

export function createGmailTransporter({ user, password }) {
  if (!user || !password) throw new Error("Connect a Gmail account before using Gmail SMTP.");
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass: password },
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
  });
}

export async function testGmailConnection(credentials) {
  const transporter = createGmailTransporter(credentials);
  try {
    await transporter.verify();
    return { connected: true };
  } finally {
    transporter.close();
  }
}

export function createMailer({ gmail } = {}) {
  if (gmail?.user && gmail?.password) {
    const transporter = createGmailTransporter(gmail);
    return {
      mode: "live",
      provider: "gmail",
      async send({ to, subject, html, fromName, replyTo, headers }) {
        try {
          const result = await transporter.sendMail({
            from: getSender(fromName || gmail.senderName, gmail.user),
            to,
            subject,
            html,
            ...(replyTo ? { replyTo } : {}),
            headers,
          });
          return { success: true, mode: "live", id: result.messageId };
        } catch (error) {
          return {
            success: false,
            mode: "live",
            error: error instanceof Error ? error.message : "Gmail rejected the email.",
          };
        }
      },
      close() {
        transporter.close();
      },
    };
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (apiKey) {
    const resend = new Resend(apiKey);
    return {
      mode: "live",
      provider: "resend",
      async send({ to, subject, html, fromName, replyTo, headers }) {
        const { data, error } = await resend.emails.send({
          from: getSender(fromName),
          to,
          subject,
          html,
          ...(replyTo ? { replyTo } : {}),
          headers,
        });
        if (error) {
          return { success: false, mode: "live", error: error.message || "Resend rejected the email." };
        }
        return { success: true, mode: "live", id: data?.id };
      },
      close() {},
    };
  }

  return {
    mode: "simulated",
    provider: "simulated",
    async send({ to, subject }) {
      return { success: true, mode: "simulated", to, subject };
    },
    close() {},
  };
}
