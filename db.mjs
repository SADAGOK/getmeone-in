import mysql from "mysql2/promise";
import { readFileSync } from "node:fs";
import { randomInt } from "node:crypto";
export const demo = !process.env.DATABASE_URL;
if (demo && process.env.DEMO !== "1")
  throw Error("Configure DATABASE_URL or explicitly enable DEMO=1");
const pool = demo ? null : mysql.createPool(process.env.DATABASE_URL);
const local = demo
  ? new (await import("node:sqlite")).DatabaseSync(
      process.env.DEMO_FILE || "wellness-preview.sqlite",
    )
  : null;
const runner =
  (c) =>
  async (sql, ...args) =>
    demo
      ? local.prepare(sql)[/^select/i.test(sql) ? "all" : "run"](...args)
      : (await c.execute(sql, args))[0];
export const q = runner(pool);
let queue = Promise.resolve();
export function transaction(fn) {
  async function work() {
    const c = pool ? await pool.getConnection() : null;
    try {
      if (c) await c.beginTransaction();
      else local.exec("BEGIN IMMEDIATE");
      const result = await fn(runner(c));
      if (c) await c.commit();
      else local.exec("COMMIT");
      return result;
    } catch (e) {
      if (c) await c.rollback();
      else local.exec("ROLLBACK");
      throw e;
    } finally {
      c?.release();
    }
  }
  if (pool) return work();
  const next = queue.then(work);
  queue = next.catch(() => {});
  return next;
}
export const sku = () =>
  "G" +
  Array.from({ length: 9 }, () => randomInt(36).toString(36))
    .join("")
    .toUpperCase();
for (const sql of readFileSync("schema.sql", "utf8")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean))
  await q(sql);
export const unpack = (p) => ({
  ...JSON.parse(p.details),
  ...p,
  details: null,
});
export const effective = (p) =>
  p.until && Date.parse(p.until) < Date.now() ? p.mrp : p.price;
export async function content(kind) {
  return Object.fromEntries(
    (await q("select * from content where kind=?", kind)).map((x) => [
      x.id,
      JSON.parse(x.body),
    ]),
  );
}
export async function put(run, kind, id, value) {
  await run("delete from content where kind=? and id=?", kind, id);
  if (value)
    await run(
      "insert into content values(?,?,?)",
      kind,
      id,
      JSON.stringify(value),
    );
}
if (demo && !(await q("select * from content where kind='seed'")).length)
  await transaction(async (run) => {
    const cats = ["Menstrual Cups", "Cloth Pads", "Medical Devices"];
    for (const [i, category] of cats.entries())
      await run(
        "insert into categories values(?,?)",
        category,
        ["/cups.webp", "/pads.webp", "/devices.webp"][i],
      );
    const items = [
      [
        "Reusable Menstrual Cup",
        0,
        699,
        899,
        "/cups.webp",
        "A reusable cup for your period care routine.",
      ],
      [
        "Reusable Cloth Pads",
        1,
        549,
        699,
        "/pads.webp",
        "Washable cloth pads with snap closures.",
      ],
      [
        "iCare Vaginal Dilator Set",
        2,
        2400,
        2400,
        "/icare-five-dilators-wXTBr5dv.webp",
        "A five-piece set from iCare.",
      ],
      [
        "iCare Vaginal Ring Pessary",
        2,
        0,
        0,
        "/set-a-photo.webp",
        "Two ring sets. Ordering is currently closed.",
      ],
    ];
    for (const [
      i,
      [name, category, price, mrp, image, summary],
    ] of items.entries()) {
      await run(
        "insert into products values(?,?,?,?,?,?,?,?,?,?,?,?,0)",
        sku(),
        name,
        cats[category],
        i < 2 ? "Sample" : "iCare",
        "store",
        price,
        mrp,
        price ? 20 : 0,
        0,
        1,
        Date.now() - i,
        JSON.stringify({
          images:
            i === 2 ? [image, "/icare-packaging-reference.webp"] : [image],
          variants: i === 3 ? ["Set A", "Set B"] : [],
          summary,
        }),
      );
    }
    await put(run, "coupon", "HELLO10", { percent: 10 });
    await put(run, "post", "reusable-period-care", {
      title: "Choosing Between Menstrual Cups and Cloth Pads",
      author: "Crescenzia",
      category: "Shopping Guides",
      tags: "Period Care",
      body: "Think about how you prefer to carry, change and wash your period products. Compare the size options on each listing and check the care instructions before buying. For reusable pads, look at the folded size, fastening and drying time. For cups, compare dimensions and what comes in the box.",
    });
    await put(run, "seed", "done", true);
  });
