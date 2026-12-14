import { useState as state, useEffect as effect, useRef } from "react";
import { parse } from "csv-parse/browser/esm/sync";
import Script from "next/script";
const fields = (keys, values = {}, required = false) =>
  keys.split(" ").map((k) => (
    <label key={k}>
      {k}
      <input
        required={required}
        name={k}
        type={k === "password" ? "password" : "text"}
        defaultValue={values[k]}
        minLength={k === "password" ? 10 : undefined}
      />
    </label>
  ));
export default function Panel({
  page,
  cart,
  save,
  wish,
  wishlist,
  me,
  products,
  categories,
  settings,
  posts,
  notify,
  error,
  demo,
  api,
  money,
  find,
}) {
  const { user: u, orders = [], customers = [], coupons = {}, leads = [] } = me,
    admin = u?.role === "admin";
  const [quote, Q] = state(null),
    [step, S] = state(0),
    [code, C] = state(""),
    [done, D] = state(""),
    [busy, B] = state(false),
    [mode, M] = state("login"),
    [tab, T] = state("Overview"),
    [edit, E] = state({}),
    [customer, U] = state(""),
    request = useRef("");
  const submit = (fn) => async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      B(true);
      await fn(Object.fromEntries(new FormData(form)), form);
    } catch (e) {
      error(e);
    } finally {
      B(false);
    }
  };
  const update = async (url, b) => {
      await api("manage/" + url, b);
      location.reload();
    },
    setting = (kind, id, value) => update("settings", { kind, id, value });
  effect(() => {
    if (location.hash && page === "account") M("reset");
    C(sessionStorage.code || "");
    request.current = crypto.randomUUID();
  }, []);
  effect(() => {
    if (!["cart", "checkout"].includes(page) || !cart.length) return;
    let active = true;
    Q(null);
    api("quote", { cart, code })
      .then((v) => active && Q(v))
      .catch((e) => {
        if (active) {
          error(e);
          sessionStorage.removeItem("code");
          C("");
        }
      });
    return () => {
      active = false;
    };
  }, [cart, code]);
  function finish(id) {
    D(id);
    save([]);
    sessionStorage.removeItem("code");
  }
  if (done)
    return (
      <section>
        <h2>{demo ? "Demo Order Confirmed" : "Order Confirmed"}</h2>
        <p>Order reference {done}</p>
        <a href="/shop">Continue Shopping →</a>
      </section>
    );
  if (["cart", "checkout"].includes(page)) {
    if (!cart.length)
      return (
        <section>
          <h2>Your Cart Is Empty</h2>
          <a href="/shop">Start Shopping →</a>
        </section>
      );
    const checkout = page === "checkout";
    return (
      <section className="split">
        <div>
          <h2>
            {checkout
              ? ["Delivery Address", "Shipping", "Payment"][step]
              : "Your Cart"}
          </h2>
          {checkout ? (
            <>
              {settings.online && (
                <Script src="https://checkout.razorpay.com/v1/checkout.js" />
              )}
              {!u && (
                <p>
                  Guest checkout · <a href="/account">Sign In</a>
                </p>
              )}
              <form
                className="stack"
                key={u?.id}
                onSubmit={submit(async (b) => {
                  if (step < 2) return S(step + 1);
                  if (b.method === "online" && !window.Razorpay)
                    throw Error("Payment service loading");
                  const result = await api("order", {
                    address: b,
                    cart,
                    code,
                    total: quote.total,
                    method: b.method,
                    requestId: request.current,
                  });
                  if (!result.remote) return finish(result.id);
                  new window.Razorpay({
                    key: result.key,
                    order_id: result.remote,
                    name: "Crescenzia",
                    handler: async (response) => {
                      try {
                        await api("verify", { ...response, id: result.id });
                        finish(result.id);
                      } catch (e) {
                        error(e);
                      }
                    },
                    modal: {
                      ondismiss: () => notify("Payment pending · " + result.id),
                    },
                  }).open();
                })}
              >
                <div hidden={step !== 0}>
                  {fields("name email phone", u, true)}
                  <label>
                    Street address
                    <input
                      name="address"
                      required
                      list="addresses"
                      defaultValue={u?.addresses[0]}
                    />
                  </label>
                  <datalist id="addresses">
                    {u?.addresses.map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </datalist>
                  {fields("city state pin", {}, true)}
                </div>
                {step === 1 && (
                  <p>
                    Standard delivery within India ·{" "}
                    {money(quote?.shipping || 0)}
                  </p>
                )}
                {step === 2 && (
                  <select required name="method">
                    {settings.cod && (
                      <option value="cod">Cash on delivery</option>
                    )}
                    {settings.online && (
                      <option value="online">
                        Razorpay · UPI, cards or net banking
                      </option>
                    )}
                  </select>
                )}
                <button className="btn" disabled={busy || !quote}>
                  {step === 2
                    ? demo
                      ? "Place Demo Order"
                      : "Place Order"
                    : "Continue"}
                </button>
                {step > 0 && (
                  <button type="button" onClick={() => S(step - 1)}>
                    Back
                  </button>
                )}
              </form>
            </>
          ) : (
            cart.map((l, i) => {
              const p = find(l.sku),
                remove = () => save(cart.filter((x) => x !== l));
              return (
                <div className="row" key={i}>
                  <img width="80" src={p.images[0]} />
                  <div>
                    <h3>
                      {p.name} {l.variant}
                    </h3>
                    {money(p.price)}
                    <div className="flex gap-3">
                      <button
                        onClick={() => {
                          wishlist([...new Set([...wish, p.sku])]);
                          remove();
                        }}
                      >
                        Save for Later
                      </button>
                      <button onClick={remove}>Remove</button>
                    </div>
                  </div>
                  <select
                    aria-label="Quantity"
                    value={l.qty}
                    onChange={(e) =>
                      save(
                        cart.map((x) =>
                          x === l ? { ...x, qty: +e.target.value } : x,
                        ),
                      )
                    }
                  >
                    {Array.from({ length: Math.min(50, p.stock) }, (_, i) => (
                      <option key={i}>{i + 1}</option>
                    ))}
                  </select>
                </div>
              );
            })
          )}
        </div>
        <aside>
          <h2>Order Summary</h2>
          {cart.map((l, i) => (
            <div key={i}>
              {find(l.sku).name} × {l.qty}
            </div>
          ))}
          <form
            className="filters"
            onSubmit={submit(({ coupon }) => {
              sessionStorage.code = coupon;
              C(coupon);
            })}
          >
            <input name="coupon" placeholder="Coupon code" />
            <button>Apply</button>
          </form>
          {code && (
            <button
              onClick={() => {
                sessionStorage.removeItem("code");
                C("");
              }}
            >
              {code} ×
            </button>
          )}
          {quote &&
            Object.entries(quote)
              .reverse()
              .map(([k, v]) => (
                <div key={k} className="row capitalize">
                  {k}
                  <b>
                    {k === "discount" ? "−" : ""}
                    {money(v)}
                  </b>
                </div>
              ))}
          {!checkout && quote && (
            <a className="btn" href="/checkout">
              Checkout →
            </a>
          )}
        </aside>
      </section>
    );
  }
  if (!u)
    return (
      <section className="narrow">
        <h2>
          {
            {
              sendOtp: "Get a Login Code",
              verifyOtp: "Enter Your Code",
              login: "Sign In",
              register: "Create Account",
              forgot: "Recover Password",
              reset: "New Password",
            }[mode]
          }
        </h2>
        <form
          className="stack"
          onSubmit={submit(async (b) => {
            await api("auth", {
              ...b,
              captcha: b["g-recaptcha-response"],
              action: mode,
              code: location.hash.slice(1),
            });
            if (mode === "sendOtp") {
              window.grecaptcha?.reset();
              return M("verifyOtp");
            }
            if (mode === "forgot")
              return notify("Check your inbox if registered");
            location.href = "/" + page;
          })}
        >
          {mode === "register" && fields("name phone")}
          {mode !== "reset" && (
            <label>
              {mode === "login"
                ? "Email or phone"
                : mode.endsWith("Otp")
                  ? "Phone"
                  : "Email"}
              <input required name="email" />
            </label>
          )}
          {mode === "verifyOtp" && fields("otp", {}, true)}
          {!["forgot", "sendOtp", "verifyOtp"].includes(mode) &&
            fields("password", {}, true)}
          {settings.captcha && (
            <>
              <Script src="https://www.google.com/recaptcha/api.js" />
              <div className="g-recaptcha" data-sitekey={settings.captcha} />
            </>
          )}
          <button className="btn" disabled={busy}>
            Continue
          </button>
        </form>
        <div className="row">
          <button onClick={() => M(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "Create Account" : "Sign In"}
          </button>
          {settings.otp && (
            <button onClick={() => M("sendOtp")}>Phone OTP</button>
          )}
          <button onClick={() => M("forgot")}>Forgot Password?</button>
        </div>
      </section>
    );
  const history = orders
    .filter((o) =>
      customer ? o.uid === customer : page === "admin" || o.uid === u.id,
    )
    .map((o) => (
      <details key={o.id}>
        <summary>
          {new Date(o.created).toLocaleDateString("en-IN")} · {o.address.name} ·{" "}
          {money(o.total)} · {o.status}
        </summary>
        <div className="invoice">
          <h3>Crescenzia · Invoice {o.id}</h3>
          {Object.values(o.address).join(", ")}
          {o.lines.map((l, i) => (
            <div key={i}>
              {l.sku} · {l.name} {l.variant} × {l.qty} ·{" "}
              {money(l.qty * l.price)}
            </div>
          ))}
          <strong>
            Total {money(o.total)} · {o.payment}
          </strong>
          <p>Tracking {o.tracking || "—"}</p>
        </div>
        <button
          onClick={(e) => {
            const el = e.currentTarget.previousElementSibling;
            el.classList.add("print");
            window.print();
            el.classList.remove("print");
          }}
        >
          Print Invoice
        </button>
        {admin && (
          <form
            className="filters"
            onSubmit={submit((b) => setting("order", o.id, b))}
          >
            <select name="status" defaultValue={o.status}>
              {["Confirmed", "Packed", "Shipped", "Delivered", "Cancelled"].map(
                (x) => (
                  <option key={x}>{x}</option>
                ),
              )}
            </select>
            {fields("tracking", o)}
            <button>Update</button>
          </form>
        )}
      </details>
    ));
  if (page === "account")
    return (
      <section className="narrow">
        <h2>
          {u.email}
          <button
            onClick={async () => {
              await api("auth", { action: "logout" });
              localStorage.removeItem("wish");
              location.reload();
            }}
          >
            Sign Out
          </button>
        </h2>
        {u.role !== "customer" && <a href="/admin">Open Dashboard →</a>}
        <form
          onSubmit={submit(async (b) => {
            await api("profile", {
              ...u,
              ...b,
              addresses: b.addresses.split("\n").filter(Boolean),
              wishlist: wish,
            });
            location.reload();
          })}
        >
          {fields("name", u, true)}
          <label>
            Saved addresses, one per line
            <textarea name="addresses" defaultValue={u.addresses.join("\n")} />
          </label>
          <button className="btn">Save Profile</button>
        </form>
        <h2>Order History</h2>
        {history}
      </section>
    );
  if (!admin && u.role !== "vendor") return <p>Seller access required.</p>;
  const list = admin ? products : products.filter((p) => p.owner === u.id);
  const transform = (b) => {
    for (const k of ["images", "variants"])
      if (k in b)
        b[k] = b[k]
          .split("|")
          .map((x) => x.trim())
          .filter(Boolean);
    return b;
  };
  const revenue = orders
    .filter((o) => o.payment === "Paid" || o.status === "Delivered")
    .filter((o) => o.status !== "Cancelled");
  return (
    <section>
      <h2>
        {admin ? "Store Dashboard" : "Vendor Dashboard"}
        <a href="/account">{u.name}</a>
      </h2>
      <div className="filters">
        {(admin
          ? [
              "Overview",
              "Products",
              "Categories",
              "Orders",
              "Customers",
              "Promotions",
              "Blog",
              "Settings",
            ]
          : ["Overview", "Products", "Categories"]
        ).map((t) => (
          <button
            key={t}
            className={t === tab ? "btn" : ""}
            onClick={() => {
              T(t);
              E({});
              U("");
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Overview" && (
        <>
          {admin && (
            <div className="promo">
              {money(me.reports.reduce((n, o) => n + Number(o.revenue), 0))}{" "}
              revenue · {me.reports.reduce((n, o) => n + Number(o.orders), 0)}{" "}
              orders · {customers.length} accounts
            </div>
          )}
          {admin && (
            <>
              <h2>Monthly Sales</h2>
              <small>
                Paid and delivered sales among the latest 500 orders
              </small>
              {Object.entries(
                revenue.reduce((acc, o) => {
                  const k = new Date(o.created).toLocaleDateString("en-IN", {
                    month: "long",
                    year: "numeric",
                    timeZone: "Asia/Kolkata",
                  });
                  acc[k] = (acc[k] || 0) + o.total;
                  return acc;
                }, {}),
              ).map(([month, total]) => (
                <div className="row" key={month}>
                  {month}
                  <meter
                    max={revenue.reduce((n, o) => n + o.total, 0)}
                    value={total}
                  />
                  {money(total)}
                </div>
              ))}
            </>
          )}
          <h2>Product Performance</h2>
          {list.map((p) => (
            <div className="row" key={p.sku}>
              {p.name}
              <b>
                {p.sold} ordered · {p.stock} left
              </b>
            </div>
          ))}
        </>
      )}
      {["Products", "Categories"].includes(tab) && (
        <form
          className="filters"
          onSubmit={submit(async (b, f) => {
            const { url } = await api("manage/upload", new FormData(f));
            E({ ...edit, uploaded: url });
            notify("Copy the image path below");
          })}
        >
          <input name="file" type="file" accept="image/*" required />
          <button>Upload Image</button>
          <code>{edit.uploaded}</code>
        </form>
      )}
      {tab === "Categories" && (
        <label>
          Import categories CSV
          <input
            type="file"
            accept=".csv"
            onChange={async (e) => {
              try {
                const rows = parse(await e.target.files[0].text(), {
                  columns: true,
                  skip_empty_lines: true,
                  bom: true,
                });
                if (confirm("Add " + rows.length + " categories?"))
                  await update("categories", rows);
              } catch (e) {
                error(e);
              }
            }}
          />
        </label>
      )}
      {tab === "Products" && (
        <>
          <form
            className="stack"
            key={edit.sku || "new"}
            onSubmit={submit((b) =>
              update("products", [transform({ ...b, sku: edit.sku })]),
            )}
          >
            <h3>{edit.sku || "Add Product"}</h3>
            <div className="formgrid">
              {fields(
                "name category brand price mrp stock images variants summary description specs video pdf until" +
                  (admin ? " featured" : ""),
                {
                  ...edit,
                  images: edit.images?.join("|"),
                  variants: edit.variants?.join("|"),
                },
              )}
            </div>
            <small>
              Separate images and variants with |. Set featured to 1 for
              homepage placement. Use an ISO date for sale end.
            </small>
            <button className="btn">Save Product</button>
          </form>
          <label>
            Import or update CSV
            <input
              type="file"
              accept=".csv"
              onChange={async (e) => {
                try {
                  const rows = parse(await e.target.files[0].text(), {
                    columns: true,
                    skip_empty_lines: true,
                    bom: true,
                  });
                  if (confirm("Save " + rows.length + " rows?"))
                    await update("products", rows.map(transform));
                } catch (e) {
                  error(e);
                }
              }}
            />
          </label>
          {[{}, ...list].map((p) => (
            <div className="row" key={p.sku || "new"}>
              {p.sku} {p.name}
              <button
                onClick={() => {
                  E(p);
                  window.scrollTo(0, 0);
                }}
              >
                {p.sku ? "Edit" : "New Product"}
              </button>
              {p.sku && (
                <button
                  onClick={() =>
                    confirm("Delete product?") &&
                    update("products", [{ sku: p.sku, remove: true }]).catch(
                      error,
                    )
                  }
                >
                  Delete
                </button>
              )}
            </div>
          ))}
        </>
      )}
      {tab === "Categories" &&
        [{}, ...(admin ? categories : [])].map((c) => (
          <form
            key={c.name || "new"}
            className="filters"
            onSubmit={submit((b) => update("category", { ...b, old: c.name }))}
          >
            {fields("name image", c, true)}
            <button>{c.name ? "Save" : "Add Category"}</button>
            {c.name && (
              <button
                type="button"
                onClick={() =>
                  confirm("Delete category?") &&
                  update("category", { old: c.name, remove: true }).catch(error)
                }
              >
                Delete
              </button>
            )}
          </form>
        ))}
      {tab === "Orders" && history}
      {tab === "Customers" && (
        <>
          {customers.map((c) => (
            <div className="row" key={c.id}>
              <button
                onClick={() => {
                  U(c.id);
                  T("Orders");
                }}
              >
                {c.name} · {c.email} ·{" "}
                {money(
                  revenue
                    .filter((o) => o.uid === c.id)
                    .reduce((n, o) => n + o.total, 0),
                )}
              </button>
              {c.role !== "admin" && (
                <button
                  onClick={() =>
                    confirm("Change seller access?") &&
                    setting(
                      "role",
                      c.id,
                      c.role === "vendor" ? "customer" : "vendor",
                    ).catch(error)
                  }
                >
                  {c.role} · Change Role
                </button>
              )}
            </div>
          ))}
          <h2>Newsletter</h2>
          {leads.map((x) => (
            <p key={x.email}>{x.email}</p>
          ))}
        </>
      )}
      {["Promotions", "Blog"].includes(tab) &&
        (() => {
          const blog = tab === "Blog",
            kind = blog ? "post" : "coupon";
          return Object.entries({ "": {}, ...(blog ? posts : coupons) }).map(
            ([id, v]) => (
              <form
                key={id}
                className="stack"
                onSubmit={submit(({ key, ...b }) =>
                  setting(kind, id || (blog ? key : key.toUpperCase()), b),
                )}
              >
                <h3>{id || "Create " + kind}</h3>
                {!id && fields("key", {}, true)}
                {fields(
                  blog
                    ? "title category author tags seo related"
                    : "percent until",
                  v,
                )}
                {blog && <textarea name="body" defaultValue={v.body} />}
                <button className="btn">Save</button>
                {id && (
                  <button
                    type="button"
                    onClick={() =>
                      confirm("Delete?") && setting(kind, id, null).catch(error)
                    }
                  >
                    Delete
                  </button>
                )}
              </form>
            ),
          );
        })()}
      {tab === "Settings" && (
        <form
          className="stack"
          onSubmit={submit((b) =>
            setting("config", "store", {
              ...b,
              cod: !!b.cod,
              online: !!b.online,
            }),
          )}
        >
          {fields("banner whatsapp shipping", settings)}
          {["cod", "online"].map((k) => (
            <label key={k}>
              <input type="checkbox" name={k} defaultChecked={settings[k]} />
              {k === "cod"
                ? " Cash on delivery"
                : " Razorpay (requires server keys)"}
            </label>
          ))}
          <button className="btn">Save Settings</button>
        </form>
      )}
    </section>
  );
}
