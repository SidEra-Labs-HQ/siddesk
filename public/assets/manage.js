/* SidDesk owner pages: copy buttons and private-link sign-in. No dependencies. */
(function () {
  "use strict";

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var t = document.createElement("textarea");
      t.value = text;
      t.setAttribute("readonly", "");
      t.style.position = "absolute";
      t.style.left = "-9999px";
      document.body.appendChild(t);
      t.select();
      try {
        document.execCommand("copy") ? resolve() : reject(new Error("copy failed"));
      } catch (e) {
        reject(e);
      } finally {
        document.body.removeChild(t);
      }
    });
  }

  document.addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest("[data-copy]") : null;
    if (!btn) return;
    var target = document.querySelector(btn.getAttribute("data-copy"));
    if (!target) return;
    var label = btn.textContent;
    copyText(target.value || target.textContent || "").then(
      function () {
        btn.textContent = "Copied";
        setTimeout(function () { btn.textContent = label; }, 2000);
      },
      function () {
        target.focus();
        if (target.select) target.select();
        btn.textContent = "Press Ctrl+C";
        setTimeout(function () { btn.textContent = label; }, 3000);
      }
    );
  });

  // Private link: /manage/<slug>#k=<key>. The key stays in the fragment (never sent to the
  // server in the URL); we post it once to get a session cookie, then drop it from the address bar.
  function signIn() {
    var form = document.getElementById("signin");
    var input = document.getElementById("token");
    if (!form || !input) return;
    var m = /^#k=([A-Za-z0-9_-]+)$/.exec(location.hash || "");
    if (!m) return;
    input.value = m[1];
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
    form.submit();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", signIn);
  else signIn();
})();
