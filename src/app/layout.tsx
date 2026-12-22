
import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import SketchCursor from "@/components/sketch-cursor";
import ThemeString from "@/components/theme-string";
import Snow from "@/components/my-components/home/snow";
import PageTransition from "@/components/page-transition";
import GoUp from "@/components/go-up";
import { Analytics } from "@vercel/analytics/react";

const siteUrl = "https://portfolio-impappdavids.vercel.app";

const description =
  "Explore the portfolio of Dávid Papp, a developer building interactive websites, creative digital experiences and software projects.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),

  title: {
    default: "Dávid Papp | Developer Portfolio & Projects",
    template: "%s | Dávid Papp",
  },

  description,

  applicationName: "Dávid Papp Portfolio",

  authors: [{ name: "Dávid Papp" }],
  creator: "Dávid Papp",
  publisher: "Dávid Papp",

  alternates: {
    canonical: "/",
  },

  icons: {
    icon: "/favicon.png",
    apple: "/favicon.png",
  },

  openGraph: {
    type: "website",
    locale: "en_US",
    url: siteUrl,
    siteName: "Dávid Papp",
    title: "Dávid Papp | Developer Portfolio & Projects",
    description,
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Dávid Papp - Developer Portfolio",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: "Dávid Papp | Developer Portfolio & Projects",
    description,
    images: [
      {
        url: "/twitter-image.png",
        alt: "Dávid Papp - Developer Portfolio",
      },
    ],
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-zinc-50 text-zinc-900 dark:bg-[#151516] dark:text-zinc-50">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <SketchCursor />

          {children}

          <ThemeString />
          <Snow />
          <PageTransition />
          <GoUp />
          <Analytics />
        </ThemeProvider>
      </body>
    </html>
  );
}