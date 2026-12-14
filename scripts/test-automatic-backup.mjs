import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join, dirname } from "node:path";
import {
  backupConfig,
  backupHealthy,
  createBackup,
  digest,
  isDue,
  latestBackup,
} from "./automatic-backup.mjs";

async function fixture(t) {
  const root = resolve(tmpdir());
  const directory = await mkdtemp(join(root, "stockcast-backup-test-"));
  t.after(async () => {
    assert.equal(dirname(resolve(directory)), root);
    assert.ok(directory.startsWith(join(root, "stockcast-backup-test-")));
    await rm(directory, { recursive: true, force: true });
  });
  return { directory, intervalSeconds: 86400, retrySeconds: 300, keep: 2 };
}

const syntheticArchive = (path) => writeFile(path, "synthetic archive bytes");
const date = (day) => new Date(`2026-12-${String(day).padStart(2, "0")}T12:00:00.000Z`);

test("publishes a complete archive, checksum, creation time and healthy status", async (t) => {
  const config = await fixture(t);
  const latest = await createBackup(config, { archive: syntheticArchive, now: () => date(1) });
  assert.equal(latest.sha256, await digest(join(config.directory, latest.filename)));
  assert.deepEqual(await latestBackup(config.directory), latest);
  assert.equal(await backupHealthy(config, date(1).getTime()), true);
  assert.equal(
    (await readdir(config.directory)).some((name) => name.endsWith(".partial")),
    false,
  );
});

test("failed and empty dumps retain the previous successful archive and never publish partial data", async (t) => {
  const config = await fixture(t);
  const previous = await createBackup(config, { archive: syntheticArchive, now: () => date(1) });
  for (const archive of [
    async (path) => {
      await writeFile(path, "partial");
      throw new Error("private error");
    },
    async () => {},
  ]) {
    await assert.rejects(
      createBackup(config, { archive, now: () => date(2) }),
      /Automatic backup failed/,
    );
    assert.deepEqual(await latestBackup(config.directory), previous);
    assert.equal(await backupHealthy(config, date(2).getTime()), false);
    assert.equal(
      (await readdir(config.directory)).filter((name) => name.endsWith(".dump")).length,
      1,
    );
    const status = await readFile(join(config.directory, "status.json"), "utf8");
    assert.doesNotMatch(status, /private error/);
    assert.equal(JSON.parse(status).backupCreatedAt, previous.createdAt);
  }
});

test("retention removes only old automatic archives after a success", async (t) => {
  const config = await fixture(t);
  await writeFile(join(config.directory, "stockcast-manual.dump"), "preserve manual");
  await writeFile(join(config.directory, "auto-unrecognized.dump"), "preserve other");
  const archives = [];
  for (let day = 1; day <= 4; day++)
    archives.push(await createBackup(config, { archive: syntheticArchive, now: () => date(day) }));
  const names = await readdir(config.directory);
  assert.ok(names.includes("stockcast-manual.dump"));
  assert.ok(names.includes("auto-unrecognized.dump"));
  assert.ok(!names.includes(archives[0].filename));
  assert.ok(!names.includes(archives[1].filename));
  assert.ok(names.includes(archives[2].filename));
  assert.ok(names.includes(archives[3].filename));
});

test("restarts use the saved creation time, catch up overdue work and detect stale backups", async (t) => {
  const config = await fixture(t);
  await createBackup(config, { archive: syntheticArchive, now: () => date(1) });
  const latest = await latestBackup(config.directory);
  assert.equal(isDue(latest, config, date(1).getTime() + 60000), false);
  assert.equal(isDue(latest, config, date(2).getTime()), true);
  assert.equal(isDue(null, config, date(2).getTime()), true);
  assert.equal(await backupHealthy(config, date(3).getTime()), false);
  await writeFile(
    join(config.directory, "latest.json"),
    JSON.stringify({ ...latest, filename: "../outside.dump" }),
  );
  assert.equal(await latestBackup(config.directory), null);
});

test("invalid interval and retention settings fail instead of silently disabling protection", () => {
  assert.equal(backupConfig({}).intervalSeconds, 86400);
  for (const overrides of [
    { BACKUP_KEEP: "0" },
    { BACKUP_KEEP: "1" },
    { BACKUP_INTERVAL_SECONDS: "NaN" },
    { BACKUP_INTERVAL_SECONDS: "-1" },
  ])
    assert.throws(() => backupConfig(overrides), /Invalid/);
});
