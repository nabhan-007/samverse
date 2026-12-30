import { test, expect } from "@playwright/test";
import { USERS, addFixtureProduct, openCart, signIn } from "./helpers.js";

// The admin flow needs the order the checkout flow just placed. A fresh
// database per run keeps the reference unique, so serial mode is enough.
test.describe.configure({ mode: "serial" });

let orderRef;

test("places a cash-on-delivery order", async ({ page }) => {
  await signIn(page, USERS.buyer.email, USERS.buyer.password);
  await addFixtureProduct(page);
  await openCart(page);

  await page.getByRole("link", { name: "Proceed to checkout" }).click();
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();

  await page.getByRole("button", { name: "Deliver to this address" }).click();
  await page.getByRole("button", { name: "Continue to review" }).click();
  await page.getByRole("button", { name: "Place order · ₹399", exact: true }).click();

  await page.waitForURL(/\/order-success\/[^/?#]+$/);
  orderRef = decodeURIComponent(new URL(page.url()).pathname.split("/").pop());
  await expect(page.getByText(orderRef)).toBeVisible();
});

test("admin finds the order by reference", async ({ page }) => {
  await page.goto("/admin/login");
  await page.locator("#admin-email").fill(USERS.admin.email);
  await page.locator("#admin-password").fill(USERS.admin.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/users/);

  await page.goto("/admin/orders");
  await page
    .getByPlaceholder("Search by order ref or customer email")
    .fill(orderRef);
  await page.getByRole("cell", { name: orderRef }).click();

  await expect(page).toHaveURL(new RegExp(`/admin/orders/${orderRef}$`));
});
