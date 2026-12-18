// 蔵元名鑑のしぼり込み
(() => {
  const q = document.getElementById("makers-q");
  if (!q) return;
  const out = document.getElementById("makers-n");
  const norm = (s) => s.normalize("NFKC").toLowerCase().replace(/\s/g, "");
  const sections = [...document.querySelectorAll(".makers-pref")].map((s) => ({
    el: s,
    rows: [...s.querySelectorAll("tbody tr")].map((tr) => ({ tr, text: norm(tr.textContent + s.id) })),
  }));
  q.closest(".makers-filter").hidden = false;
  q.addEventListener("input", () => {
    const k = norm(q.value);
    let n = 0;
    for (const s of sections) {
      let shown = 0;
      for (const r of s.rows) {
        const ok = !k || r.text.includes(k);
        r.tr.hidden = !ok;
        if (ok) shown++;
      }
      s.el.hidden = !shown;
      n += shown;
    }
    out.textContent = k ? `${n}軒` : "";
  });
})();

// 蔵元名鑑の入口：全部の名鑑をまとめてさがす
(() => {
  const q = document.getElementById("makers-all-q");
  const data = window.MAKERS_INDEX;
  if (!q || !data) return;
  const box = q.closest(".makers-all");
  const wrap = box.querySelector(".makers-wrap");
  const body = box.querySelector("tbody");
  const out = document.getElementById("makers-all-n");
  const norm = (s) => s.normalize("NFKC").toLowerCase();
  const rows = data.rows.map((r) => ({ r, text: norm(r.slice(1).join(" ") + " " + data.kinds[r[0]]).replace(/\s/g, "") }));
  const MAX = 100;
  box.hidden = false;
  q.addEventListener("input", () => {
    const words = norm(q.value).split(/\s+/).filter(Boolean);
    body.textContent = "";
    wrap.hidden = true;
    out.textContent = "";
    if (!words.length) return;
    const hits = rows.filter((x) => words.every((w) => x.text.includes(w)));
    // 銘柄名がぴったりの造り手を先に出す
    const exact = (x) => (norm(x.r[4]).split("、").some((b) => words.includes(b.replace(/\s/g, ""))) ? 0 : 1);
    hits.sort((a, b) => exact(a) - exact(b));
    out.textContent = hits.length ? hits.length + "軒" + (hits.length > MAX ? "（はじめの" + MAX + "軒を表示。言葉を足すとしぼれます）" : "") : "見つかりませんでした。";
    for (const { r } of hits.slice(0, MAX)) {
      const tr = body.insertRow();
      tr.insertCell().textContent = r[1];
      tr.insertCell().textContent = [r[2], r[3]].filter(Boolean).join(" ");
      tr.insertCell().textContent = r[4];
      const a = document.createElement("a");
      a.href = r[0] + "/#" + encodeURIComponent(r[2]);
      a.textContent = data.kinds[r[0]];
      tr.insertCell().append(a);
    }
    wrap.hidden = !hits.length;
  });
})();
