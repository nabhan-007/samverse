const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

let loading = null;

// Loads Razorpay's Checkout script once per page session. Tests and fast
// repeat payments reuse window.Razorpay instead of appending another script.
export default function loadRazorpay() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay is unavailable"));
  }
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (loading) return loading;

  loading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      loading = null;
      if (window.Razorpay) resolve(window.Razorpay);
      else reject(new Error("Razorpay failed to load"));
    };
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Razorpay failed to load"));
    };
    document.body.appendChild(script);
  });
  return loading;
}
