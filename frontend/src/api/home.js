import api from "./axios";

let cached = null;

// Home, header, footer and auth pages all need the same home payload; one
// in-flight request serves them all, and a failure clears it for retry.
export const getHome = () => {
  if (!cached) {
    cached = api.get("/products/home").catch((error) => {
      cached = null;
      throw error;
    });
  }
  return cached;
};

export const resetHomeCache = () => {
  cached = null;
};
