import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "DocuMind — answers from your documents, with sources", template: "%s · DocuMind" },
  description:
    "Upload PDFs, Word files and notes, organise them into workspaces, and ask questions. Every answer links to the passage it came from.",
};

export const viewport: Viewport = { themeColor: "#0a0a0b", colorScheme: "dark" };

/** Clerk's sign-in, profile and user menu styled to match the app. */
const clerkAppearance = {
  variables: {
    colorPrimary: "#ededef",
    colorPrimaryForeground: "#0a0a0b",
    colorBackground: "#111113",
    colorInput: "#17171a",
    colorInputForeground: "#ededef",
    colorForeground: "#ededef",
    colorMutedForeground: "#a1a1aa",
    colorNeutral: "#ededef",
    colorBorder: "#26262b",
    colorDanger: "#f87171",
    borderRadius: "8px",
    fontFamily: "var(--font-inter), system-ui, sans-serif",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="min-h-full bg-bg font-sans text-fg">
        <ClerkProvider appearance={clerkAppearance}>{children}</ClerkProvider>
      </body>
    </html>
  );
}
