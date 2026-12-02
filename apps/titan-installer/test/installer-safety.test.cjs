const test = require("node:test");
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

const sourcePath = path.join(__dirname, "../src/main/index.ts");
let source;

test("installer source is available for safety regression checks", async () => {
  source = await readFile(sourcePath, "utf8");
  assert.ok(source.length > 0);
});

test("installation fails closed until signed artifacts are configured", async () => {
  source ??= await readFile(sourcePath, "utf8");
  assert.match(source, /Installation is unavailable: no signed release artifact source is configured/);
  assert.match(source, /return \{ success: false, installedCount: 0, errors \}/);
  assert.doesNotMatch(source, /writeFile\(.*manifest/i);
});

test("licensing and trial activation do not issue mock entitlements", async () => {
  source ??= await readFile(sourcePath, "utf8");
  assert.match(source, /no trusted license service is configured/);
  assert.match(source, /Trial activation is unavailable/);
  assert.doesNotMatch(source, /type: 'professional'/);
  assert.doesNotMatch(source, /type: 'trial', licenseId: 'trial'/);
});

test("hardware and service operations do not claim simulated success", async () => {
  source ??= await readFile(sourcePath, "utf8");
  assert.match(source, /no hardware adapters are configured/);
  assert.match(source, /return \[\]/);
  assert.match(source, /serviceInstalled: false/);
  assert.match(source, /No supported hardware adapter is configured/);
});

test("navigation uses exact URL origins rather than localhost prefix matching", async () => {
  source ??= await readFile(sourcePath, "utf8");
  assert.match(source, /new URL\(url\)/);
  assert.match(source, /target\.origin === configuredDevOrigin/);
  assert.match(source, /path\.resolve\(fileURLToPath\(target\)\) === expectedRenderer/);
  assert.doesNotMatch(source, /url\.startsWith\('http:\/\/localhost'\)/);
});

test("renderer never marks an unavailable trial as a valid license", async () => {
  const licenseSource = await readFile(
    path.join(__dirname, "../src/renderer/steps/LicenseStep.tsx"),
    "utf8"
  );
  assert.match(licenseSource, /if \(result\.valid\) setLicenseValid\(true\)/);
  assert.match(licenseSource, /setError\(result\.error \?\?/);
  assert.doesNotMatch(licenseSource, /await window\.installer\.installer\.skipLicense\(\);\s*setLicenseValid\(true\)/);
  assert.match(licenseSource, /Trial activation is currently unavailable/);
});

test("system checks query the actual install filesystem instead of a fixed disk estimate", async () => {
  source ??= await readFile(sourcePath, "utf8");
  assert.match(source, /statfsSync\(probePath\)/);
  assert.match(source, /Available disk space could not be verified/);
  assert.doesNotMatch(source, /estimatedDiskFreeGB\s*=\s*50/);
});

test("custom install location is rechecked before the wizard can advance", async () => {
  const locationSource = await readFile(
    path.join(__dirname, "../src/renderer/steps/InstallLocationStep.tsx"),
    "utf8"
  );
  assert.match(locationSource, /systemCheck\(dir\)/);
  assert.match(locationSource, /disabled=\{!systemCheck\?\.passes/);
  assert.match(locationSource, /validatedInstallDir !== installDir/);
});

test("install destinations reject NUL bytes and silent mode uses the same validation", async () => {
  source ??= await readFile(sourcePath, "utf8");
  assert.match(source, /value\.includes\("\\0"\)/);
  assert.match(source, /installDir = normalizeInstallDir\(/);
  assert.match(source, /Silent install rejected an invalid destination directory/);
});

test("external windows reject credential-bearing HTTPS URLs", async () => {
  source ??= await readFile(sourcePath, "utf8");
  assert.match(source, /target\.protocol === 'https:' && !target\.username && !target\.password/);
});

test("privileged IPC rejects foreign windows and child frames", async () => {
  source ??= await readFile(sourcePath, "utf8");
  assert.match(source, /event\.sender !== mainWindow\?\.webContents/);
  assert.match(source, /event\.senderFrame !== event\.sender\.mainFrame/);
  assert.match(source, /Blocked IPC request from an untrusted frame/);
});

test("renderer-controlled install paths and component selections are validated", async () => {
  source ??= await readFile(sourcePath, "utf8");
  assert.match(source, /function normalizeInstallDir\(value: unknown\)/);
  assert.match(source, /A filesystem root cannot be used as the install directory/);
  assert.match(source, /function validateComponentSelection\(value: unknown\)/);
  assert.match(source, /unknown component or invalid value/);
});
