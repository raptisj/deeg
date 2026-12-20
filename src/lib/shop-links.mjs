import { z } from "zod";

const website = z
  .string()
  .trim()
  .max(2048)
  .regex(/^https:\/\/[^\s\\]+$/i)
  .pipe(z.url({ protocol: /^https$/, hostname: z.regexes.domain }))
  .refine((value) => {
    const url = new URL(value);
    return (
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hostname.endsWith(".local")
    );
  }, "Use a public HTTPS URL without credentials or a port");

const profile = (domain, path) =>
  website.refine((value) => {
    const url = new URL(value);
    return (
      [domain, "www." + domain].includes(url.hostname) &&
      path.test(url.pathname) &&
      !url.search &&
      !url.hash
    );
  }, "Use a direct profile URL without tracking parameters");

export const links = {
  website,
  instagram: profile("instagram.com", /^\/[a-zA-Z0-9._]{1,30}\/?$/),
  facebook: profile("facebook.com", /^\/[a-zA-Z0-9._-]+\/?$/),
  discogs: profile("discogs.com", /^\/seller\/[a-zA-Z0-9._-]+\/profile\/?$/),
};

export const contacts = z.strictObject({
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{6,14}$/)
    .nullish(),
  email: z.email().max(254).nullish(),
  website: links.website.nullish(),
  instagram: links.instagram.nullish(),
  facebook: links.facebook.nullish(),
  discogs: links.discogs.nullish(),
});
