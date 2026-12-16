import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api/axios";
import { getToken, getUser, setAuth } from "../api/auth";
import { mergeGuestCart } from "../api/cart";

export default function AuthCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // The provider redirect carries a one-time code, never a token.
  const code = params.get("code");
  const paramError = params.get("error");
  const [error, setError] = useState(() =>
    code ? "" : paramError || "No sign-in code received",
  );

  useEffect(() => {
    if (code) {
      api
        .post("/user/auth/oauth/exchange", { code })
        .then(async ({ data }) => {
          setAuth(data.token, data.user);
          await mergeGuestCart();
          navigate("/", { replace: true });
        })
        .catch(() => {
          // Back on a used code: the session outlives the one-time code, so a
          // signed-in visitor goes home instead of seeing a failure.
          if (getUser()) return navigate("/", { replace: true });
          setError("Could not finish sign-in. Try again.");
        });
      return;
    }

    // A stale provider error (for example an expired state cookie) must not
    // punish someone who is already signed in on this device.
    if (paramError && getToken()) {
      api
        .get("/user/profile")
        .then(({ data }) => {
          setAuth(getToken(), data.data);
          navigate("/", { replace: true });
        })
        .catch(() => setError(paramError));
    }
  }, [code, paramError, navigate]);

  return (
    <section className="flex flex-1 items-center justify-center bg-[#f4f7fd] px-4 py-16">
      <div className="w-full max-w-[420px] rounded-2xl border border-slate-200 bg-white p-6 text-center">
        {error ? (
          <>
            <h1 className="text-xl font-bold text-slate-900">
              Sign-in failed
            </h1>
            <p className="mt-2 text-sm text-red-600">{error}</p>
            <Link
              to="/signin"
              className="mt-5 inline-block rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Back to sign in
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-slate-900">
              Finishing sign-in...
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              One moment while we set up your session.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
