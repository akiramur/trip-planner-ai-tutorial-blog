import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trip Planner",
  description: "AI-powered tour planner with Mapbox storytelling",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      {/* Dark background applied at the root so the whole app feels cohesive */}
      <body className="bg-gray-900 text-white antialiased">{children}</body>
    </html>
  );
}
