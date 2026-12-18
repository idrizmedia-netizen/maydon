// Email yuborish (Resend: https://resend.com, bepul tarif oyiga 3000 ta xat).
// Sozlash (Vercel -> Environment Variables):
//   RESEND_API_KEY  - Resend'dagi API kalit
//   EMAIL_FROM      - jo'natuvchi, masalan "Maydon News <noreply@maydonnews.uz>" (domen Resend'da tasdiqlangan bo'lishi kerak).
//                     Bo'sh qoldirilsa "onboarding@resend.dev" ishlatiladi: u faqat Resend hisobi egasining emailiga xat yuboradi (sinov uchun).

export const emailConfigured = (): boolean => Boolean(process.env.RESEND_API_KEY?.trim());

export async function sendEmail(to: string, subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false, error: "RESEND_API_KEY sozlanmagan" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM?.trim() || "Maydon News <onboarding@resend.dev>", to: [to], subject, html }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { ok: true };
    const j = (await res.json().catch(() => null)) as { message?: string } | null;
    return { ok: false, error: j?.message ?? `HTTP ${res.status}` };
  } catch {
    return { ok: false, error: "tarmoq xatosi" };
  }
}
