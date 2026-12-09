/* Report a message, meet or player. Needs js/sheet.js and window.DB. */
(function () {
  "use strict";

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* open({ type: "message"|"meet"|"player", id, label, preview }) */
  function open(opts) {
    const o = opts || {};
    if (!window.WeClubSheet || !window.DB) return null;
    const reasons = (window.DB.REPORT_REASONS || ["Spam", "Harassment", "Inappropriate content", "Fake profile", "Other"])
      .map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join("");
    const title = o.type === "message" ? "Report message" : o.type === "meet" ? "Report meet" : "Report player";
    return window.WeClubSheet.open({
      title,
      submitLabel: "Send report",
      body: `
        ${o.label ? `<p class="report-target">${esc(o.label)}</p>` : ""}
        <label class="stack-field">Reason
          <select class="text-input" name="reason">${reasons}</select></label>
        <label class="stack-field">Details (optional)
          <textarea class="text-area" name="details" rows="3" maxlength="500" placeholder="Tell us what happened"></textarea></label>`,
      onSubmit: async (data, close) => {
        await window.DB.reportTarget({ type: o.type, id: o.id, reason: data.reason, details: data.details, preview: o.preview });
        close();
        if (window.showToast) window.showToast("Thanks, your report was sent.");
      }
    });
  }

  window.WeClubReport = { open };
})();
