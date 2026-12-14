import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import Static from "../scripts/serve-static.js";

function get(port, rawPath) {
  return new Promise(function (resolve, reject) {
    http.get({ hostname: "127.0.0.1", port: port, path: rawPath }, function (res) {
      res.resume();
      res.on("end", function () { resolve(res.statusCode); });
    }).on("error", reject);
  });
}

test("serve-static: enkel publieke frontend-bestanden, nooit .env of serverbestanden", async function (t) {
  var server = Static.createStaticServer();
  await new Promise(function (r) { server.listen(0, "127.0.0.1", r); });
  t.after(function () { server.close(); });
  var port = server.address().port;

  assert.equal(await get(port, "/massimoDeNittis/"), 200);
  assert.equal(await get(port, "/massimoDeNittis/app.js"), 200);
  assert.equal(await get(port, "/wesleyVaes/js/api-engine.js"), 200);
  assert.equal(await get(port, "/jeroen/"), 200);

  var blocked = [
    "/wesleyVaes/.env",
    "/wesleyVaes/.env.example",
    "/wesleyVaes/server.js",
    "/wesleyVaes/tests/pipeline-api.test.js",
    "/package.json",
    "/.git/config",
    "/data/",
    "/src/server/config.js",
    "/wesleyVaes/js/../.env",
    "/wesleyVaes/js/%2e%2e/.env",
    "/scripts/serve-static.js"
  ];
  for (var i = 0; i < blocked.length; i += 1) {
    assert.equal(await get(port, blocked[i]), 404, blocked[i]);
  }
});
