// くわしく検索（ブラウザの中だけで動きます。サーバーは不要です）
(function () {
  var INDEX = window.SEARCH_INDEX || [];
  var META = window.SEARCH_META || { types: [], countries: [], regions: [] };
  var typeName = {}, countryName = {};
  META.types.forEach(function (t) { typeName[t.id] = t.n; });
  META.countries.forEach(function (c) { countryName[c.id] = c.n; });

  // lib/data.mjs の normalize と同じ処理
  function normalize(s) {
    return String(s || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[ァ-ヶ]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0x60); })
      .replace(/[ぁぃぅぇぉゎ]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) + 1); })
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .normalize("NFC")
      .replace(/[\s・·'’`\-‐_.,、。&!！?？()（）「」『』]/g, "");
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function highlight(text, words) {
    var t = esc(text);
    words.forEach(function (w) {
      if (!w) return;
      var i = t.toLowerCase().indexOf(w.toLowerCase());
      if (i >= 0 && t.slice(i, i + w.length).indexOf("&") < 0) t = t.slice(0, i) + "<mark>" + t.slice(i, i + w.length) + "</mark>" + t.slice(i + w.length);
    });
    return t;
  }

  var form = document.getElementById("search-form");
  var q = document.getElementById("q");
  var fType = document.getElementById("f-type");
  var fRegion = document.getElementById("f-region");
  var fCountry = document.getElementById("f-country");
  var fAbv = document.getElementById("f-abv");
  var fEra = document.getElementById("f-era");
  var fSort = document.getElementById("f-sort");
  var fSpec = document.getElementById("f-spec");
  var out = document.getElementById("results");
  var count = document.getElementById("result-count");

  var params = new URLSearchParams(location.search);
  q.value = params.get("q") || "";
  fType.value = params.get("type") || "";
  fRegion.value = params.get("region") || "";
  fCountry.value = params.get("country") || "";
  fAbv.value = params.get("abv") || "";
  fEra.value = params.get("era") || "";
  fSort.value = params.get("sort") || "";
  fSpec.checked = params.get("spec") === "1";

  function syncCountryOptions() {
    var r = fRegion.value;
    Array.prototype.forEach.call(fCountry.options, function (o) {
      if (!o.value) return;
      var c = META.countries.filter(function (x) { return x.id === o.value; })[0];
      o.hidden = !!(r && c && c.g !== r);
    });
    var sel = fCountry.options[fCountry.selectedIndex];
    if (sel && sel.hidden) fCountry.value = "";
  }

  function run() {
    syncCountryOptions();
    var raw = q.value.trim();
    var words = raw.split(/[\s　]+/).filter(Boolean);
    var nwords = words.map(normalize).filter(Boolean);
    var type = fType.value, region = fRegion.value, country = fCountry.value, abv = fAbv.value;
    var era = fEra.value, sort = fSort.value, spec = fSpec.checked;
    var hasFilter = type || region || country || abv || era || spec;
    var range = abv ? abv.split("-").map(Number) : null;
    var eraRange = era ? era.split("-").map(Number) : null;

    var hits = INDEX.filter(function (x) {
      for (var i = 0; i < nwords.length; i++) {
        var nw = nwords[i];
        // 英字・数字だけの語は単語の先頭で一致（gin で original が当たらないように）
        if (/^[a-z0-9]+$/.test(nw)) { if ((" " + (x.w || "")).indexOf(" " + nw) < 0 && x.s.indexOf(nw) !== 0) return false; }
        else if (x.s.indexOf(nw) < 0) return false;
      }
      if (x.k === "b") {
        if (type && x.t !== type) return false;
        if (region && x.g !== region) return false;
        if (country && x.c !== country) return false;
        if (range && (x.a == null || x.a < range[0] || x.a >= range[1])) return false;
        if (eraRange && (!x.y || x.y < eraRange[0] || x.y >= eraRange[1])) return false;
        if (spec && !(x.x && x.x.length)) return false;
        return true;
      }
      // 種類・国は、キーワードがあるときだけ候補に出す
      if (!nwords.length) return false;
      if (x.k === "t") return !(type && x.t !== type) && !region && !country && !abv && !era && !spec;
      if (x.k === "c") return !(region && x.g !== region) && !(country && x.c !== country) && !type && !abv && !era && !spec;
      return false;
    });

    // 並べ替え（値が分からない銘柄は最後に）
    function byNum(key, dir) {
      return function (a, b) {
        var av = a[key], bv = b[key];
        if (av == null && bv == null) return a.n.localeCompare(b.n, "ja");
        if (av == null) return 1;
        if (bv == null) return -1;
        return (av - bv) * dir || a.n.localeCompare(b.n, "ja");
      };
    }
    var sorters = {
      name: function (a, b) { return a.n.localeCompare(b.n, "ja"); },
      "abv-desc": byNum("a", -1), "abv-asc": byNum("a", 1),
      "year-asc": byNum("y", 1), "year-desc": byNum("y", -1),
    };
    // 名前の先頭で一致するものを上に
    hits.sort(sorters[sort] || function (a, b) {
      var an = normalize(a.n + a.e), bn = normalize(b.n + b.e);
      var ap = nwords.length && an.indexOf(nwords[0]) === 0 ? 0 : 1;
      var bp = nwords.length && bn.indexOf(nwords[0]) === 0 ? 0 : 1;
      // 次に写真のある銘柄を上に
      var ai = a.i ? 0 : 1, bi = b.i ? 0 : 1;
      return ap - bp || ai - bi || a.n.localeCompare(b.n, "ja");
    });

    var p = new URLSearchParams();
    if (raw) p.set("q", raw);
    if (type) p.set("type", type);
    if (region) p.set("region", region);
    if (country) p.set("country", country);
    if (abv) p.set("abv", abv);
    if (era) p.set("era", era);
    if (sort) p.set("sort", sort);
    if (spec) p.set("spec", "1");
    var qs = p.toString();
    history.replaceState(null, "", qs ? "?" + qs : location.pathname);

    if (!raw && !hasFilter) {
      count.textContent = "キーワードを入れるか、種類・国・度数を選んでください。";
      out.innerHTML = "";
      return;
    }
    var groups = [
      ["t", "種類"],
      ["c", "国"],
      ["b", "銘柄"],
    ];
    var brandsN = hits.filter(function (h) { return h.k === "b"; }).length;
    count.textContent = hits.length ? hits.length + "件見つかりました（銘柄 " + brandsN + "件）" : "見つかりませんでした。言葉を短くしたり、ひらがな・英字で試してみてください。";
    out.innerHTML = groups
      .map(function (g) {
        var list = hits.filter(function (h) { return h.k === g[0]; });
        if (!list.length) return "";
        return (
          '<section class="result-group"><h2>' + g[1] + "（" + list.length + "）</h2><ul class=\"hit-list\">" +
          list.map(function (h) {
            var url = (h.k === "b" ? "../brands/" : h.k === "t" ? "../types/" : "../countries/") + h.id + "/";
            var thumb = h.i
              ? '<img class="thumb" src="' + esc(h.i) + '" alt="" loading="lazy">'
              : '<span class="thumb" aria-hidden="true">' + esc((h.n || "?").charAt(0)) + "</span>";
            var meta =
              h.k === "b"
                ? [typeName[h.t], countryName[h.c], h.av, h.m, h.y ? h.y + "年" : ""].filter(Boolean).map(esc).join("・")
                : esc(h.d || "");
            var sub = [h.l, h.e].filter(function (v) { return v && v !== h.n; }).join(" ／ ");
            return (
              '<li class="hit"><a href="' + url + '">' + thumb + "<span><strong>" + highlight(h.n, words) + "</strong>" +
              (sub ? ' <small>' + highlight(sub, words) + "</small>" : "") +
              '<span class="meta">' + meta + "</span>" +
              (h.k === "b" && h.d ? '<span class="meta">' + esc(h.d) + "</span>" : "") +
              (h.i ? '<span class="hit-credit">写真：' + esc(h.ia) + "／" + esc(h.il) + "（Wikimedia Commons）</span>" : "") +
              "</span></a>" +
              (h.k === "b" ? '<button type="button" class="compare-btn small" data-compare="' + esc(h.id) + '" aria-pressed="false">比べるリストに入れる</button>' : "") +
              "</li>"
            );
          }).join("") +
          "</ul></section>"
        );
      })
      .join("");
    if (window.CompareList) window.CompareList.refresh();
  }

  var timer;
  q.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(run, 120); });
  [fType, fRegion, fCountry, fAbv, fEra, fSort, fSpec].forEach(function (el) { el.addEventListener("change", run); });
  form.addEventListener("submit", function (e) { e.preventDefault(); run(); });
  run();
})();
