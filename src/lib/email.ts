import { env } from "@/lib/env";

interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

/**
 * Minimal transactional email. With EMAIL_DELIVERY="log" (the default in
 * development) the message body is written to the server log so flows can be
 * tested without an email provider. Set EMAIL_DELIVERY=resend and
 * RESEND_API_KEY to deliver real email.
 */
export async function sendEmail(input: SendEmailInput): Promise<{ delivered: boolean }> {
  if (env.email.delivery === "resend" && env.email.resendApiKey) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.email.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.email.from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
    });
    if (!response.ok) {
      console.error(`[email] Resend delivery failed with status ${response.status}`);
      return { delivered: false };
    }
    return { delivered: true };
  }

  console.info(
    `[email:development] To: ${input.to} | Subject: ${input.subject}\n${input.text ?? input.html}`,
  );
  return { delivered: false };
}

export function authEmailTemplate(title: string, body: string, link: string) {
  return {
    html: `<div style="background:#0b0c0f;color:#e7e8ec;padding:32px;font-family:Inter,Arial,sans-serif">
      <h1 style="font-size:20px;color:#fff;margin:0 0 12px">${title}</h1>
      <p style="line-height:1.6;color:#b6b9c2">${body}</p>
      <p style="margin:24px 0"><a href="${link}" style="background:#7c5cff;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Continue</a></p>
      <p style="font-size:12px;color:#71747e">If you did not request this, you can ignore this email.</p>
      <p style="font-size:12px;color:#71747e;word-break:break-all">${link}</p>
    </div>`,
    text: `${title}\n\n${body}\n\n${link}`,
  };
}

export function emailDeliveryMode(): "log" | "resend" {
  return env.email.delivery === "resend" && env.email.resendApiKey ? "resend" : "log";
}
