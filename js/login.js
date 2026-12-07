/* =========================================================
   Reclub Web App - Login / Registration page controller
   ========================================================= */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  /* Only allow same-origin app pages as post-login destinations. */
  function safeNext() {
    const raw = params.get("next");
    if (!raw) return "index.html";
    try {
      const url = new URL(raw, location.href);
      if (url.origin !== location.origin) return "index.html";
      const file = (url.pathname.split("/").pop() || "").toLowerCase();
      if (!/^[a-z0-9_-]+\.html$/.test(file)) return "index.html";
      if (file === "login.html") return "index.html";
      return file + url.search + url.hash;
    } catch (e) {
      return "index.html";
    }
  }

  const next = safeNext();

  let pendingEmail = "";

  const COPY = {
    login: {
      title: "Welcome back",
      subtitle: "Sign in to join meets, give kudos, and chat with your club."
    },
    register: {
      title: "Join Reclub",
      subtitle: "Create your player profile and start playing in under a minute."
    }
  };

  /* ---------------- UI helpers ---------------- */

  function showMsg(text, isError) {
    const el = $("auth-message");
    if (!el) return;
    el.textContent = text || "";
    el.className = "auth-message " + (isError ? "error" : "success");
    el.hidden = !text;
  }

  function clearMsg() { showMsg(""); }

  function showDemoNotice() {
    const el = $("auth-message");
    if (!el) return;
    el.className = "auth-message error";
    el.hidden = false;
    el.innerHTML =
      'Supabase is not configured. <a href="index.html" class="auth-inline-link">Continue in demo mode &rarr;</a>';
  }

  function setTab(tab) {
    const isRegister = tab === "register";

    document.querySelectorAll("[data-auth-tab]").forEach((b) => {
      const active = b.dataset.authTab === tab;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });

    $("auth-tabs").classList.toggle("is-register", isRegister);
    $("auth-title").textContent = COPY[tab].title;
    $("auth-subtitle").textContent = COPY[tab].subtitle;

    $("login-panel").style.display = isRegister ? "none" : "flex";
    $("register-panel").style.display = isRegister ? "flex" : "none";
    $("verify-panel").style.display = "none";
    $("reset-panel").style.display = "none";
    $("auth-card").classList.remove("is-verify", "is-reset");
    clearMsg();
  }

  function showVerify(email) {
    pendingEmail = email || pendingEmail;
    $("verify-email").textContent = pendingEmail;
    $("auth-title").textContent = "Confirm your email";
    $("auth-subtitle").textContent = "One quick step and your profile is ready.";
    $("login-panel").style.display = "none";
    $("register-panel").style.display = "none";
    $("verify-panel").style.display = "flex";
    $("reset-panel").style.display = "none";
    $("auth-card").classList.add("is-verify");
    $("auth-card").classList.remove("is-reset");
    $("auth-tabs").classList.remove("is-register");
    clearMsg();
  }

  function showResetPanel() {
    $("auth-title").textContent = "Set a new password";
    $("auth-subtitle").textContent = "Your reset link is verified. Choose a new password to finish.";
    $("login-panel").style.display = "none";
    $("register-panel").style.display = "none";
    $("verify-panel").style.display = "none";
    $("reset-panel").style.display = "flex";
    $("auth-card").classList.add("is-reset");
    $("auth-card").classList.remove("is-verify");
    $("auth-tabs").classList.remove("is-register");
    clearMsg();
  }

  function fieldEl(id) { return document.querySelector('[data-field="' + id + '"]'); }

  function setFieldError(id, msg) {
    const wrap = fieldEl(id);
    const err = $(id + "-error");
    if (wrap) wrap.classList.toggle("has-error", !!msg);
    if (err) err.textContent = msg || "";
  }

  /* ---------------- validation ---------------- */

  function validateLogin(showErrors) {
    const email = $("login-email").value.trim();
    const password = $("login-password").value;
    const errors = [];

    let emailErr = "";
    if (!email) emailErr = "Email is required.";
    else if (!EMAIL_RE.test(email)) emailErr = "Enter a valid email address.";
    if (emailErr) errors.push({ id: "login-email", msg: emailErr });
    setFieldError("login-email", showErrors ? emailErr : "");

    let pwErr = "";
    if (!password) pwErr = "Password is required.";
    if (pwErr) errors.push({ id: "login-password", msg: pwErr });
    setFieldError("login-password", showErrors ? pwErr : "");

    return { ok: errors.length === 0, errors, email, password };
  }

  function validateRegister(showErrors) {
    const displayName = $("register-name").value.trim();
    const email = $("register-email").value.trim();
    const sports = $("register-sports").value;
    const password = $("register-password").value;
    const confirm = $("register-confirm").value;
    const errors = [];

    const add = (id, msg) => {
      if (msg) errors.push({ id, msg });
      setFieldError(id, showErrors ? msg : "");
    };

    add("register-name", !displayName ? "Display name is required." : "");

    let emailErr = "";
    if (!email) emailErr = "Email is required.";
    else if (!EMAIL_RE.test(email)) emailErr = "Enter a valid email address.";
    add("register-email", emailErr);

    add("register-sports", !sports ? "Please select a sport." : "");

    let pwErr = "";
    if (!password) pwErr = "Password is required.";
    else if (password.length < 6) pwErr = "Password must be at least 6 characters.";
    add("register-password", pwErr);

    let confirmErr = "";
    if (!confirm) confirmErr = "Please confirm your password.";
    else if (password !== confirm) confirmErr = "Passwords do not match.";
    add("register-confirm", confirmErr);

    return { ok: errors.length === 0, errors, displayName, email, sports, password, confirm };
  }

  function validateReset(showErrors) {
    const password = $("reset-password").value;
    const confirm = $("reset-confirm").value;
    const errors = [];

    const add = (id, msg) => {
      if (msg) errors.push({ id, msg });
      setFieldError(id, showErrors ? msg : "");
    };

    let pwErr = "";
    if (!password) pwErr = "New password is required.";
    else if (password.length < 6) pwErr = "Password must be at least 6 characters.";
    add("reset-password", pwErr);

    let confirmErr = "";
    if (!confirm) confirmErr = "Please confirm your new password.";
    else if (password !== confirm) confirmErr = "Passwords do not match.";
    add("reset-confirm", confirmErr);

    return { ok: errors.length === 0, errors, password };
  }

  function focusFirstInvalid(errors) {
    if (!errors || !errors.length) return;
    const el = $(errors[0].id);
    if (el) el.focus();
  }

  /* ---------------- email confirmation link ---------------- */

  async function handleRedirectResult() {
    // Supabase may return error details in the hash (expired / invalid link)
    const rawHash = location.hash.startsWith("#") ? location.hash.slice(1) : "";
    const hp = new URLSearchParams(rawHash);
    const hashError = hp.get("error_description") || hp.get("error");
    if (hashError) {
      showMsg(decodeURIComponent(hashError.replace(/\+/g, " ")), true);
      history.replaceState(null, "", location.pathname + location.search);
    }

    if (!window.DB?.isSupabase()) return;

    const isRecovery = hp.get("type") === "recovery";
    const hasAuthHash = hp.get("access_token") || hp.get("type") === "signup" || isRecovery;

    if (hasAuthHash) {
      try {
        const { data, error } = await window.DB.state.client.auth.getSession();
        if (error) throw error;
        if (data?.session) {
          if (isRecovery) {
            // The recovery link signs the user in just enough to set a new password.
            history.replaceState(null, "", location.pathname + location.search);
            showResetPanel();
            return;
          }
          await window.DB.ensurePlayerProfile();
          location.replace(next);
          return;
        }
        if (isRecovery) {
          showMsg("This password reset link is invalid or has expired. Request a new one.", true);
        }
      } catch (e) {
        console.error(e);
        if (isRecovery) {
          showMsg("This password reset link is invalid or has expired. Request a new one.", true);
        }
      }
    }

    if (isRecovery) return;

    const session = await window.DB.getSession();
    if (session) {
      await window.DB.ensurePlayerProfile();
      location.replace(next);
    }
  }

  /* ---------------- busy state ---------------- */

  function setBusy(busy) {
    document.querySelectorAll("button, input, select").forEach((el) => {
      if (el.id === "forgot-password-btn" || el.id === "back-to-login-btn") return;
      el.disabled = busy;
    });
    ["login-submit-btn", "register-submit-btn", "resend-verify-btn", "reset-submit-btn"].forEach((id) => {
      const b = $(id);
      if (b) b.classList.toggle("is-busy", busy);
    });
    document.body.classList.toggle("auth-busy", busy);
  }

  function togglePw(id, btn) {
    const input = $(id);
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    if (btn) {
      btn.classList.toggle("is-visible", show);
      btn.setAttribute("aria-pressed", show ? "true" : "false");
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    }
  }

  /* ---------------- init ---------------- */

  async function init() {
    document.querySelectorAll("[data-auth-tab]").forEach((b) =>
      b.addEventListener("click", () => setTab(b.dataset.authTab))
    );

    $("toggle-login-password").addEventListener("click", (e) =>
      togglePw("login-password", e.currentTarget)
    );
    $("toggle-register-password").addEventListener("click", (e) =>
      togglePw("register-password", e.currentTarget)
    );
    $("toggle-reset-password").addEventListener("click", (e) =>
      togglePw("reset-password", e.currentTarget)
    );

    // Re-validate a field only after it has shown an error, so typing feels calm.
    ["login-email", "login-password"].forEach((id) => {
      $(id).addEventListener("input", () => {
        if (fieldEl(id)?.classList.contains("has-error")) validateLogin(true);
      });
    });

    ["register-name", "register-email", "register-sports", "register-password", "register-confirm"].forEach((id) => {
      const el = $(id);
      const evt = el.tagName === "SELECT" ? "change" : "input";
      el.addEventListener(evt, () => {
        if (fieldEl(id)?.classList.contains("has-error")) validateRegister(true);
        if (id === "register-password" && fieldEl("register-confirm")?.classList.contains("has-error")) {
          validateRegister(true);
        }
      });
    });

    ["reset-password", "reset-confirm"].forEach((id) => {
      $(id).addEventListener("input", () => {
        if (fieldEl(id)?.classList.contains("has-error")) validateReset(true);
        if (id === "reset-password" && fieldEl("reset-confirm")?.classList.contains("has-error")) {
          validateReset(true);
        }
      });
    });

    /* ----- sign in ----- */
    $("login-panel").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearMsg();
      const v = validateLogin(true);
      if (!v.ok) { focusFirstInvalid(v.errors); return; }

      setBusy(true);
      try {
        await window.DB.signIn(v.email, v.password);
        await window.DB.ensurePlayerProfile();
        location.replace(next);
      } catch (err) {
        if (!window.DB?.isSupabase()) showDemoNotice();
        else if (/email not confirmed/i.test((err && err.message) || String(err))) {
          showVerify(v.email);
          showMsg("Your email isn't confirmed yet. Tap Resend email, then open the link we send you.", true);
        } else showMsg(friendlyAuthError(err), true);
      } finally {
        setBusy(false);
      }
    });

    /* ----- create account ----- */
    $("register-panel").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearMsg();
      const v = validateRegister(true);
      if (!v.ok) { focusFirstInvalid(v.errors); return; }

      setBusy(true);
      try {
        const res = await window.DB.signUp(v.email, v.password, {
          displayName: v.displayName,
          sports: v.sports
        });
        if (res?.session) {
          await window.DB.ensurePlayerProfile();
          location.replace(next);
        } else {
          showVerify(v.email);
        }
      } catch (err) {
        if (!window.DB?.isSupabase()) showDemoNotice();
        else showMsg(friendlyAuthError(err), true);
      } finally {
        setBusy(false);
      }
    });

    /* ----- set new password (recovery link) ----- */
    $("reset-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearMsg();
      const v = validateReset(true);
      if (!v.ok) { focusFirstInvalid(v.errors); return; }

      setBusy(true);
      try {
        await window.DB.updatePassword(v.password);
        $("reset-password").value = "";
        $("reset-confirm").value = "";
        showMsg("Password updated. Taking you to Reclub…", false);
        setTimeout(() => location.replace(next), 900);
      } catch (err) {
        showMsg(friendlyAuthError(err), true);
      } finally {
        setBusy(false);
      }
    });

    /* ----- resend confirmation ----- */
    $("resend-verify-btn").addEventListener("click", async () => {
      if (!pendingEmail) { setTab("login"); return; }
      clearMsg();
      setBusy(true);
      try {
        await window.DB.resendVerification(pendingEmail);
        showMsg("Confirmation email sent again. Check your inbox and spam folder.", false);
      } catch (err) {
        showMsg(friendlyAuthError(err), true);
      } finally {
        setBusy(false);
      }
    });

    $("back-to-login-btn").addEventListener("click", () => {
      setTab("login");
      if (pendingEmail) $("login-email").value = pendingEmail;
      validateLogin(false);
    });

    /* ----- forgot password ----- */
    $("forgot-password-btn").addEventListener("click", async () => {
      const email = $("login-email").value.trim();
      if (!email) {
        setFieldError("login-email", "Enter your email first, then tap Forgot password.");
        $("login-email").focus();
        return;
      }
      if (!EMAIL_RE.test(email)) {
        setFieldError("login-email", "Enter a valid email address.");
        $("login-email").focus();
        return;
      }
      clearMsg();
      setBusy(true);
      try {
        await window.DB.requestPasswordReset(email);
        showMsg("Password reset email sent. Check your inbox.", false);
      } catch (err) {
        showMsg(friendlyAuthError(err), true);
      } finally {
        setBusy(false);
      }
    });

    if (!window.DB?.isSupabase()) {
      showDemoNotice();
    }

    await handleRedirectResult();
  }

  function friendlyAuthError(err) {
    const msg = (err && (err.message || String(err))) || "Something went wrong.";
    const lower = msg.toLowerCase();
    if (lower.includes("invalid login credentials")) return "Incorrect email or password. Try again.";
    if (lower.includes("email not confirmed")) return "Please confirm your email first. Check your inbox for the link.";
    if (lower.includes("user already registered")) return "An account with this email already exists. Try signing in.";
    if (lower.includes("rate limit")) return "Too many attempts. Please wait a minute and try again.";
    if (lower.includes("should be different")) return "Choose a password you haven't used before.";
    if (lower.includes("weak password") || lower.includes("password should be")) {
      return "Choose a stronger password (at least 6 characters).";
    }
    if (lower.includes("database error saving new user")) {
      return "Signup failed on the database side. In Supabase, re-run migrations 0004_auth_profiles.sql and 0005_grants.sql, then try again.";
    }
    if (lower.includes("permission denied")) {
      return "Your Supabase project is missing table permissions. Run supabase/migrations/0005_grants.sql in the SQL Editor.";
    }
    return msg;
  }

  document.addEventListener("DOMContentLoaded", init);
})();
