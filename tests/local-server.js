const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..", process.env.KIORA_SERVE_BUILD === "1" ? "dist" : ".");
const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml"
};

const port = Number(process.env.PORT || 8765);
http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
    const requested = pathname === "/" ? "/index.html" : pathname;
    const filename = path.resolve(root, `.${requested}`);
    if (!filename.startsWith(`${root}${path.sep}`)) {
        response.writeHead(403).end("Forbidden");
        return;
    }
    fs.readFile(filename, (error, data) => {
        if (error) {
            if (path.extname(requested) && path.extname(requested) !== ".html") {
                response.writeHead(404).end("Not found");
                return;
            }
            fs.readFile(path.join(root, "404.html"), (missingError, missingPage) => {
                response.writeHead(404, { "Content-Type": "text/html; charset=utf-8" }).end(missingError ? "Not found" : missingPage);
            });
            return;
        }
        response.writeHead(200, { "Content-Type": mime[path.extname(filename).toLowerCase()] || "application/octet-stream" });
        response.end(data);
    });
}).listen(port, "127.0.0.1", () => console.log(`Kiora test server: http://127.0.0.1:${port}`));
