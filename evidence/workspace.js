import { readCatalogue, readHost, readManifest } from "../contract/manifest.js";
import { alignBuild, readIndex, readWitnessSet } from "./index.js";
import { resourceName } from "./transport.js";

export class Workspace {
  constructor(transport) {
    this.transport = transport;
    this.catalogue = null;
    this.host = null;
    this.builds = new Map();
    this.pending = new Map();
  }

  async open() {
    this.catalogue = readCatalogue(await this.transport.read(resourceName(null, "catalogue")));
    this.host = readHost(await this.transport.read(
      resourceName(null, "host"),
      { digest: this.catalogue.hostDigest },
      "宿主能力目录"
    ));
    return this.catalogue.builds;
  }

  entry(buildId) {
    const entry = this.catalogue?.builds.find(build => build.id === buildId);
    if (!entry) {
      throw new Error("构建不在工作台目录中 " + buildId);
    }
    return entry;
  }

  async loadBuild(buildId) {
    if (this.builds.has(buildId)) return this.builds.get(buildId);
    if (this.pending.has(buildId)) return this.pending.get(buildId);
    const entry = this.entry(buildId);
    const promise = this.readBuild(entry);
    this.pending.set(buildId, promise);
    try {
      const build = await promise;
      this.builds.set(buildId, build);
      return build;
    } finally {
      this.pending.delete(buildId);
    }
  }

  async readBuild(entry) {
    const docs = [
      ["manifest", entry.manifestDigest, readManifest],
      ["index", entry.indexDigest, readIndex],
      ["witness", entry.witnessDigest, readWitnessSet]
    ];
    const results = await Promise.allSettled(docs.map(async ([kind, hash, read]) => {
      const raw = await this.transport.document(entry.id, kind, hash);
      return read(raw);
    }));
    const failures = [];
    for (let i = 0; i < results.length; i++) {
      if (results[i].status === "rejected") {
        failures.push(docs[i][0] + " · " + results[i].reason.message);
      }
    }
    if (failures.length) {
      throw new Error(failures.join("；"));
    }
    const [manifest, index, witnesses] = results.map(result => result.value);
    return {
      entry,
      manifest,
      index,
      witnesses,
      issues: alignBuild(entry, manifest, index, witnesses)
    };
  }

  invalidate(buildId) {
    if (this.pending.has(buildId)) {
      throw new Error("正在读取构建，不能同时重新载入");
    }
    this.builds.delete(buildId);
  }
}
