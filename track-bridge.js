// Bridges the existing app page to track.js without rewriting the large app HTML.
(() => {
  const frame = document.getElementById('hl-app');
  if (!frame) return;

  frame.addEventListener('load', () => {
    let doc;
    let win;
    try {
      win = frame.contentWindow;
      doc = frame.contentDocument;
      if (!win || !doc) return;
    } catch (error) {
      console.error('Không thể kết nối với trang HeriLand trong iframe.', error);
      return;
    }

    const trackingScript = doc.createElement('script');
    trackingScript.src = new URL('track.js', window.location.href).href;
    trackingScript.onload = installTracking;
    trackingScript.onerror = () => console.error('Không tải được track.js');
    doc.head.appendChild(trackingScript);

    function evaluate(source) {
      try { return win.eval(source); }
      catch (error) {
        console.error('Lỗi khi kết nối tracking với HeriLand:', error);
        return undefined;
      }
    }

    function installTracking() {
      // Continue a saved session, or initialize immediately on the nickname action.
      if (evaluate('typeof S !== "undefined" && S.nick')) {
        evaluate('Track.init(S.nick, CONFIG.BO)');
      }
      const nickButton = doc.getElementById('nick-go');
      if (nickButton) nickButton.addEventListener('click', () => {
        const nick = doc.getElementById('nick')?.value.trim();
        if (nick) evaluate('Track.init(' + JSON.stringify(nick) + ', CONFIG.BO)');
      }, true);

      // Install adapters around the app's existing flow functions.
      evaluate(`(() => {
        const oldHandleScan = handleScan;
        handleScan = function(n, via) {
          const status = n <= S.done ? 'lai' : (n > S.done + 1 ? 'saithutu' : 'hople');
          Track.scan(n, status);
          return oldHandleScan.apply(this, arguments);
        };

        const oldStartChang = startChang;
        startChang = function(n) {
          Track.moTheChang(n);
          return oldStartChang.apply(this, arguments);
        };

        const oldFinishChang = finishChang;
        finishChang = function() {
          Track.dongThe();
          return oldFinishChang.apply(this, arguments);
        };

        const oldShowStory = showStory;
        showStory = function(n, review, viaScan) {
          if (review) Track.moTheChang(n);
          return oldShowStory.apply(this, arguments);
        };

        const oldShowTotal = showTotal;
        showTotal = async function() {
          const result = await oldShowTotal.apply(this, arguments);
          Track.moTheTong();
          window.__hlTrackTotalOpen = true;
          return result;
        };
      })()`);

      // Capture a chosen answer before the app advances to the next question.
      const sendButton = doc.getElementById('q-send');
      if (sendButton) sendButton.addEventListener('click', () => {
        evaluate(`if (typeof cur !== 'undefined' && cur && cur.sel) {
          const key = cur.n + ':' + cur.k;
          if (window.__hlTrackedChoice !== key) {
            Track.chon(cur.n, cur.sel);
            window.__hlTrackedChoice = key;
          }
        }`);
      }, true);

      // Close an open tracked card when leaving a card, and record the total-card CTA.
      doc.addEventListener('click', event => {
        const target = event.target;
        const back = target.closest && target.closest('[data-go]');
        const next = target.closest && target.closest('#st-next');
        if (!back && !next) return;

        if (next && win.__hlTrackTotalOpen) {
          evaluate("Track.cta('bo2')");
          win.__hlTrackTotalOpen = false;
        }
        evaluate('Track.dongThe()');
      }, true);

      // The app may have booted directly into a QR-linked stage before this bridge loaded.
      const currentNick = evaluate('typeof S !== "undefined" ? S.nick : ""');
      if (currentNick && evaluate('typeof cur !== "undefined" && !!cur')) {
        evaluate('Track.init(S.nick, CONFIG.BO)');
        evaluate("Track.scan(cur.n, 'hople'); Track.moTheChang(cur.n)");
      }
    }
  });
})();
