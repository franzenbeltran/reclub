/* =========================================================
   Reclub Web App - Auth compatibility shim
   The dedicated login.html page is the single auth entry point.
   This file stays for older links that call ReclubAuth.open().
   ========================================================= */
(function () {
  "use strict";

  window.ReclubAuth = {
    open() {
      const next = encodeURIComponent(
        (location.pathname.split("/").pop() || "index.html") + location.search + location.hash
      );
      location.href = "login.html?next=" + next;
    },
    async requireAuth() {
      if (!window.DB?.isSupabase()) return true; // demo mode
      const session = await window.DB.getSession();
      if (session) {
        await window.DB.getCurrentPlayer();
        return true;
      }
      this.open();
      return false;
    }
  };
})();
