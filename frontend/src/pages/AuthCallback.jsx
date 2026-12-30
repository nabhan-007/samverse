import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api/axios";
import { getUser, setAuth } from "../api/auth";
import { mergeGuestCart } from "../api/cart";
import safeNext from "../utils/safeNext";

export default function AuthCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // The provider redirect carries a one-time code, never a token.
  const code = params.get("code");
  const paramError = params.get("error");
  const next = safeNext(params.get("next"));
  const signinTo =
    next !== "/" ? `/signin?next=${encodeURIComponent(next)}` : "/signin";
  const [error, setError] = useState(() =>
    code ? "" : paramError || "No sign-in code received",
  );
  const exchanged = useRef(false);

  useEffect(() => {
    if (!code || exchanged.current) return;
    exchanged.current = true;
    api
      .post("/user/auth/oauth/exchange", { code })
      .then(async ({ data }) => {
        setAuth(data.token, data.user);
        await mergeGuestCart();
        navigate(next, { replace: true });
      })
      .catch(() => {
        // Back on a used code: the session outlives the one-time code, so a
        // signed-in visitor goes to the page they asked for.
        if (getUser()) return navigate(next, { replace: true });
        setError("Could not finish sign-in. Try again.");
      });
  }, [code, navigate, next]);

  return (
    <section className="flex flex-1 items-center justify-center bg-[#f5faff] px-4 py-16">
      <div className="w-full max-w-[420px] rounded-2xl border border-slate-200 bg-white p-6 text-center">
        {error ? (
          <>
            <h1 className="text-xl font-bold text-slate-900">
              Sign-in failed
            </h1>
            <p role="alert" className="mt-2 text-sm text-red-600">
              {error}
            </p>
            <Link
              to={signinTo}
              className="mt-5 inline-flex h-11 items-center justify-center rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Back to sign in
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-slate-900">
              Finishing sign-in...
            </h1>
            <p role="status" className="mt-2 text-sm text-slate-500">
              One moment while we set up your session.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
