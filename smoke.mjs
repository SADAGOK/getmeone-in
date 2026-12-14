Object.assign(process.env, {
  DEMO: "1",
  DEMO_FILE: ":memory:",
  DATABASE_URL: "",
  ADMIN_EMAIL: "test@example.test",
  ADMIN_PASSWORD: "Preview-only-3198",
  PORT: "3267",
});
await import("./server.mjs");
import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath:
    process.env.BROWSER_PATH ||
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  headless: true,
});
const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
p.setDefaultTimeout(4500);
p.on("pageerror", (e) => console.log(e.message));
p.on("response", (r) => {
  if (r.status() >= 400) console.log(r.status(), r.url());
});
const go = async (path) => {
  await p.goto("http://localhost:3267" + path, { waitUntil: "networkidle" });
  console.log(path, await p.title());
};
const click = async (name) =>
  p.getByText(name, { exact: true }).first().click();
const fill = async (obj) => {
  for (const [k, v] of Object.entries(obj))
    await p
      .locator('[name="' + k + '"]')
      .first()
      .fill(v);
};
try {
  await go("/");
  await p.screenshot({ path: "desktop.png" });
  await p.locator("footer").screenshot({ path: "footer.png" });
  await p.evaluate(() => scrollTo(0, 0));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "mobile.png" });
  console.log("width", await p.locator("body").evaluate((b) => b.scrollWidth));
  await p.locator("article button.round").first().click();
  await go("/cart");
  await fill({ coupon: "HELLO10" });
  await click("Apply");
  await p.getByText("HELLO10 ×").waitFor();
  await click("Checkout →");
  await p.waitForLoadState("networkidle");
  await fill({
    name: "Test Buyer",
    phone: "9876543267",
    address: "Test street",
    city: "Mumbai",
    state: "MH",
    pin: "400001",
    email: "buyer@example.test",
  });
  await click("Continue");
  await click("Continue");
  await click("Place Demo Order");
  await p.getByText("Demo Order Confirmed").waitFor();
  await go("/admin");
  await fill({ email: "test@example.test", password: "Preview-only-3198" });
  await click("Continue");
  await click("Products");
  await p.getByText("Save Product").waitFor();
  await fill({
    name: "Test SKU",
    brand: "Test",
    category: "Cloth Pads",
    price: "100",
    mrp: "120",
    stock: "3",
    images: "/4.webp",
  });
  await click("Save Product");
  await p.waitForLoadState("networkidle");
  await click("Products");
  await p
    .getByText(/G[A-Z0-9]{9} Test SKU/)
    .first()
    .waitFor();
  await go("/shop?search=Test+SKU");
  await p.getByText("1 items").waitFor();
  await click("Test SKU");
  await p.getByText("Add to Cart").waitFor();
  console.log("PASS");
  process.exitCode = 0;
} finally {
  console.log((await p.locator("body").innerText()).slice(-600));
  await browser.close();
  setTimeout(() => process.exit(process.exitCode ?? 1), 150);
}
