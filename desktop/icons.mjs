// Rasterize the four polygons of the workspace mark at each native icon size.
import { deflateSync, crc32 } from "node:zlib";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const pack = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const bytes = Buffer.concat;
function chunk(name, data) {
  const body = bytes([Buffer.from(name), data]);
  return bytes([pack(data.length), body, pack(crc32(body))]);
}
export function png(n) {
  const pixels = Buffer.alloc(n * (n * 4 + 1));
  const colors = [0, 0x77b6ff, 0x387cf2, 0x559afc, 0x142440].map((c) => [
    c >> 16,
    (c >> 8) & 255,
    c & 255,
  ]);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let red = 0,
        green = 0,
        blue = 0,
        count = 0;
      for (let u = 0; u < 4; u++)
        for (let v = 0; v < 4; v++) {
          const x = ((i + (u + 0.5) / 4) * 32) / n,
            y = ((j + (v + 0.5) / 4) * 32) / n,
            d = Math.abs(x - 16),
            k = Math.abs(y - 8);
          const color =
            d + 2 * k <= 8
              ? 4
              : d + 1.75 * k <= 14
                ? 1
                : d <= 14 &&
                    d >= 1 &&
                    Math.abs(y - 17 - ((14 - d) * 8) / 13) <= 7
                  ? x < 16
                    ? 2
                    : 3
                  : 0;
          if (color) {
            red += colors[color][0];
            green += colors[color][1];
            blue += colors[color][2];
            count++;
          }
        }
      if (count)
        pixels.set(
          [
            red / count,
            green / count,
            blue / count,
            Math.round((count * 255) / 16),
          ],
          j * (4 * n + 1) + 4 * i + 1,
        );
    }
  return bytes([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", bytes([pack(n), pack(n), Buffer.from([8, 6, 0, 0, 0])])),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const images = sizes.map(png);
  let offset = 6 + 16 * sizes.length;
  const rows = images.map((img, i) => {
    const n = sizes[i] % 256,
      entry = Buffer.alloc(16);
    entry.set([n, n, 0, 0, 1, 0, 32, 0]);
    entry.writeUInt32LE(img.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += img.length;
    return entry;
  });
  writeFileSync(
    "desktop/studio.ico",
    bytes([Buffer.from([0, 0, 1, 0, sizes.length, 0]), ...rows, ...images]),
  );
  const mac = bytes(
    [
      [16, "icp4"],
      [32, "icp5"],
      [64, "icp6"],
      [128, "ic07"],
      [256, "ic08"],
      [512, "ic09"],
      [1024, "ic10"],
    ].map(([n, k]) => {
      const img = png(n);
      return bytes([Buffer.from(k), pack(img.length + 8), img]);
    }),
  );
  writeFileSync(
    "desktop/studio.icns",
    bytes([Buffer.from("icns"), pack(8 + mac.length), mac]),
  );
}
