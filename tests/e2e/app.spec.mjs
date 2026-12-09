import { test, expect } from "@playwright/test";

// Most flows below drive the phone UI (bottom nav). Wide-screen behaviour is
// covered separately at the bottom of this file and in responsive.spec.mjs.
test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ context }) => {
  // The app must work without the CDN. Aborting third-party requests also
  // exercises the same fallback path as a blocked network in production.
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await context.route("https://unpkg.com/**", (route) => route.abort());
  await context.route("https://*.tile.openstreetmap.org/**", (route) => route.abort());
// Fonts must degrade cleanly: block them so tests prove the system fallback works.
await context.route("https://fonts.googleapis.com/**", (route) => route.abort());
await context.route("https://fonts.gstatic.com/**", (route) => route.abort());
});

test("home boots in demo mode with the shared nav and exact notification count", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator(".floating-nav-pill")).toBeVisible();
  await expect(page.locator("#notif-count-badge")).toHaveText("5");
  await expect(page.locator("body")).toHaveAttribute("data-weclub-booted", "1");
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
  await page.locator('[data-modal="create-menu"]').click();
  await page.locator('[data-create-card="create"]').click();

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
  await page.locator('[data-modal="create-menu"]').click();
  await page.locator('[data-create-card="create"]').click();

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

test("another player profile renders in demo mode", async ({ page }) => {
  await page.goto("/profile.html?id=p-1");
  await expect(page.locator(".floating-nav-pill")).toBeVisible();
  await expect(page.locator("#profile-content .profile-hero")).toBeVisible();
  await expect(page.locator("#profile-content .profile-name")).not.toBeEmpty();
});

test("a kudos avatar opens that player's profile", async ({ page }) => {
  await page.goto("/players.html");
  const avatar = page.locator(".player-avatar[data-profile-link]").first();
  await expect(avatar).toBeVisible();
  const href = await avatar.getAttribute("href");
  expect(href).toMatch(/^profile\.html\?id=/);
  await avatar.click();
  await expect(page).toHaveURL(/profile\.html\?id=/);
  await expect(page.locator("#profile-content .profile-hero")).toBeVisible();
});

test("my profile renders the demo player with sport cards and an active avatar tab", async ({ page }) => {
  await page.goto("/profile-me.html");
  const content = page.locator("#profile-me-content");
  await expect(content).toContainText("Swenth Ash Peter Fernandez");
  await expect(content.locator(".profile-handle")).toContainText("@");
  await expect(content.locator(".pm-sport-card")).toHaveCount(1);
  await expect(content.locator(".pm-sport-card")).toContainText("Pickleball");
  await expect(content.locator(".pm-dupr-badge")).toHaveText("DUPR");
  await expect(content.locator(".pm-dupr-value")).toContainText("NR");
  await expect(content.locator(".pm-stat-pill")).toHaveCount(3);
  await expect(content.locator(".pm-stat-pill")).toContainText(["Drive", "Serve", "Returning"]);
  await expect(page.locator(".profile-nav-item.active")).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#pm-nav-avatar")).toHaveText("SF");
});

test("the menu no longer offers Edit Profile or Settings", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator("#open-popover-btn").click();
  await expect(page.locator('#popover-menu a.popover-link[href="profile-me.html"]')).toBeVisible();
  await expect(page.locator('#popover-menu [data-modal="settings"]')).toHaveCount(0);
  await expect(page.locator('#popover-menu [data-modal="profile"]')).toHaveCount(0);
});

test("my profile can be edited from the page", async ({ page }) => {
  await page.goto("/profile-me.html");
  await page.locator("#edit-profile-btn").click();
  const sheet = page.locator(".modal-overlay.open");
  await sheet.locator('input[name="name"]').fill("Test Player");
  await sheet.locator('textarea[name="bio"]').fill("Dinks all day");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#profile-me-content")).toContainText("Test Player");
  await expect(page.locator("#profile-me-content")).toContainText("Dinks all day");

  await page.locator("#edit-profile-btn").click();
  await page.locator('.modal-overlay.open input[name="name"]').fill("");
  await page.locator(".modal-overlay.open").getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".modal-overlay.open .form-error")).toContainText("Name is required");
});

