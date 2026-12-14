import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
Object.assign(process.env, {
  DEMO: "1",
  DATABASE_URL: "",
  DEMO_FILE: ":memory:",
  PORT: "3268",
  ADMIN_EMAIL: "",
  ADMIN_PASSWORD: "",
});
const { server } = await import("./server.mjs");
const { q, sku } = await import("./db.mjs");
const base = "http://localhost:3268";
const send = (path, body, origin = base) =>
  fetch(base + "/api/" + path, {
    method: "POST",
    headers: { origin, "x-store": "1", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
test.after(() => server.close());
test("SKU format", () => {
  for (let i = 0; i < 100; i++) assert.match(sku(), /^G[A-Z0-9]{9}$/);
});
test("Reject foreign origin and unprivileged writes", async () => {
  assert.equal(
    (
      await send(
        "subscribe",
        { email: "a@example.test" },
        "https://example.org",
      )
    ).status,
    403,
  );
  assert.equal((await send("manage/products", [])).status, 403);
});
test("Price, rollback, duplicate checkout and concurrent inventory", async () => {
  let p = (await q("select * from products where stock>0"))[0];
  const stock = async () =>
    (await q("select stock from products where sku=?", p.sku))[0].stock;
  const payload = {
    cart: [{ sku: p.sku, qty: 1 }],
    method: "cod",
    requestId: randomUUID(),
    address: {
      name: "Test",
      phone: "9876543210",
      email: "test@example.test",
      address: "Test",
      state: "Test",
      city: "Test",
      pin: "400001",
    },
    total: p.price,
  };
  assert.equal((await send("order", { ...payload, total: 1 })).status, 400);
  assert.equal(await stock(), p.stock);
  assert.equal((await send("order", payload)).status, 200);
  assert.equal((await send("order", payload)).status, 400);
  assert.equal(await stock(), p.stock - 1);
  await q("update products set stock=1 where sku=?", p.sku);
  const results = await Promise.all(
    [1, 2].map(() => send("order", { ...payload, requestId: randomUUID() })),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  assert.equal(await stock(), 0);
});
test("Unpaid reservations expire once and late captures require review", async () => {
  const { reconcile, capture } = await import("./payments.mjs");
  const o = (await q("select id from purchases limit 1"))[0];
  const line = (await q("select * from items where purchase=?", o.id))[0];
  await q(
    "update purchases set status='Pending payment',payment='Unpaid',created=0,gateway='order_test' where id=?",
    o.id,
  );
  await reconcile(async () => ({ items: [] }));
  await reconcile(async () => ({ items: [] }));
  assert.equal(
    (await q("select stock from products where sku=?", line.sku))[0].stock,
    1,
  );
  assert.equal(await capture(o.id), false);
  assert.equal(
    (await q("select status from purchases where id=?", o.id))[0].status,
    "Payment review",
  );
});
