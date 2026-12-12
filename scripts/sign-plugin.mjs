import { generateKeyPairSync, createPublicKey, createHash, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const [, , operation, key, manifest, dest] = process.argv;
if (operation === "keygen" && key && !manifest) {
  const { privateKey } = generateKeyPairSync("ed25519");
  writeFileSync(key, privateKey.export({ format: "pem", type: "pkcs8" }), {
    mode: 0o600,
    flag: "wx",
  });
} else if (operation !== "sign" || !dest)
  throw Error("Use keygen <new.key> or sign <existing.key> <manifest.json> <output.json>");
const pem = readFileSync(key);
const pub = createPublicKey(pem);
if (pub.asymmetricKeyType !== "ed25519") throw Error("Use an Ed25519 key");
const public_key = Buffer.from(pub.export({ format: "jwk" }).x, "base64url");
console.log("SHA-256", createHash("sha256").update(public_key).digest("hex"));
if (dest) {
  const payload = readFileSync(manifest);
  JSON.parse(payload.toString("utf8"));
  writeFileSync(
    dest,
    JSON.stringify({
      payload: payload.toString("base64"),
      public_key: public_key.toString("base64"),
      signature: sign(null, payload, pem).toString("base64"),
    }),
    { flag: "wx" },
  );
}
