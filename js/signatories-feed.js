// Signatories directory + homepage tally: live data (SPEC.md Section 7.1).
// Reads from the Cloudflare Worker feed proxy (workers/signatories-feed/)
// once it's deployed and SIGNATORIES_FEED_ENDPOINT is set in build.py. Until
// then (or if the fetch fails), both the signatories grid and the homepage
// "Signatories / Countries" counters keep showing whatever was baked in at
// the last build -- there is nothing to fake here: this file either
// refreshes the page with live data or gets out of the way, same approach
// as js/news-feed.js takes for the News page.
document.addEventListener('DOMContentLoaded', function () {
  var counterSection = document.getElementById('counter');
  var grid = document.getElementById('signatoriesGrid');
  var endpoint = (grid && grid.dataset.feedEndpoint) || (counterSection && counterSection.dataset.feedEndpoint);
  if (!endpoint) return; // no live source configured -- build-time snapshot stands as-is

  function escapeHtml(s) {
    var div = document.createElement('div');
    div.textContent = s == null ? '' : String(s);
    return div.innerHTML;
  }

  // Badge letters, matching build.py's _initials: punctuation stripped,
  // lowercase connectives ignored, single words shortened to three characters.
  function badgeInitials(name) {
    var words = name.split(/\s+/)
      .map(function (w) { return w.replace(/[^0-9A-Za-z\u00C0-\u024F]/g, ''); })
      .filter(Boolean);
    var significant = words.filter(function (w) { return w !== w.toLowerCase(); });
    if (!significant.length) significant = words;
    if (!significant.length) return '?';
    if (significant.length === 1) return significant[0].slice(0, 3).toUpperCase();
    return significant.map(function (w) { return w[0]; }).join('').slice(0, 3).toUpperCase();
  }

  function slugify(name) {
    return (name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function logoTile(s) {
    var initials = badgeInitials(s.name || '');
    // Round 2: no third-party favicon lookup. Every signatory gets an
    // initials badge unless we host a logo for them ourselves. build.py
    // writes the map of self-hosted logos into the page as
    // window.SIGNATORY_LOGOS, so a card rendered from the live feed matches
    // one baked in at build time.
    var logos = window.SIGNATORY_LOGOS || {};
    var logoPath = logos[slugify(s.name)];
    if (logoPath) {
      var dark = (FIXES.darkLogos || []).indexOf(orderKey(s.name)) !== -1 ? ' signatory-logo--dark' : '';
      // An individual's picture is a portrait, so it is described by name.
      var alt = s.signedBy ? s.name + ' logo' : s.name;
      return '<div class="logo-tile signatory-logo' + dark + '">' +
        '<img src="' + escapeHtml(logoPath) + '" alt="' + escapeHtml(alt) + '" loading="lazy">' +
        '</div>';
    }
    return '<div class="logo-tile signatory-badge" aria-hidden="true">' + escapeHtml(initials) + '</div>';
  }

  // Mirrors _COUNTRY_ALIASES / _normalize_country in build.py.
  var COUNTRY_ALIASES = {
    uk: 'United Kingdom', gb: 'United Kingdom', gbr: 'United Kingdom',
    greatbritain: 'United Kingdom', unitedkingdom: 'United Kingdom',
    unitedkingdomofgreatbritainandnorthernireland: 'United Kingdom',
    us: 'United States', usa: 'United States', unitedstates: 'United States',
    unitedstatesofamerica: 'United States', america: 'United States',
    netherlands: 'Netherlands', thenetherlands: 'Netherlands',
    england: 'United Kingdom', wales: 'United Kingdom'
  };
  function normalizeCountry(country) {
    var c = String(country == null ? '' : country).trim().replace(/^[.,]+|[.,]+$/g, '');
    if (!c) return '';
    var key = c.toLowerCase().replace(/[^a-z]/g, '');
    return COUNTRY_ALIASES[key] || c;
  }
  // The card label, canonicalising only the country part (mirrors
  // _tidy_country in build.py), so "UK" and "United Kingdom" don't show as
  // different places on neighbouring cards.
  function tidyCountry(raw) {
    var parts = String(raw == null ? '' : raw).split(',')
      .map(function (p) { return p.trim(); }).filter(Boolean);
    if (!parts.length) return '';
    parts[parts.length - 1] = normalizeCountry(parts[parts.length - 1]);
    return parts.join(', ');
  }

  // Mirrors SIGNATORY_REGIONS / _REGION_OF_COUNTRY / _region_of in build.py.
  var REGION_OF_COUNTRY = {
    'Canada': 'Canada', 'United States': 'United States',
    'United Kingdom': 'UK and Ireland', 'Ireland': 'UK and Ireland',
    'Australia': 'Asia-Pacific', 'New Zealand': 'Asia-Pacific', 'Japan': 'Asia-Pacific',
    'Singapore': 'Asia-Pacific', 'South Korea': 'Asia-Pacific', 'China': 'Asia-Pacific',
    'Austria': 'Europe', 'Belgium': 'Europe', 'Denmark': 'Europe', 'Estonia': 'Europe',
    'Finland': 'Europe', 'France': 'Europe', 'Germany': 'Europe', 'Iceland': 'Europe',
    'Italy': 'Europe', 'Latvia': 'Europe', 'Lithuania': 'Europe', 'Netherlands': 'Europe',
    'Norway': 'Europe', 'Poland': 'Europe', 'Portugal': 'Europe', 'Slovakia': 'Europe',
    'Spain': 'Europe', 'Sweden': 'Europe', 'Switzerland': 'Europe'
  };
  function regionOf(country) {
    var parts = String(country == null ? '' : country).split(',');
    return REGION_OF_COUNTRY[normalizeCountry(parts[parts.length - 1])] || 'Elsewhere';
  }

  // Distinct countries across the signatories, counted after folding the
  // spellings together. null when there is nothing to count from.
  function countCountries(list) {
    if (!Array.isArray(list) || !list.length) return null;
    var seen = {}, n = 0;
    list.forEach(function (s) {
      var parts = String(s.country == null ? '' : s.country).split(',');
      var c = normalizeCountry(parts[parts.length - 1]);
      if (c && !seen[c]) { seen[c] = true; n++; }
    });
    return n;
  }

  // Mirrors _order_key() in build.py -- change both together.
  function orderKey(name) {
    return (name || '').toLowerCase().replace(/[^0-9a-zÀ-ɏ]+/g, '');
  }

  // build.py writes its corrections to names, links, categories and quotes
  // into the page as window.SIGNATORY_FIXES. The feed sends the sheet as it
  // was typed, so the same corrections are applied here.
  var FIXES = window.SIGNATORY_FIXES || { names: {}, cards: {}, darkLogos: [] };

  function fixSignatory(s) {
    var out = {};
    Object.keys(s).forEach(function (k) { out[k] = s[k]; });
    var typed = String(s.name || '').trim().toLowerCase();
    out.name = FIXES.names[typed] || s.name;
    var signedBy = String(s.signedBy || '');
    Object.keys(FIXES.names).forEach(function (key) {
      var at = signedBy.toLowerCase().indexOf(key);
      if (at !== -1) signedBy = signedBy.slice(0, at) + FIXES.names[key] + signedBy.slice(at + key.length);
    });
    out.signedBy = signedBy;
    if (/^https?:\/\/(na|n\/a|none)\/?$/i.test(out.url || '')) out.url = '#';
    var fix = FIXES.cards[orderKey(out.name)] || {};
    if (fix.url) out.url = fix.url;
    if (fix.categories) out.categories = fix.categories;
    var quote = out.commitment || '';
    if (quote) {
      if (fix.commitment) quote = fix.commitment;
      (fix.replace || []).forEach(function (pair) { quote = quote.split(pair[0]).join(pair[1]); });
      if (fix.endAfter && quote.indexOf(fix.endAfter) !== -1) {
        quote = quote.slice(0, quote.indexOf(fix.endAfter) + fix.endAfter.length);
      }
      out.commitment = quote;
    }
    return out;
  }

  // Mirrors _alpha_key() in build.py: alphabetical, ignoring case and accents.
  function alphaKey(name) {
    return String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function orderByName(list) {
    function compare(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
    return list.slice().sort(function (a, b) {
      return compare(alphaKey(a.name), alphaKey(b.name)) ||
        compare(alphaKey(a.signedBy), alphaKey(b.signedBy));
    });
  }

  // Re-applies the splits build.py made. The feed groups everyone from one
  // organisation onto a single card with a single quote; where the build gave
  // a second person their own card to carry their own commitment, this puts
  // that card back and takes their name off the main card's "Signed by" line.
  // Anyone who joins an organisation between deploys stays grouped until the
  // next build, which is when their split is worked out.
  function applySplits(list) {
    var splits = window.SIGNATORY_SPLITS;
    if (!splits || typeof splits !== 'object') return list;
    var out = list.slice();
    Object.keys(splits).forEach(function (orgKey) {
      var entry = splits[orgKey];
      var main = null;
      for (var i = 0; i < out.length; i++) {
        if (!out[i]._key && orderKey(out[i].name) === orgKey) { main = out[i]; break; }
      }
      if (!main) return; // organisation no longer in the feed -- nothing to split
      if (entry.signedBy) main.signedBy = entry.signedBy;
      (entry.cards || []).forEach(function (c) {
        out.push({
          _key: c.key, name: c.name, signedBy: c.signedBy, url: c.url,
          country: c.country, categories: c.categories, commitment: c.commitment
        });
      });
    });
    return out;
  }

  // The feed sends the sheet's raw category answer; a card shows a short
  // label for it. build.py writes the mapping it used into the page as
  // window.SIGNATORY_CATEGORY_ALIASES (keyed by the lowercased raw answer),
  // so this refresh labels a card exactly as the build did instead of
  // replacing "Practitioner" with the form's full question text. Applying it
  // to an already-short label is harmless -- those aren't keys in the map.
  function mapCategories(cats) {
    var aliases = window.SIGNATORY_CATEGORY_ALIASES || {};
    return (cats || []).map(function (c) {
      return aliases[String(c == null ? '' : c).trim().toLowerCase()] || c;
    });
  }

  function categoryPills(cats) {
    return (cats || []).map(function (c) { return '<span class="category-pill">' + escapeHtml(c) + '</span>'; }).join('');
  }

  // Mirrors signatory_card() and card_id() in build.py -- change together.
  function renderCard(s) {
    // Mapped once, so the filter attribute and the role shown can't drift.
    var cats = mapCategories(s.categories);
    var country = tidyCountry(s.country);
    var id = 'sig-' + (s._key
      ? slugify(s.name + ' ' + String(s.signedBy || '').replace(/^Signed by /, ''))
      : slugify(s.name));
    var searchAttr = [s.name, s.signedBy || '', country].join(' ');
    var hasUrl = s.url && s.url !== '#';
    var signed = s.signedBy ? '<p class="signatory-signed">' + escapeHtml(s.signedBy) + '</p>' : '';
    var quote = s.commitment
      ? '<blockquote class="signatory-commitment">&ldquo;' + escapeHtml(s.commitment) + '&rdquo;</blockquote>'
      : '<p class="signatory-no-quote">No public commitment shared.</p>';
    var site = hasUrl
      ? '<p class="signatory-links"><a href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener">Visit website&nbsp;&#8599;</a></p>'
      : '';
    return '<article class="signatory-card' + (s.signedBy ? '' : ' signatory-card--person') + '"' +
      ' id="' + escapeHtml(id) + '"' +
      ' data-categories="' + escapeHtml(cats.join('|')) + '"' +
      ' data-search="' + escapeHtml(searchAttr) + '"' +
      ' data-region="' + escapeHtml(regionOf(s.country)) + '"' +
      ' data-name="' + escapeHtml(alphaKey(s.name)) + '">' +
      logoTile(s) +
      '<h3 class="sig-name" title="' + escapeHtml(s.name) + '">' + escapeHtml(s.name) + '</h3>' +
      '<p class="sig-country">' + escapeHtml(country) + '</p>' +
      '<button type="button" class="sig-open" aria-haspopup="dialog" aria-label="' + escapeHtml('Open listing: ' + s.name) + '"></button>' +
      '<div class="sig-detail" hidden><div class="category-pills">' + categoryPills(cats) + '</div>' +
        signed + quote + site + '</div>' +
      '</article>';
  }

  fetch(endpoint)
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (!data) return;
      if (Array.isArray(data.signatories)) data.signatories = data.signatories.map(fixSignatory);

      if (counterSection && typeof data.count === 'number') {
        var sEl = document.getElementById('statSignatories');
        var cEl = document.getElementById('statCountries');
        if (sEl) sEl.textContent = String(data.count);
        if (cEl) {
          // The feed counts "UK" and "United Kingdom" as two countries, so
          // its own total is recounted here from the signatories it sent,
          // with the spellings folded together (see _normalize_country in
          // build.py -- the two alias tables have to stay in step). Falls
          // back to the feed's number if it sent no signatories.
          var n = countCountries(data.signatories);
          if (n === null && typeof data.countries === 'number') n = data.countries;
          if (n !== null) cEl.textContent = String(n);
        }
      }

      if (grid && Array.isArray(data.signatories)) {
        grid.innerHTML = orderByName(applySplits(data.signatories)).map(renderCard).join('');
        // Re-run the filter/search wiring from main.js now that the grid
        // has an entirely new set of .signatory-card elements -- it reads
        // the DOM fresh each call, so this is safe to call repeatedly.
        if (typeof window.initSignatoryFilters === 'function') window.initSignatoryFilters();
      }
    })
    .catch(function () {
      // Feed unreachable -- leave the build-time snapshot showing rather
      // than surface a broken/blank section.
    });
});
