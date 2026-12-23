#!/usr/bin/env node
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { basename, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const usage = `Usage: fukan open --trace <trace.itf.json>... [--reference <trace.itf.json>...]
                  [--report <tenkei.json>] [--port <n>] [--no-browser]

Repeat --trace in the order used by the Tenkei run.`;
const root = fileURLToPath(new URL("../dist/", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

async function readJson(path) {
  const text = await readFile(path, "utf8");
  try {
    return JSON.parse(text);
  } catch {
    throw Error(`${path} is not valid JSON`);
  }
}

function options(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      trace: { type: "string", multiple: true },
      reference: { type: "string", multiple: true, default: [] },
      report: { type: "string" },
      port: { type: "string", default: "0" },
      "no-browser": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return;
  const port = Number(values.port);
  if (
    positionals.join() !== "open" ||
    !values.trace ||
    !/^\d+$/.test(values.port) ||
    port > 65535
  )
    throw Error(usage);
  return { ...values, port };
}

function openBrowser(url) {
  const [command, ...args] =
    process.platform === "darwin"
      ? ["open"]
      : process.platform === "win32"
        ? ["cmd", "/c", "start", ""]
        : ["xdg-open"];
  spawn(command, [...args, url], { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
}

async function main() {
  const selected = options(process.argv.slice(2));
  if (!selected) return console.log(usage);
  const load = (paths) =>
    Promise.all(
      paths.map(async (path) => ({
        name: basename(path),
        data: await readJson(path),
      })),
    );
  const input = JSON.stringify({
    traces: await load(selected.trace),
    references: await load(selected.reference),
    report: selected.report && (await readJson(selected.report)),
  });
  await readFile(join(root, "index.html")).catch(() => {
    throw Error("Fukan is not built. Run npm run build first.");
  });

  const server = createServer(async (request, response) => {
    // Reject other host names so a website cannot read the trace by DNS rebinding.
    if (request.headers.host !== `127.0.0.1:${server.address().port}`)
      return response.writeHead(403).end();
    try {
      const path = decodeURIComponent(request.url.split("?")[0]);
      if (path === "/input.json") {
        response.writeHead(200, {
          "content-type": "application/json",
          "cache-control": "no-store",
        });
        return response.end(input);
      }
      const file = normalize(path === "/" ? "/index.html" : path);
      const body = await readFile(join(root, file));
      response.writeHead(200, {
        "content-type": types[extname(file)] ?? "application/octet-stream",
      });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  server.on("error", fail);
  server.listen(selected.port, "127.0.0.1", () => {
    const url = `http://127.0.0.1:${server.address().port}/?open`;
    console.log(`Fukan is running at ${url}\nPress Ctrl+C to stop.`);
    if (!selected["no-browser"]) openBrowser(url);
  });
}

function fail(error) {
  console.error(error.message);
  process.exit(2);
}
main().catch(fail);
