import { test, expect } from "@playwright/test";

const PAGES = [
  "/index.html",
  "/feed.html",
  "/inbox.html",
  "/discover.html",
  "/clubs.html",
  "/club.html?id=c-mad",
  "/venue.html?id=v-mad",
  "/profile.html?id=p-1",
  "/profile-me.html"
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
      // Fonts must degrade cleanly: block them so tests prove the system fallback works.
      await context.route("https://fonts.googleapis.com/**", (route) => route.abort());
      await context.route("https://fonts.gstatic.com/**", (route) => route.abort());
    });

    for (const path of PAGES) {
      test(`${path} has no horizontal overflow`, async ({ page }) => {
        await page.goto(path);
        const wide = viewport.width >= 768;
        if (wide) {
          await expect(page.locator(".side-nav")).toBeVisible();
          await expect(page.locator(".floating-nav-pill, .profile-bottom-nav")).toBeHidden();
        } else {
          await expect(page.locator(".floating-nav-pill, .profile-bottom-nav").first()).toBeVisible();
          await expect(page.locator(".side-nav")).toBeHidden();
        }

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          bodyWidth: document.body.scrollWidth,
          innerWidth: window.innerWidth
        }));

        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 2);
        expect(metrics.bodyWidth).toBeLessThanOrEqual(metrics.innerWidth + 2);

        const nav = await page
          .locator(wide ? ".side-nav" : ".floating-nav-container, .profile-bottom-nav")
          .first()
          .boundingBox();
        expect(nav).not.toBeNull();
        expect(nav.x).toBeGreaterThanOrEqual(-1);
        expect(nav.x + nav.width).toBeLessThanOrEqual(viewport.width + 1);
      });
    }

    if (viewport.width < 768) {
      for (const path of PAGES) {
        test(`${path} controls have 44px touch targets`, async ({ page }) => {
          await page.goto(path);
          await page.waitForTimeout(400);
          const small = await page.evaluate(() => {
            const out = [];
            document.querySelectorAll("button, a[href], [role=tab], select, input[type=checkbox], input[type=radio], summary").forEach((el) => {
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              if (!r.width || !r.height || cs.visibility === "hidden" || cs.display === "none") return;
              if (el.closest("[hidden], .modal-overlay:not(.open)")) return;
              if (el.tagName === "A" && cs.display === "inline") return; // inline text links
              if (r.width < 43.5 || r.height < 43.5) {
                const cls = (el.className && String(el.className).split(" ")[0]) || el.tagName.toLowerCase();
                out.push(`${el.tagName.toLowerCase()}.${cls} ${Math.round(r.width)}x${Math.round(r.height)}`);
              }
            });
            return out;
          });
          expect(small).toEqual([]);
        });
      }
    }

    test("keyboard focus is visible and reduced motion is respected", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/discover.html");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      const ring = await page.evaluate(() => {
        const el = document.activeElement;
        const cs = getComputedStyle(el);
        return { tag: el.tagName, width: parseFloat(cs.outlineWidth), style: cs.outlineStyle, shadow: cs.boxShadow };
      });
      expect(ring.tag).not.toBe("BODY");
      expect(ring.style !== "none" && ring.width >= 2 || ring.shadow !== "none").toBe(true);
      const dur = await page.evaluate(() => parseFloat(getComputedStyle(document.body).transitionDuration || "0"));
      expect(dur).toBeLessThan(0.05);
    });

    test("match generation setup and preview fit the viewport", async ({ page }) => {
      await page.goto("/discover.html");
      await page.evaluate(() => {
        const meets = loadState("meets", WECLUB_DATA.meets).map((m) => ({ ...m }));
        const meet = meets.find((m) => m.id === "m-1");
        meet.organizerId = "p-6";
        meet.status = "upcoming";
        meet.participantIds = ["p-6", "p-1", "p-2", "p-3", "p-4", "p-5", "p-7", "p-8"];
        saveState("meets", meets);
      });
      await page.goto("/discover.html?meet=m-1");
      await page.locator(".meet-hub-tab", { hasText: "Matches" }).click();
      const fits = async () => {
        const m = await page.evaluate(() => {
          const panel = document.querySelector(".hub-gen-panel");
          const body = document.getElementById("meet-hub-body");
          return {
            panelRight: panel ? panel.getBoundingClientRect().right : 0,
            panelScroll: panel ? panel.scrollWidth - panel.clientWidth : 0,
            bodyScroll: body.scrollWidth - body.clientWidth,
            innerWidth: window.innerWidth
          };
        });
        expect(m.panelRight).toBeLessThanOrEqual(m.innerWidth + 1);
        expect(m.panelScroll).toBeLessThanOrEqual(1);
        expect(m.bodyScroll).toBeLessThanOrEqual(1);
      };
      await page.getByRole("button", { name: "Generate matches" }).click();
      await fits();
      await page.locator('[data-gen-format="preset_teams"]').click();
      await fits();
      const stepper = await page.locator(".hub-gen-stepper button").first().boundingBox();
      expect(stepper.width).toBeGreaterThanOrEqual(44);
      expect(stepper.height).toBeGreaterThanOrEqual(44);
      await page.getByRole("button", { name: "Preview schedule" }).click();
      await fits();
    });

    if (viewport.width >= 1024) {
      test("inbox shows the list and chat side by side", async ({ page }) => {
        await page.goto("/inbox.html?thread=t-6");
        await expect(page.locator("#chat-modal")).toHaveClass(/open/);
        const list = await page.locator("#thread-list").boundingBox();
        const chat = await page.locator("#chat-modal .chat-screen").boundingBox();
        expect(list).not.toBeNull();
        expect(chat).not.toBeNull();
        expect(chat.x).toBeGreaterThanOrEqual(list.x + list.width - 2);
        await expect(page.locator("#close-chat-modal")).toBeHidden();
      });
    }

    test("notification modal stays inside the viewport", async ({ page }) => {
      await page.goto("/index.html");
      await page.locator(viewport.width >= 768 ? ".side-nav-more" : "#open-popover-btn").click();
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
