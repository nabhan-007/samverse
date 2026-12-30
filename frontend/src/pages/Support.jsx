import { useState } from "react";
import { Link } from "react-router-dom";

const FAQS = [
  {
    q: "Is cash on delivery available?",
    a: "It depends on the product. Products that support cash on delivery say so on their card and product page. The delivery fee on this demo is free.",
  },
  {
    q: "How do coupons work?",
    a: "Open your cart and choose View applicable coupons to see what fits your cart right now. Each coupon shows its minimum cart value, discount cap, and expiry before you apply it. Only one coupon from each stacking group can be used together.",
  },
  {
    q: "I added items before signing in. What happens to my cart?",
    a: "When you sign in, the guest cart items merge into your account cart and quantities add up. Nothing is lost.",
  },
  {
    q: "Do I pay at checkout?",
    a: "No. This is a demo checkout, so no payment is taken. Placing an order reserves the stock and shows a receipt with your order reference.",
  },
  {
    q: "Can I review a product?",
    a: "Yes, after signing in. You can review each product once, and your review appears right away.",
  },
];

const card = "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm md:p-6";
const heading = "text-lg font-bold text-ink";
const label = "mb-2 block text-[11px] font-bold uppercase tracking-[0.08em] text-slate-600";
const input = "h-11 w-full rounded-lg border border-slate-300 px-3.5 text-[15px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15";

function Faq({ q, a }) {
  return (
    <details className="group rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        {q}
        <span aria-hidden="true" className="text-slate-400 transition group-open:rotate-180">▾</span>
      </summary>
      <p className="px-5 pb-5 text-sm leading-relaxed text-slate-600">{a}</p>
    </details>
  );
}

const SUPPORT_EMAIL = "support@samverse.in";

export default function Support() {
  const [form, setForm] = useState({ name: "", email: "", topic: "Order help", message: "" });
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const copyEmail = async () => {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  };

  const send = (e) => {
    e.preventDefault();
    const subject = encodeURIComponent(`Samverse support: ${form.topic}`);
    const body = encodeURIComponent(
      `${form.message}\n\nName: ${form.name}\nEmail: ${form.email}\nTopic: ${form.topic}`,
    );
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
    setNotice("Your email app should open with the message ready. Press send there to reach us.");
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-8 md:px-8 xl:px-10">
      <nav className="text-xs text-slate-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-brand">Home</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">Support</span>
      </nav>
      <h1 className="mt-3 text-2xl font-bold text-ink md:text-3xl">Support</h1>
      <p className="mt-1 text-sm text-slate-500">Help with orders, coupons, and your account.</p>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-10">
          <section id="faq" className="scroll-mt-24">
            <h2 className={heading}>Frequently asked questions</h2>
            <div className="mt-4 space-y-3">
              {FAQS.map((item) => <Faq key={item.q} q={item.q} a={item.a} />)}
            </div>
          </section>

          <section id="shipping" className={`${card} scroll-mt-24`}>
            <h2 className={heading}>Shipping</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Delivery is free on demo orders. At checkout you pick one of your saved
              addresses, and some coupons are valid only for certain cities or states,
              so the address you choose can change which coupons apply.
            </p>
          </section>

          <section id="returns" className={`${card} scroll-mt-24`}>
            <h2 className={heading}>Returns and warranty</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              After delivery, open the order in Orders and choose Return item, then add a
              reason of at least 10 characters. An admin approves or declines the request.
              If approved, the item is marked returned and its stock is restocked.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Cash on delivery orders are paid in cash or UPI when the order arrives. For
              refund questions, contact support. Support arranges the refund after the
              return is inspected.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              For warranty service on a Galaxy device, contact Samsung support or visit an
              authorised Samsung service centre with your purchase details.
            </p>
          </section>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          <section id="contact" className={`${card} scroll-mt-24`}>
            <h2 className={heading}>Contact us</h2>
            <div className="mt-4 space-y-3 text-sm">
              <p>
                <span className="block text-xs font-medium text-slate-500">Email</span>
                <span className="flex flex-wrap items-center gap-2">
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-brand hover:underline">{SUPPORT_EMAIL}</a>
                  <button
                    type="button"
                    onClick={copyEmail}
                    className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 transition hover:border-brand hover:text-brand"
                  >
                    <span aria-live="polite">{copied ? "Copied" : "Copy email"}</span>
                  </button>
                </span>
                {copyError && (
                  <span role="alert" className="mt-1 block text-xs text-red-600">
                    Couldn&apos;t copy. Select the address and copy it yourself.
                  </span>
                )}
              </p>
              <p>
                <span className="block text-xs font-medium text-slate-500">Phone</span>
                <a href="tel:+919876543210" className="font-semibold text-brand hover:underline">+91 98765 43210</a>
              </p>
              <p>
                <span className="block text-xs font-medium text-slate-500">Office</span>
                <span className="font-medium text-slate-700">Kochi, Kerala</span>
              </p>
            </div>
          </section>

          <section className={card}>
            <h2 className={heading}>Send a message</h2>
            <p className="mt-1 text-sm text-slate-500">This opens your email app with the message filled in.</p>
            {notice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700">{notice}</p>}
            <form onSubmit={send} className="mt-4 space-y-3">
              <div>
                <label htmlFor="support-name" className={label}>Your name</label>
                <input id="support-name" required value={form.name} onChange={set("name")} autoComplete="name" className={input} />
              </div>
              <div>
                <label htmlFor="support-email" className={label}>Email address</label>
                <input id="support-email" required type="email" value={form.email} onChange={set("email")} autoComplete="email" className={input} />
              </div>
              <div>
                <label htmlFor="support-topic" className={label}>Topic</label>
                <select id="support-topic" value={form.topic} onChange={set("topic")} className={input}>
                  <option>Order help</option>
                  <option>Coupon help</option>
                  <option>Account help</option>
                  <option>Product question</option>
                  <option>Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="support-message" className={label}>Message</label>
                <textarea id="support-message" required rows={4} value={form.message} onChange={set("message")} className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-[15px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15" />
              </div>
              <button type="submit" className="h-11 w-full rounded-lg bg-brand text-sm font-semibold text-white transition hover:bg-brand-dark">Send message</button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
