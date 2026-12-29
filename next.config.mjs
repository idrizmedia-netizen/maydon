/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Admin panelda rasm yuklash uchun (standart limit 1 MB)
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Bitta asosiy manzil: eski *.vercel.app manzillari (masalan maydon1.vercel.app)
  // https://maydonnews.uz ga avtomatik o'tkaziladi (sahifa yo'li saqlanadi). /api/cron tegilmaydi: cron/pinger chaqiruvlari buzilmasin.
  async redirects() {
    const main = "https://maydonnews.uz";
    return [
      // Eski "Bashorat" manzili yangi nomga o'tadi
      { source: "/bashorat", destination: "/hisobni-top", permanent: true },
      {
        source: "/:path((?!api/cron).*)",
        has: [{ type: "host", value: ".*\\.vercel\\.app" }],
        destination: `${main}/:path`,
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        // Service worker har doim yangi bo'lishi kerak
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
