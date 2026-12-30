import { test, expect } from "@playwright/test";
import { addFixtureProduct, openCart } from "./helpers.js";

test("guest browses and edits a cart", async ({ page }) => {
  await page.goto("/products?search=E2E");
  await expect(
    page.getByRole("heading", { name: 'Search results for "E2E"' }),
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

test("blocked product redirects to the listing with a toast", async ({ page }) => {
  await page.goto("/products/6e2e00000000000000000001");
  await expect(page).toHaveURL("/products");
  await expect(
    page.getByText("E2E Unlisted Phone is not available"),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "All products" }),
  ).toBeVisible();
});

test("guest cart stops at the maximum quantity", async ({ page }) => {
  await addFixtureProduct(page);
  await openCart(page);

  const plus = page.getByRole("button", { name: "Increase quantity" });
  const qty = plus.locator("xpath=..").locator("span");
  for (let next = 2; next <= 10; next += 1) {
    const patched = page.waitForResponse(
      (res) =>
        /\/cart\//.test(res.url()) && res.request().method() === "PATCH",
    );
    await plus.click();
    expect((await patched).ok()).toBeTruthy();
    await expect(qty).toHaveText(String(next));
  }
  await expect(plus).toBeDisabled();
  await expect(page.getByText("Max 10 per item")).toBeVisible();
});
