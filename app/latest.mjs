// Writes latest.json, which tells installed copies about the setup file next to it. Its name has no spaces, because GitHub would change them.
import { createHash } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";

const dir = process.env.DOTMIND_OUT ?? "release", file = "Dotmind-Setup.exe", list = `${dir}/latest.json`;
// While a new setup is being made, nobody should be offered the old one.
if (process.argv[2] === "clear") rmSync(list, { force: true });
else {
  const { version } = JSON.parse(readFileSync("package.json", "utf8")), setup = readFileSync(`${dir}/${file}`);
  const news = JSON.parse(readFileSync("app/news.json", "utf8"))[version] ?? [];
  writeFileSync(list, JSON.stringify({ version, file, size: setup.length, sha512: createHash("sha512").update(setup).digest("hex"), news }, null, 2));
  console.log(`Version ${version} is ready in ${dir}/`);
}
