import type { Metadata } from "next";
import Script from "next/script";
import { Azeret_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

const azeretMono = Azeret_Mono({
  variable: "--font-azeret-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "DocChat",
  description: "Ask your documents and get answers with page citations.",
};

const initializeTheme = `document.documentElement.classList.add("dark");`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${azeretMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <Script id="initialize-theme" strategy="beforeInteractive">
          {initializeTheme}
        </Script>
      </head>
      <body>{children}</body>
    </html>
  );
}
