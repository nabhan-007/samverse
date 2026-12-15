import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";

// backend/tests/e2e.env is the single source for the seeded credentials: the
// seed reads it through --env-file and this reads the same file.
const env = Object.fromEntries(
  readFileSync(new URL("../backend/tests/e2e.env", import.meta.url), "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at), line.slice(at + 1)];
    }),
);

export const USERS = {
  shopper: { email: env.E2E_USER_EMAIL, password: env.E2E_USER_PASSWORD },
  buyer: { email: env.E2E_BUYER_EMAIL, password: env.E2E_BUYER_PASSWORD },
  admin: { email: env.E2E_ADMIN_EMAIL, password: env.E2E_ADMIN_PASSWORD },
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
