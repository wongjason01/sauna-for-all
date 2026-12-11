document.addEventListener('DOMContentLoaded', function () {
  var toggle = document.getElementById('navToggle');
  var links = document.getElementById('navLinks');
  if (toggle && links) {
    toggle.addEventListener('click', function () {
      var open = links.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    links.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () {
        links.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Contact form (SPEC.md Section 6.8). There is no backend mail service
  // wired up yet (see SPEC.md Section 8, open question 2 -- how messages
  // should reach hei@saunaforall.org is still unanswered), so this opens a
  // pre-filled mailto: to that inbox as an interim delivery mechanism that
  // actually works with no server, rather than showing a fake success
  // message that silently drops the message. Replace with a real fetch()
  // to a Cloudflare Worker + email service once that's decided.
  var contactForm = document.getElementById('contactForm');
  if (contactForm) {
    var reasonSelect = document.getElementById('contactReason');
    var params = new URLSearchParams(window.location.search);
    if (reasonSelect && params.get('reason') === 'media') {
      reasonSelect.value = 'Media enquiry';
    }
    contactForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = document.getElementById('contactName').value.trim();
      var email = document.getElementById('contactEmail').value.trim();
      var reason = reasonSelect.value;
      var message = document.getElementById('contactMessage').value.trim();
      var subject = 'Sauna for All contact form: ' + (reason || 'General question');
      var body = 'Name: ' + name + '\nEmail: ' + email + '\nReason: ' + reason + '\n\n' + message;
      var mailto = 'mailto:hei@saunaforall.org?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      window.location.href = mailto;
      var success = document.getElementById('contactSuccess');
      if (success) success.style.display = 'block';
    });
  }

  // Signatories directory: search, role and region filters, order, count
  // and the signatory panel. Exposed as window.initSignatoryFilters so
  // js/signatories-feed.js can re-run it after replacing the tiles with live
  // data. Listeners are attached once and call through `sig`, which each run
  // points at the fresh set of tiles.
  var sig = { apply: null, sort: null, order: 'shuffle' };

  // FNV-1a: a small, stable hash, so the daily shuffle gives every visitor
  // the same order on a given day and a new order the next.
  function hashString(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function todayKey() {
    var d = new Date();
    return d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCDate();
  }
  function toArray(list) { return Array.prototype.slice.call(list || []); }
  function textOf(root, sel) {
    var el = root.querySelector(sel);
    return el ? el.textContent : '';
  }

  function openSignatory(card, updateHash) {
    var dialog = document.getElementById('signatoryDialog');
    if (!card || !dialog || typeof dialog.showModal !== 'function') return false;
    var body = dialog.querySelector('.signatory-dialog-body');
    body.innerHTML = '';
    var head = document.createElement('div');
    head.className = 'signatory-dialog-head' + (card.classList.contains('signatory-card--person') ? ' is-person' : '');
    var logo = card.querySelector('.logo-tile');
    if (logo) head.appendChild(logo.cloneNode(true));
    var title = document.createElement('div');
    var name = document.createElement('h3');
    name.className = 'signatory-dialog-name';
    name.textContent = textOf(card, '.sig-name');
    var country = document.createElement('p');
    country.className = 'signatory-dialog-country';
    country.textContent = textOf(card, '.sig-country');
    title.appendChild(name);
    title.appendChild(country);
    head.appendChild(title);
    body.appendChild(head);
    var detail = card.querySelector('.sig-detail');
    if (detail) {
      var copyOfDetail = detail.cloneNode(true);
      copyOfDetail.hidden = false;
      body.appendChild(copyOfDetail);
    }
    dialog.setAttribute('aria-label', name.textContent);
    dialog.dataset.card = card.id;
    var copy = dialog.querySelector('.signatory-dialog-copy');
    if (copy) copy.textContent = 'Copy link to this listing';
    if (!dialog.open) dialog.showModal();
    if (updateHash !== false && window.history && history.replaceState) {
      history.replaceState(null, '', '#' + card.id);
    }
    return true;
  }

  // Logos arrive with very different amounts of blank margin and very
  // different shapes. Each one is trimmed to its visible mark and then sized
  // by shape (equal visual area), so a wide wordmark and a square badge carry
  // similar weight. Photos of people fill the frame instead. Everything runs
  // here in the browser; the files themselves are never changed.
  var LOGO_AREA = 0.55; // share of the frame a square mark fills
  function balanceLogo(img) {
    if (img.dataset.balanced) return;
    img.dataset.balanced = '1';
    var tile = img.closest('.logo-tile');
    var card = img.closest('.signatory-card');
    if (!tile || (card && card.classList.contains('signatory-card--person'))) return;
    var w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return;
    var scale = Math.min(1, 200 / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    var data;
    try {
      var ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, cw, ch);
      data = ctx.getImageData(0, 0, cw, ch).data;
    } catch (err) { return; }
    function at(x, y) { var i = (y * cw + x) * 4; return [data[i], data[i + 1], data[i + 2], data[i + 3]]; }
    function diff(a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]); }
    var corners = [at(0, 0), at(cw - 1, 0), at(0, ch - 1), at(cw - 1, ch - 1)];
    var transparent = corners.every(function (c) { return c[3] < 24; });
    var bg = corners[0];
    var solid = corners.every(function (c) { return c[3] > 200 && diff(c, bg) < 48; });
    // Corners that don't agree mean a picture rather than a mark on a plain
    // background, so nothing is trimmed. A squarish picture fills the frame;
    // anything wider or taller is shown whole, so no lettering is cut off.
    if (!transparent && !solid) {
      tile.classList.add(w / h > 0.8 && w / h < 1.25 ? 'logo-photo' : 'logo-full');
      return;
    }
    var minX = cw, minY = ch, maxX = -1, maxY = -1;
    for (var y = 0; y < ch; y++) {
      for (var x = 0; x < cw; x++) {
        var i = (y * cw + x) * 4;
        var blank = transparent ? data[i + 3] < 24
          : data[i + 3] > 200 && Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) < 60;
        if (!blank) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return;
    var bw = maxX - minX + 1, bh = maxY - minY + 1;
    var out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(bw / scale));
    out.height = Math.max(1, Math.round(bh / scale));
    try {
      out.getContext('2d').drawImage(img, minX / scale, minY / scale, bw / scale, bh / scale, 0, 0, out.width, out.height);
      img.src = out.toDataURL('image/png');
    } catch (err) { return; }
    // A logo on its own coloured square keeps that colour across the frame.
    if (!transparent) tile.style.background = 'rgb(' + bg[0] + ',' + bg[1] + ',' + bg[2] + ')';
    var r = bw / bh;
    var wPart = Math.sqrt(LOGO_AREA * r), hPart = Math.sqrt(LOGO_AREA / r);
    if (wPart > 1) { wPart = 1; hPart = 1 / r; }
    if (hPart > 1) { hPart = 1; wPart = r; }
    img.style.width = (wPart * 100).toFixed(1) + '%';
    img.style.height = (hPart * 100).toFixed(1) + '%';
  }
  function balanceLogos(root) {
    toArray(root.querySelectorAll('.logo-tile img')).forEach(function (img) {
      if (img.complete && img.naturalWidth) balanceLogo(img);
      else img.addEventListener('load', function () { balanceLogo(img); }, { once: true });
    });
  }

  function initSignatoryFilters() {
    var grid = document.getElementById('signatoriesGrid');
    var roleSel = document.getElementById('signatoryRole');
    if (!grid || !roleSel) return;
    var regionSel = document.getElementById('signatoryRegion');
    var orderSel = document.getElementById('signatoryOrder');
    var searchInput = document.getElementById('signatorySearch');
    var countEl = document.getElementById('signatoryCount');
    var emptyMsg = document.getElementById('signatoryEmpty');
    var dialog = document.getElementById('signatoryDialog');
    var cards = toArray(grid.querySelectorAll('.signatory-card'));
    if (orderSel && orderSel.parentNode) orderSel.parentNode.hidden = false;

    // Counts come from the tiles on the page, so they stay right after a
    // live refresh adds someone. Options with nobody in them are hidden.
    function refreshCounts(sel, matches) {
      toArray(sel.options).forEach(function (opt) {
        if (!opt.value) return;
        var n = cards.filter(function (card) { return matches(card, opt.value); }).length;
        opt.textContent = (opt.dataset.label || opt.value) + ' (' + n + ')';
        opt.hidden = opt.disabled = n === 0;
      });
    }
    refreshCounts(roleSel, function (card, v) {
      return (card.dataset.categories || '').split('|').indexOf(v) !== -1;
    });
    if (regionSel) refreshCounts(regionSel, function (card, v) { return card.dataset.region === v; });

    sig.sort = function () {
      var day = todayKey();
      cards.map(function (card) {
        return { card: card, key: sig.order === 'az' ? (card.dataset.name || '') : hashString(day + '|' + card.id) };
      }).sort(function (a, b) {
        return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
      }).forEach(function (entry) { grid.appendChild(entry.card); });
    };

    sig.apply = function () {
      var role = roleSel.value;
      var region = regionSel ? regionSel.value : '';
      var q = (searchInput && searchInput.value ? searchInput.value : '').trim().toLowerCase();
      var shown = 0;
      cards.forEach(function (card) {
        var ok = (!role || (card.dataset.categories || '').split('|').indexOf(role) !== -1) &&
          (!region || card.dataset.region === region) &&
          (q === '' || (card.dataset.search || '').toLowerCase().indexOf(q) !== -1);
        card.style.display = ok ? '' : 'none';
        if (ok) shown++;
      });
      if (emptyMsg) emptyMsg.style.display = shown ? 'none' : 'block';
      if (countEl) {
        countEl.textContent = shown === cards.length
          ? cards.length + ' signatories'
          : shown + ' of ' + cards.length + ' signatories';
      }
    };

    if (!roleSel.dataset.wired) {
      roleSel.addEventListener('change', function () { sig.apply(); });
      if (regionSel) regionSel.addEventListener('change', function () { sig.apply(); });
      if (orderSel) orderSel.addEventListener('change', function () { sig.order = orderSel.value; sig.sort(); });
      if (searchInput) searchInput.addEventListener('input', function () { sig.apply(); });

      // The grid element survives a live refresh (only its contents are
      // replaced), so one delegated listener covers every tile.
      grid.addEventListener('click', function (e) {
        var button = e.target.closest && e.target.closest('.sig-open');
        if (button) openSignatory(button.closest('.signatory-card'));
      });
      if (dialog) {
        dialog.querySelector('.signatory-dialog-close').addEventListener('click', function () { dialog.close(); });
        dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
        dialog.addEventListener('close', function () {
          var id = dialog.dataset.card;
          if (window.history && history.replaceState && location.hash === '#' + id) {
            history.replaceState(null, '', location.pathname + location.search);
          }
          var card = id && document.getElementById(id);
          var button = card && card.querySelector('.sig-open');
          if (button) button.focus();
        });
        var copy = dialog.querySelector('.signatory-dialog-copy');
        if (copy) {
          copy.addEventListener('click', function () {
            var url = location.origin + location.pathname + '#' + dialog.dataset.card;
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(url).then(function () { copy.textContent = 'Link copied'; },
                function () { copy.textContent = url; });
            } else {
              copy.textContent = url;
            }
          });
        }
      }
      // Following a listing link from elsewhere on the page opens it too.
      window.addEventListener('hashchange', function () {
        if (!/^#sig-/.test(location.hash)) return;
        var target = document.getElementById(location.hash.slice(1));
        if (target && grid.contains(target)) openSignatory(target, false);
      });
      roleSel.dataset.wired = '1';
    }

    sig.sort();
    sig.apply();
    balanceLogos(grid);

    // A shared link such as /signatories#sig-kamu-sauna opens that listing.
    if (dialog && !dialog.open && /^#sig-/.test(location.hash)) {
      var target = document.getElementById(location.hash.slice(1));
      if (target && grid.contains(target)) {
        target.scrollIntoView({ block: 'center' });
        openSignatory(target, false);
      }
    }
  }
  window.initSignatoryFilters = initSignatoryFilters;
  initSignatoryFilters();
});

/* Events: keep the homepage "Next event" strip and the /events cards current
   in the browser, so an event that has ended drops off straight away instead of
   waiting for the next rebuild (the nightly job can run hours late). The
   server-rendered page is the fallback when JavaScript is off. Keep this file
   ASCII: prepare_deploy.py reads it with the system code page on Windows. */
(function () {
  var now = Date.now();
  function ended(iso) {
    var t = Date.parse(iso);
    return !isNaN(t) && t < now;
  }

  // Homepage strip: show the soonest event that has not ended, or hide it.
  var strip = document.getElementById('next-event');
  if (strip && strip.getAttribute('data-events')) {
    var list = null;
    try { list = JSON.parse(strip.getAttribute('data-events')); } catch (err) { list = null; }
    if (list) {
      var ahead = list.filter(function (ev) { return !ended(ev.end); });
      if (!ahead.length) {
        strip.style.display = 'none';
      } else {
        var next = ahead[0];
        var link = strip.querySelector('a');
        var text = strip.querySelector('.next-event-text');
        if (link) link.setAttribute('href', '/events#' + next.slug);
        if (text) text.textContent = next.label + ' \u00b7 ' + next.title;
      }
    }
  }

  // /events: move ended cards into "Past events" and refresh what depends on
  // how many are left.
  var stack = document.getElementById('eventStack');
  if (stack) {
    var pastList = document.getElementById('eventPast');
    var pastSection = document.getElementById('past');
    var cards = Array.prototype.slice.call(stack.querySelectorAll('.event-card'));
    var remaining = 0;
    cards.forEach(function (card) {
      if (!ended(card.getAttribute('data-end'))) { remaining += 1; return; }
      if (pastList) {
        var li = document.createElement('li');
        [['event-past-date', 'data-date'],
         ['event-past-title', 'data-title'],
         ['event-past-region', 'data-region']].forEach(function (pair) {
          var span = document.createElement('span');
          span.className = pair[0];
          span.textContent = card.getAttribute(pair[1]) || '';
          li.appendChild(span);
        });
        pastList.insertBefore(li, pastList.firstChild);
      }
      card.parentNode.removeChild(card);
    });
    if (pastList && pastSection && pastList.children.length) pastSection.style.display = '';

    var empty = document.getElementById('eventsEmpty');
    if (empty) empty.style.display = remaining ? 'none' : '';
    stack.style.display = remaining ? '' : 'none';

    var heading = document.getElementById('eventsBandHeading');
    if (heading) {
      heading.textContent = remaining >= 3 ? 'Not near any of these events?'
        : remaining === 2 ? 'Not near either event?'
        : remaining === 1 ? 'Can\u2019t make it?'
        : 'Want to hear first?';
    }
  }
})();
