/* Settings page: account, theme, location, help, log out. */
(function () {
  "use strict";
  if (!document.body || document.body.dataset.page !== "settings") return;

  function $(id) { return document.getElementById(id); }
  function show(el, msg, ok) {
    el.textContent = msg || "";
    el.hidden = !msg;
    el.classList.toggle("is-ok", !!ok);
  }

  document.addEventListener("DOMContentLoaded", function () {
    var DB = window.DB;
    var isReal = !!(DB && DB.isSupabase());

    /* Account */
    var line = $("account-line");
    var session = isReal && DB.state.session;
    line.textContent = session && session.user && session.user.email
      ? "Signed in as " + session.user.email
      : "Local demo mode. Your data stays on this device.";
    $("password-form").addEventListener("submit", async function (e) {
      e.preventDefault();
      var msg = $("pw-msg"), btn = $("pw-submit");
      var pw = $("pw-new").value, again = $("pw-confirm").value;
      show(msg, "");
      if (pw.length < 6) return show(msg, "Password must be at least 6 characters.");
      if (pw !== again) return show(msg, "The two passwords do not match.");
      if (!isReal) return show(msg, "Passwords only apply when you are signed in to a WeClub account.");
      btn.disabled = true;
      try {
        await DB.updatePassword(pw);
        $("pw-new").value = ""; $("pw-confirm").value = "";
        show(msg, "Password changed.", true);
      } catch (err) {
        show(msg, err.message || "Could not change the password.");
      } finally { btn.disabled = false; }
    });

    /* Install app */
    function paintInstall() {
      var card = $("install-card");
      var st = window.WeClubPWA ? window.WeClubPWA.state() : "unsupported";
      card.hidden = st === "installed" || st === "unsupported";
      $("install-btn").hidden = st !== "available";
      if (st === "ios") $("install-note").textContent = "On iPhone or iPad: tap the Share button, then Add to Home Screen.";
    }
    $("install-btn").addEventListener("click", function () { window.WeClubPWA.install(); });
    document.addEventListener("weclub:pwa-state", paintInstall);
    paintInstall();

    /* Blocked players */
    async function paintBlocked() {
      var box = $("blocked-list");
      var list = [];
      try { list = await DB.listBlocked(); } catch (e) { box.innerHTML = '<p class="settings-note">Could not load your blocked list.</p>'; return; }
      if (!list.length) { box.innerHTML = '<p class="settings-note">You have not blocked anyone.</p>'; return; }
      box.innerHTML = list.map(function (p) {
        return '<div class="blocked-row"><span>' + String(p.name).replace(/</g, "&lt;") + '</span><button type="button" class="secondary-btn" data-unblock="' + p.id + '">Unblock</button></div>';
      }).join("");
    }
    $("blocked-list").addEventListener("click", async function (e) {
      var b = e.target.closest("[data-unblock]");
      if (!b) return;
      b.disabled = true;
      try { await DB.unblockPlayer(b.dataset.unblock); } catch (err) { if (window.showToast) window.showToast(err.message || "Could not unblock.", "error"); }
      paintBlocked();
    });
    paintBlocked();

    /* Location: home city and search radius */
    var L = window.WeClubLocation;
    var citySel = $("loc-city"), radiusSel = $("loc-radius"), locLine = $("location-line"), clearBtn = $("loc-clear");
    citySel.innerHTML = '<option value="">Not set</option>' + L.cities().map(function (c) {
      return '<option value="' + c.name + '">' + c.name + "</option>";
    }).join("");
    function paintLocation() {
      var loc = L.get();
      citySel.value = loc ? loc.city : "";
      radiusSel.value = String(loc ? loc.radiusKm : 20);
      locLine.textContent = loc ? "Home: " + loc.city + ", within " + loc.radiusKm + " km." : "Not set.";
      clearBtn.hidden = !loc;
    }
    $("loc-save").addEventListener("click", function () {
      var msg = $("loc-msg");
      show(msg, "");
      if (!citySel.value) return show(msg, "Pick a home city first.");
      try { L.set(citySel.value, Number(radiusSel.value)); paintLocation(); show(msg, "Location saved.", true); }
      catch (err) { show(msg, err.message); }
    });
    clearBtn.addEventListener("click", function () { L.clear(); paintLocation(); show($("loc-msg"), ""); });
    paintLocation();

    /* Log out */
    $("logout-btn").addEventListener("click", async function () {
      if (isReal) {
        try { await DB.signOut(); } catch (e) { console.error(e); }
        location.replace("login.html");
        return;
      }
      if (window.showToast) window.showToast("Local demo mode. There is no account to log out of.");
    });
  });
})();
