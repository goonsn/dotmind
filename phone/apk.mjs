/** Makes the Android app out of phone/www: node phone/apk.mjs. It needs Android's own tools and a JDK, and no Gradle. */
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, ".."), app = join(here, "android"), out = join(app, "out");
const sdk = process.env.ANDROID_HOME ?? "D:/android-sdk", jdk = process.env.JAVA_HOME ?? "C:/Program Files/Java/jdk-21.0.12.1";
const tools = join(sdk, "build-tools/android-16"), jar = join(sdk, "platforms/android-36/android.jar");
const run = (exe, args) => execFileSync(exe, args, { stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, JAVA_HOME: jdk } });
const java = (name, args) => run(join(jdk, "bin", name), args);
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")), [a, b, c] = version.split(".").map(Number);

// The key that says an update comes from the same place. It stays out of the project, and losing it means no more updates to an installed app.
const keys = process.env.DOTMIND_SIGNING ?? join(homedir(), ".dotmind-signing"), key = join(keys, "android.p12"), word = join(keys, "android.txt");
if (!existsSync(key)) {
  mkdirSync(keys, { recursive: true });
  writeFileSync(word, randomBytes(24).toString("hex"), { flag: "wx" });
  java("keytool.exe", ["-genkeypair", "-keystore", key, "-storetype", "PKCS12", "-storepass:file", word, "-alias", "dotmind", "-keyalg", "RSA", "-keysize", "3072", "-validity", "12000", "-dname", "CN=Mindspeck"]);
  console.log("made a new signing key");
}

rmSync(out, { recursive: true, force: true });
for (const d of ["res/drawable", "assets", "classes", "dex", "java"]) mkdirSync(join(out, d), { recursive: true });
cpSync(join(app, "res"), join(out, "res"), { recursive: true });
cpSync(join(here, "www"), join(out, "assets/www"), { recursive: true });

// The logo is the same dots as everywhere else, in the part of the icon that every phone shows.
const dots = readFileSync(join(root, "web/public/icon.svg"), "utf8").match(/ d="([^"]+)"/)[1].replaceAll("h0", "h0.01");
writeFileSync(join(out, "res/drawable/brain.xml"), `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <group android:translateX="22" android:translateY="22"><path android:pathData="${dots}" android:strokeColor="#ffffff" android:strokeWidth="1.6" android:strokeLineCap="round" /></group>
</vector>`);

run(join(tools, "aapt2.exe"), ["compile", "--dir", join(out, "res"), "-o", join(out, "res.zip")]);
run(join(tools, "aapt2.exe"), ["link", "-o", join(out, "bare.apk"), "-I", jar, "--manifest", join(app, "AndroidManifest.xml"), "--java", join(out, "java"),
  "--min-sdk-version", "26", "--target-sdk-version", "36", "--version-code", String(a * 10000 + b * 100 + c), "--version-name", version, join(out, "res.zip")]);
const src = join(app, "src/app/dotmind"), code = readdirSync(src).map((f) => join(src, f));
java("javac.exe", ["-Xlint:all,-options,-serial,-this-escape,-classfile", "-source", "17", "-target", "17", "-encoding", "utf8", "-cp", jar, "-d", join(out, "classes"), ...code]);
const classes = readdirSync(join(out, "classes/app/dotmind")).map((f) => join(out, "classes/app/dotmind", f));
java("java.exe", ["-cp", join(tools, "lib/d8.jar"), "com.android.tools.r8.D8", "--release", "--min-api", "26", "--lib", jar, "--output", join(out, "dex"), ...classes]);
java("jar.exe", ["uf", join(out, "bare.apk"), "-C", join(out, "dex"), "classes.dex", "-C", out, "assets"]); // aapt2's own -A writes "\\" into the names on Windows, and Android can't open those
run(join(tools, "zipalign.exe"), ["-f", "-P", "16", "4", join(out, "bare.apk"), join(out, "even.apk")]);
java("java.exe", ["-jar", join(tools, "lib/apksigner.jar"), "sign", "--ks", key, "--ks-pass", `file:${word}`, "--ks-key-alias", "dotmind", "--out", join(out, "Mindspeck.apk"), join(out, "even.apk")]);
java("java.exe", ["-jar", join(tools, "lib/apksigner.jar"), "verify", "--print-certs", join(out, "Mindspeck.apk")]);
mkdirSync(join(root, "release"), { recursive: true });
const inside = new Set(execFileSync(join(jdk, "bin/jar.exe"), ["tf", join(out, "Mindspeck.apk")], { encoding: "utf8" }).split(/\r?\n/));
for (const f of readdirSync(join(here, "www"), { recursive: true, withFileTypes: true })) {
  const name = `assets/${relative(here, join(f.parentPath, f.name)).replaceAll("\\", "/")}`;
  if (f.isFile() && !inside.has(name)) throw new Error(`${name} is missing from the app`);
}
copyFileSync(join(out, "Mindspeck.apk"), join(root, "release/Mindspeck.apk"));
// Phones with 1.7.2 or older ask for this name.
copyFileSync(join(out, "Mindspeck.apk"), join(root, "release/Dotmind.apk"));
// What installed copies read to see that there is a new one. Both files go into a GitHub release together.
const made = readFileSync(join(root, "release/Mindspeck.apk")), news = JSON.parse(readFileSync(join(root, "app/news.json"), "utf8"))[version] ?? [];
writeFileSync(join(root, "release/phone.json"), JSON.stringify({ version, file: "Mindspeck.apk", size: made.length, sha512: createHash("sha512").update(made).digest("hex"), news }, null, 2));
console.log(`release/Mindspeck.apk ${version}`);
