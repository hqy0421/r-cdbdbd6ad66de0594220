import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { builds, host } from "../samples/editor.mjs";

const root = new URL("../", import.meta.url);
const dist = new URL("dist/", root);
const plugin = "editor-toolkit";

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function writeDocument(path, body) {
  const content = JSON.stringify(body, null, 2) + "\n";
  await writeFile(new URL(path, dist), content);
  return hash(content);
}

async function writeBuild(spec) {
  const { id, label, ports } = spec;
  const base = "data/builds/" + id + "/";
  await mkdir(new URL(base + "artifacts/", dist), { recursive: true });

  const groups = new Map();
  for (const port of ports) {
    if (!groups.has(port.group)) groups.set(port.group, []);
    groups.get(port.group).push(port.implementation);
  }
  const artifacts = [];
  for (const [id, ports] of groups) {
    const body = { schema: 1, id, ports };
    const digest = await writeDocument(base + "artifacts/" + id + ".json", body);
    const size = Buffer.byteLength(JSON.stringify(body, null, 2) + "\n");
    artifacts.push({ id, size, digest });
  }

  const identity = { schema: 1, plugin, build: id };
  const manifestDigest = await writeDocument(base + "manifest.json", {
    ...identity, label, exports: ports.map(port => port.declaration).filter(Boolean)
  });
  const indexDigest = await writeDocument(base + "index.json", {
    ...identity, artifacts,
    ports: ports.map(port => ({
      id: port.implementation.id,
      version: port.implementation.version,
      abi: port.implementation.abi,
      visibility: port.visibility,
      artifact: port.group,
      capability: port.capability
    }))
  });
  const witnessDigest = await writeDocument(base + "witness.json", {
    ...identity,
    witnesses: ports.filter(port => port.witness).map(port => ({
      ...port.witness, artifact: port.group,
      artifactDigest: artifacts.find(row => row.id === port.group).digest
    }))
  });
  return { id, label, manifestDigest, indexDigest, witnessDigest };
}

await rm(dist, { recursive: true, force: true });
await mkdir(new URL("data/", dist), { recursive: true });
for (const folder of ["contract", "evidence", "audit", "approval", "runtime", "desk"]) {
  await cp(new URL(folder + "/", root), new URL(folder + "/", dist), {
    recursive: true,
    filter: source => !source.endsWith("index.html")
  });
}
await cp(new URL("desk/index.html", root), new URL("index.html", dist));

const hostDigest = await writeDocument("data/host.json", host);
const entries = [];
for (const build of builds) {
  entries.push(await writeBuild(build));
}
await writeDocument("data/catalogue.json", { schema: 1, builds: entries, hostDigest });
console.log("Built " + entries.length + " own plugin builds into " + fileURLToPath(dist));
