// Writes the lists that tell installed copies about the file next to them: latest.json for Windows, and with "mac" one for each kind of Mac.
// The names have no spaces, because GitHub would change them.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const dir = process.env.DOTMIND_OUT ?? "release", mac = process.argv.includes("mac");
const lists = mac ? ["arm64", "x64"].map((a) => [`latest-mac-${a}.json`, `Mindspeck-mac-${a}.zip`]) : [["latest.json", "Mindspeck-Setup.exe"]];
// While a new setup is being made, nobody should be offered the old one.
if (process.argv.includes("clear")) for (const [list] of lists) rmSync(`${dir}/${list}`, { force: true });
else {
  const { version } = JSON.parse(readFileSync("package.json", "utf8")), news = JSON.parse(readFileSync("app/news.json", "utf8"))[version] ?? [];
  for (const [list, file] of lists) {
    if (mac && !existsSync(`${dir}/${file}`)) continue;
    const setup = readFileSync(`${dir}/${file}`);
    writeFileSync(`${dir}/${list}`, JSON.stringify({ version, file, size: setup.length, sha512: createHash("sha512").update(setup).digest("hex"), news }, null, 2));
  }
  console.log(`Version ${version} is ready in ${dir}/`);
}
