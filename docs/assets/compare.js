// 比べるリスト（選んだ銘柄はこのブラウザの中だけに保存し、どこにも送りません）
(function () {
  var KEY = "sakepedia-compare";
  var MAX = 4;
  function load() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v.slice(0, MAX) : []; } catch (e) { return []; }
  }
  function save(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} }
  function has(id) { return load().indexOf(id) >= 0; }
  function toggle(id) {
    var list = load();
    var i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else if (list.length >= MAX) return false;
    else list.push(id);
    save(list);
    refresh();
    return true;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  // [data-compare="<id>"] のボタンを、今の状態に合わせて書きかえる
  function refresh() {
    var n = load().length;
    Array.prototype.forEach.call(document.querySelectorAll("[data-compare]"), function (b) {
      var on = has(b.getAttribute("data-compare"));
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.textContent = on ? "比べるリストから外す" : "比べるリストに入れる";
      b.disabled = !on && n >= MAX;
      b.title = !on && n >= MAX ? "比べられるのは" + MAX + "銘柄までです" : "";
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-compare-count]"), function (el) {
      el.textContent = n ? "比べるリスト（" + n + "/" + MAX + "）を見る" : "";
      el.hidden = !n;
    });
    if (document.getElementById("compare-root")) renderTable();
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-compare]");
    if (!b) return;
    e.preventDefault();
    toggle(b.getAttribute("data-compare"));
  });

  // 比べるページの表
  function renderTable() {
    var root = document.getElementById("compare-root");
    var INDEX = window.SEARCH_INDEX || [];
    var META = window.SEARCH_META || {};
    var typeName = {}, countryName = {};
    (META.types || []).forEach(function (t) { typeName[t.id] = t.n; });
    (META.countries || []).forEach(function (c) { countryName[c.id] = c.n; });
    var specLabel = META.specs || {};
    var byId = {};
    INDEX.forEach(function (x) { if (x.k === "b") byId[x.id] = x; });
    var list = load().map(function (id) { return byId[id]; }).filter(Boolean);
    var base = root.getAttribute("data-base") || "../";
    if (!list.length) {
      root.innerHTML = '<p>まだ銘柄が選ばれていません。各銘柄のページや<a href="' + base + 'search/">くわしく検索</a>の「比べるリストに入れる」ボタンで、' + MAX + "銘柄まで選べます。</p>";
      return;
    }
    var rows = [
      ["種類", function (x) { return esc(typeName[x.t] || ""); }],
      ["国", function (x) { return esc(countryName[x.c] || ""); }],
      ["産地", function (x) { return esc(x.ar || ""); }],
      ["製造元", function (x) { return esc(x.m || ""); }],
      ["度数", function (x) { return esc(x.av || "") + (x.ap ? "<small>（" + esc(x.ap) + "）</small>" : ""); }],
      ["創業・誕生", function (x) { return x.y ? x.y + "年" + (x.yw ? "<small>（" + esc(x.yw) + "）</small>" : "") : ""; }],
    ];
    var keys = [];
    (META.specOrder || []).forEach(function (k) {
      if (list.some(function (x) { return (x.x || []).some(function (s) { return s[0] === k; }); })) keys.push(k);
    });
    keys.forEach(function (k) {
      rows.push([specLabel[k] || k, function (x) {
        return (x.x || []).filter(function (s) { return s[0] === k; }).map(function (s) { return esc(s[1]) + (s[2] ? "<small>（" + esc(s[2]) + "）</small>" : ""); }).join("<br>");
      }]);
    });
    root.innerHTML =
      '<div class="table-wrap"><table class="data-table compare-table"><thead><tr><th scope="col"><span class="visually-hidden">項目</span></th>' +
      list.map(function (x) {
        return '<th scope="col"><a href="' + base + "brands/" + esc(x.id) + '/">' + esc(x.n) + '</a><br><button type="button" class="link-button" data-compare="' + esc(x.id) + '"></button></th>';
      }).join("") +
      "</tr></thead><tbody>" +
      rows.map(function (r) {
        return '<tr><th scope="row">' + esc(r[0]) + "</th>" + list.map(function (x) { var v = r[1](x); return "<td>" + (v || '<span class="muted">—</span>') + "</td>"; }).join("") + "</tr>";
      }).join("") +
      "</tbody></table></div>" +
      '<p class="note">値の出典は、それぞれの銘柄のページに載せています。「—」は、このサイトで出典を確かめられていない項目です（その銘柄に無いという意味ではありません）。</p>' +
      '<p><button type="button" id="compare-clear" class="link-button">比べるリストを空にする</button></p>';
    var clear = document.getElementById("compare-clear");
    clear.addEventListener("click", function () { save([]); refresh(); });
    Array.prototype.forEach.call(root.querySelectorAll("[data-compare]"), function (b) {
      b.setAttribute("aria-pressed", "true");
      b.textContent = "外す";
    });
  }
  window.CompareList = { has: has, toggle: toggle, refresh: refresh };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", refresh);
  else refresh();
})();
