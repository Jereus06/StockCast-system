// Disposable PostgreSQL only. Never uses the workspace .env or live Compose services.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const workspace = fileURLToPath(new URL("..", import.meta.url));
const tag = `stockcast-backup-check-${randomUUID()}`;
const image = "stockcast-backup-verification:local";
const root = resolve(tmpdir());
const directory = mkdtempSync(join(root, "stockcast-backup-restore-"));
let networkCreated = false;
let databaseCreated = false;

function docker(args, options = {}) {
  return spawnSync("docker", args, {
    cwd: workspace,
    encoding: "utf8",
    timeout: 60000,
    windowsHide: true,
    ...options,
  });
}
function requireSuccess(result, message) {
  if (result.error || result.status !== 0) {
    // All commands below use only synthetic credentials, but keep output bounded regardless.
    throw new Error(`${message}\n${String(result.stderr ?? "").slice(-3000)}`);
  }
  return result.stdout.trim();
}
const sql = (query, database = "postgres") =>
  requireSuccess(
    docker([
      "exec",
      tag,
      "psql",
      "-U",
      "postgres",
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-tAc",
      query,
    ]),
    "Synthetic SQL failed",
  );
function backup(database = "postgres") {
  return docker([
    "run",
    "--rm",
    ...(typeof process.getuid === "function" && typeof process.getgid === "function"
      ? ["--user", `${process.getuid()}:${process.getgid()}`]
      : []),
    "--network",
    tag,
    "--mount",
    `type=bind,source=${directory},target=/backups`,
    "-e",
    `PGHOST=${tag}`,
    "-e",
    "PGUSER=postgres",
    "-e",
    "PGPASSWORD=synthetic-backup-check",
    "-e",
    `PGDATABASE=${database}`,
    "-e",
    "BACKUP_KEEP=2",
    image,
    "--once",
  ]);
}

try {
  requireSuccess(
    docker(["build", "--quiet", "--file", "deploy/backup.Dockerfile", "--tag", image, "."], {
      timeout: 300000,
    }),
    "Backup image build failed",
  );
  requireSuccess(docker(["network", "create", tag]), "Could not create isolated test network");
  networkCreated = true;
  requireSuccess(
    docker([
      "run",
      "--detach",
      "--name",
      tag,
      "--network",
      tag,
      "-e",
      "POSTGRES_PASSWORD=synthetic-backup-check",
      "--entrypoint",
      "docker-entrypoint.sh",
      image,
      "postgres",
    ]),
    "Could not start disposable database",
  );
  databaseCreated = true;
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (docker(["exec", tag, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]).status === 0) {
      ready = true;
      break;
    }
    await delay(1000);
  }
  assert.ok(ready, "Disposable database did not become ready");
  sql(
    "CREATE TABLE backup_fixture (id integer PRIMARY KEY, quantity integer); INSERT INTO backup_fixture VALUES (1, 7), (2, 11)",
  );
  requireSuccess(backup(), "Automatic backup failed");
  const first = JSON.parse(readFileSync(join(directory, "latest.json"), "utf8"));
  sql("CREATE DATABASE stockcast_backup_restore_check");
  requireSuccess(
    docker(
      [
        "exec",
        "-i",
        tag,
        "pg_restore",
        "-U",
        "postgres",
        "-d",
        "stockcast_backup_restore_check",
        "--exit-on-error",
      ],
      {
        input: readFileSync(join(directory, first.filename)),
      },
    ),
    "Restore into separate synthetic database failed",
  );
  assert.equal(
    sql("SELECT sum(quantity) FROM backup_fixture", "stockcast_backup_restore_check"),
    "18",
  );
  console.log("PASS: real PostgreSQL archive restores the expected synthetic records.");

  assert.notEqual(backup("missing_synthetic_database").status, 0);
  assert.equal(
    JSON.parse(readFileSync(join(directory, "latest.json"), "utf8")).filename,
    first.filename,
  );
  assert.equal(JSON.parse(readFileSync(join(directory, "status.json"), "utf8")).outcome, "failed");
  console.log("PASS: database failure preserves the last complete archive and reports failure.");
  requireSuccess(backup(), "Backup retry failed");
  requireSuccess(backup(), "Subsequent backup failed");
  assert.equal(readdirSync(directory).filter((name) => name.endsWith(".dump")).length, 2);
  console.log("PASS: successful retries recover and retention keeps two complete archives.");
} finally {
  if (databaseCreated)
    requireSuccess(
      docker(["rm", "--force", "--volumes", tag]),
      "Could not remove disposable database",
    );
  if (networkCreated)
    requireSuccess(docker(["network", "rm", tag]), "Could not remove test network");
  assert.equal(dirname(resolve(directory)), root);
  assert.ok(directory.startsWith(join(root, "stockcast-backup-restore-")));
  rmSync(directory, { recursive: true, force: true });
}
