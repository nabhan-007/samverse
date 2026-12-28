// Hashes like "#/foo" are not valid selectors, so look up the id directly.
export default function scrollToHash(hash) {
  if (!hash) return;
  let id = hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // keep the raw value when it is not valid percent-encoding
  }
  if (id) document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}
