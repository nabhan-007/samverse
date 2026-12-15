import { test, expect } from "@playwright/test";
import { openCart } from "./helpers.js";

test("guest browses and edits a cart", async ({ page }) => {
  await page.goto("/products?search=E2E");
  await expect(
    page.getByRole("heading", { name: "All products" }),
  ).toBeVisible();
  await page.getByRole("heading", { name: "E2E Test Phone" }).click();
  await page
    .getByRole("button", { name: "Add to cart" })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByText("1 in cart")).toBeVisible();

  await openCart(page);
  await expect(page.getByText("E2E Test Phone")).toBeVisible();

  const patched = page.waitForResponse(
    (res) =>
      /\/cart\//.test(res.url()) && res.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Increase quantity" }).click();
  expect((await patched).ok()).toBeTruthy();

  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Your cart is empty")).toBeVisible();
});
