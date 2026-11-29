// Dummy catalogue for the storefront. Products, cart and orders are out of M16
// scope, so this is static data and nothing here touches the API.
export const hero = {
  badge: "New Release",
  title: "The Future is Here",
  copy: "Experience unparalleled performance and AI-driven innovation with the new Galaxy S24 Ultra.",
  price: 129999,
  mrp: 134999,
  art: "phone",
};

export const categories = [
  { name: "Phones", kind: "phone" },
  { name: "Tablets", kind: "tablet" },
  { name: "Watches", kind: "watch" },
  { name: "Earbuds", kind: "buds" },
];

export const featured = [
  { id: "fold5", name: "Galaxy Z Fold5", tagline: "Unfold a world of possibilities.", price: 154999, rating: 4.8, reviews: 128, art: "fold" },
  { id: "tabs9u", name: "Galaxy Tab S9 Ultra", tagline: "The ultimate viewing experience.", price: 119999, rating: 4.7, reviews: 342, art: "tablet" },
  { id: "watch6c", name: "Galaxy Watch6 Classic", tagline: "A timeless classic, upgraded.", price: 36999, rating: 4.6, reviews: 89, art: "watch" },
  { id: "buds2p", name: "Galaxy Buds2 Pro", tagline: "Immersive sound, perfect fit.", price: 17999, rating: 4.5, reviews: 612, art: "buds" },
];

export const bestSellers = [
  { id: "fold5b", name: "Galaxy Z Fold5", tagline: "Unfold a world of possibilities.", price: 154999, rating: 4.8, reviews: 128, art: "fold" },
  { id: "s23fe", name: "Galaxy S23 FE", tagline: "Epic moments are now accessible to all.", price: 59999, rating: 4.6, reviews: 156, art: "phone" },
  { id: "tabs9fe", name: "Galaxy Tab S9 FE", tagline: "Creativity and productivity combined.", price: 44999, rating: 4.4, reviews: 213, art: "tablet" },
  { id: "watch5", name: "Galaxy Watch5", tagline: "Advanced health tracking and refined design.", price: 29999, rating: 4.6, reviews: 464, art: "watch" },
];

export const recentlyViewed = [
  { id: "s24u", name: "Galaxy S24 Ultra", price: 129999, art: "phone" },
  { id: "fold5c", name: "Galaxy Z Fold5", price: 154999, art: "fold" },
  { id: "tabs9u2", name: "Galaxy Tab S9 Ultra", price: 119999, art: "tablet" },
  { id: "buds2p2", name: "Galaxy Buds2 Pro", price: 17999, art: "buds" },
  { id: "watch5b", name: "Galaxy Watch5", price: 29999, art: "watch" },
];

export const rupees = (n) => "₹" + n.toLocaleString("en-IN");
