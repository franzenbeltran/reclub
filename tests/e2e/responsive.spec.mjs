import { test, expect } from "@playwright/test";

const PAGES = [
  "/index.html",
  "/feed.html",
  "/inbox.html",
  "/discover.html",
  "/clubs.html",
  "/club.html?id=c-mad",
  "/venue.html?id=v-mad",
  "/profile.html?id=p-1"
];

const VIEWPORTS = [
  { name: "phone-small", width: 360, height: 740 },
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 }
];

for (const viewport of VIEWPORTS) {
  test.describe(viewport.name, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test.beforeEach(async ({ context }) => {
      await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
      await context.route("https://unpkg.com/**", (route) => route.abort());
      await context.route("https://*.tile.openstreetmap.org/**", (route) => route.abort());
    });

    for (const path of PAGES) {
      test(`${path} has no horizontal overflow`, async ({ page }) => {
        await page.goto(path);
        await expect(page.locator(".floating-nav-pill")).toBeVisible();

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          bodyWidth: document.body.scrollWidth,
          innerWidth: window.innerWidth
        }));

        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 2);
        expect(metrics.bodyWidth).toBeLessThanOrEqual(metrics.innerWidth + 2);

        const nav = await page.locator(".floating-nav-container").boundingBox();
        expect(nav).not.toBeNull();
        expect(nav.x).toBeGreaterThanOrEqual(-1);
        expect(nav.x + nav.width).toBeLessThanOrEqual(viewport.width + 1);
      });
    }

    test("notification modal stays inside the viewport", async ({ page }) => {
      await page.goto("/index.html");
      await page.locator("#open-popover-btn").click();
      await page.locator('[data-modal="notifications"]').click();
      await expect(page.locator("#shared-info-modal")).toHaveClass(/open/);
      const box = await page.locator("#shared-info-modal .modal-sheet").boundingBox();
      expect(box).not.toBeNull();
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(box.y).toBeGreaterThanOrEqual(-1);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
    });
  });
}
