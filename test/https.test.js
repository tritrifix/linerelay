"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const https = require("node:https");
const crypto = require("node:crypto");
const { spawn, spawnSync } = require("node:child_process");

const { app, httpsEnabled, subjectAltNames, tlsOptions } = require("../server.js");

test("HTTPS est activé par défaut et désactivable", () => {
  assert.strictEqual(httpsEnabled({}), true);
  assert.strictEqual(httpsEnabled({ HTTPS: "1" }), true);
  for (const off of ["0", "false", "OFF"]) assert.strictEqual(httpsEnabled({ HTTPS: off }), false);
});

test("les noms du certificat distinguent DNS et IP et écartent les valeurs invalides", () => {
  const san = subjectAltNames("carte.lan, 192.168.1.10, a,b=c");
  assert.match(san, /DNS:localhost/);
  assert.match(san, /IP:127\.0\.0\.1/);
  assert.match(san, /DNS:carte\.lan/);
  assert.match(san, /IP:192\.168\.1\.10/);
  assert.doesNotMatch(san, /=/);
  // Stable d'un conteneur à l'autre : sans TLS_HOSTS, aucun nom de machine.
  assert.strictEqual(subjectAltNames(""), "DNS:localhost,IP:127.0.0.1,IP:::1");
});

test("un certificat fourni à moitié est refusé", () => {
  assert.throws(() => tlsOptions({ TLS_CERT_FILE: "cert.pem" }), /vont de pair/);
});

test("le certificat autosigné est réutilisé et sert la géolocalisation en HTTPS", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "linerelay-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const first = tlsOptions({ TLS_DIR: dir });
  assert.deepStrictEqual(tlsOptions({ TLS_DIR: dir }).cert, first.cert);
  assert.ok(new crypto.X509Certificate(first.cert).checkHost("localhost"));
  // Un nom ajouté impose un nouveau certificat.
  assert.notDeepStrictEqual(tlsOptions({ TLS_DIR: dir, TLS_HOSTS: "carte.lan" }).cert, first.cert);

  const options = tlsOptions({ TLS_DIR: dir });
  const server = https.createServer(options, app).listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  const res = await new Promise((resolve, reject) => {
    https
      .get({ host: "localhost", port: server.address().port, path: "/api/health", ca: options.cert, agent: false }, resolve)
      .on("error", reject);
  });
  res.resume();
  assert.strictEqual(res.statusCode, 200);
  assert.match(res.headers["permissions-policy"], /geolocation=\(self\)/);
});

const SERVER = path.join(__dirname, "../server.js");

/** Lance server.js dans un processus séparé et attend sa fin. */
function run(args, env) {
  return spawnSync(process.execPath, [SERVER, ...args], {
    env: { ...process.env, ...env },
    encoding: "utf8",
    timeout: 15000,
  });
}

test("certificat fourni, clé privée protégée et certificat corrompu régénéré", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "linerelay-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const made = tlsOptions({ TLS_DIR: dir });
  const cert = path.join(dir, "cert.pem");
  const key = path.join(dir, "key.pem");
  assert.strictEqual(fs.statSync(key).mode & 0o777, 0o600);
  assert.deepStrictEqual(tlsOptions({ TLS_CERT_FILE: cert, TLS_KEY_FILE: key }).cert, made.cert);
  fs.writeFileSync(cert, "corrompu");
  assert.ok(new crypto.X509Certificate(tlsOptions({ TLS_DIR: dir }).cert).checkHost("localhost"));
});

for (const [label, HTTPS] of [["HTTPS", "1"], ["HTTP", "0"]]) {
  test(`démarrage et sonde de santé en ${label}`, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "linerelay-test-"));
    const env = { ...process.env, PORT: "0", HTTPS, TLS_DIR: dir };
    const child = spawn(process.execPath, [SERVER], { env });
    t.after(() => {
      child.kill();
      fs.rmSync(dir, { recursive: true, force: true });
    });
    const port = await new Promise((resolve, reject) => {
      let out = "";
      child.stdout.on("data", (d) => {
        const match = (out += d).match(/https?:\/\/localhost:(\d+)/);
        if (match) resolve(match[1]);
      });
      child.on("exit", () => reject(new Error(out)));
    });
    assert.strictEqual(run(["--healthcheck"], { PORT: port, HTTPS }).status, 0);
    const other = HTTPS === "1" ? "0" : "1";
    assert.strictEqual(run(["--healthcheck"], { PORT: port, HTTPS: other }).status, 1);
  });
}

test("la sonde échoue quand rien n'écoute", () => {
  assert.strictEqual(run(["--healthcheck"], { PORT: "1" }).status, 1);
});

test("sans openssl, le démarrage échoue avec un message clair", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "linerelay-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = run([], { PATH: dir, PORT: "0", HTTPS: "1", TLS_DIR: dir });
  assert.strictEqual(result.status, 1);
  assert.match(result.stderr, /certificat TLS.*HTTPS=0/);
});
