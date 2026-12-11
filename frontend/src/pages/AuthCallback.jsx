import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api/axios";
import { setAuth } from "../api/auth";
import { mergeGuestCart } from "../api/cart";

export default function AuthCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");
  const refresh = params.get("refresh");
  const paramError = token ? null : params.get("error");
  const storedToken = token || localStorage.getItem("token");
  const [error, setError] = useState(() =>
    token || (paramError && storedToken)
      ? ""
      : paramError || "No sign-in token received",
  );

  useEffect(() => {
    if (token) {
      localStorage.setItem("token", token);
      if (refresh) localStorage.setItem("refreshToken", refresh);
      api
        .get("/user/profile")
        .then(async ({ data }) => {
          setAuth(token, data.data, refresh);
          await mergeGuestCart();
          navigate("/", { replace: true });
        })
        .catch(() => {
          localStorage.removeItem("token");
          localStorage.removeItem("refreshToken");
          setError("Could not finish sign-in. Try again.");
        });
      return;
    }

    // A stale provider error (for example an expired state cookie) must not
    // punish someone who is already signed in on this device.
    if (paramError && storedToken) {
      api
        .get("/user/profile")
        .then(({ data }) => {
          setAuth(storedToken, data.data);
          navigate("/", { replace: true });
        })
        .catch(() => setError(paramError));
    }
  }, [token, paramError, storedToken, navigate]);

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
