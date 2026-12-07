import http from "node:http";
import { runWebsiteQa } from "./runQa.mjs";
import { renderDesignPrototype } from "./renderHtml.mjs";

const PORT = Number(process.env.PORT || 8090);
const SHARED_SECRET = process.env.AIWP_QA_RUNNER_SECRET || "";

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

function send(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(raw),
  });
  res.end(raw);
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    return send(res, 200, {
      ok: true,
      service: "aiwp-qa-runner",
      playwright: true,
    });
  }

  if (req.method === "POST" && req.url === "/run") {
    try {
      if (SHARED_SECRET) {
        const hdr = req.headers["x-aiwp-qa-secret"];
        if (hdr !== SHARED_SECRET) {
          return send(res, 401, { error: "Unauthorized" });
        }
      }
      const body = await readJson(req);
      if (!body.targetUrl) {
        return send(res, 400, { error: "targetUrl required" });
      }
      const report = await runWebsiteQa({
        targetUrl: body.targetUrl,
        timeoutMs: body.timeoutMs,
        ignoreHttpsErrors: body.ignoreHttpsErrors,
        screenshotDir: body.screenshotDir,
      });
      return send(res, 200, { ok: true, report });
    } catch (e) {
      return send(res, 400, {
        ok: false,
        error: e instanceof Error ? e.message : "QA failed",
      });
    }
  }

  if (req.method === "POST" && req.url === "/render-html") {
    try {
      if (SHARED_SECRET) {
        const hdr = req.headers["x-aiwp-qa-secret"];
        if (hdr !== SHARED_SECRET) {
          return send(res, 401, { error: "Unauthorized" });
        }
      }
      const body = await readJson(req);
      const result = await renderDesignPrototype({
        html: body.html,
        timeoutMs: body.timeoutMs,
      });
      return send(res, 200, { ok: true, ...result });
    } catch (e) {
      return send(res, 400, {
        ok: false,
        error: e instanceof Error ? e.message : "Render failed",
      });
    }
  }

  send(res, 404, { error: "Not found" });
});

server.listen(PORT, () => {
  console.log(`AIWP QA runner listening on :${PORT}`);
});
