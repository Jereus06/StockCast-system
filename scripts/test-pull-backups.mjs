import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createBackup } from "./automatic-backup.mjs";
import { pullBackups, sftpTransfer } from "./pull-backups.mjs";

async function fixture(t) {
  const root = path.resolve(tmpdir());
  const directory = await mkdtemp(path.join(root, "stockcast-download-test-"));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(directory)), root);
    assert.ok(directory.startsWith(path.join(root, "stockcast-download-test-")));
    await rm(directory, { recursive: true, force: true });
  });
  const remote = path.join(directory, "server");
  const local = path.join(directory, "laptop");
  const config = {
    sshHost: "stockcast-backup",
    remoteDirectory: "/srv/backups",
    localDirectory: local,
  };
  const manifest = await createBackup(
    { directory: remote, keep: 14 },
    {
      archive: (file) => writeFile(file, "synthetic database bytes"),
      now: () => new Date("2026-12-09T01:00:00Z"),
    },
  );
  let dumpTransfers = 0;
  const transfer = async (host, files) => {
    assert.equal(host, config.sshHost);
    for (const file of files) {
      if (file.remote.endsWith(".dump")) dumpTransfers++;
      await copyFile(path.join(remote, path.posix.basename(file.remote)), file.local);
    }
  };
  return {
    config,
    remote,
    local,
    manifest,
    transfer,
    now: () => new Date("2026-12-09T02:00:00Z"),
    count: () => dumpTransfers,
  };
}

test("downloads the published server manifest and verifies bytes without duplicate copies", async (t) => {
  const f = await fixture(t);
  const first = await pullBackups(f.config, f);
  assert.equal(first.transferred, true);
  assert.equal(first.newestBackupCreatedAt, f.manifest.createdAt);
  assert.equal(
    await readFile(path.join(f.local, f.manifest.filename), "utf8"),
    "synthetic database bytes",
  );
  const second = await pullBackups(f.config, { ...f, now: () => new Date("2026-12-09T03:00:00Z") });
  assert.equal(second.transferred, false);
  assert.equal(second.lastSuccessfulTransferAt, first.lastSuccessfulTransferAt);
  assert.equal(f.count(), 1);
});

test("corrupt downloads cannot replace a previous valid backup or its success time", async (t) => {
  const f = await fixture(t);
  const first = await pullBackups(f.config, f);
  const next = await createBackup(
    { directory: f.remote, keep: 14 },
    {
      archive: (file) => writeFile(file, "second backup"),
      now: () => new Date("2026-12-09T02:00:00Z"),
    },
  );
  await writeFile(path.join(f.remote, next.filename), "corrupted");
  await assert.rejects(pullBackups(f.config, f), /checksum/);
  const status = JSON.parse(await readFile(path.join(f.local, "pull-status.json"), "utf8"));
  assert.equal(status.lastSuccessfulTransferAt, first.lastSuccessfulTransferAt);
  assert.equal(status.newestBackupCreatedAt, first.newestBackupCreatedAt);
  assert.equal(
    await readFile(path.join(f.local, f.manifest.filename), "utf8"),
    "synthetic database bytes",
  );
  assert.ok(!(await readdir(f.local)).includes(next.filename));
});

test("interrupted downloads never appear as complete or successful", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    pullBackups(f.config, {
      ...f,
      transfer: async (host, files) => {
        if (files[0].remote.endsWith("latest.json")) return f.transfer(host, files);
        await writeFile(files[0].local, "partial");
        throw new Error("Connection lost");
      },
    }),
    /Connection lost/,
  );
  assert.ok(!(await readdir(f.local)).some((name) => name.endsWith(".dump")));
  assert.equal(
    JSON.parse(await readFile(path.join(f.local, "pull-status.json"), "utf8")).outcome,
    "failed",
  );
});

test("a newly downloaded old backup is reported as stale", async (t) => {
  const f = await fixture(t);
  const result = await pullBackups(f.config, { ...f, now: () => new Date("2026-12-15T12:00:00Z") });
  assert.equal(result.outcome, "stale");
  assert.equal(result.transferred, true);
  assert.equal(result.newestBackupCreatedAt, f.manifest.createdAt);
});

test("rejects unsafe manifests and SSH arguments before downloading data", async (t) => {
  const f = await fixture(t);
  await writeFile(
    path.join(f.remote, "latest.json"),
    JSON.stringify({ ...f.manifest, filename: "../escape.dump" }),
  );
  await assert.rejects(pullBackups(f.config, f), /Invalid backup manifest/);
  await assert.rejects(
    pullBackups({ ...f.config, sshHost: "-oProxyCommand=bad" }, f),
    /SSH configuration alias/,
  );
  assert.equal(f.count(), 0);
});

test("overlapping pulls are blocked without removing another process's lock", async (t) => {
  const f = await fixture(t);
  await mkdir(path.join(f.local, ".pull.lock"), { recursive: true });
  await assert.rejects(pullBackups(f.config, f), /lock/);
  assert.ok((await readdir(f.local)).includes(".pull.lock"));
});

test("SFTP uses strict host verification, noninteractive keys and bounded execution", () => {
  sftpTransfer(
    "backup-server",
    [{ remote: "/srv/private backups/latest.json", local: "C:\\backups\\latest.json" }],
    (command, args, options) => {
      assert.equal(command, "sftp");
      assert.ok(args.includes("StrictHostKeyChecking=yes"));
      assert.ok(args.includes("BatchMode=yes"));
      assert.equal(args.at(-1), "backup-server");
      assert.equal(options.windowsHide, true);
      assert.equal(options.timeout, 1800000);
      assert.match(
        options.input,
        /^get "\/srv\/private backups\/latest.json" "C:\/backups\/latest.json"/,
      );
      return { status: 0 };
    },
  );
});
