import { Resend } from "resend";
import type { Mail } from "./create-auth";

export function resendMail(key: string, from: string): Mail {
  const resend = new Resend(key);
  return async (to, subject, url) => {
    try {
      const { error } = await resend.emails.send({
        from, to, subject,
        text: `${subject}\n\n${url}\n\nIf you didn't request this, ignore this email.`,
      });
      if (!error) return;
    } catch {
      // Discard transport errors, which can include request details.
    }
    throw new Error("AUTH_DELIVERY_FAILED");
  };
}
