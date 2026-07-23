import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("researcher can create a dossier and inspect cited evidence", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "General findings" })).toBeVisible();
  await page.getByRole("button", { name: "Investigate ZTF23demo001" }).click();
  await expect(page.getByRole("heading", { name: "Findings" })).toBeVisible({ timeout: 15_000 });
  await page.locator("#findings").getByRole("button", { name: /open evidence candidate coordinates/i }).first().click();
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

test("tablet comparison tables expose hidden columns without a swipe", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "tablet", "Column controls appear only when the table overflows.");
  await page.goto("/");
  await page.getByRole("button", { name: /open revision/i }).first().click();
  await expect(page.getByRole("heading", { name: "Counterpart hypotheses" })).toBeVisible();
  const earlierColumns = page.getByRole("button", { name: "Show earlier columns in Counterpart hypotheses" });
  const laterColumns = page.getByRole("button", { name: "Show later columns in Counterpart hypotheses" });
  await expect(laterColumns).toBeEnabled();
  await laterColumns.click();
  await expect(earlierColumns).toBeEnabled();
});

test("primary pages have no automated WCAG AA violations", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "General findings" })).toBeVisible();
  const indexResults = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(indexResults.violations, `${testInfo.project.name} index accessibility violations`).toEqual([]);
  await page.getByRole("button", { name: "Investigate ZTF23demo001" }).click();
  await expect(page.getByRole("heading", { name: "Findings" })).toBeVisible({ timeout: 15_000 });
  const dossierResults = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(dossierResults.violations, `${testInfo.project.name} dossier accessibility violations`).toEqual([]);
});
