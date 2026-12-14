import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, writeFile, rename, readdir, lstat, unlink } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

export const archivePattern =
  /^auto-\d{8}T\d{6}Z-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.dump$/;

export function backupConfig(env = process.env) {
  const integer = (name, fallback, min, max) => {
    const value = env[name] ?? String(fallback);
    if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max)
      throw new Error(`Invalid ${name}.`);
    return Number(value);
  };
  return {
    directory: resolve(env.BACKUP_DIR || "/backups"),
    intervalSeconds: integer("BACKUP_INTERVAL_SECONDS", 86400, 3600, 604800),
    retrySeconds: integer("BACKUP_RETRY_SECONDS", 300, 60, 3600),
    keep: integer("BACKUP_KEEP", 14, 2, 365),
  };
}

export async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

async function atomicJson(path, value) {
  const temporary = `${path}.${randomUUID()}.partial`;
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

export async function digest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

export async function latestBackup(directory) {
  const latest = await readJson(join(directory, "latest.json"));
  if (
    latest?.version !== 1 ||
    !archivePattern.test(latest.filename ?? "") ||
    !/^[0-9a-f]{64}$/.test(latest.sha256 ?? "") ||
    !Number.isFinite(Date.parse(latest.createdAt))
  )
    return null;
  const file = await lstat(join(directory, latest.filename)).catch(() => null);
  return file?.isFile() && file.size > 0 ? latest : null;
}

export function isDue(latest, config, now = Date.now()) {
  const age = latest ? now - Date.parse(latest.createdAt) : Infinity;
  return !Number.isFinite(age) || age < 0 || age >= config.intervalSeconds * 1000;
}

export async function backupHealthy(config, now = Date.now()) {
  const latest = await latestBackup(config.directory);
  const status = await readJson(join(config.directory, "status.json"));
  const age = latest ? now - Date.parse(latest.createdAt) : Infinity;
  return (
    status?.outcome === "success" &&
    age >= 0 &&
    age <= (config.intervalSeconds + 2 * config.retrySeconds) * 1000
  );
}

function postgresArchive(path) {
  const dump = spawnSync("pg_dump", ["--no-password", "--format=custom", "--file", path], {
    stdio: ["ignore", "ignore", "pipe"],
    timeout: 30 * 60 * 1000,
  });
  if (dump.error || dump.status !== 0)
    throw new Error("Database backup failed; check database access and free space.");
  const check = spawnSync("pg_restore", ["--list", path], {
    stdio: ["ignore", "ignore", "pipe"],
    timeout: 60_000,
  });
  if (check.error || check.status !== 0) throw new Error("Backup archive could not be read.");
}

export async function pruneBackups(directory, keep, current) {
  const files = [];
  for (const name of await readdir(directory)) {
    if (!archivePattern.test(name)) continue;
    const info = await lstat(join(directory, name));
    if (info.isFile()) files.push(name);
  }
  // Never touch manual backups, symlinks, partial files, or the currently published archive.
  const others = files
    .filter((name) => name !== current)
    .sort()
    .reverse();
  for (const name of others.slice(Math.max(0, keep - 1))) await unlink(join(directory, name));
}

export async function createBackup(
  config,
  { archive = postgresArchive, now = () => new Date() } = {},
) {
  await mkdir(config.directory, { recursive: true, mode: 0o700 });
  const startedAt = now().toISOString();
  const timestamp = startedAt.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const filename = `auto-${timestamp}-${randomUUID()}.dump`;
  const temporary = join(config.directory, `${filename}.partial`);
  const previous = await latestBackup(config.directory);
  let published = false;
  try {
    await writeFile(temporary, "", { flag: "wx", mode: 0o600 });
    await archive(temporary);
    if ((await lstat(temporary)).size === 0) throw new Error("Backup archive was empty.");
    const sha256 = await digest(temporary);
    await rename(temporary, join(config.directory, filename));
    const latest = { version: 1, filename, sha256, createdAt: startedAt };
    await atomicJson(join(config.directory, "latest.json"), latest);
    published = true;
    let retentionWarning = null;
    try {
      await pruneBackups(config.directory, config.keep, filename);
    } catch {
      retentionWarning =
        "Backup saved, but old automatic backups could not be removed. Check free space and permissions.";
    }
    await atomicJson(join(config.directory, "status.json"), {
      outcome: "success",
      lastAttemptAt: startedAt,
      lastSuccessAt: now().toISOString(),
      backupCreatedAt: startedAt,
      filename,
      retentionWarning,
    });
    return latest;
  } catch {
    // Never echo subprocess diagnostics, credentials, or database content into logs/status.
    await atomicJson(join(config.directory, "status.json"), {
      outcome: "failed",
      lastAttemptAt: startedAt,
      backupCreatedAt: published ? startedAt : (previous?.createdAt ?? null),
      message:
        "Backup did not complete. Check database access, backup-directory permissions, and free space. Previous backups are retained.",
    });
    throw new Error(
      "Automatic backup failed. Previous backups are retained; another attempt will follow.",
    );
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

export async function serveBackups(config) {
  process.umask(0o077);
  await mkdir(config.directory, { recursive: true, mode: 0o700 });
  for (;;) {
    const latest = await latestBackup(config.directory);
    const status = await readJson(join(config.directory, "status.json"));
    if (isDue(latest, config) || status?.outcome !== "success") {
      try {
        const result = await createBackup(config);
        console.log(
          `Database backup saved: ${result.filename}. Laptop download is a separate step.`,
        );
      } catch (error) {
        console.error(error.message);
        await delay(config.retrySeconds * 1000);
        continue;
      }
    }
    await delay(Math.min(60, config.retrySeconds) * 1000);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const config = backupConfig();
    if (process.argv.includes("--health")) process.exitCode = (await backupHealthy(config)) ? 0 : 1;
    else if (process.argv.includes("--once")) {
      process.umask(0o077);
      const result = await createBackup(config);
      console.log(`Database backup saved: ${result.filename}`);
    } else await serveBackups(config);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
