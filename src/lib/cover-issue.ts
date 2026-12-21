import { z } from "zod";

export const coverIssue = z.enum(["not_a_cover", "unclear", "unrecognized"]);
