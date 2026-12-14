import { useEffect, useState } from "react";
export default function Metrics({ settings: { ga, gtm, pixel } }) {
  const [choice, set] = useState("pending");
  useEffect(() => set(localStorage.metrics || ""), []);
  useEffect(() => {
    if (choice !== "yes") return;
    function script(src) {
      const el = document.createElement("script");
      el.async = true;
      el.src = src;
      document.head.append(el);
    }
    window.dataLayer = window.dataLayer || [];
    if (gtm) {
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      script(
        "https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(gtm),
      );
    }
    if (ga) {
      window.gtag = function () {
        window.dataLayer.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", ga);
      script(
        "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(ga),
      );
    }
    if (pixel) {
      const fb = (window.fbq = function () {
        fb.callMethod
          ? fb.callMethod.apply(fb, arguments)
          : fb.queue.push(arguments);
      });
      fb.queue = [];
      fb.loaded = true;
      fb.version = "2.0";
      script("https://connect.facebook.net/en_US/fbevents.js");
      fb("init", pixel);
      fb("track", "PageView");
    }
  }, [choice]);
  if (!ga && !gtm && !pixel) return null;
  const choose = (v) => {
    localStorage.metrics = v;
    set(v);
  };
  return choice ? (
    <button
      onClick={() => {
        localStorage.metrics = "";
        location.reload();
      }}
    >
      Cookie Preferences
    </button>
  ) : (
    <div className="toast">
      Allow analytics and advertising cookies?{" "}
      <button onClick={() => choose("yes")}>Allow</button> ·{" "}
      <button onClick={() => choose("no")}>Decline</button>
    </div>
  );
}
