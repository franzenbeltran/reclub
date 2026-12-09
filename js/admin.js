/* Admin report queue. Only admins can load it (enforced in the database). */
(function () {
  "use strict";
  if (!document.body || document.body.dataset.page !== "admin") return;

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  const TYPE_LABEL = { message: "Message", meet: "Meet", player: "Player", post: "Post" };
  let status = "open";

  async function paint() {
    const list = document.getElementById("report-list");
    let rows = [];
    try { rows = await window.DB.listReportsAdmin(status); }
    catch (e) {
      list.innerHTML = `<p class="settings-note">${esc(/admins only/i.test(e.message || "") ? "This page is for admins only." : (e.message || "Could not load reports."))}</p>`;
      return;
    }
    if (!rows.length) { list.innerHTML = `<p class="settings-note">No ${status === "open" ? "open " : ""}reports.</p>`; return; }
    list.innerHTML = rows.map((r) => {
      const open = r.status === "open";
      const canRemove = r.type === "message" || r.type === "post";
      return `<section class="settings-card report-card" data-report="${esc(r.id)}">
        <div class="report-head"><strong>${esc(TYPE_LABEL[r.type] || r.type)}</strong><span class="report-status is-${esc(r.status)}">${esc(r.status)}</span></div>
        <p class="report-preview">${esc(r.preview || "(no preview)")}</p>
        <p class="settings-note">Reason: ${esc(r.reason)}${r.details ? " · " + esc(r.details) : ""}<br>Reported by ${esc(r.reporterName)}</p>
        ${open ? `<div class="settings-actions">
          <button type="button" class="secondary-btn" data-act="dismiss">Dismiss</button>
          ${canRemove ? `<button type="button" class="primary-btn" data-act="remove_content">Remove content</button>` : ""}
          ${r.type === "meet" ? `<button type="button" class="primary-btn" data-act="cancel_meet">Cancel meet</button>` : ""}
        </div>` : ""}
      </section>`;
    }).join("");
  }

  document.addEventListener("DOMContentLoaded", function () {
    paint();
    document.querySelectorAll(".admin-tab").forEach((b) => b.addEventListener("click", () => {
      status = b.dataset.status;
      document.querySelectorAll(".admin-tab").forEach((x) => x.classList.toggle("active", x === b));
      paint();
    }));
    document.getElementById("report-list").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-act]");
      const card = e.target.closest("[data-report]");
      if (!btn || !card) return;
      btn.disabled = true;
      try {
        await window.DB.adminActionReport(card.dataset.report, btn.dataset.act);
        if (window.showToast) window.showToast("Done.");
      } catch (err) {
        if (window.showToast) window.showToast(err.message || "Could not do that.", "error");
      }
      paint();
    });
  });
})();
