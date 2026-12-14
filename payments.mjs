import { q, transaction, demo } from "./db.mjs";
export async function capture(id) {
  return transaction(async (run) => {
    const order = (
      await run(
        "select status,payment from purchases where id=?" +
          (demo ? "" : " FOR UPDATE"),
        id,
      )
    )[0];
    if (order.status === "Pending payment") {
      await run(
        "update purchases set payment='Paid',status='Confirmed' where id=?",
        id,
      );
      return true;
    }
    if (order.status === "Expired")
      await run(
        "update purchases set payment='Refund required',status='Payment review' where id=?",
        id,
      );
    return order.payment === "Paid";
  });
}
export async function reconcile(gateway) {
  const orders = await q(
    "select * from purchases where status='Pending payment' and created<? order by created limit 30",
    Date.now() - 3600000,
  );
  for (const order of orders) {
    const result = await gateway("orders/" + order.gateway + "/payments");
    if (!Array.isArray(result.items)) continue;
    if (
      result.items.some(
        (p) =>
          p.status === "captured" &&
          p.order_id === order.gateway &&
          p.amount === order.total * 100 &&
          p.currency === "INR",
      )
    ) {
      await capture(order.id);
      continue;
    }
    if (result.items.some((p) => p.status !== "failed")) continue;
    await transaction(async (run) => {
      const current = (
        await run(
          "select status from purchases where id=?" +
            (demo ? "" : " FOR UPDATE"),
          order.id,
        )
      )[0];
      if (current.status !== "Pending payment") return;
      for (const l of await run(
        "select * from items where purchase=?",
        order.id,
      ))
        await run(
          "update products set stock=stock+?,sold=sold-? where sku=?",
          l.qty,
          l.qty,
          l.sku,
        );
      await run("update purchases set status='Expired' where id=?", order.id);
    });
  }
}
