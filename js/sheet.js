/* =========================================================
   WeClub Web App - Shared bottom-sheet form helper
   window.WeClubSheet.open({ title, body, submitLabel, onSubmit, extra })
   Used by My Profile and the player profile (report / invite sheets).
   ========================================================= */
(function () {
  "use strict";

  /* Opens a bottom sheet with a form. onSubmit(formData) may throw; its
     message is shown inline and the sheet stays open. */
  function openSheet({ title, body, submitLabel, onSubmit, extra }) {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay open";
    overlay.innerHTML = `<div class="modal-sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-header"><h2 class="modal-title">${escapeHtml(title)}</h2>
        <button type="button" class="icon-btn" data-sheet-close aria-label="Close">${wcIcon("x", { size: 20 })}</button></div>
      <form class="stack-form" novalidate>
        ${body}
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="primary-btn">${escapeHtml(submitLabel)}</button>
        ${extra || ""}
      </form>
    </div>`;
    const opener = document.activeElement;
    document.body.appendChild(overlay);
    document.body.classList.add("has-open-overlay");
    const form = overlay.querySelector("form");
    const errorEl = overlay.querySelector(".form-error");
    const close = () => {
      overlay.remove();
      document.body.classList.remove("has-open-overlay");
      document.removeEventListener("keydown", onKey);
      if (opener && opener.isConnected && typeof opener.focus === "function") opener.focus();
    };
    const onKey = (e) => {
      if (e.key === "Escape") { close(); return; }
      if (e.key !== "Tab") return;
      // Keep keyboard focus inside the sheet.
      const items = Array.from(overlay.querySelectorAll("button, input, select, textarea, [href]"))
        .filter((el) => !el.disabled && !el.hidden && el.type !== "hidden" && el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    overlay.querySelector("[data-sheet-close]").addEventListener("click", close);
    const first = form.querySelector("input, select, textarea");
    if (first) first.focus();
    const submitBtn = form.querySelector('button[type="submit"]');
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      submitBtn.disabled = true;
      try {
        await onSubmit(Object.fromEntries(new FormData(form).entries()), close);
      } catch (err) {
        errorEl.textContent = (err && err.message) || "Something went wrong.";
        errorEl.hidden = false;
        submitBtn.disabled = false;
      }
    });
    return { overlay, form, close };
  }


  window.WeClubSheet = { open: openSheet };
})();
