import { once } from "node:events";
import { createConnection } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import openapiTS, { astToString, COMMENT_HEADER } from "openapi-typescript";
import { checkInputs, inputDigest } from "./checks.mjs";

const action = process.argv[2];
const secrets = ".env.harbor";
if (action === "up" && !existsSync(secrets)) {
  writeFileSync(secrets, "HARBOR_DB_PASSWORD=" + randomBytes(24).toString("hex") + "\n", {
    flag: "wx",
    mode: 0o600,
  });
}

function password() {
  const value =
    process.env.HARBOR_RUN_PASSWORD ??
    (existsSync(secrets) && parseEnv(readFileSync(secrets, "utf8")).HARBOR_DB_PASSWORD);
  if (!value) {
    throw new Error("Run npm run db:up first");
  }
  if (!/^[a-f0-9]{48}$/.test(value)) {
    throw new Error("Invalid .env.harbor");
  }
  return value;
}

function cargo(...args) {
  const windows = process.platform === "win32";
  const env = {
    ...process.env,
    SQLX_OFFLINE: "false",
    DATABASE_URL: "postgres://harbor_reader:" + password() + "@127.0.0.1:55483/desk",
  };
  delete env.SQLX_OFFLINE_DIR;
  if (action === "sqlx") {
    env.SQLX_OFFLINE_DIR = ".sqlx";
  }
  if (windows) {
    env.WSLENV = [
      env.WSLENV,
      "DATABASE_URL",
      "SQLX_OFFLINE",
      action === "sqlx" ? "SQLX_OFFLINE_DIR" : "",
    ]
      .filter(Boolean)
      .join(":");
  }
  const command = windows
    ? [
        "-d",
        env.HARBOR_WSL || "Ubuntu-24.04",
        "--exec",
        "/bin/bash",
        "-lc",
        'exec cargo "$@"',
        "cargo",
        ...args,
      ]
    : args;
  const binary = windows ? "wsl.exe" : "cargo";
  if (args.includes("--supervised")) {
    return spawn(binary, command, { cwd: "api", env, stdio: ["pipe", "pipe", "inherit"] });
  }
  return execFileSync(binary, command, {
    cwd: "api",
    env,
    encoding: "utf8",
    stdio: ["inherit", args.includes("schema") ? "pipe" : "inherit", "inherit"],
  });
}

async function contract() {
  const json = cargo("run", "--locked", "--quiet", "--", "schema").trimEnd() + "\n";
  const types = COMMENT_HEADER + astToString(await openapiTS(JSON.parse(json)));
  const stale = [];
  for (const [path, text] of [
    ["openapi.json", json],
    ["schema.d.ts", types],
  ]) {
    if (action === "write") {
      writeFileSync(path, text);
    } else if (!existsSync(path) || readFileSync(path, "utf8").replaceAll("\r\n", "\n") !== text) {
      stale.push(path);
    }
  }
  if (stale.length) {
    throw new Error(
      "Contract mismatch in " +
        stale.join(", ") +
        ". Review the API and run npm run contract:write.",
    );
  }
  console.log("OpenAPI and TypeScript " + (action === "write" ? "updated" : "match the API"));
}

function compose(project, up) {
  execFileSync(
    "docker",
    [
      "compose",
      "-f",
      "compose.yaml",
      ...project,
      ...(up ? ["up", "-d", "--no-recreate", "--wait", "--wait-timeout", "90"] : ["down"]),
    ],
    {
      env: {
        ...process.env,
        HARBOR_DB_PASSWORD: password(),
        HARBOR_BOOTSTRAP_PASSWORD: randomBytes(24).toString("hex"),
      },
      stdio: "inherit",
    },
  );
}

async function verifyAll() {
  const inputs = inputDigest();
  await Promise.all(
    [55_483, 39_171, 4173].map(async (port) => {
      const probe = createConnection(port, "127.0.0.1");
      try {
        await once(probe, "connect");
        throw new Error(
          "Port " +
            port +
            " in use. Keep existing services running and use npm run verify if appropriate.",
        );
      } catch (error) {
        if (error.code !== "ECONNREFUSED") {
          throw error;
        }
      } finally {
        probe.destroy();
      }
    }),
  );
  const project = ["-p", "harbor-" + randomBytes(6).toString("hex")];
  process.env.HARBOR_RUN_PASSWORD = randomBytes(24).toString("hex");
  const stop = new AbortController();
  const interrupt = () => stop.abort();
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    compose(project, true);
    const api = cargo("run", "--locked", "--", "--supervised");
    const closed = once(api, "close");
    try {
      const ready = await Promise.race([
        once(api.stdout, "data", {
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(600_000)]),
        }),
        closed,
      ]);
      if (!String(ready[0]).includes("listening")) {
        throw new Error("API failed to start");
      }
      const url = "http://127.0.0.1:39171/api/customers";
      for (let attempt = 0; attempt < 40; attempt++) {
        stop.signal.throwIfAborted();
        const res = await fetch(url, { signal: AbortSignal.timeout(1500) }).catch(() => null);
        if (res?.ok) {
          break;
        }
        if (attempt === 39 || api.exitCode !== null) {
          throw new Error("API not ready");
        }
        await delay(250);
      }
      console.log("API ready. Running npm run verify");
      execFileSync(process.execPath, [process.env.npm_execpath, "run", "verify"], {
        stdio: "inherit",
      });
    } finally {
      api.stdin.end();
      await closed;
    }
    const code = api.exitCode;
    if (code !== 0) {
      throw new Error("API exited with " + code);
    }
  } finally {
    compose(project, false);
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
  checkInputs(inputs);
}

switch (action) {
  case "confirm":
    checkInputs(process.argv[3]);
    break;
  case "all":
    await verifyAll();
    break;
  case "up":
  case "down":
    compose(["--env-file", secrets], action === "up");
    break;
  case "serve":
    cargo("run", "--locked");
    break;
  case "test":
    cargo("fmt", "--check");
    cargo("clippy", "--locked", "--all-targets", "--", "-D", "warnings");
    cargo("test", "--locked");
    break;
  case "sqlx":
    cargo("check", "--locked");
    break;
  case "check":
  case "write":
    await contract();
    break;
  default:
    throw new Error("Unknown desk action");
}
