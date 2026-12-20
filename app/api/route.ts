// Jamoa logotiplari uchun kesh proksisi: logotip tashqi saytdan bir marta olinadi, so'ng Vercel CDN'da saqlanadi
// va keyingi tashrifchilarga tezda (o'z domenimizdan) beriladi. Faqat ma'lum logotip xostlariga ruxsat (ochiq proksi emas).

export const runtime = "nodejs";

const ALLOWED = ["football-data.org", "espncdn.com", "thesportsdb.com", "wikimedia.org"];
const MAX_BYTES = 500_000;

const hostOk = (host: string) => ALLOWED.some((d) => host === d || host.endsWith(`.${d}`));

export async function GET(req: Request) {
  const u = new URL(req.url).searchParams.get("u") ?? "";
  let target: URL;
  try {
    target = new URL(u);
  } catch {
    return new Response("bad url", { status: 400 });
  }
  if (target.protocol !== "https:" || !hostOk(target.hostname)) return new Response("forbidden", { status: 403 });

  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(6000), headers: { "User-Agent": "Mozilla/5.0 (compatible; MaydonBot/1.0)" } });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\//i.test(type)) return new Response("not found", { status: 404, headers: { "Cache-Control": "public, max-age=300, s-maxage=600" } });
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) return new Response("too large", { status: 404 });
    return new Response(buf, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400",
        // SVG to'g'ridan-to'g'ri ochilsa ham skript ishlamasligi uchun
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("upstream error", { status: 502, headers: { "Cache-Control": "public, max-age=60" } });
  }
}
