"use strict";

// Statische preview-server voor de frontends, zonder dependencies.
// Vervangt `python3 -m http.server 8080`, dat de hele checkout (incl. wesleyVaes/.env)
// op alle netwerkinterfaces serveerde.
//
// - bindt standaard op 127.0.0.1 (HOST=0.0.0.0 alleen bewust, bv. in de klas)
// - serveert enkel bestanden die op de allowlist staan; dotfiles, server.js, tests en
//   package.json zijn nooit bereikbaar

var http = require("node:http");
var fs = require("node:fs");
var path = require("node:path");

var ROOT = path.resolve(__dirname, "..");

var MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg"
};

// Enkel deze paden zijn publiek. Bestandsnamen moeten met een letter of cijfer beginnen,
// dus .env, .git en andere dotfiles vallen er altijd buiten.
var PUBLIC_PATHS = [
  /^\/massimoDeNittis\/(index\.html|app\.js|style\.css)?$/,
  /^\/jeroen\/(index\.html|voting-engine\.js|qr\.js)?$/,
  /^\/wesleyVaes\/js\/(schema|cox|pipeline|seed-data|api-engine|live-fetcher)\.js$/
];

function isPublicPath(p) {
  return PUBLIC_PATHS.some(function (re) { return re.test(p); });
}

function send(res, status, text, extra) {
  res.writeHead(status, Object.assign({
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store"
  }, extra || {}));
  res.end(text);
}

function createStaticServer(options) {
  var root = path.resolve((options && options.root) || ROOT);

  return http.createServer(function (req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      send(res, 405, "Methode niet toegestaan", { "Allow": "GET, HEAD" });
      return;
    }

    var p;
    try {
      p = decodeURIComponent((req.url || "/").split("?")[0].split("#")[0]);
    } catch (_e) {
      send(res, 400, "Ongeldig pad");
      return;
    }

    if (p === "/") {
      res.writeHead(302, { "Location": "/massimoDeNittis/" });
      res.end();
      return;
    }

    if (!isPublicPath(p)) {
      send(res, 404, "Niet gevonden");
      return;
    }

    var rel = p.replace(/^\/+/, "");
    if (rel.slice(-1) === "/") rel += "index.html";
    var target = path.resolve(root, rel);
    if (target.indexOf(root + path.sep) !== 0) {
      send(res, 404, "Niet gevonden");
      return;
    }

    fs.readFile(target, function (err, data) {
      if (err) {
        send(res, 404, "Niet gevonden");
        return;
      }
      var type = MIME_TYPES[path.extname(target).toLowerCase()] || "application/octet-stream";
      res.writeHead(200, {
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store"
      });
      res.end(req.method === "HEAD" ? undefined : data);
    });
  });
}

if (require.main === module) {
  var port = Number(process.env.PORT) || 8080;
  var host = process.env.HOST || "127.0.0.1";
  createStaticServer().listen(port, host, function () {
    console.log("Statische preview op http://" + (host === "0.0.0.0" ? "localhost" : host) + ":" + port + "/massimoDeNittis/");
  });
}

module.exports = {
  createStaticServer: createStaticServer,
  isPublicPath: isPublicPath
};
