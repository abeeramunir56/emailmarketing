import "./globals.css";

export const metadata = {
  title: "MailPulse — Email Marketing Studio",
  description: "Build your audience, create personalized campaigns, and understand every delivery with MailPulse.",
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
