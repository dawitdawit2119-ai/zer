import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Display: Fraunces (soft optical serif) — Latin headlines.
// UI: Hanken Grotesk — clean, slightly warm grotesque.
// Ge'ez: Noto Serif Ethiopic for Amharic headlines, Noto Sans Ethiopic for Amharic UI text.
// Each stack lists the Latin face first; the browser falls through to the Ethiopic face
// glyph by glyph, so mixed English/Amharic lines render in matching styles.
// Fonts are self-hosted (app/fonts, variable woff2 from Google Fonts, OFL licence) so the
// build never needs the internet — the connection at the venue may be unreliable.
const fraunces = localFont({ src: "./fonts/fraunces-var.woff2", weight: "100 900", variable: "--font-fraunces", display: "swap" });
const hanken = localFont({ src: "./fonts/hanken-grotesk-var.woff2", weight: "100 900", variable: "--font-hanken", display: "swap" });
const ethSans = localFont({ src: "./fonts/noto-sans-ethiopic-var.woff2", weight: "100 900", variable: "--font-eth-sans", display: "swap", preload: false });
const ethSerif = localFont({ src: "./fonts/noto-serif-ethiopic-var.woff2", weight: "100 900", variable: "--font-eth-serif", display: "swap", preload: false });

export const metadata: Metadata = {
  title: "Zer · ዘር — what should this field grow next?",
  description: "25 years of NASA Earth observations turned into crop-rotation choices for any farm on Earth, with Ethiopia in depth. English and Amharic.",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Zer ዘር", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1e4634" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1316" },
  ],
};

// Applies the saved theme and language before first paint (no flash).
const BOOT = `try{var t=localStorage.getItem("zer-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t;var l=localStorage.getItem("zer-lang");if(l==="am")document.documentElement.lang="am"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${fraunces.variable} ${hanken.variable} ${ethSans.variable} ${ethSerif.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body>
        <div id="zer-root">{children}</div>
      </body>
    </html>
  );
}
