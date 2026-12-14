import { titleCase } from "../title.mjs";
import Footer from "../Footer";
import Metrics from "../metrics";
import Head from "next/head";
import { useState as state, useEffect as effect } from "react";
import {
  ShoppingBag,
  UserRound,
  Heart,
  Search,
  ArrowRight,
  ChevronRight,
  ChevronLeft,
  LayoutGrid,
  Tag,
  Plus,
  MessageCircle,
} from "lucide-react";
import Panel from "../panel";
export async function getServerSideProps({ req, params }) {
  const path = params.path || [],
    data = await req.store(path[1], path[0]);
  if (
    path.length > 2 ||
    (path[0] === "product" && !data.products.some((p) => p.sku === path[1])) ||
    (path[0] === "blog" && path[1] && !data.posts[path[1]]) ||
    ![
      "",
      "product",
      "shop",
      "account",
      "cart",
      "wishlist",
      "admin",
      "blog",
      "checkout",
    ].includes(path[0] || "")
  )
    return { notFound: true };
  return { props: { ...data, path } };
}
const money = (n) => "₹" + Number(n).toLocaleString("en-IN");
async function api(url, data) {
  const file = data instanceof FormData;
  const r = await fetch(
    "/api/" + url,
    data
      ? {
          method: "POST",
          headers: {
            "x-store": "1",
            ...(file ? {} : { "Content-Type": "application/json" }),
          },
          body: file ? data : JSON.stringify(data),
        }
      : {},
  );
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(out.error || "Please sign in or try again later");
  return out;
}
const href = (p) => "/product/" + p.sku,
  cat = (c) => "/shop?category=" + encodeURIComponent(c);
