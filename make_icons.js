// Decodes the base64 PNG data URLs captured from the browser into real PNG files.
const fs = require("fs");
const path = require("path");

const src = process.argv[2];
const outDir = __dirname;
let raw = fs.readFileSync(src, "utf8").trim();

let obj;
try {
  obj = JSON.parse(raw);
} catch (_) {
  // Fall back to extracting "name":"data:image/png;base64,..." pairs.
  obj = {};
  const re = /"([^"]+\.png)"\s*:\s*"(data:image\/png;base64,[A-Za-z0-9+/=]+)"/g;
  let m;
  while ((m = re.exec(raw))) obj[m[1]] = m[2];
}

let count = 0;
for (const [name, dataUrl] of Object.entries(obj)) {
  const b64 = String(dataUrl).split(",")[1];
  if (!b64) continue;
  fs.writeFileSync(path.join(outDir, name), Buffer.from(b64, "base64"));
  const kb = (fs.statSync(path.join(outDir, name)).size / 1024).toFixed(1);
  console.log(`wrote ${name} (${kb} KB)`);
  count++;
}
console.log(count ? "done" : "NO ICONS FOUND");