test("sports can be added, edited and removed", async ({ page }) => {
  await page.goto("/profile-me.html");
  await page.locator("#add-sport-btn").click();
  let sheet = page.locator(".modal-overlay.open");
  await sheet.locator('input[name="sport"]').fill("Tennis");
  await sheet.locator('input[name="duprRating"]').fill("9");
  await sheet.getByRole("button", { name: "Add sport" }).click();
  await expect(sheet.locator(".form-error")).toContainText("between 0 and 8");
  await sheet.locator('input[name="duprRating"]').fill("3.25");
  await sheet.getByRole("button", { name: "Add sport" }).click();
  const card = page.locator(".pm-sport-card", { hasText: "Tennis" });
  await expect(card).toContainText("3.250 NR");

  await card.locator("[data-edit-sport]").click();
  sheet = page.locator(".modal-overlay.open");
  await sheet.locator('input[name="duprRank"]').fill("12th");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("3.250 12th");

  page.once("dialog", (d) => d.accept());
  await card.locator("[data-edit-sport]").click();
  await page.locator("#pm-remove-sport").click();
  await expect(page.locator(".pm-sport-card", { hasText: "Tennis" })).toHaveCount(0);
  await expect(page.locator(".pm-sport-card", { hasText: "Pickleball" })).toHaveCount(1);
});

test("a profile photo can be uploaded and removed", async ({ page }) => {
  await page.goto("/profile-me.html");
  await page.locator("#edit-avatar-btn").click();
  const sheet = page.locator(".modal-overlay.open");
  await sheet.getByRole("button", { name: "Save photo" }).click();
  await expect(sheet.locator(".form-error")).toContainText("Choose a photo first");

  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFklEQVQIW2P8z8Dwn4EIwDiqkL4KAQCl4gf/6gmx1wAAAABJRU5ErkJggg==",
    "base64"
  );
  await sheet.locator("#pm-avatar-file").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await expect(sheet.locator("#pm-avatar-preview img")).toBeVisible();
  await sheet.getByRole("button", { name: "Save photo" }).click();
  await expect(page.locator(".profile-me-hero img.profile-avatar-img")).toBeVisible();
  await expect(page.locator("#pm-nav-avatar img")).toBeVisible();

  await page.locator("#edit-avatar-btn").click();
  await page.locator("#pm-avatar-remove").click();
  await expect(page.locator(".profile-me-hero img.profile-avatar-img")).toHaveCount(0);
});

test("inbox looks like Messenger: search, chips and a full-screen chat", async ({ page }) => {
  await page.goto("/inbox.html");
  await expect(page.locator(".page-title")).toHaveText("Chats");
  await expect(page.locator("#inbox-search-input")).toBeVisible();
  const rows = page.locator("#thread-list .thread-item");
  const total = await rows.count();
  expect(total).toBeGreaterThan(1);

  await page.locator("#inbox-search-input").fill("zzzz-no-match");
  await expect(page.locator("#thread-list .page-empty")).toBeVisible();
  await page.locator("#inbox-search-input").fill("");
  await expect(rows).toHaveCount(total);

  await page.locator('[data-inbox-filter="direct"]').click();
  await expect(page.locator('[data-inbox-filter="direct"]')).toHaveClass(/active/);
  await page.locator('[data-inbox-filter="direct"]').click();

  await page.goto("/inbox.html?thread=t-6");
  await expect(page.locator("#chat-modal")).toHaveClass(/open/);
  await expect(page.locator("#close-chat-modal")).toBeVisible();
  await expect(page.locator("#send-chat-btn")).toBeDisabled();
  await page.locator("#chat-input").fill("Hello from the test");
  await expect(page.locator("#send-chat-btn")).toBeEnabled();
  await page.locator("#send-chat-btn").click();
  await expect(page.locator("#chat-messages .chat-bubble.outgoing").last()).toHaveText("Hello from the test");
  await page.locator("#close-chat-modal").click();
  await expect(page.locator("#chat-modal")).not.toHaveClass(/open/);
});

test("opening your own player id redirects to the My Profile page", async ({ page }) => {
  await page.goto("/profile.html?id=p-6");
  await expect(page).toHaveURL(/\/profile-me\.html$/);
  await expect(page.locator("#profile-me-content")).toContainText("Swenth Ash Peter Fernandez");
});

test("friend requests can be accepted from My Profile", async ({ page }) => {
  await page.goto("/profile-me.html");
  await expect(page.locator("#pm-requests-title")).toContainText("FRIEND REQUESTS (1)");
  await expect(page.locator("#pm-friends-title")).toContainText("FRIENDS (1)");
  await page.locator("[data-friend-accept]").click();
  await expect(page.locator("#pm-friends-title")).toContainText("FRIENDS (2)");
  await expect(page.locator("#pm-requests-title")).toHaveCount(0);
});

