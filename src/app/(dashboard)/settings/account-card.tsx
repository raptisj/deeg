import { UserRound } from "lucide-react";
import { requireUser } from "@/server/session";
import { Card, CardContent } from "@/components/ui/card";
import { VerifyEmail } from "./verify-email";
import { SignOut } from "./sign-out";

export async function AccountCard({ showSignOut = false }: { showSignOut?: boolean }) {
  const user = await requireUser();
  return (
    <Card className="mt-6">
      <CardContent className="space-y-5">
        <div className="flex items-center gap-4">
          <div className="grid size-12 shrink-0 place-items-center rounded-full bg-accent">
            <UserRound aria-hidden />
          </div>
          <div className="min-w-0 wrap-anywhere">
            <h2 className="text-xl font-bold">{user.name || "Account"}</h2>
            <p className="text-muted-foreground">{user.email}</p>
          </div>
        </div>
        {user.emailVerified ? (
          <p className="text-sm font-medium">Email verified</p>
        ) : (
          <VerifyEmail email={user.email} canSend={!!process.env.RESEND_API_KEY} />
        )}
        {showSignOut && <SignOut />}
      </CardContent>
    </Card>
  );
}
