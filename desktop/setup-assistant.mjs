import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const revision = "751bff37182d3f1213fa05d7196b954e230abad9";
const dir = new URL("../public/assistant/", import.meta.url);
await mkdir(dir, { recursive: true });
const files = [
  [
    "onnx/model_quantized.onnx",
    "encoder.onnx",
    22972370,
    "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
  ],
  [
    "vocab.txt",
    "vocab.txt",
    231508,
    "fb140275c155a9c7c5a3b3e0e77a9e839594a938",
  ],
];
for (const [remote, filename, size, digest] of files) {
  const dest = new URL(filename, dir);
  const valid = (v) =>
    v.length === size &&
    (digest.length === 64
      ? createHash("sha256")
      : createHash("sha1").update("blob " + size + "\0")
    )
      .update(v)
      .digest("hex") === digest;
  const current = await readFile(dest).catch(() => Buffer.alloc(0));
  if (!valid(current)) {
    const response = await fetch(
      "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/" +
        revision +
        "/" +
        remote,
    );
    if (!response.ok)
      throw Error(filename + " download returned " + response.status);
    const data = Buffer.from(await response.arrayBuffer());
    if (!valid(data)) throw Error("Unexpected content for " + filename);
    await writeFile(dest, data);
  }
  console.log("Verified", filename);
}
