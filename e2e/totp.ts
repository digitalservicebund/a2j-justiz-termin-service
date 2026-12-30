import { createHmac } from "node:crypto";

// TOTP codes (RFC 6238) as an authenticator app computes them from the secret on the setup page of
// the second factor: SHA-1, 6 digits, 30 seconds, the defaults of Better Auth's two-factor plugin.

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Decode(input: string): Buffer {
  const bits = [...input.replace(/[\s=]/g, "").toUpperCase()]
    .map((char) => {
      const value = BASE32.indexOf(char);
      if (value === -1) throw new Error(`not a base32 character: ${char}`);
      return value.toString(2).padStart(5, "0");
    })
    .join("");
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2)));
}

// The code for the given moment, by default now. `offset` moves it by whole periods.
export function totp(secret: string, { now = Date.now(), offset = 0 } = {}): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000) + offset));
  const hmac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const start = hmac[hmac.length - 1]! & 0x0f;
  const value = (hmac.readUInt32BE(start) & 0x7fffffff) % 1_000_000;
  return value.toString().padStart(6, "0");
}
