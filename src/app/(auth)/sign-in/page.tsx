import { connection } from "next/server";
import { Disc3 } from "lucide-react";
import { readAuthEnvironment } from "@/server/env";
import { AuthForm } from "./form";

export const metadata = { title: "Sign in" };

export default async function SignIn() {
  await connection();
  const env = readAuthEnvironment(process.env);
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <div className="mb-8 flex items-center gap-2 text-3xl font-black tracking-tighter">
        <Disc3 aria-hidden className="size-8 fill-accent" />deeg
      </div>
      <AuthForm google={!!env.GOOGLE_CLIENT_ID} mail={!!env.RESEND_API_KEY} skipEmailVerification={env.skipEmailVerification} />
    </main>
  );
}
