import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("researcher can create a dossier and inspect cited evidence", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Investigation workbench" })).toBeVisible();
  await page.getByRole("button", { name: "Investigate ZTF23demo001" }).click();
  await expect(page.getByRole("heading", { name: "Summary" })).toBeVisible({ timeout: 15_000 });
  await page.locator("#summary").getByRole("button", { name: /open evidence candidate coordinates/i }).click();
  await expect(page.getByRole("heading", { name: "Candidate coordinates and observation epoch" }).first()).toBeVisible();
});

test("ambiguous counterparts remain blocked until explicitly selected", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Investigate ZTF23demo002" }).click();
  await expect(page).toHaveURL(/\/investigations\//, { timeout: 15_000 });
  await expect(page.locator("main").getByText("Human resolution required")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: /select counterpart/i }).first().click();
  await expect(page.getByText("Create a new revision with this match?")).toBeVisible();
  await page.getByRole("button", { name: "Confirm selection" }).click();
  await expect(page.getByText("revision 2", { exact: false })).toBeVisible({ timeout: 15_000 });
});

test("primary pages have no automated WCAG AA violations", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Investigation workbench" })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations, `${testInfo.project.name} accessibility violations`).toEqual([]);
});
