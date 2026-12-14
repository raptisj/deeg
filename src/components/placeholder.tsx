import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";

export function Placeholder({ title, message }: { title: string; message: string }) {
  return (
    <>
      <h1>{title}</h1>
      <Card className="mt-6">
        <CardContent>
          <p className="mb-4 text-muted-foreground">{message}</p>
          <Link className="underline underline-offset-4" href="/discover">Back to Discover</Link>
        </CardContent>
      </Card>
    </>
  );
}
