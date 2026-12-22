import { z } from "zod";
import { accountRoute } from "../../../server/ai/http";
import { AIError } from "../../../server/ai/errors";
import { track } from "../../../server/analytics";

const click = z.strictObject({ event: z.literal("Related album opened") });

export function POST(request: Request) {
  return accountRoute(
    request,
    async (owner, input) => {
      const data = click.safeParse(input);
      if (!data.success || new URL(request.url).search)
        throw new AIError("INVALID_INPUT");
      track(owner.id, data.data.event);
    },
    128,
  );
}
