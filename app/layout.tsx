import "./style.css";
import "./workspace.css";
export const viewport = { themeColor: "#0B2635" };
export const metadata = {
  title: "VaultWoven",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
