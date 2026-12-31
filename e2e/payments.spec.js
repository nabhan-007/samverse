import { test, expect } from "@playwright/test";
import { USERS, addFixtureProduct, openCart, signIn } from "./helpers.js";

test.describe.configure({ mode: "serial" });

const balanceText = (page) =>
  page.getByText("Available balance", { exact: true }).locator("xpath=following-sibling::p[1]");

const readBalance = async (page) => {
  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "My wallet" })).toBeVisible();
  const text = await balanceText(page).innerText();
  return Number(text.replace(/[^0-9]/g, ""));
};

// CI retries replay the whole serial block against the same database, so a
// leftover cart line or earlier wallet debit must not leak into the next run.
const clearCart = async (page) => {
  await openCart(page);
  const remove = page.getByRole("button", { name: "Remove", exact: true });
  while ((await remove.count()) > 0) {
    const before = await remove.count();
    const deleted = page.waitForResponse(
      (res) => /\/cart\//.test(res.url()) && res.request().method() === "DELETE",
    );
    await remove.first().click();
    expect((await deleted).ok()).toBeTruthy();
    await expect(remove).toHaveCount(before - 1);
  }
};

const startPayment = async (page, methodName) => {
  await signIn(page, USERS.buyer.email, USERS.buyer.password);
  await clearCart(page);
  const balanceBefore = await readBalance(page);
  await addFixtureProduct(page);
  await openCart(page);
  // Seeded E2E Deal (-100) drops the fixture phone from 499 to 399.
  await expect(page.getByText("Subtotal").locator("xpath=..")).toContainText("₹399");
  await page.getByRole("link", { name: "Proceed to checkout" }).click();
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
  await page.getByRole("button", { name: "Deliver to this address" }).click();
  await page.getByRole("radio", { name: methodName }).check();
  await page.getByRole("button", { name: "Continue to review" }).click();
  await page.getByRole("button", { name: "Place order · ₹399", exact: true }).click();
  return balanceBefore;
};

test("pays with wallet balance and records the debit", async ({ page }) => {
  const balanceBefore = await startPayment(page, /Pay from wallet/);
  await page.waitForURL(/\/order-success\/[^/?#]+$/);
  await expect(page.getByText(/from your wallet/)).toBeVisible();

  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "My wallet" })).toBeVisible();
  const expected = `₹${(balanceBefore - 399).toLocaleString("en-IN")}`;
  await expect(balanceText(page)).toHaveText(expected);
  await expect(page.getByText("Order payment").first()).toBeVisible();
});

test("completes the Razorpay simulator success path", async ({ page }) => {
  await startPayment(page, /Pay online/);
  const dialog = page.getByRole("dialog", { name: "Test payment simulator" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /^Pay ₹/ }).click();
  await page.waitForURL(/\/order-success\/[^/?#]+$/);
  await expect(page.getByText(/via Razorpay/)).toBeVisible();
});

test("shows the failure page when a simulated payment fails", async ({ page }) => {
  const balanceBefore = await startPayment(page, /Pay online/);
  const dialog = page.getByRole("dialog", { name: "Test payment simulator" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Fail payment" }).click();
  await page.waitForURL(/\/payment-failed\/[^/?#]+$/);
  await expect(page.getByRole("heading", { name: "Payment failed" })).toBeVisible();
  expect(await readBalance(page)).toBe(balanceBefore);
});

test("cancels a wallet-paid order and refunds the wallet", async ({ page }) => {
  const balanceBefore = await startPayment(page, /Pay from wallet/);
  await page.waitForURL(/\/order-success\/[^/?#]+$/);
  const orderRef = decodeURIComponent(new URL(page.url()).pathname.split("/").pop());

  await page.goto(`/orders/${orderRef}`);
  await page.getByRole("button", { name: "Cancel entire order" }).click();
  await page.getByRole("button", { name: "Confirm cancel" }).click();
  await expect(
    page.getByText("Order cancelled. The amount was refunded to your wallet."),
  ).toBeVisible();
  await expect(page.getByText("Refunded to wallet").first()).toBeVisible();
  expect(await readBalance(page)).toBe(balanceBefore);
});

test("returns a delivered wallet order and refunds the wallet after admin approval", async ({
  page,
}) => {
  const balanceBefore = await startPayment(page, /Pay from wallet/);
  await page.waitForURL(/\/order-success\/[^/?#]+$/);
  const orderRef = decodeURIComponent(new URL(page.url()).pathname.split("/").pop());

  await page.goto("/admin/login");
  await page.locator("#admin-email").fill(USERS.admin.email);
  await page.locator("#admin-password").fill(USERS.admin.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/users/);
  await page.goto(`/admin/orders/${orderRef}`);
  await page.getByRole("button", { name: "Mark shipped" }).click();
  await page.getByRole("button", { name: "Mark out for delivery" }).click();
  await page.getByRole("button", { name: "Mark delivered" }).click();
  await expect(page.getByText("Order moved to Delivered")).toBeVisible();

  await page.goto(`/orders/${orderRef}`);
  await page.getByRole("button", { name: "Return item" }).click();
  await page.locator("#return-reason").fill("Screen arrived with a dead pixel.");
  await page.getByRole("button", { name: "Request return" }).click();
  await expect(page.getByText(/Return requested\./)).toBeVisible();

  await page.goto(`/admin/orders/${orderRef}`);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("Return approved. Stock is back on sale.")).toBeVisible();
  expect(await readBalance(page)).toBe(balanceBefore);
});
