/* Image helpers for chat photos: validate, shrink, and fit to a size budget. */
(function () {
  "use strict";

  const TYPES = ["image/jpeg", "image/png", "image/webp"];
  const MAX_FILE_BYTES = 8 * 1024 * 1024;

  /* Throws a friendly Error when the file cannot be used. */
  function validate(file) {
    if (!file) throw new Error("Choose a photo first.");
    if (!TYPES.includes(file.type)) throw new Error("Choose a JPEG, PNG or WebP photo.");
    if (file.size > MAX_FILE_BYTES) throw new Error("That photo is too large (8 MB max).");
    return true;
  }

  /* A URL that is safe to put in an <img src>: https, or an inline image. */
  function isSafeUrl(url) {
    const s = String(url || "");
    return /^https:\/\/[^\s"'<>]+$/i.test(s) || /^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=]+$/i.test(s);
  }

  function loadBitmap(file) {
    if (typeof createImageBitmap === "function") return createImageBitmap(file);
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a readable image.")); };
      img.src = url;
    });
  }

  /* Draws the photo no larger than maxEdge px and returns a JPEG Blob. */
  async function toBlob(file, maxEdge, quality) {
    validate(file);
    const bmp = await loadBitmap(file);
    const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight;
    const scale = Math.min(1, maxEdge / Math.max(w0, h0));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * scale));
    canvas.height = Math.max(1, Math.round(h0 * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    if (bmp.close) bmp.close();
    return await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process that photo."))), "image/jpeg", quality);
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error("Could not read that photo."));
      r.readAsDataURL(blob);
    });
  }

  /* Smallest sensible JPEG data URL that fits maxChars (demo mode storage). */
  async function toDataUrl(file, maxChars) {
    let edge = 800, quality = 0.75;
    for (let i = 0; i < 5; i++) {
      const url = await blobToDataUrl(await toBlob(file, edge, quality));
      if (url.length <= maxChars) return url;
      edge = Math.round(edge * 0.7);
      quality = Math.max(0.5, quality - 0.08);
    }
    throw new Error("That photo is too detailed to save here. Try a smaller one.");
  }

  window.WeClubImage = { TYPES, MAX_FILE_BYTES, validate, isSafeUrl, toBlob, toDataUrl };
})();
