import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { apiKey, type Provider } from "./ai-settings";
import { AIError } from "../server/ai/errors";

const keyVersion = 1;
const context = (owner: string, provider: Provider) =>
  Buffer.from(JSON.stringify(["deeg.ai_credentials", owner, provider, keyVersion]));

export function seal(key: Buffer, owner: string, provider: Provider, value: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(context(owner, provider));
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"), nonce: nonce.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"), keyVersion,
  };
}

function decode(value: string) {
  const bytes = Buffer.from(value, "base64");
  if (bytes.toString("base64") !== value) throw new AIError("KEY_REQUIRED");
  return bytes;
}

export function unseal(key: Buffer, owner: string, provider: Provider, row: ReturnType<typeof seal>) {
  try {
    const nonce = decode(row.nonce);
    if (row.keyVersion !== keyVersion || nonce.length !== 12) throw new AIError("KEY_REQUIRED");
    const decipher = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
    decipher.setAAD(context(owner, provider));
    decipher.setAuthTag(decode(row.authTag));
    const value = Buffer.concat([decipher.update(decode(row.ciphertext)), decipher.final()]);
    return apiKey.parse(value.toString("utf8"));
  } catch {
    throw new AIError("KEY_REQUIRED");
  }
}
