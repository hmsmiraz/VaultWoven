import { Feedback } from "./feedback";
import "./style.css";
import "./workspace.css";
export const viewport = { themeColor: "#1E1B4B" };
export const metadata = {
  title: "VaultWoven",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Feedback>{children}</Feedback>
      </body>
    </html>
  );
}
