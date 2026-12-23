import type { Metadata } from "next";
import AdminTopBar from "@/components/admin/AdminTopBar";
import Sidebar from "@/components/studio/Sidebar";
import { countNewBookings } from "@/lib/server/bookings";
import { withUser } from "@/lib/server/session";

// Every page here depends on who is signed in: wait for the session instead of streaming around it
export const instant = false;
// The panel is also an app: its own manifest (src/app/admin-app.webmanifest), which only these pages point at. The
// website keeps the manifest of src/app/manifest.ts and stays an ordinary website — nothing outside /admin changes.
export const metadata: Metadata = {
  title: { default: "Admin Panel", template: "%s | Admin Panel" },
  robots: { index: false, follow: false },
  manifest: "/admin-app.webmanifest",
  applicationName: "Sea Seakers Admin",
  appleWebApp: { capable: true, title: "SS Admin", statusBarStyle: "black-translucent" },
};

/** The admin panel: for admins only. SEO specialists work in /studio. A dark frame (menu and top bar) around a light page. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // the count is read while the session is checked: one round trip to the database, not two
  const [user, newBookings] = await withUser("ADMIN", countNewBookings);
  return (
    <div data-tone="foam" data-studio className="min-h-svh bg-navy-deep text-ink">
      <Sidebar user={user} newBookings={newBookings} />
      <div className="flex min-h-svh flex-col lg:pl-64">
        <AdminTopBar name={user.name} newBookings={newBookings} />
        <main className="flex-1 bg-foam lg:rounded-tl-[1.6rem]">
          <div className="mx-auto max-w-[110rem] px-4 pb-20 pt-8 sm:px-6 lg:px-8 xl:px-10">{children}</div>
        </main>
      </div>
    </div>
  );
}
