import type { Metadata } from "next";
import LoginScreen from "@/components/studio/LoginScreen";

export const instant = false;
// the same manifest as the panel itself: the app opens here when nobody is signed in, and may be installed from here
export const metadata: Metadata = {
  title: "Sign in | Admin Panel",
  robots: { index: false, follow: false },
  manifest: "/admin-app.webmanifest",
  applicationName: "Sea Seakers Admin",
  appleWebApp: { capable: true, title: "SS Admin", statusBarStyle: "black-translucent" },
};

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  return <LoginScreen area="ADMIN" next={(await searchParams).next} />;
}
