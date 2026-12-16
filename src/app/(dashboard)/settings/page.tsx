import { AISettings } from "@/features/settings/ai-settings";
import { aiService } from "@/server/services/ai";
import { readAIConfig } from "@/server/ai/config";
import { getDb } from "@/db";
import { requireUser } from "@/server/session";
import { AccountCard } from "./account-card";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const user = await requireUser();
  const ai = aiService(getDb(), user, readAIConfig(process.env));
  const [providers, settings, usage] = await Promise.all([ai.providers(), ai.settings(), ai.usage()]);
  return (
    <>
      <h1>Settings</h1>
      <AccountCard />
      <AISettings providers={providers} settings={settings} usage={usage} />
    </>
  );
}
