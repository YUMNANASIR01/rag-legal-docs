import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Young_Serif } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { AuthProvider } from "@/context/AuthContext";

const display = Young_Serif({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const sans = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Legal Assistant — Universal Legal Document Intelligence",
    template: "%s · Legal Assistant",
  },
  description:
    "Universal AI research assistant for legal documents, contracts, agreements, statutes, constitutions, and regulations with exact clause, section, and page citations.",
};

export const viewport: Viewport = {
  themeColor: "#111438",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${sans.variable}`}>
      <body suppressHydrationWarning className="min-h-screen overflow-x-hidden font-sans">
        {/* Universal Arch Clip Path */}
        <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
          <defs>
            <clipPath id="arch-clip" clipPathUnits="objectBoundingBox">
              <path d="M0,1 V0.32 C0,0.14 0.22,0 0.5,0 C0.78,0 1,0.14 1,0.32 V1 Z" />
            </clipPath>
          </defs>
        </svg>
        <AuthProvider>
          <Header />
          <main>{children}</main>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
