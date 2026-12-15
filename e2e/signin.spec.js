import { test, expect } from "@playwright/test";
import { USERS, signIn } from "./helpers.js";

test("signs in and keeps the session after a hard reload", async ({ page }) => {
  await signIn(page, USERS.shopper.email, USERS.shopper.password);
  await expect(page.getByRole("button", { name: /E2E/ })).toBeVisible();

  // The access token is memory-only, so this reload forces the app to renew
  // through the httpOnly refresh cookie. Wait for that renewal to finish before
  // navigating: two concurrent renewals rotate the same token and the server
  // treats the replay as theft and ends the session.
  const renewed = page.waitForResponse(
    (res) => res.url().endsWith("/api/user/addresses") && res.status() === 200,
  );
  await page.reload();
  await renewed;

  await page.goto("/orders");
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
});