test("add friend, report and block work from a player profile", async ({ page }) => {
  await page.goto("/profile.html?id=p-3");
  const friendBtn = page.locator('[data-profile-action="friend"]');
  await expect(friendBtn).toContainText("Add friend");
  await friendBtn.click();
  await expect(friendBtn).toContainText("Requested");

  await page.locator('[data-profile-action="invite"]').click();
  await expect(page.locator(".modal-overlay.open")).toHaveCount(0);

  await page.locator("#profile-menu-btn").click();
  await page.locator('[data-profile-menu="report"]').click();
  const sheet = page.locator(".modal-overlay.open");
  await sheet.locator('select[name="reason"]').selectOption("Spam");
  await sheet.getByRole("button", { name: "Send report" }).click();
  await expect(page.locator(".modal-overlay.open")).toHaveCount(0);
  await expect(page.locator(".weclub-toast").last()).toContainText("report was sent");

  page.once("dialog", (d) => d.accept());
  await page.locator("#profile-menu-btn").click();
  await page.locator('[data-profile-menu="block"]').click();
  await expect(page.locator(".profile-blocked")).toContainText("You blocked this player");

  await page.goto("/profile-me.html");
  await expect(page.locator("#pm-blocked-title")).toContainText("BLOCKED (1)");
  await page.locator("[data-unblock]").click();
  await expect(page.locator("#pm-blocked-title")).toHaveCount(0);
});

test("a friend can be invited to one of my meets", async ({ page }) => {
  await page.goto("/profile.html?id=p-2");
  await expect(page.locator('[data-profile-action="friend"]')).toContainText("Friends");
  await page.locator('[data-profile-action="invite"]').click();
  const sheet = page.locator(".modal-overlay.open");
  await expect(sheet).toBeVisible();
  const first = sheet.locator("[data-invite-meet]").first();
  if (await first.count()) {
    await first.click();
    await expect(first).toHaveText("Invited");
  } else {
    await expect(sheet).toContainText("Join or host a meet first");
  }
});

test("a meet can be shared and added to a calendar", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // Force the copy-link path (some browsers expose the native share sheet).
  await page.addInitScript(() => { Object.defineProperty(navigator, "share", { value: undefined }); });
  await page.goto("/discover.html?meet=m-1");
  await expect(page.locator("#meet-hub-overlay")).toHaveClass(/open/);

  await page.locator("#meet-hub-share").click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(/discover\.html\?meet=m-1$/);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#meet-hub-calendar").click()
  ]);
  expect(download.suggestedFilename()).toBe("weclub-meet.ics");
});

test("an ended meet opens as a recap with standings, matches, kudos and chat", async ({ page }) => {
  await page.goto("/inbox.html");
  await page.locator(".thread-item", { hasText: "FRIDAY NIGHT LIGHTS" }).first().click();
  const overlay = page.locator("#meet-hub-overlay");
  await expect(overlay).toHaveClass(/open/);
  await expect(page.locator(".meet-hub-tab.active")).toContainText("Summary");
  await expect(page.locator(".hub-summary-tile")).toHaveCount(4);
  await expect(page.locator(".hub-summary-tile").first()).toContainText("Players");
  await expect(page.locator(".hub-standing").first()).toBeVisible();
  await expect(page.locator(".hub-mvp")).toHaveCount(1);
  await expect(page.locator(".hub-match-card")).toHaveCount(3);
  await expect(page.locator(".hub-match-winner").first()).toContainText("won");

  await page.locator('[data-goto-tab="chat"]').click();
  await expect(page.locator(".meet-hub-tab.active")).toContainText("Chat");
  await expect(page.locator("#hub-chat-messages")).toBeVisible();
});

