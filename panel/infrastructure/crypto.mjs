import {
  randomBytes,
  createHmac,
  createHash,
  timingSafeEqual,
  scrypt,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";
import { check } from "../domain/routing.mjs";
export const random = () => randomBytes(32).toString("base64url"),
  sha = (value) => createHash("sha256").update(value).digest("hex");
const derive = (text, salt, size) =>
  promisify(scrypt)(text, salt, size, { N: 32768, r: 8, p: 1, maxmem: 67108864 });
export async function record(name, password, salt = randomBytes(24).toString("hex")) {
  check(typeof password === "string" && password.length <= 512);
  return [name, salt, (await derive(password, salt, 64)).toString("hex")].join(":");
}
export async function verify(saved, name, password) {
  const [user, salt] = saved.split(":");
  const value = await record(user, password, salt);
  return (
    user === name &&
    Buffer.byteLength(saved) === Buffer.byteLength(value) &&
    timingSafeEqual(Buffer.from(saved), Buffer.from(value))
  );
}
// Existing account secrets use the Fernet wire format.
export function vault(text) {
  const key = Buffer.from(text, "base64url");
  check(key.length === 32);
  const sign = (bytes) => createHmac("sha256", key.subarray(0, 16)).update(bytes).digest();
  return {
    encrypt(value) {
      const header = randomBytes(25);
      header[0] = 128;
      header.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000)), 1);
      const cipher = createCipheriv("aes-128-cbc", key.subarray(16), header.subarray(9));
      const data = Buffer.concat([header, cipher.update(value, "utf8"), cipher.final()]);
      return Buffer.from(
        Buffer.concat([data, sign(data)])
          .toString("base64")
          .replaceAll("+", "-")
          .replaceAll("/", "_"),
      );
    },
    decrypt(value) {
      const raw = Buffer.from(value.toString(), "base64url"),
        data = raw.subarray(0, -32);
      check(
        raw.length >= 73 && raw[0] === 128 && timingSafeEqual(sign(data), raw.subarray(-32)),
        403,
      );
      const cipher = createDecipheriv("aes-128-cbc", key.subarray(16), data.subarray(9, 25));
      return Buffer.concat([cipher.update(data.subarray(25)), cipher.final()]).toString();
    },
  };
}
const max = 8 * 1024 * 1024;
export async function pack(data) {
  const raw = Buffer.from(JSON.stringify(data));
  check(raw.length <= max * 4);
  const zipped = await promisify(gzip)(raw, { level: 4 });
  check(zipped.length <= max);
  return zipped.toString("base64");
}
export async function unpack(encoded, phrase) {
  let b = Buffer.from(encoded, "base64");
  check(b.length <= max);
  if (b.subarray(0, 9).toString() === "VANESSA01") {
    check(typeof phrase === "string" && phrase.length >= 14 && phrase.length <= 256);
    const key = await derive(phrase, b.subarray(9, 25), 32),
      cipher = createDecipheriv("aes-256-gcm", key, b.subarray(25, 37));
    cipher.setAAD(b.subarray(0, 9));
    cipher.setAuthTag(b.subarray(-16));
    b = Buffer.concat([cipher.update(b.subarray(37, -16)), cipher.final()]);
  }
  return JSON.parse(await promisify(gunzip)(b, { maxOutputLength: 4 * max }));
}
