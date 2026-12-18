// 管理画面の動き
(function () {
  var D = null; // サーバーから読んだデータ
  var kind = "brands";
  var currentId = null; // 編集中の元のID（新規なら ""）
  var draft = null;

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var today = function () {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  function get(o, path) { return path.split(".").reduce(function (a, k) { return a == null ? undefined : a[k]; }, o); }
  function set(o, path, v) {
    var ks = path.split("."), last = ks.pop();
    var t = ks.reduce(function (a, k) { if (a[k] == null || typeof a[k] !== "object") a[k] = {}; return a[k]; }, o);
    t[last] = v;
  }

  var FIELDS = {
    brands: [
      { k: "id", label: "ID（ページのURLになる英字）", req: 1, hint: "半角の英小文字・数字・ハイフン。例：dassai、jack-daniels" },
      { k: "name", label: "名前（日本での一般的な表記）", req: 1 },
      { k: "nameEn", label: "ラテン文字の名前", hint: "例：Dassai" },
      { k: "nameLocal", label: "原語の表記（上と違うときだけ）", hint: "例：貴州茅台酒、참이슬" },
      { k: "kana", label: "よみ（ひらがな）", hint: "検索に使います" },
      { k: "type", label: "種類", req: 1, select: "types" },
      { k: "country", label: "国", req: 1, select: "countries" },
      { k: "area", label: "産地" },
      { k: "maker", label: "製造元" },
      { k: "founded.year", label: "創業・誕生の年（数字）", num: 1 },
      { k: "founded.what", label: "何の年か", hint: "例：蒸留所の創業、ブランドの誕生" },
      { k: "abv.value", label: "度数", hint: "例：40%、15〜16%" },
      { k: "abv.product", label: "度数を確かめた商品名", hint: "例：獺祭 純米大吟醸45" },
      { k: "summary", label: "一言紹介（1文）", req: 1, area: 1 },
      { k: "history", label: "歴史", area: 1 },
      { k: "production", label: "製造方法の特徴", area: 1 },
      { k: "taste", label: "味わい（メーカーなどの説明として書く）", area: 1, hint: "例：メーカーは「〜」と紹介している" },
      { k: "publicNote", label: "読者向けの注記（サイトに表示されます）", area: 1, hint: "例：定義が国によって違う、資料によって年が違うので載せていない、など" },
      { k: "note", label: "編集メモ（サイトには表示されません）", area: 1 },
    ],
    types: [
      { k: "id", label: "ID（ページのURLになる英字）", req: 1, hint: "例：whisky" },
      { k: "name", label: "名前", req: 1 },
      { k: "nameEn", label: "英語の名前" },
      { k: "nameLocal", label: "原語の表記（例：白酒、막걸리）" },
      { k: "kana", label: "よみ（ひらがな）" },
      { k: "group", label: "大分類", req: 1, select: "groups" },
      { k: "order", label: "並び順（小さいほど先）", num: 1 },
      { k: "origins", label: "発祥・主な産地の国ID（カンマ区切り）", list: 1, hint: "例：jp　／　pe, cl" },
      { k: "summary", label: "一言紹介（1文）", req: 1, area: 1 },
      { k: "definition", label: "定義（どの法令・基準かを文中に書く）", area: 1 },
      { k: "history", label: "歴史", area: 1 },
      { k: "production", label: "つくり方", area: 1 },
      { k: "abvNote", label: "度数の決まり・目安", area: 1 },
      { k: "publicNote", label: "読者向けの注記（サイトに表示されます）", area: 1 },
      { k: "note", label: "編集メモ（サイトには表示されません）", area: 1 },
    ],
    countries: [
      { k: "id", label: "国ID（ISOの2文字）", req: 1, hint: "例：jp、fr、mx" },
      { k: "name", label: "名前", req: 1 },
      { k: "nameEn", label: "英語の名前" },
      { k: "kana", label: "よみ（ひらがな・検索用）" },
      { k: "region", label: "地域", req: 1, select: "regions" },
    ],
  };
  var SUPPORTS = {
    brands: ["summary", "history", "production", "taste", "abv", "founded", "area", "maker", "publicNote"],
    types: ["summary", "definition", "history", "production", "abvNote", "publicNote"],
  };
  var NAMES = { brands: "銘柄", types: "種類", countries: "国" };

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: { "Content-Type": "application/json", "X-Admin": "1" },
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) { return r.json(); });
  }
  function msg(text, ok) {
    var m = $("#msg");
    m.hidden = !text;
    m.className = "msg " + (ok ? "ok" : "err");
    m.innerHTML = text;
    if (text) window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function load() {
    return fetch("/api/data").then(function (r) { return r.json(); }).then(function (d) { D = d; renderList(); });
  }

  function label(item) {
    if (kind === "brands") {
      var t = D.types.filter(function (x) { return x.id === item.type; })[0];
      return esc(item.name) + "<small>" + esc(item.id) + "・" + esc(t ? t.name : item.type) + "</small>";
    }
    return esc(item.name) + "<small>" + esc(item.id) + "</small>";
  }
  function renderList() {
    var f = $("#filter").value.trim().toLowerCase();
    var list = D[kind].slice().sort(function (a, b) { return (a.kana || a.name).localeCompare(b.kana || b.name, "ja"); });
    $("#list").innerHTML = list
      .filter(function (x) { return !f || (x.name + " " + (x.nameEn || "") + " " + x.id + " " + (x.kana || "")).toLowerCase().indexOf(f) >= 0; })
      .map(function (x) { return '<li><button type="button" data-id="' + esc(x.id) + '"' + (x.id === currentId ? ' class="on"' : "") + ">" + label(x) + "</button></li>"; })
      .join("");
  }

  function optionsFor(sel, value) {
    var opts = sel === "types" ? D.types.map(function (t) { return [t.id, t.name + "（" + t.group + "）"]; })
      : sel === "countries" ? D.countries.map(function (c) { return [c.id, c.name + "（" + c.id + "）"]; })
      : sel === "groups" ? D.groups.map(function (g) { return [g, g]; })
      : D.regions.map(function (r) { return [r.id, r.name]; });
    return '<option value="">選んでください</option>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === value ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("");
  }

  function fieldHtml(f) {
    var v = get(draft, f.k);
    if (f.list && Array.isArray(v)) v = v.join(", ");
    var id = "f-" + f.k.replace(".", "-");
    var input = f.select
      ? '<select id="' + id + '" data-k="' + f.k + '">' + optionsFor(f.select, v) + "</select>"
      : f.area
      ? '<textarea id="' + id + '" data-k="' + f.k + '">' + esc(v) + "</textarea>"
      : '<input id="' + id + '" data-k="' + f.k + '" type="' + (f.num ? "number" : "text") + '" value="' + esc(v) + '">';
    return '<label for="' + id + '"' + (f.area ? ' style="grid-column:1/-1"' : "") + '><span class="' + (f.req ? "req" : "") + '">' + esc(f.label) + "</span>" + input + (f.hint ? '<span class="hint">' + esc(f.hint) + "</span>" : "") + "</label>";
  }

  // スペック・主な商品・所有の移り変わり（管理画面ではまだ編集できないが、出典との結びつきは表示して保つ）
  function detailKeys() {
    if (kind !== "brands") return [];
    var ks = [];
    (draft.specs || []).forEach(function (x) { var k = "spec." + x.key; if (ks.indexOf(k) < 0) ks.push(k); });
    if ((draft.products || []).length) ks.push("products");
    if ((draft.owners || []).length) ks.push("owners");
    return ks;
  }
  function detailsHtml() {
    var ks = detailKeys();
    if (!ks.length) return "";
    var rows = (draft.specs || []).map(function (x) { return "<li>" + esc(D.supportFields["spec." + x.key] || x.key) + "：" + esc(x.value) + (x.product ? "（" + esc(x.product) + "）" : "") + "</li>"; });
    (draft.products || []).forEach(function (p) { rows.push("<li>主な商品：" + esc(p.name) + (p.abv ? "　" + esc(p.abv) : "") + "</li>"); });
    (draft.owners || []).forEach(function (o) { rows.push("<li>所有の移り変わり：" + esc(o.year) + "年 " + esc(o.what) + "</li>"); });
    return '<fieldset><legend>スペック・主な商品・所有の移り変わり（表示のみ）</legend><p class="hint">この画面ではまだ書きかえられません。保存しても消えません。直すときは data/brands のファイルを直接直してください。</p><ul>' + rows.join("") + "</ul></fieldset>";
  }

  function sourceHtml(s, i) {
    var sup = (SUPPORTS[kind] || []).concat(detailKeys());
    return (
      '<div class="src" data-i="' + i + '"><div class="src-head"><strong>出典 ' + (i + 1) + '</strong><button type="button" class="danger" data-del-src="' + i + '">この出典を消す</button></div>' +
      '<div class="grid">' +
      '<label><span class="req">ページ名</span><input type="text" data-s="title" value="' + esc(s.title) + '"></label>' +
      '<label>発行元（会社・団体名）<input type="text" data-s="publisher" value="' + esc(s.publisher) + '"></label>' +
      '<label style="grid-column:1/-1"><span class="req">URL</span><input type="url" data-s="url" value="' + esc(s.url) + '"></label>' +
      '<label><span class="req">参照日（確認した日）</span><input type="date" data-s="accessed" value="' + esc(s.accessed || today()) + '"></label>' +
      "</div>" +
      '<div class="supports"><span class="hint">この出典で確かめた項目：</span>' +
      sup.map(function (k) {
        return '<label class="inline"><input type="checkbox" data-sup="' + k + '"' + ((s.supports || []).indexOf(k) >= 0 ? " checked" : "") + ">" + esc(D.supportFields[k]) + "</label>";
      }).join("") +
      "</div></div>"
    );
  }

  function imageHtml() {
    var im = draft.image || {};
    return (
      "<fieldset><legend>写真（任意）</legend>" +
      '<p class="hint">メーカーの写真は使いません。Wikimedia Commons のファイルページ（https://commons.wikimedia.org/wiki/File:〜）のURLを入れて「利用条件を確認して取り込む」を押すと、作者とライセンスが自動で入ります。使えるのは CC0・パブリックドメイン・CC BY・CC BY-SA だけです。</p>' +
      '<div class="grid"><label style="grid-column:1/-1">Commons のファイルページURL<input type="url" id="commons-url" value="' + esc(im.page) + '"></label></div>' +
      '<p><button type="button" id="commons-get">利用条件を確認して取り込む</button>　<button type="button" id="img-clear" class="danger">写真を外す</button></p>' +
      '<div class="grid">' +
      '<label>画像URL<input type="url" data-img="thumb" value="' + esc(im.thumb) + '" readonly></label>' +
      '<label>作者<input type="text" data-img="author" value="' + esc(im.author) + '" readonly></label>' +
      '<label>ライセンス<input type="text" data-img="license" value="' + esc(im.license) + '" readonly></label>' +
      '<label>ライセンスのURL<input type="url" data-img="licenseUrl" value="' + esc(im.licenseUrl) + '" readonly></label>' +
      '<input type="hidden" data-img="page" value="' + esc(im.page) + '">' +
      '<label style="grid-column:1/-1">写真の説明（何が写っているか）<input type="text" data-img="caption" value="' + esc(im.caption) + '"><span class="hint">例：「○○酒造の蔵の外観」「○○の瓶」。商品ではなく蔵や畑の写真のときに、読む人が誤解しないためです。Commons の説明に書かれていることだけを書きます。</span></label>' +
      "</div>" + (im.thumb ? '<img class="img-preview" src="' + esc(im.thumb) + '" alt="">' : "") + "</fieldset>"
    );
  }

  function renderEditor() {
    var fs = FIELDS[kind];
    var html = "<h1>" + NAMES[kind] + (currentId ? "を直す：" + esc(draft.name) : "を新しく追加") + "</h1>";
    html += '<fieldset><legend>基本の情報</legend><div class="grid">' + fs.filter(function (f) { return !f.area; }).map(fieldHtml).join("") + "</div></fieldset>";
    var areas = fs.filter(function (f) { return f.area; });
    if (areas.length) html += '<fieldset><legend>文章（出典をもとに自分の言葉で）</legend><div class="grid">' + areas.map(fieldHtml).join("") + "</div></fieldset>";
    if (kind !== "countries") {
      html += detailsHtml();
      html += imageHtml();
      html += '<fieldset><legend>出典（1件以上必須）</legend><div id="sources">' + (draft.sources || []).map(sourceHtml).join("") + '</div><button type="button" id="add-src">＋ 出典を追加</button></fieldset>';
    }
    html += '<div class="actions"><button type="button" class="primary" id="save">保存してサイトを作り直す</button>';
    if (kind === "brands" && currentId) html += '<button type="button" class="danger" id="del">この銘柄を削除</button>';
    if (currentId && kind !== "countries") html += '<a href="/' + kind + "/" + esc(currentId) + '/" target="_blank">サイトでこのページを見る</a>';
    html += "</div>";
    $("#editor").innerHTML = html;
  }

  function collect() {
    var o = JSON.parse(JSON.stringify(draft));
    FIELDS[kind].forEach(function (f) {
      var el = $('[data-k="' + f.k + '"]');
      var v = el.value.trim();
      if (f.num) v = v === "" ? null : Number(v);
      if (f.list) v = v ? v.split(/[,、\s]+/).filter(Boolean) : [];
      set(o, f.k, v === "" ? null : v);
    });
    if (kind === "brands") {
      if (o.founded && o.founded.year == null && !o.founded.what) o.founded = null;
      if (o.abv && !o.abv.value && !o.abv.product) o.abv = null;
    }
    if (kind === "types" && o.origins && !o.origins.length) o.origins = null;
    if (kind !== "countries") {
      o.sources = Array.prototype.map.call(document.querySelectorAll("#sources .src"), function (box) {
        var s = {};
        ["title", "publisher", "url", "accessed"].forEach(function (k) { s[k] = $('[data-s="' + k + '"]', box).value.trim(); });
        s.supports = Array.prototype.filter.call(box.querySelectorAll("[data-sup]"), function (c) { return c.checked; }).map(function (c) { return c.getAttribute("data-sup"); });
        return s;
      });
      var img = {};
      ["thumb", "page", "author", "license", "licenseUrl", "caption"].forEach(function (k) { img[k] = $('[data-img="' + k + '"]').value.trim(); });
      o.image = img.thumb ? img : null;
      if (o.image && !o.image.licenseUrl) o.image.licenseUrl = null;
      if (o.image && !o.image.caption) delete o.image.caption;
    }
    return o;
  }

  function open(id) {
    currentId = id;
    var src = id ? D[kind].filter(function (x) { return x.id === id; })[0] : null;
    draft = src ? JSON.parse(JSON.stringify(src)) : kind === "countries" ? {} : { sources: [{ accessed: today(), supports: [] }] };
    msg("");
    renderEditor();
    renderList();
  }

  // ライセンスの確認（lib/data.mjs の licenseAllowed と同じ決まり）
  function licenseAllowed(name) {
    var t = String(name || "").trim().toLowerCase();
    if (/^(cc0( 1\.0)?|public domain|pd|pd-[a-z0-9-]+)$/.test(t)) return true;
    return /^cc[- ]by(-sa)?( \d(\.\d)?)?( [a-z]{2}(-[a-z]+)?)?$/.test(t);
  }
  function stripHtml(s) {
    var d = document.createElement("div");
    d.innerHTML = s || "";
    return (d.textContent || "").replace(/\s+/g, " ").trim();
  }
  function commonsImport() {
    var url = $("#commons-url").value.trim();
    var m = /\/wiki\/(File:[^?#]+)/.exec(url);
    if (!m) { msg("Commons のファイルページのURL（https://commons.wikimedia.org/wiki/File:〜）を入れてください。"); return; }
    var title = decodeURIComponent(m[1]);
    var q = "https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=640&format=json&origin=*&titles=" + encodeURIComponent(title);
    fetch(q).then(function (r) { return r.json(); }).then(function (j) {
      var pages = j.query && j.query.pages;
      var p = pages && pages[Object.keys(pages)[0]];
      var ii = p && p.imageinfo && p.imageinfo[0];
      if (!ii) { msg("その画像が見つかりませんでした。URLを確かめてください。"); return; }
      var md = ii.extmetadata || {};
      var lic = md.LicenseShortName ? md.LicenseShortName.value : "";
      if (!licenseAllowed(lic)) { msg("この画像のライセンス「" + esc(lic || "不明") + "」は、このサイトでは使えません（CC0・パブリックドメイン・CC BY・CC BY-SA のみ）。"); return; }
      var set1 = function (k, v) { $('[data-img="' + k + '"]').value = v || ""; };
      set1("thumb", ii.thumburl || ii.url);
      set1("page", ii.descriptionurl);
      set1("author", stripHtml(md.Artist && md.Artist.value) || "作者不明");
      set1("license", lic);
      set1("licenseUrl", md.LicenseUrl ? md.LicenseUrl.value : "");
      set1("caption", "");
      var desc = stripHtml(md.ImageDescription && md.ImageDescription.value).slice(0, 200);
      msg("利用条件を確認して取り込みました：" + esc(lic) + "（作者：" + esc(stripHtml(md.Artist && md.Artist.value)) + "）。保存すると反映されます。" + (desc ? "\nCommons の説明：" + esc(desc) + "\n→ これをもとに「写真の説明」を日本語で入れてください。" : "\n「写真の説明」に、何が写っているかを入れてください。"), true);
    }).catch(function () { msg("Commons に接続できませんでした。インターネット接続を確かめてください。"); });
  }

  function save() {
    var item = collect();
    $("#save").disabled = true;
    msg("保存しています…", true);
    api("PUT", "/api/" + kind + "/" + encodeURIComponent(currentId || ""), item).then(function (r) {
      $("#save").disabled = false;
      if (!r.ok) { msg("保存できませんでした。次の点を直してください。\n・" + (r.errors || []).map(esc).join("\n・")); return; }
      var b = r.build || {};
      return load().then(function () {
        draft = D[kind].filter(function (x) { return x.id === item.id; })[0] || item;
        currentId = item.id;
        renderEditor();
        renderList();
        msg(b.ok ? "保存して、サイトを作り直しました。\n" + esc(b.log) : "保存しましたが、サイトの作り直しで問題が見つかりました。\n" + esc(b.log), b.ok);
      });
    }).catch(function (e) { $("#save").disabled = false; msg("保存できませんでした：" + esc(e.message)); });
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest("button");
    if (!t) return;
    if (t.parentNode && t.parentNode.classList && t.parentNode.classList.contains("tabs")) {
      kind = t.getAttribute("data-kind");
      Array.prototype.forEach.call(document.querySelectorAll(".tabs button"), function (b) { b.classList.toggle("on", b === t); });
      currentId = null;
      $("#editor").innerHTML = "";
      renderList();
      return;
    }
    if (t.hasAttribute("data-id")) return open(t.getAttribute("data-id"));
    if (t.id === "add") return open("");
    if (t.id === "save") return save();
    if (t.id === "add-src") {
      draft = Object.assign(collect(), {});
      draft.sources.push({ accessed: today(), supports: [] });
      renderEditor();
      return;
    }
    if (t.hasAttribute("data-del-src")) {
      draft = collect();
      draft.sources.splice(Number(t.getAttribute("data-del-src")), 1);
      renderEditor();
      return;
    }
    if (t.id === "commons-get") return commonsImport();
    if (t.id === "img-clear") {
      ["thumb", "page", "author", "license", "licenseUrl", "caption"].forEach(function (k) { $('[data-img="' + k + '"]').value = ""; });
      $("#commons-url").value = "";
      return;
    }
    if (t.id === "del") {
      if (!confirm("「" + draft.name + "」を削除しますか？（data/_trash フォルダに移すので、あとで戻せます）")) return;
      api("DELETE", "/api/brands/" + encodeURIComponent(currentId)).then(function (r) {
        if (!r.ok) { msg((r.errors || []).map(esc).join("\n")); return; }
        currentId = null;
        $("#editor").innerHTML = "";
        load().then(function () { msg("削除して、サイトを作り直しました。", true); });
      });
      return;
    }
    if (t.id === "rebuild") {
      msg("作り直しています…", true);
      api("POST", "/api/build").then(function (r) { msg(esc(r.log), r.ok); });
    }
  });
  $("#filter").addEventListener("input", renderList);
  load();
})();
