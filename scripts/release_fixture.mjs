import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

export async function buildNextRelease(root) {
  const fixture = await mkdtemp(path.join(tmpdir(), "store-next-build-"));
  try {
    for (const dir of ["src", "store"]) await cp(path.join(root, dir), path.join(fixture, dir), { recursive: true });
    for (const dir of ["assets", "node_modules"]) await symlink(path.join(root, dir), path.join(fixture, dir), "dir");
    await mkdir(path.join(fixture, ".cache"));
    await cp(path.join(root, ".cache/media"), path.join(fixture, ".cache/media"), { recursive: true });
    const build = () => spawnSync(process.execPath, ["src/build.mjs"], { cwd: fixture, encoding: "utf8" });
    const collision = path.join(fixture, "store/pages/duplicate.html");
    await writeFile(collision, '<!-- {"title":"Duplicate","path":"/shop/index.html"} -->');
    assert.match(build().stderr, /Duplicate public route/);
    await rm(collision);
    for (const [slug, change] of [
      ["fancy-shape-diamond-tennis-bracelet", { price: 3300 }],
      ["classic-tennis-necklace-estate-collection", { availability: "sold" }]
    ]) {
      const file = path.join(fixture, "store/products", slug, "product.json");
      const product = JSON.parse(await readFile(file, "utf8"));
      if (slug === "fancy-shape-diamond-tennis-bracelet") {
        const metal = product.options.find((o) => o.name === "Metal");
        metal.id = "metal";
        metal.name = "Finish";
        const rose = metal.values.find((v) => v.label === "14K Rose Gold");
        rose.value = rose.label;
        rose.label = "Rose gold (14K)";
      }
      await writeFile(file, JSON.stringify({ ...product, ...change }));
    }
    const result = build();
    assert.equal(result.status, 0, result.stderr);
    return fixture;
  } catch (error) {
    await rm(fixture, { recursive: true, force: true });
    throw error;
  }
}
