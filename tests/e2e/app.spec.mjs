import { test, expect } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  // The app must work without the CDN. Aborting third-party requests also
  // exercises the same fallback path as a blocked network in production.
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await context.route("https://unpkg.com/**", (route) => route.abort());
  await context.route("https://*.tile.openstreetmap.org/**", (route) => route.abort());
});

test("home boots in demo mode with the shared nav and exact notification count", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator(".floating-nav-pill")).toBeVisible();
  await expect(page.locator("#notif-count-badge")).toHaveText("5");
  await expect(page.locator("body")).toHaveAttribute("data-reclub-booted", "1");
});

test("notification popover marks all as read and hides the badge", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator("#open-popover-btn").click();
  await page.locator('[data-modal="notifications"]').click();
  await expect(page.locator("#notif-list .notification-item")).toHaveCount(5);

  await page.locator("#mark-all-notifs").click();
  await expect(page.locator("#notif-list .notification-item.unread")).toHaveCount(0);
  await expect(page.locator("#notif-count-badge")).toBeHidden();

  await page.locator("#clear-read-notifs").click();
  await expect(page.locator("#clear-read-notifs")).toHaveText("Tap again to clear read");
  await page.locator("#clear-read-notifs").click();
  await expect(page.locator("#notif-list .notification-item")).toHaveCount(0);
});

test("notification deep link navigates to the linked meet", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator("#open-popover-btn").click();
  await page.locator('[data-modal="notifications"]').click();
  await page.locator('[data-notification-id="n-1"]').click();
  await expect(page).toHaveURL(/discover\.html/);
  await expect(page.locator("#meet-hub-overlay")).toHaveClass(/open/);
});

test("club page joins and leaves a club", async ({ page }) => {
  await page.goto("/club.html?id=c-mad");
  await expect(page.locator(".club-hero-title")).toHaveText("Mad Lads Pickleball");
  const btn = page.locator("#club-join-btn");
  await expect(btn).toHaveText("Leave club");
  await btn.click();
  await expect(btn).toHaveText("Join club");
  await btn.click();
  await expect(btn).toHaveText("Leave club");
});

test("venue detail links to its club and filters discover", async ({ page }) => {
  await page.goto("/venue.html?id=v-mad");
  await expect(page.locator(".venue-hero-title")).toHaveText("Mad Lads Pickleball");
  await expect(page.locator(".venue-hero-club")).toHaveAttribute("href", "club.html?id=c-mad");

  await page.goto("/discover.html?venue=v-mad");
  await expect(page.locator("#venue-filter-bar")).toBeVisible();
  await expect(page.locator("#venue-filter-name")).toHaveText("Mad Lads Pickleball");
  await page.locator("#venue-filter-clear").click();
  await expect(page.locator("#venue-filter-bar")).toBeHidden();
  await expect(page).toHaveURL(/\/discover\.html$/);
});

test("venue deep link opens map mode and keeps the venue filter", async ({ page }) => {
  await page.goto("/discover.html?venue=v-mad&view=map");
  await expect(page.locator("#venue-filter-bar")).toBeVisible();
  await expect(page.locator("#discover-map-view")).toBeVisible();
  await expect(page.locator("#map-view-btn")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/venue=v-mad/);
  await expect(page).toHaveURL(/view=map/);
});

test("create meet loads club and venue pickers", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator("#open-popover-btn").click();
  await page.locator('[data-modal="create"]').click();

  const clubPicker = page.locator("#cm-club-picker");
  await expect(clubPicker).toBeEnabled();
  await expect(clubPicker.locator("option").first()).toHaveText("Community meet (no club)");
  await expect(clubPicker.locator('option[value="c-rally"]')).toHaveCount(1);

  const venuePicker = page.locator("#cm-venue-picker");
  await expect(venuePicker.locator('option[value="v-rally"]')).toHaveCount(1);
});

test("creating a meet stores the picked club", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator("#open-popover-btn").click();
  await page.locator('[data-modal="create"]').click();

  await page.locator("#cm-title").fill("Picker regression meet");
  await page.locator("#cm-club-picker").selectOption("c-rally");
  await page.locator("#cm-venue-picker").selectOption("v-rally");

  await Promise.all([
    page.waitForURL(/discover\.html/),
    page.locator("#cm-submit").click()
  ]);

  const card = page.locator(".meet-card", { hasText: "Picker regression meet" });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("The Rally Point Club");
});

test("meet deep link opens the hub and cleans the URL", async ({ page }) => {
  await page.goto("/discover.html?meet=m-6");
  await expect(page.locator("#meet-hub-overlay")).toHaveClass(/open/);
  await expect(page).toHaveURL(/\/discover\.html$/);
});

test("feed and inbox deep links open their target and clean the URL", async ({ page }) => {
  await page.goto("/feed.html?post=post-2");
  await expect(page.locator("#comment-modal")).toHaveClass(/open/);
  await expect(page).toHaveURL(/\/feed\.html$/);

  await page.goto("/inbox.html?thread=t-6");
  await expect(page.locator("#chat-modal")).toHaveClass(/open/);
  await expect(page).toHaveURL(/\/inbox\.html$/);
});

test("profile page shows the real-mode state in demo", async ({ page }) => {
  await page.goto("/profile.html?id=p-1");
  await expect(page.locator(".floating-nav-pill")).toBeVisible();
  await expect(page.locator("#profile-content")).toContainText("Profiles need Supabase mode");
});

test("a kudos avatar opens that player's profile", async ({ page }) => {
  await page.goto("/players.html");
  const avatar = page.locator(".player-avatar[data-profile-link]").first();
  await expect(avatar).toBeVisible();
  const href = await avatar.getAttribute("href");
  expect(href).toMatch(/^profile\.html\?id=/);
  await avatar.click();
  await expect(page).toHaveURL(/profile\.html\?id=/);
  await expect(page.locator("#profile-content")).toContainText("Profiles need Supabase mode");
});
