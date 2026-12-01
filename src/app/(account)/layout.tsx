import type { Metadata } from "next";
import { AuthProvider } from "@/components/account/AuthProvider";
import "@/components/account/account.scss";

// Customer account pages (profile, My Orders, order details). Browsing and the cart need no account; WhatsApp Checkout
// asks the customer to log in first (Firebase is then loaded on demand by the cart / suit page). Not indexed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
