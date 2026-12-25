import type { Metadata, Viewport } from "next";
import { Inter, Oswald } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import PwaRegister from "@/components/PwaRegister";
import SiteShell from "@/components/SiteShell";
import ScoreTicker from "@/components/ScoreTicker";
import { siteConfig } from "@/lib/config";

// Sarlavhalar uchun kuchli sport shrifti (kirill ham bor), matn uchun o'qishga qulay shrift.
const display = Oswald({
  // faqat lotin oldindan yuklanadi; kirill harflari kerak bo'lgandagina o'zi yuklanadi
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});
const body = Inter({
  // faqat lotin oldindan yuklanadi; kirill harflari kerak bo'lgandagina o'zi yuklanadi
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

export const maxDuration = 60; // o'yinlarni avtomatik yangilash javobdan keyin ishlaydi

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name}: ${siteConfig.tagline}`,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  keywords: ["Maydon News", "Maydon", "maydonnews.uz", "futbol yangiliklari", "O'zbekiston futboli", "Superliga", "Premier Liga", "La Liga", "Chempionlar Ligasi", "o'yin natijalari", "futbol jadvali"],
  // Google Search Console tasdiqlash kodi (Vercel'da GOOGLE_SITE_VERIFICATION o'zgaruvchisi)
  verification: process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
  alternates: { canonical: "/", types: { "application/rss+xml": "/feed.xml" } },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  appleWebApp: { capable: true, title: siteConfig.name, statusBarStyle: "default" },
  openGraph: {
    type: "website",
    locale: "uz_UZ",
    siteName: siteConfig.name,
    title: siteConfig.name,
    description: siteConfig.description,
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f5f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0b131f" },
  ],
};

// Sahifa yuklanishidan oldin tungi rejimni qo'llaydi (yonib ketishning oldini oladi)
const themeScript = `
try {
  var t = localStorage.getItem('theme');
  if (t === 'dark' || (!t && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
} catch (e) {}
`;

// Kirill alifbosi tanlangan bo'lsa: sahifa o'girilguncha qisqa vaqt yashiriladi (lotin matn ko'rinib qolmasligi uchun).
// Ishonch uchun 2.5 soniyadan keyin baribir ko'rsatiladi.
const scriptInit = `
try {
  if (localStorage.getItem('script') === 'kirill') {
    var d = document.documentElement;
    d.setAttribute('data-script', 'kirill');
    d.lang = 'uz-Cyrl';
    setTimeout(function () { d.setAttribute('data-script-ready', ''); }, 2500);
  }
} catch (e) {}
`;

// Google uchun sayt haqida tuzilgan ma'lumot: sayt nomi ("Maydon News"), muqobil nomlar va ijtimoiy tarmoqlar
const siteJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${siteConfig.url}/#website`,
      url: siteConfig.url,
      name: siteConfig.name,
      alternateName: ["Maydon", "MaydonNews", "maydonnews.uz", "Maydon News sport"],
      inLanguage: "uz",
      description: siteConfig.description,
      publisher: { "@id": `${siteConfig.url}/#org` },
    },
    {
      "@type": "NewsMediaOrganization",
      "@id": `${siteConfig.url}/#org`,
      name: siteConfig.name,
      url: siteConfig.url,
      logo: { "@type": "ImageObject", url: `${siteConfig.url}/icon.svg` },
      sameAs: Object.values(siteConfig.social).filter(Boolean),
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: scriptInit }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd) }} />
      </head>
      <body className="flex min-h-screen flex-col">
        <SiteShell header={<Header />} ticker={<ScoreTicker />} footer={<Footer />}>
          {children}
        </SiteShell>
        <PwaRegister />
      </body>
    </html>
  );
}
