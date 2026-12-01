import { expect, test } from "@playwright/test";

test("default overview, filters, search, metric tabs, and reset", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Service overview" }),
  ).toBeVisible();
  await expect(page.getByText("search error rate is rising")).toBeVisible();
  await expect(
    page.getByText("Insufficient data: web-gateway.", { exact: false }),
  ).toBeVisible();
  const initialRequests = await page
    .getByTestId("summary-requests")
    .innerText();
  const table = page.locator(".service-table");
  await expect(table.locator("tbody tr")).toHaveCount(8);
  await page.getByRole("searchbox", { name: "Search table" }).fill("AUTH");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByTestId("summary-requests")).toHaveText(
    initialRequests,
  );
  await page
    .getByRole("searchbox", { name: "Search table" })
    .fill("no-such-service");
  await expect(
    page.getByText("No services match", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).last().click();
  await page
    .getByRole("combobox", { name: "Service", exact: true })
    .selectOption("auth-api");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByTestId("summary-requests")).not.toHaveText(
    initialRequests,
  );
  await expect(
    page.getByText("No worsening trend detected", { exact: false }),
  ).toBeVisible();
  await page.getByLabel("From", { exact: true }).fill("2026-10-15");
  await expect(
    page.locator(".metric-foot").filter({ hasText: "16 of 16" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cost", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Cost", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "Requests", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Requests", exact: true }).first(),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(table.locator("tbody tr")).toHaveCount(8);
  await expect(page.getByTestId("summary-requests")).toHaveText(
    initialRequests,
  );
  await page
    .getByRole("button", { name: "Error rate", exact: true })
    .last()
    .click();
  await expect(
    table.locator("thead th").filter({ hasText: "Error rate" }),
  ).toHaveAttribute("aria-sort", "ascending");
  await page.getByRole("button", { name: "View service" }).click();
  await expect(
    page.getByRole("combobox", { name: "Service", exact: true }),
  ).toHaveValue("search");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("missing data, coverage, and short history", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Service", exact: true })
    .selectOption("web-gateway");
  await page.getByLabel("From", { exact: true }).fill("2026-10-19");
  await page.getByLabel("To", { exact: true }).fill("2026-10-19");
  await expect(page.getByTestId("summary-errorRate")).toHaveText("N/A");
  await expect(
    page.getByText("Insufficient data to compare trends.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("No readings available for this selection."),
  ).toBeVisible();
  await page.getByText("View daily values", { exact: true }).click();
  await expect(
    page.getByText("0/1 services · Incomplete", { exact: true }),
  ).toBeVisible();
  await page.getByText("About this data", { exact: true }).click();
  await expect(
    page.getByText("Removed one exact duplicate", { exact: false }),
  ).toBeVisible();
});

test("loading, retry, invalid range and keyboard navigation", async ({
  page,
}) => {
  let fail = true;
  await page.route("**/api/usage?*", async (route) => {
    if (fail)
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Temporary test outage" }),
      });
    else await route.continue();
  });
  await page.goto("/");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Temporary test outage",
  );
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("summary-errorRate")).toBeVisible();
  await page.getByLabel("From", { exact: true }).fill("2026-10-30");
  await page.getByLabel("To", { exact: true }).fill("2026-10-01");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Check your date range",
  );
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page.getByTestId("summary-errorRate")).toBeVisible();
  await page.getByRole("combobox", { name: "Service", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("From", { exact: true })).toBeFocused();
});

test("shows a loading state until the API responds", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/usage?*", async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText("Loading service usage");
  release();
  await expect(page.getByTestId("summary-errorRate")).toBeVisible();
});

test("responsive layout and chart tooltips", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByTestId("summary-errorRate")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  if (info.project.name === "desktop") {
    const plot = page.locator(".recharts-wrapper");
    const box = await plot.boundingBox();
    await page.mouse.move(
      box!.x + box!.width * 0.6,
      box!.y + box!.height * 0.4,
    );
    await expect(page.locator(".chart-tooltip")).toBeVisible();
    await expect(page.locator(".chart-tooltip")).toContainText(
      "services reporting",
    );
  }
  await page.screenshot({
    path: `test-results/dashboard-${info.project.name}.png`,
    fullPage: true,
  });
});
