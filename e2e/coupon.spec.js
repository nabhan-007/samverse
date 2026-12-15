import { test, expect } from "@playwright/test";
import { USERS, addFixtureProduct, openCart, signIn } from "./helpers.js";

test("applies a coupon in the cart", async ({ page }) => {
  await signIn(page, USERS.shopper.email, USERS.shopper.password);
  await addFixtureProduct(page);
  await openCart(page);

  // The coupon quote needs the seeded default address to be loaded.
  await expect(page.locator("select").first()).not.toHaveValue("");

  await page.getByPlaceholder("e.g. EID50").fill("E2E10");
  await page.getByRole("button", { name: "Apply", exact: true }).click();

  await expect(page.getByText("E2E10")).toBeVisible();
  await expect(page.getByText("Discount", { exact: true })).toBeVisible();
});
