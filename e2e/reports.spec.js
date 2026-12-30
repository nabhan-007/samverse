import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { USERS } from "./helpers.js";

const adminSignIn = async (page) => {
  await page.goto("/admin/login");
  await page.locator("#admin-email").fill(USERS.admin.email);
  await page.locator("#admin-password").fill(USERS.admin.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/users/);
};

const download = async (page, name) => {
  const [file] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    page.getByRole("button", { name }).click(),
  ]);
  const bytes = fs.readFileSync(await file.path());
  return {
    filename: file.suggestedFilename(),
    magic: bytes.subarray(0, 5).toString("binary"),
  };
};

test("admin dashboard, offers and report downloads work", async ({ page }) => {
  test.setTimeout(90_000);
  await adminSignIn(page);
  const nav = page.locator("aside nav");

  await nav.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.locator('svg[role="img"]')).toHaveAttribute(
    "aria-label",
    /^Monthly sales/,
  );
  for (const name of [
    "Top 10 products (All-time)",
    "Top 10 categories (All-time)",
    "Top 10 brands (All-time)",
  ]) {
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }
  await page.getByRole("button", { name: "Yearly" }).click();
  await expect(page.locator('svg[role="img"]')).toHaveAttribute(
    "aria-label",
    /^Yearly sales/,
  );

  await nav.getByRole("link", { name: "Offers" }).click();
  await expect(page.getByRole("heading", { name: "Offers", exact: true })).toBeVisible();
  await expect(page.getByText("E2E Deal").first()).toBeVisible();

  await nav.getByRole("link", { name: "Products" }).click();
  await page.getByPlaceholder("Search products").fill("E2E Test Phone");
  const row = page.getByRole("row", { name: /E2E Test Phone/ });
  await expect(row).toContainText("COD");
  const thumb = row.locator("img");
  await expect(thumb).toHaveAttribute("src", /\/health$/);
  await row.getByRole("link", { name: "Edit" }).click();
  const cod = page.getByLabel("Cash on delivery eligible");
  await expect(cod).toBeChecked();
  await cod.uncheck();
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/admin\/products$/);
  await expect(page.getByText("Product updated")).toBeVisible();
  await page.getByPlaceholder("Search products").fill("E2E Test Phone");
  await expect(page.getByRole("row", { name: /E2E Test Phone/ })).not.toContainText("COD");
  await page.getByRole("row", { name: /E2E Test Phone/ }).getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Cash on delivery eligible").check();
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page).toHaveURL(/\/admin\/products$/);
  await expect(page.getByText("Product updated")).toBeVisible();

  await nav.getByRole("link", { name: "Reports" }).click();
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();

  const salesPdf = await download(page, "Download PDF");
  expect(salesPdf.filename).toMatch(/\.pdf$/);
  expect(salesPdf.magic).toBe("%PDF-");
  const salesXlsx = await download(page, "Download Excel");
  expect(salesXlsx.filename).toMatch(/\.xlsx$/);
  expect(salesXlsx.magic.startsWith("PK")).toBe(true);
  const ledgerPdf = await download(page, "Ledger PDF");
  expect(ledgerPdf.filename).toMatch(/\.pdf$/);
  expect(ledgerPdf.magic).toBe("%PDF-");
  const ledgerXlsx = await download(page, "Ledger Excel");
  expect(ledgerXlsx.filename).toMatch(/\.xlsx$/);
  expect(ledgerXlsx.magic.startsWith("PK")).toBe(true);
});

test("admin creates and deletes a coupon", async ({ page }) => {
  await adminSignIn(page);
  await page.locator("aside nav").getByRole("link", { name: "Coupons" }).click();
  await expect(page.getByRole("heading", { name: "Coupons", exact: true })).toBeVisible();

  const code = `E2E${Date.now().toString(36).toUpperCase()}`;
  await page.getByRole("button", { name: "Add coupon" }).click();
  const form = page.getByRole("dialog", { name: "New coupon" });
  await form.getByLabel("Code").fill(code);
  await form.getByLabel("Value", { exact: true }).fill("25");
  await form.getByRole("button", { name: "Save coupon" }).click();

  const row = page.locator("tr", { hasText: code });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: `Delete ${code}` }).click();
  const confirm = page.getByRole("alertdialog", { name: "Delete coupon" });
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(row).toHaveCount(0);
});
