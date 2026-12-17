import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  tag: string;
  remove?: { group: string; onClick: () => void };
};

export function InsightTag({ tag, remove }: Props) {
  const pill = "inline-flex max-w-full items-center gap-2 rounded-full bg-black/5 px-3.5 py-2 text-sm font-semibold";
  const label = <span className="min-w-0 wrap-anywhere first-letter:uppercase">{tag}</span>;

  if (!remove) return <span className={pill}>{label}</span>;

  return (
    <Button
      variant="plain"
      size="auto"
      type="button"
      aria-label={`Remove ${tag} from ${remove.group}`}
      className={`${pill} text-left hover:underline`}
      onClick={remove.onClick}
    >
      {label}
      <X size={15} className="shrink-0" aria-hidden />
    </Button>
  );
}
