import { capture } from "./payments.mjs";
import { createHmac, timingSafeEqual } from "node:crypto";
import { q } from "./db.mjs";
export async function webhook(req, res) {
  const secret = process.env.RZ_WEBHOOK;
  const sig = req.get("x-razorpay-signature");
  if (
    !secret ||
    !/^[a-f0-9]{64}$/.test(sig) ||
    !timingSafeEqual(
      Buffer.from(sig, "hex"),
      createHmac("sha256", secret).update(req.body).digest(),
    )
  )
    return res.sendStatus(403);
  const event = JSON.parse(req.body.toString());
  if (event.event !== "payment.captured") return res.sendStatus(204);
  const payment = event.payload.payment.entity;
  const o = (
    await q("select * from purchases where gateway=?", payment.order_id)
  )[0];
  if (
    !o ||
    payment.status !== "captured" ||
    payment.currency !== "INR" ||
    payment.amount !== o.total * 100
  )
    return res.sendStatus(409);
  await capture(o.id);
  res.sendStatus(204);
}
