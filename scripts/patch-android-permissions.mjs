import { readFile, writeFile } from "node:fs/promises";
const path = "android/app/src/main/AndroidManifest.xml";
let xml = await readFile(path, "utf8");
const permissions = [
  "android.permission.INTERNET",
  "android.permission.ACCESS_NETWORK_STATE",
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS"
];
const missing = permissions.filter((permission) => !xml.includes('android:name="' + permission + '"'));
if (missing.length) {
  const tags = missing.map((permission) => '    <uses-permission android:name="' + permission + '" />').join("\n");
  xml = xml.replace(/(<manifest\b[^>]*>)/, "$1\n" + tags);
  await writeFile(path, xml, "utf8");
}
console.log("Android camera, microphone and network permissions configured.");
