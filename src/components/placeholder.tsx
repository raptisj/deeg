import { Card, CardContent } from "@/components/ui/card";

export function Placeholder({ title, message }: { title: string; message: string }) {
  return (
    <>
      <h1>{title}</h1>
      <Card className="mt-6">
        <CardContent>
          <p className="text-muted-foreground">{message}</p>
        </CardContent>
      </Card>
    </>
  );
}
