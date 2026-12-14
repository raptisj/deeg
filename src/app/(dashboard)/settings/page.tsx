import { requireUser } from "@/server/session";
import { Card, CardContent } from "@/components/ui/card";
import { SignOut } from "./sign-out";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const user = await requireUser();
  return (
    <>
      <h1>Settings</h1>
      <Card className="mt-6">
        <CardContent className="space-y-4">
          <h2 className="font-bold">Account</h2>
          <p className="break-all">{user.email}</p>
          <SignOut />
        </CardContent>
      </Card>
    </>
  );
}
