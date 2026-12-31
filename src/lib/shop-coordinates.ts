import { z } from "zod";

export const shopPoint = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
}).refine(point => point.latitude !== 0 || point.longitude !== 0, {
  message: "Verify the branch coordinates. (0, 0) is a placeholder.",
});

export const shopCoordinates = shopPoint.safeExtend({
  locationSource: z.enum(["openstreetmap", "overture", "official_website", "manual"]),
});

export type ShopCoordinates = z.infer<typeof shopCoordinates>;
