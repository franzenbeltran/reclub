/* PWA: registers the service worker, shows "update available", and handles install. */
(function () {
  "use strict";

  var deferredPrompt = null;

  function standalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  }
  function isIos() { return /iphone|ipad|ipod/i.test(window.navigator.userAgent || ""); }

  function notifyUpdate(worker) {
    if (document.getElementById("pwa-update")) return;
    var bar = document.createElement("div");
    bar.id = "pwa-update";
    bar.className = "pwa-update";
    bar.setAttribute("role", "status");
    bar.innerHTML = '<span>A new version of WeClub is ready.</span><button type="button">Reload</button>';
    bar.querySelector("button").addEventListener("click", function () {
      worker.postMessage("SKIP_WAITING");
    });
    document.body.appendChild(bar);
  }

  function register() {
    if (!("serviceWorker" in navigator)) return;
    var secure = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if (!secure) return;
    // Automated tests opt in with ?sw=1 so the worker cannot disturb them.
    if (navigator.webdriver && !/[?&]sw=1/.test(location.search)) return;
    var reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (reloading || !hadController) return;
      reloading = true;
      location.reload();
    });
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").then(function (reg) {
      if (reg.waiting && navigator.serviceWorker.controller) notifyUpdate(reg.waiting);
      reg.addEventListener("updatefound", function () {
        var w = reg.installing;
        if (!w) return;
        w.addEventListener("statechange", function () {
          if (w.state === "installed" && navigator.serviceWorker.controller) notifyUpdate(w);
        });
      });
    }).catch(function () { /* the app still works without it */ });
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    document.dispatchEvent(new CustomEvent("weclub:pwa-state"));
  });
  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    document.dispatchEvent(new CustomEvent("weclub:pwa-state"));
  });

  window.WeClubPWA = {
    /* "installed" | "available" | "ios" | "unsupported" */
    state: function () {
      if (standalone()) return "installed";
      if (deferredPrompt) return "available";
      if (isIos()) return "ios";
      return "unsupported";
    },
    install: function () {
      if (!deferredPrompt) return Promise.resolve(false);
      var p = deferredPrompt;
      deferredPrompt = null;
      p.prompt();
      return p.userChoice.then(function (c) {
        document.dispatchEvent(new CustomEvent("weclub:pwa-state"));
        return c && c.outcome === "accepted";
      });
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", register);
  else register();
})();
