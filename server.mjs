import { capture, reconcile } from "./payments.mjs";
import { webhook } from "./webhook.mjs";
import express from "express";
import next from "next";
import cookies from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import {
  randomUUID as uuid,
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual,
  createHmac,
} from "node:crypto";
import { promisify } from "node:util";
import nodemailer from "nodemailer";
import multer from "multer";
import sharp from "sharp";
import { z } from "zod";
import {
  q,
  transaction,
  demo,
  content,
  put,
  sku,
  unpack,
  effective,
} from "./db.mjs";
import { mkdirSync } from "node:fs";
const E = process.env,
  port = Number(E.PORT || 3210),
  origin = demo ? "http://localhost:" + port : E.SITE_URL;
if (!demo && !/^https:\/\/[\w.-]+$/.test(origin))
  throw Error("Set HTTPS SITE_URL");
const app = express(),
  site = next({ dev: process.argv.includes("--dev") });
await site.prepare();
const fail = (ok, message = "Check your input") => {
  if (!ok) throw Object.assign(Error(message), { public: true });
};
const str = z.string().trim().min(1),
  email = z
    .email()
    .max(190)
    .transform((x) => x.toLowerCase()),
  digest = (x) => createHash("sha256").update(x).digest("hex");
async function hash(pass, salt = randomBytes(16).toString("hex")) {
  return (
    salt +
    ":" +
    (
      await promisify(scrypt)(z.string().min(10).max(128).parse(pass), salt, 64)
    ).toString("hex")
  );
}
async function token(uid, kind, ttl) {
  let t = randomBytes(32).toString("hex");
  await q(
    "insert into tokens values(?,?,?,?)",
    digest(t),
    uid,
    kind,
    Date.now() + ttl,
  );
  return t;
}
if (
  E.ADMIN_EMAIL &&
  E.ADMIN_PASSWORD &&
  !(await q("select id from users where email=?", E.ADMIN_EMAIL)).length
)
  await q(
    "insert into users values(?,?,?,?,?,?,?,?)",
    uuid(),
    email.parse(E.ADMIN_EMAIL),
    null,
    "Store manager",
    await hash(E.ADMIN_PASSWORD),
    "admin",
    "[]",
    "[]",
  );
