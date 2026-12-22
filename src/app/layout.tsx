
import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import SketchCursor from "@/components/sketch-cursor";
import ThemeString from "@/components/theme-string";
import Snow from "@/components/my-components/home/snow";
import PageTransition from "@/components/page-transition";
import GoUp from "@/components/go-up";
import { Analytics } from "@vercel/analytics/react";

export const metadata: Metadata = {
  title: "David Papp",
  description: "This is my portfolio.",
  icons: {
    icon: "/favicon.png",
    apple: "/favicon.png",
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
