import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getHome } from "../api/home";

const support = [
  { label: "Help Center", to: "/support#faq" },
  { label: "Returns & Warranty", to: "/support#returns" },
  { label: "Shipping", to: "/support#shipping" },
  { label: "Contact", to: "/support#contact" },
];

const heading = "text-[13px] font-semibold uppercase tracking-[0.12em] text-slate-400";

export default function Footer() {
  const [categories, setCategories] = useState([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    getHome()
      .then(({ data }) => {
        if (alive) {
          setCategories(
            (data.data?.categories || data.categories || []).filter((c) => c.slug !== "uncategorized"),
          );
        }
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <footer className="bg-ink text-slate-300">
      <div className="mx-auto w-full max-w-[1440px] px-4 py-10 md:px-12 md:py-14">
        <div className="grid gap-10 md:grid-cols-4">
          <div>
            <p className="text-lg font-bold text-white">Samverse</p>
            <p className="mt-4 max-w-[240px] text-sm leading-relaxed text-slate-400">
              Phones, tablets, watches and buds, all in one place.
            </p>
          </div>

          <div>
            <h2 className={heading}>Categories</h2>
            <ul className="mt-4 space-y-3 text-sm">
              {categories.map((c) => (
                <li key={c.slug}>
                  <Link to={`/products?category=${c.slug}`} className="hover:text-white">{c.name}</Link>
                </li>
              ))}
              {categories.length === 0 && failed && (
                <li>
                  <Link to="/products" className="hover:text-white">Browse all products</Link>
                </li>
              )}
            </ul>
          </div>

          <div>
            <h2 className={heading}>Support</h2>
            <ul className="mt-4 space-y-3 text-sm">
              {support.map((s) => (
                <li key={s.label}>
                  <Link to={s.to} className="hover:text-white">{s.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className={heading}>Contact</h2>
            <ul className="mt-4 space-y-3 text-sm text-slate-300">
              <li><a href="tel:+919876543210" className="hover:text-white">+91 98765 43210</a></li>
              <li><a href="mailto:support@samverse.in" className="hover:text-white">support@samverse.in</a></li>
              <li>Kochi, Kerala</li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-slate-100 pt-6 text-sm text-slate-400 md:flex-row md:items-center md:justify-between">
          <p>© {new Date().getFullYear()} Samverse India. All rights reserved.</p>
          <div className="flex gap-6">
            <a href="/privacy.html" className="hover:text-white">
              Privacy Policy
            </a>
            <Link to="/support#shipping" className="hover:text-white">
              Shipping &amp; Returns
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