app.disable("x-powered-by");
if (!demo) app.set("trust proxy", E.BIND === "0.0.0.0" ? 1 : "loopback");
mkdirSync("uploads", { recursive: true });
app.use(
  (r, s, n) => {
    s.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
    n();
  },
  express.static("public"),
  cookies(),
);
app.post(
  "/api/razorpay/webhook",
  express.raw({ type: "application/json" }),
  webhook,
);
app.use("/uploads", express.static("uploads"));
app.use(
  "/api",
  rateLimit({ windowMs: 60000, limit: 120 }),
  express.json({ limit: "3mb" }),
  async (r, s, n) => {
    s.set("Cache-Control", "no-store");
    if (
      r.method !== "GET" &&
      (r.headers.origin !== origin || r.get("x-store") !== "1")
    )
      return s.sendStatus(403);
    r.user = (
      await q(
        "select users.id,email,phone,name,role,addresses,wishlist from users join tokens on users.id=tokens.uid where tokens.id=? and kind='session' and expires>?",
        digest(r.cookies.sid || ""),
        Date.now(),
      )
    )[0];
    r.admin = r.user?.role === "admin";
    r.staff = r.admin || r.user?.role === "vendor";
    n();
  },
);
app.post(
  "/api/auth",
  rateLimit({ windowMs: 900000, limit: 20 }),
  async (r, s) => {
    const { action, password, phone, name, code } = r.body;
    if (action === "logout") {
      await q("delete from tokens where id=?", digest(r.cookies.sid || ""));
      return s.clearCookie("sid").json({});
    }
    if (E.CAPTCHA_SECRET) {
      const result = await fetch(
        "https://www.google.com/recaptcha/api/siteverify",
        {
          method: "POST",
          body: new URLSearchParams({
            secret: E.CAPTCHA_SECRET,
            response: r.body.captcha,
          }),
        },
      ).then((x) => x.json());
      fail(result.success, "Complete verification");
    }
    if (action === "reset") {
      const h = await hash(password);
      await transaction(async (run) => {
        const u = (
          await run(
            "select uid from tokens where id=? and kind='reset' and expires>" +
              Date.now() +
              (demo ? "" : " FOR UPDATE"),
            digest(code),
          )
        )[0];
        fail(u, "Expired link");
        await run("update users set hash=? where id=?", h, u.uid);
        await run("delete from tokens where uid=?", u.uid);
      });
      return s.json({});
    }
    let login = str.max(190).parse(r.body.email).toLowerCase();
    let u = (
      await q(
        "select * from users where email=? or (phone=? and phone<>?)",
        login,
        login,
        "",
      )
    )[0];
    if (action === "sendOtp" || action === "verifyOtp") {
      fail(
        E.OTP_URL &&
          E.OTP_TOKEN &&
          /^\d{10}$/.test(login) &&
          u?.role === "customer" &&
          u.phone === login,
        "OTP unavailable for this account",
      );
      const verify = action === "verifyOtp";
      const response = await fetch(
        new URL(verify ? "verify" : "send", E.OTP_URL),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + E.OTP_TOKEN,
          },
          body: JSON.stringify({
            phone: "+91" + login,
            ...(verify
              ? {
                  code: z
                    .string()
                    .regex(/^\d{6}$/)
                    .parse(r.body.otp),
                }
              : {}),
          }),
          signal: AbortSignal.timeout(8000),
        },
      );
      fail(response.ok, "OTP service unavailable");
      if (!verify) return s.json({});
      fail((await response.json()).verified === true, "Invalid OTP");
    }
    if (action === "forgot") {
      fail(E.SMTP_URL, "Email recovery is not configured");
      if (u)
        await nodemailer.createTransport(E.SMTP_URL).sendMail({
          from: E.MAIL_FROM,
          to: u.email,
          subject: "Reset your Crescenzia password",
          text: origin + "/account#" + (await token(u.id, "reset", 900000)),
        });
      return s.json({});
    }
    if (action === "register") {
      if (phone)
        fail(
          !(await q("select id from users where phone=?", phone)).length,
          "Phone already registered",
        );
      fail(!u, "Use another email or sign in");
      u = { id: uuid() };
      await q(
        "insert into users values(?,?,?,?,?,?,?,?)",
        u.id,
        email.parse(login),
        z
          .string()
          .regex(/^\d{10}$/)
          .optional()
          .parse(phone || undefined) || null,
        str.max(120).parse(name),
        await hash(password),
        "customer",
        "[]",
        "[]",
      );
    } else if (action !== "verifyOtp")
      fail(
        u &&
          timingSafeEqual(
            Buffer.from(u.hash),
            Buffer.from(await hash(password, u.hash.split(":")[0])),
          ),
        "Invalid login",
      );
    const ttl = 604800000;
    s.cookie("sid", await token(u.id, "session", ttl), {
      httpOnly: true,
      secure: !demo,
      sameSite: "lax",
      maxAge: ttl,
    }).json({});
  },
);
app.get("/api/me", async (r, s) => {
  const u = r.user;
  if (!u) return s.json({});
  if (r.query.brief)
    return s.json({
      user: {
        ...u,
        addresses: JSON.parse(u.addresses),
        wishlist: JSON.parse(u.wishlist),
      },
    });
  const orders = await q(
    "select * from purchases " +
      (r.admin ? "" : "where uid=? ") +
      "order by created desc limit 500",
    ...(r.admin ? [] : [u.id]),
  );
  const lines = orders.length
    ? await q(
        "select * from items where purchase in (" +
          orders.map(() => "?").join(",") +
          ")",
        ...orders.map((o) => o.id),
      )
    : [];
  for (const o of orders) {
    o.address = JSON.parse(o.address);
    o.lines = lines.filter((l) => l.purchase === o.id);
  }
  s.json({
    user: {
      ...u,
      addresses: JSON.parse(u.addresses),
      wishlist: JSON.parse(u.wishlist),
    },
    orders,
    ...(r.admin
      ? {
          customers: await q("select id,name,email,role,phone from users"),
          reports: await q(
            "select uid,count(*) as orders,sum(case when status<>'Cancelled' and (payment='Paid' or status='Delivered') then total else 0 end) as revenue from purchases group by uid",
          ),
          leads: await q("select * from leads"),
          coupons: await content("coupon"),
        }
      : {}),
  });
});
app.post("/api/profile", async (r, s) => {
  fail(r.user);
  const b = z
    .object({
      name: str.max(120),
      addresses: z.array(str.max(400)).max(15),
      wishlist: z.array(str.max(10)).max(500),
    })
    .parse(r.body);
  await q(
    "update users set name=?,addresses=?,wishlist=? where id=?",
    b.name,
    JSON.stringify(b.addresses),
    JSON.stringify(b.wishlist),
    r.user.id,
  );
  s.json({});
});
app.post("/api/subscribe", async (r, s) => {
  const e = email.parse(r.body.email);
  if (!(await q("select email from leads where email=?", e)).length)
    await q("insert into leads values(?,?)", e, Date.now());
  s.json({});
});
app.post("/api/review", async (r, s) => {
  fail(
    r.user &&
      (
        await q(
          "select sku from items join purchases on purchases.id=items.purchase where uid=? and sku=? and status='Delivered'",
          r.user.id,
          r.body.sku,
        )
      ).length,
    "Only delivered purchases can be reviewed",
  );
  await q(
    "insert into reviews values(?,?,?,?,?)",
    uuid(),
    r.body.sku,
    r.user.id,
    z.int().min(1).max(5).parse(r.body.stars),
    str.max(600).parse(r.body.body),
  );
  s.json({});
});
app.use("/api/manage", (r, s, n) => (r.staff ? n() : s.sendStatus(403)));
app.post(
  "/api/manage/upload",
  multer({ limits: { fileSize: 8000000 } }).single("file"),
  async (r, s) => {
    const file = uuid() + ".webp";
    await sharp(r.file.buffer, { limitInputPixels: 40000000 })
      .rotate()
      .resize({ width: 1600, withoutEnlargement: true })
      .webp()
      .toFile("uploads/" + file);
    s.json({ url: "/uploads/" + file });
  },
);
const url = str
  .max(500)
  .refine((x) => /^\/[^/\\]|^https:\/\//.test(x) && !x.includes("\\"));
const product = z.object({
  name: str.max(160),
  category: str.max(90),
  brand: str.max(90),
  price: z.coerce.number().int().min(0).max(1000000),
  mrp: z.coerce.number().int().min(0).max(1000000),
  stock: z.coerce.number().int().min(0).max(999999),
  images: z.array(url).min(1),
  variants: z.array(str.max(120)).default([]),
  summary: z.string().default(""),
  description: z.string().default(""),
  specs: z.string().default(""),
  video: url.or(z.literal("")).optional(),
  pdf: url.or(z.literal("")).optional(),
  until: z.string().optional(),
});
app.post("/api/manage/products", async (r, s) => {
  let ids = await transaction(async (run) => {
    let ids = [];
    for (const row of z.array(z.any()).min(1).max(500).parse(r.body)) {
      const old = row.sku
        ? (
            await run(
              "select * from products where sku=?" +
                (demo ? "" : " FOR UPDATE"),
              row.sku,
            )
          )[0]
        : null;
      fail(
        !row.sku || (old && (r.admin || old.owner === r.user.id)),
        "Unknown or restricted SKU",
      );
      if (row.remove === true) {
        fail(old);
        await run("delete from products where sku=?", old.sku);
        continue;
      }
      const data = { ...(old ? unpack(old) : {}), ...row };
      const { name, category, brand, price, mrp, stock, ...details } =
        product.parse(data);
      fail(
        mrp >= price &&
          (!stock || price > 0) &&
          (!details.until || Date.parse(details.until) > 0),
        "Check price, MRP and end date",
      );
      const id = old?.sku || sku(),
        values = [
          name,
          category,
          brand,
          price,
          mrp,
          stock,
          r.admin ? (Number(data.featured) ? 1 : 0) : old?.featured || 0,
          JSON.stringify(details),
          id,
        ];
      if (old)
        await run(
          "update products set name=?,category=?,brand=?,price=?,mrp=?,stock=?,featured=?,details=? where sku=?",
          ...values,
        );
      else
        await run(
          "insert into products(name,category,brand,price,mrp,stock,featured,details,sku,created,owner) values(?,?,?,?,?,?,?,?,?,?,?)",
          ...values,
          Date.now(),
          r.user.id,
        );
      await run(
        "update products set expiresAt=? where sku=?",
        details.until ? Date.parse(details.until) : 0,
        id,
      );
      ids.push(id);
    }
    return ids;
  });
  s.json({ ids });
});
app.post("/api/manage/categories", async (r, s) => {
  const rows = z
    .array(z.object({ name: str.max(90), image: url }))
    .min(1)
    .max(500)
    .parse(r.body);
  await transaction(async (run) => {
    for (const row of rows)
      await run("insert into categories values(?,?)", row.name, row.image);
  });
  s.json({});
});
app.post("/api/manage/category", async (r, s) => {
  const { old, name, image, remove } = r.body;
  fail(r.admin || (!old && !remove));
  if (remove) await q("delete from categories where name=?", old);
  else
    await q(
      old
        ? "update categories set name=?,image=? where name=?"
        : "insert into categories values(?,?)",
      str.max(90).parse(name),
      url.parse(image),
      ...(old ? [old] : []),
    );
  s.json({});
});
app.post("/api/manage/settings", async (r, s) => {
  fail(r.admin);
  const { kind, id, value } = r.body;
  if (kind === "role") {
    await q(
      "update users set role=? where id=? and role<>'admin'",
      z.enum(["customer", "vendor"]).parse(value),
      id,
    );
  } else if (kind === "order") {
    const status = z
      .enum(["Confirmed", "Packed", "Shipped", "Delivered", "Cancelled"])
      .parse(value.status);
    await transaction(async (run) => {
      const o = (
        await run(
          "select * from purchases where id=?" + (demo ? "" : " FOR UPDATE"),
          id,
        )
      )[0];
      fail(
        o &&
          ![
            "Cancelled",
            "Delivered",
            "Pending payment",
            "Expired",
            "Payment review",
          ].includes(o.status),
        "Order cannot be changed",
      );
      if (status === "Cancelled")
        for (const l of await run("select * from items where purchase=?", id))
          await run(
            "update products set stock=stock+?,sold=sold-? where sku=?",
            l.qty,
            l.qty,
            l.sku,
          );
      await run(
        "update purchases set status=?,tracking=? where id=?",
        status,
        z
          .string()
          .max(240)
          .parse(value.tracking || ""),
        id,
      );
    });
  } else {
    const schemas = {
      coupon: z.object({
        percent: z.coerce.number().int().min(1).max(95),
        until: z.string().optional(),
      }),
      post: z.object({
        title: str,
        body: str,
        category: str,
        author: str,
        tags: z.string(),
        seo: z.string().optional(),
        related: z.string().optional(),
      }),
      config: z.object({
        banner: z.string(),
        cod: z.boolean(),
        online: z.boolean(),
        shipping: z.coerce.number().int().min(0).max(10000),
        whatsapp: z.string().regex(/^\d*$/),
      }),
    };
    fail(Object.hasOwn(schemas, kind) && /^[a-zA-Z0-9-]{1,100}$/.test(id));
    await transaction((run) =>
      put(run, kind, id, value ? schemas[kind].parse(value) : null),
    );
  }
  s.json({});
});
async function config() {
  const settings = (await content("config")).store || {
    cod: true,
    shipping: 0,
    banner: demo
      ? "Get 10% off your order with code HELLO10"
      : "Discover new arrivals at Crescenzia",
  };
  return {
    ...settings,
    online: !!(
      settings.online &&
      E.RZ_KEY &&
      E.RZ_SECRET &&
      E.RZ_WEBHOOK &&
      !demo
    ),
    otp: !!(E.OTP_URL && E.OTP_TOKEN),
    ga: E.GA_ID || "",
    gtm: E.GTM_ID || "",
    pixel: E.PIXEL_ID || "",
    captcha: E.CAPTCHA_SITE || "",
  };
}
const gateway = async (path, data) => {
  const response = await fetch("https://api.razorpay.com/v1/" + path, {
    method: data ? "POST" : "GET",
    headers: {
      Authorization:
        "Basic " + Buffer.from(E.RZ_KEY + ":" + E.RZ_SECRET).toString("base64"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(10000),
  });
  fail(response.ok, "Payment service unavailable");
  return response.json();
};
if (!demo && E.RZ_KEY && E.RZ_SECRET)
  setInterval(
    () =>
      reconcile(gateway).catch(() =>
        console.error("Payment reconciliation failed"),
      ),
    300000,
  ).unref();
const address = z.object({
  name: str.max(100),
  phone: str.regex(/^[6-9]\d{9}$/),
  email,
  address: str.max(400),
  city: str.max(90),
  state: str.max(90),
  pin: str.regex(/^[1-9]\d{5}$/),
});
app.post(
  ["/api/quote", "/api/order"],
  rateLimit({ windowMs: 60000, limit: 30 }),
  async (r, s) => {
    const b = r.body,
      order = r.path === "/api/order",
      settings = await config(),
      code = String(b.code || "")
        .trim()
        .toUpperCase(),
      coupon = (await content("coupon"))[code];
    if (code)
      fail(
        coupon?.percent &&
          (!coupon.until || Date.parse(coupon.until) > Date.now()),
        "Invalid or expired coupon",
      );
    const cart = z
      .array(
        z.object({
          sku: str.regex(/^G[A-Z0-9]{9}$/),
          variant: z.string().default(""),
          qty: z.int().min(1).max(50),
        }),
      )
      .min(1)
      .max(40)
      .parse(b.cart);
    const result = await transaction(async (run) => {
      if (order) {
        z.uuid().parse(b.requestId);
        fail(
          !(
            await run("select id from purchases where requestId=?", b.requestId)
          ).length,
          "This checkout has already been submitted.",
        );
      }
      let subtotal = 0,
        lines = [];
      for (const l of cart.sort((a, b) => a.sku.localeCompare(b.sku))) {
        const row = (
          await run(
            "select * from products where sku=?" + (demo ? "" : " FOR UPDATE"),
            l.sku,
          )
        )[0];
        fail(row && row.stock >= l.qty, "Insufficient stock");
        const p = unpack(row),
          price = effective(p);
        fail(
          price > 0 &&
            (p.variants.length ? p.variants.includes(l.variant) : !l.variant),
          "Choose an available option",
        );
        subtotal += price * l.qty;
        lines.push({ ...l, price, name: p.name });
        if (order)
          await run(
            "update products set stock=stock-?,sold=sold+? where sku=?",
            l.qty,
            l.qty,
            l.sku,
          );
      }
      const discount = Math.floor((subtotal * (coupon?.percent || 0)) / 100),
        total = subtotal - discount + settings.shipping;
      fail(total <= 10000000);
      const summary = {
        total,
        discount,
        shipping: settings.shipping,
        subtotal,
      };
      if (!order) return summary;
      fail(total === b.total, "Price changed. Refresh your cart.");
      const id = uuid(),
        online = b.method === "online";
      fail(
        online ? settings.online : b.method === "cod" && settings.cod,
        "Payment method unavailable",
      );
      const contact = address.parse(b.address);
      const remote = online
        ? await gateway("orders", {
            amount: total * 100,
            currency: "INR",
            receipt: id,
          })
        : null;
      await run(
        "insert into purchases values(?,?,?,?,?,?,?,?,?,?)",
        id,
        r.user?.id || null,
        Date.now(),
        JSON.stringify(contact),
        total,
        online ? "Pending payment" : "Confirmed",
        "",
        online ? "Unpaid" : "COD",
        remote?.id || "",
        z.uuid().parse(b.requestId),
      );
      for (const l of lines)
        await run(
          "insert into items values(?,?,?,?,?,?)",
          id,
          l.sku,
          l.variant,
          l.name,
          l.qty,
          l.price,
        );
      return {
        ...summary,
        id,
        remote: remote?.id,
        key: online ? E.RZ_KEY : null,
      };
    });
    s.json(result);
  },
);
app.post("/api/verify", async (r, s) => {
  const { razorpay_payment_id: pid, razorpay_signature: sig, id } = r.body;
  const o = (await q("select * from purchases where id=?", id))[0];
  fail(
    o?.gateway &&
      /^pay_\w+$/.test(pid) &&
      createHmac("sha256", E.RZ_SECRET)
        .update(o.gateway + "|" + pid)
        .digest("hex") === sig,
  );
  const p = await gateway("payments/" + pid);
  fail(
    p.status === "captured" &&
      p.currency === "INR" &&
      p.amount === o.total * 100 &&
      p.order_id === o.gateway,
    "Capture pending. Contact support with your order number.",
  );
  fail(
    await capture(id),
    "Payment requires review. Contact support with your reference.",
  );
  s.json({ id });
});
const hydrate = (row) => {
  const p = unpack(row);
  return { ...p, price: effective(p) };
};
app.get("/api/products", async (r, s) => {
  const {
    search = "",
    category = "",
    sort = "",
    page = 1,
    min = 0,
    max = 1000000,
    sale = "",
    ids = "",
  } = r.query;
  const where = ["(name like ? or sku like ?)"],
    args = ["%" + search + "%", "%" + search + "%"];
  if (category) {
    where.push("category=?");
    args.push(category);
  }
  if (ids) {
    const keys = z
      .array(str.regex(/^G[A-Z0-9]{9}$/))
      .max(500)
      .parse(ids.split(","));
    where.push("sku in (" + keys.map(() => "?").join(",") + ")");
    args.push(...keys);
  }
  const price =
    "CASE WHEN expiresAt>0 AND expiresAt<" +
    Date.now() +
    " THEN mrp ELSE price END";
  where.push("(" + price + ") between ? and ?");
  args.push(z.coerce.number().parse(min), z.coerce.number().parse(max));
  if (sale) where.push("mrp>(" + price + ")");
  const sql = " from products where " + where.join(" and ");
  const ordering =
    sort === "low"
      ? price + " asc"
      : sort === "high"
        ? price + " desc"
        : sort === "popular"
          ? "sold desc"
          : sort === "latest"
            ? "created desc"
            : "featured desc,created desc";
  const offset =
    (z.coerce.number().int().min(1).max(100000).parse(page) - 1) * 24;
  const products = await q(
    "select *" +
      sql +
      " order by " +
      ordering +
      ",sku limit " +
      (ids ? 500 : 24) +
      " offset " +
      offset,
    ...args,
  );
  s.json({
    count: (await q("select count(*) as n" + sql, ...args))[0].n,
    products: products.map(hydrate),
  });
});
app.get("/robots.txt", (r, s) =>
  s
    .type("text")
    .send(
      demo
        ? "User-agent: *\nDisallow: /"
        : "User-agent: *\nDisallow: /account\nDisallow: /admin\nSitemap: " +
            origin +
            "/sitemap.xml",
    ),
);
app.get("/sitemap.xml", async (r, s) =>
  s
    .type("xml")
    .send(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        [
          "/",
          "/shop",
          ...(await q("select sku from products")).map(
            (x) => "/product/" + x.sku,
          ),
          ...Object.keys(await content("post")).map((x) => "/blog/" + x),
        ]
          .map((x) => "<url><loc>" + origin + x + "</loc></url>")
          .join("") +
        "</urlset>",
    ),
);
app.use("/api", (r, s) => s.sendStatus(404));
app.use(async (r, s) => {
  r.store = async (key, page) => {
    const rows = await q(
      "select * from products order by featured desc,created desc,sku " +
        (page === "admin" ? "" : "limit 24"),
    );
    if (!page)
      rows.push(
        ...(await q("select * from products order by sold desc limit 4")),
        ...(await q("select * from products order by created desc limit 4")),
      );
    if (page === "product")
      rows.push(...(await q("select * from products where sku=?", key || "")));
    const products = [
      ...new Map(rows.map((row) => [row.sku, hydrate(row)])).values(),
    ];
    const reviews = await q(
      "select sku,stars,body from reviews order by id desc limit 200",
    );
    const pairs = key
      ? (
          await q(
            "select b.sku,count(*) as hits from items a join items b on a.purchase=b.purchase join purchases c on c.id=a.purchase where a.sku=? and b.sku<>? and c.status=? group by b.sku order by hits desc limit 4",
            key,
            key,
            "Delivered",
          )
        ).map((x) => x.sku)
      : [];
    for (const sku of pairs)
      if (!products.some((p) => p.sku === sku)) {
        const row = (await q("select * from products where sku=?", sku))[0];
        if (row) products.push(hydrate(row));
      }
    return {
      pairs,
      products,
      categories: await q("select * from categories order by case name when 'Menstrual Cups' then 1 when 'Cloth Pads' then 2 when 'Medical Devices' then 3 else 4 end,name"),
      posts: await content("post"),
      settings: await config(),
      reviews,
      demo,
      origin,
    };
  };
  return site.getRequestHandler()(r, s);
});
app.use((e, r, s, n) => {
  if (!e.public && !e.issues) console.error(e.code || e.name);
  s.status(400).json({
    error: e.public
      ? e.message
      : e.issues
        ? e.issues[0].path.join(".") + " is invalid"
        : "Unable to save. Check for duplicates or linked records.",
  });
});
export const server = app.listen(
  port,
  demo ? "127.0.0.1" : E.BIND || "127.0.0.1",
  () => console.log(origin),
);