function Logo() {
  return (
    <a href="/" className="logo">
      <img src="/logo.svg" alt="Crescenzia" width="214" height="43" />
    </a>
  );
}
export default function Store({
  products: initial,
  categories,
  settings,
  posts,
  reviews,
  path,
  demo,
  origin,
  pairs,
}) {
  const [products, setProducts] = state(initial),
    [matches, setMatches] = state([]),
    [count, setCount] = state(null),
    [remote, setRemote] = state(null);
  const [page = "", id] = path,
    product = products.find((p) => p.sku === id),
    post = posts[id],
    find = (k) => products.find((p) => p.sku === k);
  const [cart, C] = state([]),
    [wish, W] = state([]),
    [me, M] = state({}),
    [toast, T] = state(""),
    [search, S] = state(""),
    [show, H] = state(false),
    [filter, F] = state({}),
    [slide, L] = state(0),
    [photo, P] = state(0),
    [variant, V] = state(product?.variants[0] || ""),
    [zoom, Z] = state(false),
    [limit, N] = state(24);
  const user = me.user,
    notify = (msg) => {
      T(msg);
      setTimeout(() => T(""), 3500);
    },
    error = (e) => notify(e.message);
  function save(items) {
    C(items);
    localStorage.cart = JSON.stringify(items);
  }
  function wishlist(items) {
    W(items);
    localStorage.wish = JSON.stringify(items);
    if (user) api("profile", { ...user, wishlist: items }).catch(error);
  }
  function heart(p) {
    wishlist(
      wish.includes(p.sku) ? wish.filter((x) => x !== p.sku) : [...wish, p.sku],
    );
  }
  effect(() => {
    const f = Object.fromEntries(new URLSearchParams(location.search));
    F(f);
    S(f.search || "");
    C(JSON.parse(localStorage.cart || "[]"));
    W(JSON.parse(localStorage.wish || "[]"));
    api(["account", "admin"].includes(page) ? "me" : "me?brief=1")
      .then((m) => {
        M(m);
        if (m.user) W(m.user.wishlist);
      })
      .catch(error);
  }, []);
  effect(() => {
    const keys = [
      ...new Set([
        ...cart.map((x) => x.sku),
        ...wish,
        ...(post?.related || "").split(/[, ]+/),
      ]),
    ]
      .filter((k) => /^G[A-Z0-9]{9}$/.test(k) && !find(k))
      .slice(0, 500);
    if (keys.length)
      api("products?ids=" + keys.join(","))
        .then((m) =>
          setProducts((prev) => [
            ...prev,
            ...m.products.filter((p) => !prev.some((x) => x.sku === p.sku)),
          ]),
        )
        .catch(error);
  }, [cart, wish]);
  effect(() => {
    if (!search || !show) return;
    let active = true;
    const timer = setTimeout(
      () =>
        api("products?search=" + encodeURIComponent(search))
          .then((m) => active && setMatches(m.products))
          .catch(error),
      180,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, show]);
  effect(() => {
    if (page !== "shop") return;
    let active = true;
    const timer = setTimeout(
      () =>
        api(
          "products?" +
            new URLSearchParams({ ...filter, search, page: limit / 24 }),
        )
          .then((m) => {
            if (active) {
              setCount(m.count);
              setRemote((prev) =>
                limit === 24 ? m.products : [...(prev || []), ...m.products],
              );
            }
          })
          .catch(error),
      120,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filter, search, limit]);
  function add(p, v = "") {
    if (p.variants.length && !v) {
      location.href = href(p);
      return;
    }
    const l = cart.find((x) => x.sku === p.sku && x.variant === v);
    if (
      cart.filter((x) => x.sku === p.sku).reduce((n, x) => n + x.qty, 0) >=
      p.stock
    )
      return notify("No more stock available");
    save(
      l
        ? cart.map((x) => (x === l ? { ...x, qty: x.qty + 1 } : x))
        : [...cart, { sku: p.sku, qty: 1, variant: v }],
    );
    notify("Added to cart");
  }
  const match = (p) =>
    (p.name + " " + p.sku).toLowerCase().includes(search.trim().toLowerCase());
  const results = products
    .filter(
      (p) =>
        match(p) &&
        (!filter.category || p.category === filter.category) &&
        p.price >= Number(filter.min || 0) &&
        p.price <= Number(filter.max || 1000000) &&
        (!filter.sale || p.mrp > p.price),
    )
    .sort((a, b) =>
      filter.sort === "low"
        ? a.price - b.price
        : filter.sort === "high"
          ? b.price - a.price
          : filter.sort === "popular"
            ? b.sold - a.sold
            : filter.sort === "latest"
              ? b.created - a.created
              : 0,
    );
  const favorite = (p) => (
    <button
      aria-label="Toggle wishlist"
      className="heart"
      onClick={() => heart(p)}
    >
      <Heart fill={wish.includes(p.sku) ? "#7951cb" : "none"} size={20} />
    </button>
  );
  const grid = (items) =>
    items.length ? (
      <div className="products">
        {items.map((p) => (
          <article key={p.sku}>
            <div className="pic">
              <a href={href(p)}>
                <img loading="lazy" src={p.images[0]} alt={p.name} />
              </a>
              {favorite(p)}
              {p.mrp > p.price && (
                <small>{Math.round(100 - (100 * p.price) / p.mrp)}% off</small>
              )}
            </div>
            <small>{p.brand}</small>
            <h3>
              <a href={href(p)}>{titleCase(p.name)}</a>
            </h3>
            <div className="flex justify-between items-center">
              <strong>
                {p.price ? money(p.price) : "Coming Soon"}{" "}
                {p.mrp > p.price && <del>{money(p.mrp)}</del>}
              </strong>
              <button
                className="round"
                aria-label={"Add " + p.name}
                disabled={!p.stock}
                onClick={() => add(p)}
              >
                <Plus />
              </button>
            </div>
          </article>
        ))}
      </div>
    ) : (
      <p>
        No items here yet. <a href="/shop">Browse All Products →</a>
      </p>
    );
  const section = (title, items, link = "/shop") => (
    <section>
      <h2>
        {title}
        <a href={link}>
          View All <ArrowRight />
        </a>
      </h2>
      {grid(items.slice(0, 4))}
    </section>
  );
  const articles = (
    <section>
      <h2>Shopping Guides</h2>
      {Object.entries(posts).map(([k, v]) => (
        <a className="row" href={"/blog/" + k} key={k}>
          {titleCase(v.title)}
          <ArrowRight />
        </a>
      ))}
    </section>
  );
  const title =
      titleCase(
        product?.name ||
          post?.title ||
          page.charAt(0).toUpperCase() + page.slice(1) ||
          "Menstrual Care and Medical Devices",
      ) + " | Crescenzia",
    description =
      product?.summary ||
      post?.seo ||
      post?.body?.slice(0, 155) ||
      "Explore menstrual cups, cloth pads and medical devices from Crescenzia.",
    canonical = origin + "/" + path.join("/");
  const slides = [
      [
        "Period Care,",
        "Your Way",
        "Explore reusable menstrual cups and soft cloth pads for your everyday routine.",
        "Shop Now",
        "/shop",
        "/care-hero.webp",
      ],
      [
        "Menstrual",
        "Cups",
        "Explore reusable cups and compare options.",
        "Shop Menstrual Cups",
        cat("Menstrual Cups"),
        "/cups.webp",
      ],
      [
        "Reusable",
        "Cloth Pads",
        "Explore washable pads for your routine.",
        "Shop Cloth Pads",
        cat("Cloth Pads"),
        "/pads.webp",
      ],
    ],
    a = slides[slide];
  return (
    <>
      <Head>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={canonical} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={canonical} />
        <meta
          property="og:image"
          content={
            new URL(product?.images[0] || "/care-hero.webp", origin).href
          }
        />
        {(demo ||
          ["admin", "account", "wishlist", "checkout", "cart"].includes(
            page,
          )) && <meta name="robots" content="noindex" />}
        {product && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "Product",
                name: product.name,
                sku: id,
                image: product.images.map((x) => new URL(x, origin).href),
                description,
                brand: { "@type": "Brand", name: product.brand },
                offers: product.price
                  ? {
                      "@type": "Offer",
                      price: product.price,
                      priceCurrency: "INR",
                      url: canonical,
                      availability:
                        "https://schema.org/" +
                        (product.stock ? "InStock" : "OutOfStock"),
                    }
                  : undefined,
              }).replaceAll("<", "\\u003c"),
            }}
          />
        )}
      </Head>
      <div className="strip">
        <Tag size={16} />
        {settings.banner}
      </div>
      <header>
        <div className="wrap top">
          <Logo />
          <form
            action="/shop"
            className="search"
            onBlur={() => setTimeout(() => H(false), 200)}
          >
            <Search size={21} />
            <input
              name="search"
              placeholder="Search for products or SKU"
              value={search}
              onFocus={() => H(true)}
              onChange={(e) => (N(24), S(e.target.value))}
            />
            {show && search && (
              <div className="suggest">
                {matches
                  .filter(match)
                  .slice(0, 6)
                  .map((p) => (
                    <a key={p.sku} href={href(p)}>
                      {titleCase(p.name)}
                    </a>
                  ))}
              </div>
            )}
          </form>
          <div className="tools">
            <a href="/account">
              <UserRound />
              {user ? "Account" : "Sign In"}
            </a>
            <a href="/wishlist">
              <Heart />
              Wishlist
            </a>
            <a href="/cart">
              <ShoppingBag />
              Cart <b>{cart.reduce((n, l) => n + l.qty, 0)}</b>
            </a>
          </div>
        </div>
        <nav className="wrap">
          <a href="/shop">
            <LayoutGrid size={18} />
            All Categories
          </a>
          {categories.slice(0, 6).map((c) => (
            <a key={c.name} href={cat(c.name)}>
              {titleCase(c.name)}
            </a>
          ))}
          <a href="/shop?sale=1">
            <Tag size={17} />
            Offers
          </a>
        </nav>
      </header>
      <main className="wrap">
        {!page && (
          <>
            <div className={"hero slide" + slide}>
              <img src={a[5]} alt="" fetchPriority="high" />
              <div className="copy">
                <h1>
                  {a[0]}
                  <br />
                  <em>{a[1]}</em>
                </h1>
                <p>{a[2]}</p>
                <a className="btn" href={a[4]}>
                  {a[3]} <ArrowRight size={20} />
                </a>
              </div>
              <div className="dots">
                {slides.map((_, i) => (
                  <button
                    key={i}
                    aria-label={"Slide " + (i + 1)}
                    className={slide === i ? "active" : ""}
                    onClick={() => L(i)}
                  />
                ))}
              </div>
              <div className="controls">
                <button
                  aria-label="Previous slide"
                  onClick={() => L((slide + 2) % 3)}
                >
                  <ChevronLeft />
                </button>
                <button
                  aria-label="Next slide"
                  onClick={() => L((slide + 1) % 3)}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
            <section>
              <h2>
                Shop by Category
                <a href="/shop">
                  View All <ArrowRight />
                </a>
              </h2>
              <div className="cats">
                {categories.slice(0, 6).map((c) => (
                  <a href={cat(c.name)} key={c.name}>
                    <img alt="" src={c.image} />
                    {titleCase(c.name)}
                  </a>
                ))}
              </div>
            </section>
            {section(
              "Featured Products",
              products.filter((p) => p.featured),
            )}
            <a className="promo" href="/shop?sale=1">
              {settings.banner}
              <ArrowRight />
            </a>
            {products.some((p) => p.sold) &&
              section(
                "Best Sellers",
                products.filter((p) => p.sold).sort((a, b) => b.sold - a.sold),
                "/shop?sort=popular",
              )}
            {section(
              "New Arrivals",
              [...products].sort((a, b) => b.created - a.created),
              "/shop?sort=latest",
            )}
            {!!reviews.length && (
              <section>
                <h2>From Our Customers</h2>
                {reviews.slice(0, 3).map((v, i) => (
                  <blockquote key={i}>
                    {"★".repeat(v.stars)} “{v.body}” · {find(v.sku)?.name}
                  </blockquote>
                ))}
              </section>
            )}
            {articles}
          </>
        )}
        {page === "shop" && (
          <section>
            <h2>
              {titleCase(filter.category) ||
                (filter.sale ? "Offers" : "All Products")}{" "}
              <small>{count ?? results.length} items</small>
            </h2>
            <div className="filters">
              {["category", "min", "max", "sort"].map((k) => {
                const props = {
                  "aria-label": k,
                  value: filter[k] || "",
                  onChange: (e) => (
                    N(24),
                    F({ ...filter, [k]: e.target.value })
                  ),
                };
                return k === "category" || k === "sort" ? (
                  <select {...props} key={k}>
                    {Object.entries(
                      k === "category"
                        ? {
                            "": "All Categories",
                            ...Object.fromEntries(
                              categories.map((c) => [c.name, c.name]),
                            ),
                          }
                        : {
                            "": "Featured",
                            latest: "Latest",
                            popular: "Popularity",
                            low: "Price ↑",
                            high: "Price ↓",
                          },
                    ).map(([v, n]) => (
                      <option value={v} key={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    {...props}
                    key={k}
                    type="number"
                    min="0"
                    placeholder={k + " ₹"}
                  />
                );
              })}
              <a href="/shop">Reset</a>
            </div>
            {grid(remote ?? results.slice(0, limit))}
            {(count ?? results.length) > limit && (
              <button className="btn" onClick={() => N(limit + 24)}>
                Load More
              </button>
            )}
          </section>
        )}
        {page === "wishlist" && (
          <section>
            <h2>Wishlist</h2>
            {grid(products.filter((p) => wish.includes(p.sku)))}
          </section>
        )}
        {page === "blog" &&
          (post ? (
            <section className="narrow">
              <small>
                {post.category} · {post.author}
              </small>
              <h1>{titleCase(post.title)}</h1>
              <p>{post.body}</p>
              <small>{post.tags}</small>
              {post.related &&
                section(
                  "Related Products",
                  products.filter((p) => post.related.includes(p.sku)),
                )}
            </section>
          ) : (
            articles
          ))}
        {product && (
          <>
            <section className="split">
              <div>
                <button
                  className={zoom ? "zoom" : "mainimg"}
                  onClick={() => Z(!zoom)}
                >
                  <img src={product.images[photo]} alt={product.name} />
                </button>
                <div className="flex gap-3 flex-wrap">
                  {product.images.map((x, i) => (
                    <button key={i} onClick={() => P(i)}>
                      <img width="75" src={x} alt={"View " + (i + 1)} />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <a href={cat(product.category)}>
                  {titleCase(product.category)}
                </a>{" "}
                / {product.brand}
                <h1>{titleCase(product.name)}</h1>
                <small>SKU {id}</small>
                <h2>
                  {product.price ? money(product.price) : "Coming Soon"}{" "}
                  {product.price < product.mrp && (
                    <del>{money(product.mrp)}</del>
                  )}
                </h2>
                <p>{product.summary}</p>
                {!!product.variants.length && (
                  <select value={variant} onChange={(e) => V(e.target.value)}>
                    {product.variants.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                )}
                <div className="row">
                  <button
                    disabled={!product.stock}
                    className="btn"
                    onClick={() => add(product, variant)}
                  >
                    <ShoppingBag />
                    {product.stock ? "Add to Cart" : "Out of Stock"}
                  </button>
                  {favorite(product)}
                </div>
                <p>{product.description}</p>
                {product.specs && (
                  <>
                    <h3>Specifications</h3>
                    <p>{product.specs}</p>
                  </>
                )}
                {product.pdf && (
                  <a href={product.pdf}>Technical Document (PDF) ↓</a>
                )}
                {product.video && <video controls src={product.video} />}
              </div>
            </section>
            <h2>Customer Reviews</h2>
            {reviews
              .filter((v) => v.sku === id)
              .map((v, i) => (
                <p key={i}>
                  {"★".repeat(v.stars)} {v.body}
                </p>
              ))}
            <form
              className="filters"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api("review", {
                    sku: id,
                    stars: +e.target.stars.value,
                    body: e.target.body.value,
                  });
                  location.reload();
                } catch (e) {
                  error(e);
                }
              }}
            >
              <select name="stars">
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} stars
                  </option>
                ))}
              </select>
              <input required name="body" placeholder="Review your purchase" />
              <button>Submit Review</button>
            </form>
            {!!pairs.length &&
              section(
                "Frequently Bought Together",
                pairs.map(find).filter(Boolean),
              )}
            {section(
              "You May Also Like",
              products
                .filter((p) => p !== product)
                .sort(
                  (a, b) =>
                    Number(b.category === product.category) -
                    Number(a.category === product.category),
                ),
            )}
          </>
        )}
        {["cart", "checkout", "account", "admin"].includes(page) && (
          <Panel
            {...{
              page,
              cart: cart.filter((x) => find(x.sku)),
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
            }}
          />
        )}
      </main>
      <div className="newsletter">
        <div className="wrap">
          <div className="row">
            <div>
              <h2>Stay in the Loop</h2>Get new arrivals and offers in your
              inbox.
            </div>
            <form
              className="flex"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api("subscribe", { email: e.target.email.value });
                  notify("Thanks for subscribing!");
                } catch (e) {
                  error(e);
                }
              }}
            >
              <input
                required
                type="email"
                name="email"
                placeholder="Email address"
              />
              <button className="btn">Subscribe</button>
            </form>
          </div>
          <div className="row">
            <a href="/blog">Shopping Guides</a>
            <a href="/account">My Orders</a>
            <a href="/admin">Seller Portal</a>
          </div>
          {demo && (
            <small>
              Preview store · Sample products and prices · No fulfilment
            </small>
          )}
        </div>
        <Metrics settings={settings} />
      </div>
      <Footer />
      {settings.whatsapp && (
        <a className="chat" href={"https://wa.me/" + settings.whatsapp}>
          <MessageCircle /> WhatsApp
        </a>
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </>
  );
}
