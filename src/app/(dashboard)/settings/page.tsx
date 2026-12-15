import { AISettings } from "@/features/settings/ai-settings";
import { aiService } from "@/server/services/ai";
import { readAIConfig } from "@/server/ai/config";
import { getDb } from "@/db";
import { requireUser } from "@/server/session";
import { Card, CardContent } from "@/components/ui/card";
import { VerifyEmail } from "./verify-email";
import { SignOut } from "./sign-out";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const user = await requireUser();
  const ai = aiService(getDb(), user, readAIConfig(process.env));
  const [providers, settings, usage] = await Promise.all([ai.providers(), ai.settings(), ai.usage()]);
  return (
    <>
      <h1>Settings</h1>
      <Card className="mt-6">
        <CardContent className="space-y-4">
          <h2 className="font-bold">Account</h2>
          <p className="break-all">{user.email}</p>
          {!user.emailVerified && <VerifyEmail email={user.email} canSend={!!process.env.RESEND_API_KEY} />}
          <SignOut />
        </CardContent>
      </Card>
      <AISettings providers={providers} settings={settings} usage={usage} />
    </>
  );
}
