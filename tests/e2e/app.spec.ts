import { test, expect } from "@playwright/test";

test.describe("Cyclone Foundry smoke", () => {
  test("boots to the machine scene without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(String(err)));

    await page.goto("/");
    await expect(page).toHaveTitle(/Cyclone Foundry/);
    await expect(page.locator(".loader")).toHaveClass(/hidden/, { timeout: 60_000 });
    await expect(page.locator("[data-testid='cam-strip']")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("camera preset chips drive the camera", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".loader")).toHaveClass(/hidden/, { timeout: 60_000 });
    await page.locator("[data-testid='cam-2']").click();
    await expect(page.locator("[data-testid='cam-2']")).toHaveClass(/active/);
  });

  test("master valve toggles harvest mode", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".loader")).toHaveClass(/hidden/, { timeout: 60_000 });
    const valve = page.locator("[data-testid='master-valve']");
    await valve.click();
    await expect(valve).toHaveClass(/on/);
    const state = await page.evaluate(() => (window as any).__cf?.getState());
    expect(state.harvest).toBe(true);
  });

  test("dial keyboard input changes the simulation heat", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".loader")).toHaveClass(/hidden/, { timeout: 60_000 });
    const before = await page.evaluate(() => (window as any).__cf?.getState().heat);
    const dial = page.locator("[data-testid='dial-updraft-heat']");
    await dial.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
    const after = await page.evaluate(() => (window as any).__cf?.getState().heat);
    expect(after).toBeGreaterThan(before);
  });

  test("stamp appends an observation entry", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".loader")).toHaveClass(/hidden/, { timeout: 60_000 });
    const before = await page.locator(".log-entry").count();
    await page.locator("[data-testid='stamp']").click();
    await expect(page.locator(".log-entry")).toHaveCount(before + 1);
  });
});
