// Coupons that apply to one product, capped at the three its page shows.
export const applicableOffers = (coupons, product) =>
  coupons
    .filter(
      (c) =>
        c.scope === "all" ||
        (c.scope === "product" && (c.productIds || []).map(String).includes(String(product._id))) ||
        (c.scope === "category" && (c.categoryIds || []).map(String).includes(String(product.category))),
    )
    .slice(0, 3);