test("meet chat looks like Messenger and sends a message", async ({ page }) => {
  await page.goto("/discover.html?meet=m-1");
  await page.locator('[data-tab="chat"], .meet-hub-tab:has-text("Chat")').first().click();
  const send = page.locator("[data-chat-send]");
  await expect(send).toBeDisabled();
  const input = page.locator("#hub-chat-input");
  await expect(input).toHaveAttribute("placeholder", "Aa");
  expect(await input.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(18);
  await input.fill("Hello meet");
  await expect(send).toBeEnabled();
  await send.click();
  const last = page.locator("#hub-chat-messages .chat-bubble.outgoing").last();
  await expect(last).toHaveText("Hello meet");
  expect(await last.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(59, 56, 242)");
  await expect(page.locator("#hub-chat-messages .chat-time").first()).toBeVisible();
});

test("a live meet still opens on Details", async ({ page }) => {
  await page.goto("/discover.html?meet=m-1");
  await expect(page.locator("#meet-hub-overlay")).toHaveClass(/open/);
  await expect(page.locator(".meet-hub-tab.active")).toContainText("Details");
  await expect(page.locator(".meet-hub-tab", { hasText: "Summary" })).toHaveCount(0);
});

async function makeOrganizer(page) {
  await page.goto("/discover.html");
  await page.evaluate(() => {
    const meets = loadState("meets", WECLUB_DATA.meets).map((m) => ({ ...m }));
    const meet = meets.find((m) => m.id === "m-1");
    meet.organizerId = "p-6";
    meet.status = "upcoming";
    meet.participantIds = ["p-6", "p-1", "p-2", "p-3", "p-4", "p-5", "p-7", "p-8"];
    saveState("meets", meets);
  });
}

async function openMatches(page) {
  await page.goto("/discover.html?meet=m-1");
  await expect(page.locator("#meet-hub-overlay")).toHaveClass(/open/);
  await page.locator(".meet-hub-tab", { hasText: "Matches" }).click();
}

test("organizer generates a schedule, enters a score, and the schedule locks", async ({ page }) => {
  await makeOrganizer(page);
  await openMatches(page);
  await expect(page.getByRole("button", { name: "Generate matches" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create custom match" })).toBeVisible();

  await page.getByRole("button", { name: "Generate matches" }).click();
  await expect(page.locator(".hub-gen-format")).toHaveCount(4);
  await page.locator('[data-gen-format="rotating"]').click();
  await expect(page.locator(".hub-gen-stepper").first()).toBeVisible();
  await page.getByRole("button", { name: "Preview schedule" }).click();
  await expect(page.locator(".hub-gen-preview-match").first()).toBeVisible();
  await expect(page.locator("#meet-hub-body")).not.toContainText("won");

  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.locator(".hub-gen-round").first()).toContainText("Round 1");
  await expect(page.locator(".hub-match-winner.is-pending").first()).toContainText("Scheduled");
  await expect(page.getByRole("button", { name: "Regenerate" })).toBeVisible();

  // Enter a real score on the first scheduled match.
  await page.locator("[data-edit-match]").first().click();
  await expect(page.locator(".hub-card-label")).toContainText("Enter match score");
  await page.locator("#mt-g1a").fill("11");
  await page.locator("#mt-g1b").fill("6");
  await page.locator("#mt-submit").click();
  await expect(page.locator(".hub-match-winner:not(.is-pending)").first()).toContainText("won");
  // A recorded score locks regeneration.
  await expect(page.getByRole("button", { name: "Regenerate" })).toHaveCount(0);
  await expect(page.locator("#meet-hub-body")).toContainText("schedule is locked");
});

test("regenerating before any score replaces the unscored matches", async ({ page }) => {
  await makeOrganizer(page);
  await openMatches(page);
  await page.getByRole("button", { name: "Generate matches" }).click();
  await page.locator('[data-gen-format="singles"]').click();
  await page.getByRole("button", { name: "Preview schedule" }).click();
  await page.getByRole("button", { name: "Confirm and save" }).click();
  const before = await page.locator(".hub-match-card").count();
  expect(before).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Regenerate" }).click();
  await expect(page.locator(".hub-gen-panel")).toContainText("Singles");
  await page.getByRole("button", { name: "Preview schedule" }).click();
  await expect(page.locator(".hub-kudos-hint").first()).toContainText("replaced");
  await page.getByRole("button", { name: "Replace unscored matches" }).click();
  await expect(page.locator(".hub-match-card")).toHaveCount(before);
});

test("preset teams and ladder previews work, and custom match still opens", async ({ page }) => {
  await makeOrganizer(page);
  await openMatches(page);
  await page.getByRole("button", { name: "Generate matches" }).click();
  await page.locator('[data-gen-format="preset_teams"]').click();
  await expect(page.locator(".hub-gen-team")).toHaveCount(4);
  await page.getByRole("button", { name: "Preview schedule" }).click();
  await expect(page.locator(".hub-gen-preview-match").first()).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await page.locator('[data-gen-format="ladder"]').click();
  await page.getByRole("button", { name: "Preview schedule" }).click();
  await expect(page.locator(".hub-gen-preview")).toContainText("Round 1");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Create custom match" }).click();
  await expect(page.locator("#match-form")).toBeVisible();
});

test("participants see no generation controls", async ({ page }) => {
  await page.goto("/discover.html?meet=m-1");
  await page.locator(".meet-hub-tab", { hasText: "Matches" }).click();
  await expect(page.getByRole("button", { name: "Generate matches" })).toHaveCount(0);
  await expect(page.locator("[data-gen-open]")).toHaveCount(0);
});

test.describe("desktop layout", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("sidebar replaces the bottom nav and More opens the menu", async ({ page }) => {
    await page.goto("/index.html");
    await expect(page.locator(".side-nav")).toBeVisible();
    await expect(page.locator(".floating-nav-pill")).toBeHidden();
    await expect(page.locator(".side-nav-item.active")).toHaveText(/Home/);
    await page.locator(".side-nav-more").click();
    await expect(page.locator("#popover-menu")).toHaveClass(/open/);
    await expect(page.locator('#popover-menu a.popover-link[href="profile-me.html"]')).toBeVisible();
  });

  test("sidebar links navigate and mark the current page", async ({ page }) => {
    await page.goto("/index.html");
    await page.locator('.side-nav-item[href="inbox.html"]').click();
    await expect(page).toHaveURL(/inbox\.html/);
    await expect(page.locator(".side-nav-item.active")).toHaveText(/Chats/);
  });
});

test("profile photos show in people, the meet hub, the meet chat and the nav menu", async ({ page }) => {
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==";
  await page.goto("/players.html");
  await page.evaluate((url) => {
    const players = loadState("players", WECLUB_DATA.players).map((p) => (p.id === "p-1" || p.id === "p-6" ? { ...p, avatarUrl: url } : p));
    saveState("players", players);
  }, PNG);

  // People list
  await page.reload();
  await expect(page.locator(`.player-card[data-player="p-1"] .wc-avatar img`)).toBeVisible();
  // A player without a photo still shows initials
  await expect(page.locator(`.player-card[data-player="p-2"] .wc-avatar`)).not.toHaveClass(/has-photo/);

  // Meet hub participants (seed m-1 with p-1 and me)
  await makeOrganizer(page);
  await page.goto("/discover.html?meet=m-1");
  await page.locator(".meet-hub-tab", { hasText: "Participants" }).click();
  await expect(page.locator("#meet-hub-body .hub-avatar.has-photo img").first()).toBeVisible();

  // Nav popover shows my own photo
  await page.goto("/index.html");
  await page.locator(".popover-avatar").first().waitFor({ state: "attached" });
  await expect(page.locator(".popover-avatar.has-photo")).toHaveCount(1);
});

test("organizer ends a meet now and the hub switches to the recap", async ({ page }) => {
  await makeOrganizer(page);
  await page.goto("/discover.html?meet=m-1");
  await expect(page.locator("#meet-hub-overlay")).toHaveClass(/open/);
  const endBtn = page.locator("[data-end-meet]");
  await expect(endBtn).toHaveText("End meet");
  await endBtn.click();
  await expect(endBtn).toHaveText("Tap again to end");
  await endBtn.click();
  await expect(page.locator(".meet-hub-tab.active")).toContainText("Summary");
  await page.locator('.meet-hub-tab', { hasText: "Details" }).click();
  await expect(page.locator("[data-end-meet]")).toHaveCount(0);
  await expect(page.locator("[data-cancel-meet]")).toHaveCount(0);
});

test("a participant never sees End meet", async ({ page }) => {
  await page.goto("/discover.html?meet=m-1");
  await expect(page.locator("#meet-hub-overlay")).toHaveClass(/open/);
  await expect(page.locator("[data-end-meet]")).toHaveCount(0);
});

test("highlights and primary buttons use the brand blue", async ({ page }) => {
  const BLUE = "rgb(59, 56, 242)";
  await page.goto("/index.html");
  const bg = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg(".filter-pill.active")).toBe(BLUE);
  expect(await bg(".nav-item.active, .side-nav-item.active")).not.toBe("rgb(34, 201, 115)");
  await page.goto("/discover.html");
  expect(await bg(".date-pill.active")).toBe(BLUE);
  await page.goto("/discover.html?meet=m-1");
  await page.locator('[data-goto-tab="chat"], .meet-hub-tab:has-text("Chat")').first().click();
  expect(await bg("[data-chat-send]")).not.toBe("rgb(34, 201, 115)");
});

test("an ended meet shows in My history, in Statistics, and with a red ribbon", async ({ page }) => {
  await makeOrganizer(page);
  await page.goto("/discover.html?meet=m-1");
  await expect(page.locator("#meet-hub-overlay")).toHaveClass(/open/);
  await page.locator("[data-end-meet]").click();
  await page.locator("[data-end-meet]").click();
  await expect(page.locator(".meet-hub-tab.active")).toContainText("Summary");
  await expect(page.locator("#meet-hub-sub .meet-ribbon")).toHaveClass(/is-ended/);

  await page.goto("/index.html");
  await page.locator("#open-popover-btn").click();
  await page.locator('[data-modal="history"]').click();
  await expect(page.locator(".history-item").first()).toBeVisible();
  await expect(page.locator(".history-item .meet-ribbon.is-ended").first()).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/index.html");
  await page.locator("#open-popover-btn").click();
  await page.locator('[data-modal="stats"]').click();
  const played = page.locator(".stats-cell", { hasText: "Meets played" }).locator(".stats-value");
  await expect(played).not.toHaveText("0");
});

test("discover cards carry a status ribbon (blue = open)", async ({ page }) => {
  await page.goto("/discover.html");
  const ribbon = page.locator(".meet-card .meet-ribbon").first();
  await expect(ribbon).toBeVisible();
  await expect(ribbon).toHaveClass(/is-open/);
  expect(await ribbon.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(59, 56, 242)");
});

test("inbox chat: react, undo, remove for you and for everyone", async ({ page }) => {
  await page.goto("/inbox.html?thread=t-6");
  await expect(page.locator("#chat-modal")).toHaveClass(/open/);
  await page.locator("#chat-input").fill("react to me");
  await page.locator("#send-chat-btn").click();
  const mine = page.locator("#chat-messages .chat-row.outgoing", { hasText: "react to me" });
  await expect(mine).toBeVisible();

  // Right-click opens the same menu that long-press opens on phones.
  await mine.locator(".chat-bubble").click({ button: "right" });
  await expect(page.locator(".chat-action-menu .chat-react-pick")).toHaveCount(6);
  await page.locator('.chat-react-pick[data-pick="love"]').click();
  const chip = mine.locator('.chat-react-chip[data-react-chip="love"]');
  await expect(chip).toBeVisible();
  await expect(chip).toHaveClass(/is-mine/);

  // Tapping your own chip undoes it.
  await chip.click();
  await expect(mine.locator(".chat-react-chip")).toHaveCount(0);

  // Remove for everyone needs a second tap.
  await mine.locator(".chat-bubble").click({ button: "right" });
  await page.locator('[data-act="remove-all"]').click();
  await expect(page.locator('[data-act="remove-all"]')).toContainText("Tap again");
  await page.locator('[data-act="remove-all"]').click();
  await expect(page.locator("#chat-messages .chat-bubble.is-removed", { hasText: "You removed a message" })).toBeVisible();
});

test("meet chat: actions menu and remove for you", async ({ page }) => {
  await page.goto("/discover.html?meet=m-1");
  await page.locator(".meet-hub-tab", { hasText: "Chat" }).click();
  await page.locator("#hub-chat-input").fill("meet hello");
  await page.locator("[data-chat-send]").click();
  const row = page.locator("#hub-chat-messages .chat-row.outgoing", { hasText: "meet hello" });
  await expect(row).toBeVisible();
  await row.hover();
  await row.locator("[data-msg-more]").click();
  await page.locator('.chat-react-pick[data-pick="haha"]').click();
  await expect(row.locator('.chat-react-chip[data-react-chip="haha"]')).toBeVisible();

  await row.locator(".chat-bubble").click({ button: "right" });
  await page.locator('[data-act="remove-me"]').click();
  await expect(page.locator("#hub-chat-messages .chat-row", { hasText: "meet hello" })).toHaveCount(0);
});

test("desktop menu: archive and mute a chat from the 3 dots", async ({ page }) => {
  await page.goto("/inbox.html");
  const rows = page.locator("#thread-list .thread-item");
  const total = await rows.count();
  const first = rows.first();
  const title = (await first.locator(".thread-title").innerText()).trim();

  await first.hover();
  await first.locator("[data-thread-more]").click();
  await page.locator('.thread-menu [data-thread-act="mute"]').click();
  await expect(rows.first().locator(".muted-icon")).toBeVisible();
  await expect(rows.first().locator(".unread-dot")).toHaveCount(0);

  await rows.first().hover();
  await rows.first().locator("[data-thread-more]").click();
  await page.locator('.thread-menu [data-thread-act="archive"]').click();
  await expect(rows).toHaveCount(total - 1);

  await page.locator('[data-inbox-filter="archived"]').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator(".thread-title")).toHaveText(title);
  await rows.first().hover();
  await rows.first().locator("[data-thread-more]").click();
  await page.locator('.thread-menu [data-thread-act="archive"]').click();
  await expect(page.locator("#thread-list .page-empty")).toBeVisible();
});

test("phone: swipe a chat left to reveal Mute and Archive", async ({ page }) => {
  await page.goto("/inbox.html");
  const row = page.locator("#thread-list .thread-item").first();
  const box = await row.boundingBox();
  await row.evaluate((el, b) => {
    const fire = (type, x) => el.dispatchEvent(new PointerEvent(type, { pointerType: "touch", pointerId: 7, bubbles: true, clientX: x, clientY: b.y + 20 }));
    fire("pointerdown", b.x + b.width - 20);
    fire("pointermove", b.x + b.width - 60);
    fire("pointermove", b.x + b.width - 160);
    fire("pointerup", b.x + b.width - 200);
  }, box);
  await expect(row.locator("xpath=..")).toHaveClass(/is-open/);
  const archive = page.locator('.thread-swipe.is-open [data-thread-act="archive"]');
  await expect(archive).toBeVisible();
  await archive.click();
  await page.locator('[data-inbox-filter="archived"]').click();
  await expect(page.locator("#thread-list .thread-item")).toHaveCount(1);
});

test("plus button offers meet, competition and club", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator("#open-popover-btn").click();
  await page.locator('[data-modal="create-menu"]').click();
  await expect(page.locator(".create-card")).toHaveCount(3);
  await expect(page.locator(".create-card").nth(2)).toContainText("Get your members or friends together all in one place.");

  await page.locator('[data-create-card="create-competition"]').click();
  await expect(page.locator(".create-soon")).toContainText("coming soon");
  await page.locator(".create-back").click();

  await page.locator('[data-create-card="create-club"]').click();
  await page.locator("#cc-name").fill("E2E Dinkers");
  await page.locator("#cc-submit").click();
  await page.waitForURL(/club\.html\?id=/);
  await expect(page.locator("body")).toContainText("E2E Dinkers");
});

test("settings: home city and radius persist; Discover still starts on any distance", async ({ page }) => {
  await page.goto("/settings.html");
  await expect(page.locator(".page-title")).toHaveText("Settings");
  for (const t of ["Account", "Location", "Help"]) {
    await expect(page.locator(".settings-card h2", { hasText: t })).toBeVisible();
  }
  await expect(page.locator(".settings-card h2", { hasText: "Dark mode" })).toHaveCount(0);
  await expect(page.locator("#logout-btn")).toBeVisible();

  await page.locator("#loc-city").selectOption("Cebu City");
  await page.locator("#loc-radius").selectOption("10");
  await page.locator("#loc-save").click();
  await expect(page.locator("#location-line")).toContainText("Cebu City");
  await page.reload();
  await expect(page.locator("#loc-city")).toHaveValue("Cebu City");

  // A saved home city never hides meets on its own: Discover starts on "Any distance".
  await page.goto("/discover.html");
  await expect(page.locator('select[aria-label="Distance"]')).toHaveValue("0");

  await page.goto("/settings.html");
  await page.locator("#pw-new").fill("abc");
  await page.locator("#pw-submit").click();
  await expect(page.locator("#pw-msg")).toContainText("at least 6");
});

test("a chat opens at once and fills in when its messages arrive", async ({ page }) => {
  await page.goto("/inbox.html");
  await page.evaluate(() => {
    const real = window.DB.getThreadMessages.bind(window.DB);
    window.DB.getThreadMessages = (id) => new Promise((r) => setTimeout(() => real(id).then(r), 1500));
  });
  await page.locator('#thread-list .thread-item[data-thread="t-6"]').click();
  await expect(page.locator("#chat-modal")).toHaveClass(/open/, { timeout: 400 });
  await expect(page.locator("#chat-messages .wc-skel").first()).toBeVisible({ timeout: 400 });
  await expect(page.locator("#chat-messages .chat-row").first()).toBeVisible({ timeout: 5000 });
});

test("discover: a saved home city never hides meets; hidden ones are explained", async ({ page }) => {
  await page.goto("/settings.html");
  await page.locator("#loc-city").selectOption("Cebu City");
  await page.locator("#loc-radius").selectOption("5");
  await page.locator("#loc-save").click();

  await page.goto("/discover.html");
  const select = page.locator('select[aria-label="Distance"]');
  await expect(select).toHaveValue("0");
  await expect(page.locator("#meets-container .filters-note")).toHaveCount(0);

  await page.locator('[data-modal-filter], .date-filter-btn').first().click();
  await select.selectOption("5");
  await page.locator("#reset-filters-btn").click();
  await expect(select).toHaveValue("0");
});

test("my schedule lists a joined meet and can add it to a calendar", async ({ page }) => {
  await page.goto("/discover.html");
  await page.locator(".meet-card").first().click();
  const join = page.locator("#toggle-join-meet-btn");
  if ((await join.innerText()).trim() === "Join Meet") await join.click();
  await page.goto("/index.html");
  await page.locator("#open-popover-btn").click();
  await page.locator('[data-modal="schedule"]').click();
  await expect(page.locator(".schedule-row").first()).toBeVisible();
  const download = page.waitForEvent("download");
  await page.locator("[data-schedule-ics]").first().click();
  expect((await download).suggestedFilename()).toMatch(/\.ics$/);
});

test("organizer approves a join request from the Meet Hub", async ({ page }) => {
  await page.goto("/discover.html");
  const id = await page.evaluate(async () => {
    const d = new Date(Date.now() + 86400000);
    const date = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const meet = await window.DB.createMeet({ title: "Gated game", date, startTime: "18:00", endTime: "20:00", maxPlayers: 8, joinMode: "approval" });
    localStorage.setItem("weclub_v3_joinRequests", JSON.stringify([{ meetId: meet.id, playerId: "p-3", status: "pending" }]));
    return meet.id;
  });
  await page.evaluate((meetId) => window.MeetHub.open(meetId), id);
  await expect(page.locator(".hub-requests")).toBeVisible();
  await expect(page.locator("[data-request-row]")).toHaveCount(1);
  await page.locator("[data-request-approve]").click();
  await expect(page.locator(".hub-requests .hub-empty")).toContainText("No pending requests");
  await page.locator("#hub-announce-input").fill("Bring water");
  await page.locator("[data-announce]").click();
  await expect(page.locator(".hub-announce")).toBeVisible();
});

test("report a message from the chat menu and dismiss it in the admin queue", async ({ page }) => {
  await page.goto("/inbox.html?thread=t-1");
  await expect(page.locator("#chat-modal")).toHaveClass(/open/);
  const incoming = page.locator("#chat-messages .chat-row.incoming .chat-bubble").first();
  await incoming.click({ button: "right" });
  await page.locator('[data-act="report"]').click();
  await page.locator('.modal-sheet select[name="reason"]').selectOption("Spam");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.locator('select[name="reason"]')).toHaveCount(0);

  await page.goto("/admin.html");
  await expect(page.locator(".report-card")).toHaveCount(1);
  await page.locator('[data-act="dismiss"]').click();
  await expect(page.locator("#report-list")).toContainText("No open reports");
});

test("send a photo in an inbox chat and open it full size", async ({ page }) => {
  await page.goto("/inbox.html?thread=t-6");
  await expect(page.locator("#chat-modal")).toHaveClass(/open/);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.locator("#chat-file").setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: png });
  const img = page.locator("#chat-messages .chat-image").last();
  await expect(img).toBeVisible();
  await img.click();
  await expect(page.locator(".chat-lightbox img")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".chat-lightbox")).toHaveCount(0);
});

test("service worker registers and serves the app offline", async ({ page, context }) => {
  await page.goto("/index.html?sw=1");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const manifest = await page.evaluate(() => fetch("manifest.webmanifest").then((r) => r.json()));
  expect(manifest.short_name).toBe("WeClub");
  await context.setOffline(true);
  await page.goto("/settings.html?sw=1");
  await expect(page.locator(".page-title")).toHaveText("Settings");
  await page.goto("/never-visited-page.html?sw=1").catch(() => {});
  await context.setOffline(false);
});
