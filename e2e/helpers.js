import { expect } from "@playwright/test";

// Credentials live in backend/tests/e2e.env, which the seed reads. The same
// values are repeated here on purpose: roles must match per test.
export const USERS = {
  shopper: { email: "e2e.shopper@samverse.test", password: "E2eShopper123" },
  buyer: { email: "e2e.buyer@samverse.test", password: "E2eBuyer123" },
  admin: { email: "e2e.admin@samverse.test", password: "E2eAdmin123" },
};

export const signIn = async (page, email, password) => {
  await page.goto("/signin");
  await page.locator("#signin-email").fill(email);
  await page.locator("#signin-password").fill(password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL("/");
};

// The fixture product is the only active one in the e2e database.
export const addFixtureProduct = async (page) => {
  await page.goto("/products?search=E2E");
  await page.getByRole("heading", { name: "E2E Test Phone" }).click();
  await page
    .getByRole("button", { name: "Add to cart" })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByText("1 in cart")).toBeVisible();
};

export const openCart = async (page) => {
  await page.getByRole("link", { name: "Cart" }).click();
  await expect(page.getByRole("heading", { name: "Your cart" })).toBeVisible();
};
