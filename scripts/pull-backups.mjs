import {
  chmod,
  link,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  readdir,
  rmdir,
  unlink,
  lstat,
  writeFile,
} from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { archivePattern, digest } from "./automatic-backup.mjs";

export function validateManifest(value) {
  const created = Date.parse(value?.createdAt);
  const timestamp = Number.isFinite(created)
    ? new Date(created).toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z"
    : "";
  if (
    value?.version !== 1 ||
    !archivePattern.test(value?.filename ?? "") ||
    !/^[0-9a-f]{64}$/.test(value?.sha256 ?? "") ||
    !timestamp ||
    !value.filename.startsWith(`auto-${timestamp}-`)
  )
    throw new Error("Invalid backup manifest.");
  return value;
}

function validateConfig(config) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(config.sshHost ?? ""))
    throw new Error("sshHost must be an SSH configuration alias.");
  if (
    !/^\/[A-Za-z0-9 /_.-]+$/.test(config.remoteDirectory ?? "") ||
    config.remoteDirectory.split("/").includes("..")
  )
    throw new Error(
      "remoteDirectory must be an absolute server directory without parent traversal.",
    );
  if (typeof config.localDirectory !== "string" || !config.localDirectory)
    throw new Error("localDirectory is required.");
  if (!Number.isInteger(config.maxAgeHours ?? 48) || (config.maxAgeHours ?? 48) < 1)
    throw new Error("maxAgeHours must be a positive whole number.");
}

function quote(value) {
  if (/[\0\r\n]/.test(value)) throw new Error("Invalid SFTP path.");
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export function sftpTransfer(host, files, run = spawnSync) {
  const batch =
    files
      .map(({ remote, local }) => `get ${quote(remote)} ${quote(local.replaceAll("\\", "/"))}`)
      .join("\n") + "\n";
  const result = run(
    "sftp",
    [
      "-q",
      "-b",
      "-",
      "-o",
      "BatchMode=yes",
      "-o",
      "StrictHostKeyChecking=yes",
      "-o",
      "ConnectTimeout=30",
      "-o",
      "ServerAliveInterval=30",
      "-o",
      "ServerAliveCountMax=3",
      host,
    ],
    {
      input: batch,
      encoding: "utf8",
      timeout: 30 * 60 * 1000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    },
  );
  if (result.error || result.status !== 0)
    throw new Error(
      "Download failed. Check internet access, the trusted SSH host key, key-based sign-in, and the server backup folder.",
    );
}

async function jsonFile(filename, fallback) {
  try {
    if ((await lstat(filename)).size > 65536) throw new Error("Backup metadata is too large.");
    return JSON.parse(await readFile(filename, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" && fallback !== undefined) return fallback;
    throw error;
  }
}

export async function pullBackups(
  config,
  { transfer = sftpTransfer, now = () => new Date() } = {},
) {
  validateConfig(config);
  const directory = path.resolve(config.localDirectory);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const lock = path.join(directory, ".pull.lock");
  try {
    await mkdir(lock, { mode: 0o700 });
  } catch (error) {
    if (error.code === "EEXIST")
      throw new Error(
        "A download is running, or its lock remains after an interruption. Check before removing .pull.lock.",
      );
    throw error;
  }
  let stage;
  let previous = {};
  const statusFile = path.join(directory, "pull-status.json");
  const saveStatus = async (value) => {
    const temporary = path.join(stage, "status.json");
    await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
    await rename(temporary, statusFile);
  };
  try {
    stage = await mkdtemp(path.join(directory, ".pull-"));
    await chmod(stage, 0o700);
    previous = await jsonFile(statusFile, {});
    const download = async (names) => {
      await transfer(
        config.sshHost,
        names.map((name) => ({
          remote: path.posix.join(config.remoteDirectory, name),
          local: path.join(stage, name),
        })),
      );
      for (const name of names) await chmod(path.join(stage, name), 0o600);
    };
    await download(["latest.json"]);
    const manifest = validateManifest(await jsonFile(path.join(stage, "latest.json")));
    const age = now().getTime() - Date.parse(manifest.createdAt);
    if (age < -300000)
      throw new Error("Backup date is in the future. Check the server and laptop clocks.");
    const destination = path.join(directory, manifest.filename);
    const existing = await lstat(destination).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    let transferred = false;
    if (existing) {
      if (!existing.isFile() || (await digest(destination)) !== manifest.sha256)
        throw new Error(
          "The existing laptop copy failed checksum verification. Keep it for inspection and choose a fresh destination.",
        );
    } else {
      await download([manifest.filename]);
      if ((await digest(path.join(stage, manifest.filename))) !== manifest.sha256)
        throw new Error(
          "Downloaded backup failed checksum verification. Previous copies are retained.",
        );
      // A hard link publishes complete bytes atomically and refuses to overwrite a saved copy.
      // The staging folder is on the same filesystem as the final destination.
      await link(path.join(stage, manifest.filename), destination);
      transferred = true;
    }
    const metadataPath = path.join(directory, `${manifest.filename}.json`);
    try {
      await writeFile(metadataPath, JSON.stringify(manifest, null, 2) + "\n", {
        flag: "wx",
        mode: 0o600,
      });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const checkedAt = now().toISOString();
    const status = {
      version: 1,
      outcome: age > (config.maxAgeHours ?? 48) * 3600000 ? "stale" : "success",
      lastAttemptAt: checkedAt,
      lastSuccessfulCheckAt: checkedAt,
      lastSuccessfulTransferAt: transferred
        ? checkedAt
        : (previous.lastSuccessfulTransferAt ?? null),
      newestBackupCreatedAt: manifest.createdAt,
      newestBackupFilename: manifest.filename,
      lastError: null,
    };
    await saveStatus(status);
    return { ...status, transferred };
  } catch (error) {
    if (stage)
      await saveStatus({
        ...previous,
        version: 1,
        outcome: "failed",
        lastAttemptAt: now().toISOString(),
        lastError: error.message,
      }).catch(() => {});
    throw error;
  } finally {
    // Delete only direct files in this run's staging folder; never recurse or follow directories.
    if (stage) {
      for (const name of await readdir(stage)) await unlink(path.join(stage, name)).catch(() => {});
      await rmdir(stage).catch(() => {});
    }
    await rmdir(lock);
  }
}

async function main() {
  process.umask(0o077);
  const configFile = path.resolve(process.argv[2] ?? "backups/laptop-config.json");
  const config = await jsonFile(configFile);
  config.localDirectory = path.resolve(
    path.dirname(configFile),
    config.localDirectory ?? "laptop-copies",
  );
  const result = await pullBackups(config);
  console.log(
    `${result.transferred ? "Copied" : "Already have"} backup created ${result.newestBackupCreatedAt}.`,
  );
  console.log(`Last successful transfer: ${result.lastSuccessfulTransferAt ?? "not recorded"}.`);
  if (result.outcome === "stale") {
    console.error(
      "The newest server backup is overdue. Check the server backup service; downloading it again does not make it newer.",
    );
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`Backup download failed: ${error.message}`);
    process.exitCode = 1;
  });
}
