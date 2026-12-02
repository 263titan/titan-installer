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
  assert.doesNotMatch(source, /url\.startsWith\('http:\/\/localhost'\)/);
});
