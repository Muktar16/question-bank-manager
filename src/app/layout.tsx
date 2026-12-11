import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Question Bank Reader",
  description: "Upload HSC questions, auto-sort them into MCQ and CQ lists, and read them like a PDF.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
