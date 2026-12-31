import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const assets = new Map([
  ["/index.html", "text/html"],
  ["/src/style.css", "text/css"],
  ...["version", "model", "inputs", "report", "app"].map(name => [`/src/${name}.js`, "text/javascript"]),
]);

export function appServer() {
  return createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "no-store");
    const path = request.url.split("?")[0] || "/";
    const file = path === "/" ? "/index.html" : path;
    if (!["GET", "HEAD"].includes(request.method) || !assets.has(file)) {
      return response.writeHead(404).end("Not found");
    }
    try {
      const data = await readFile(new URL(".." + file, import.meta.url));
      response.writeHead(200, { "Content-Type": assets.get(file) + "; charset=utf-8" });
      response.end(data);
    } catch {
      response.writeHead(500).end("Unable to read asset");
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = process.env.PORT ?? "4173";
  if (!/^\d+$/.test(port) || Number(port) > 65535) {
    console.error("PORT must be an integer from 0 to 65535. Use 0 for a free port.");
    process.exitCode = 1;
  } else {
    const server = appServer();
    server.on("error", error => {
      console.error(`Could not start the preview (${error.code}). Try PORT=0 npm start.`);
      process.exitCode = 1;
    });
    server.listen(Number(port), "127.0.0.1", () => {
      console.log(`Open http://127.0.0.1:${server.address().port}/`);
    });
  }
}
