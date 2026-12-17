import { SettingsLink } from "@/components/settings-link";
import { AccountCard } from "../settings/account-card";

export const metadata = { title: "Profile" };

export default function Profile() {
  return (
    <>
      <div className="flex items-center justify-between">
        <h1>Profile</h1>
        <SettingsLink className="hidden md:inline-flex" />
      </div>
      <AccountCard showSignOut />
    </>
  );
}
