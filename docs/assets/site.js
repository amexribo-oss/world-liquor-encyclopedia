// 年齢確認（はじめて訪れたときだけ表示。結果はこのブラウザの中だけに保存します）
(function () {
  var KEY = "sekai-sake-age-ok";
  try {
    if (localStorage.getItem(KEY) === "1") return;
  } catch (e) {}
  // 検索エンジンのロボットには表示しない（本文はふつうに読めるようにする）
  if (/bot|crawl|spider|slurp|lighthouse/i.test(navigator.userAgent)) return;

  var gate = document.createElement("div");
  gate.className = "age-gate";
  gate.setAttribute("role", "dialog");
  gate.setAttribute("aria-modal", "true");
  gate.setAttribute("aria-labelledby", "age-title");
  gate.innerHTML =
    '<div class="age-box">' +
    '<h2 id="age-title">年齢の確認</h2>' +
    "<p>このサイトはお酒に関する情報を掲載しています。<br>あなたは20歳以上ですか？</p>" +
    '<div class="age-btns"><button type="button" class="yes">はい（20歳以上）</button><button type="button" class="no">いいえ</button></div>' +
    '<p class="age-small">お酒は二十歳になってから。20歳未満の者の飲酒は法律で禁じられています。</p>' +
    "</div>";
  document.body.appendChild(gate);
  document.documentElement.style.overflow = "hidden";
  var yes = gate.querySelector(".yes");
  yes.focus();
  yes.addEventListener("click", function () {
    try {
      localStorage.setItem(KEY, "1");
    } catch (e) {}
    gate.remove();
    document.documentElement.style.overflow = "";
  });
  gate.querySelector(".no").addEventListener("click", function () {
    gate.querySelector(".age-box").innerHTML =
      '<h2 id="age-title">ご覧いただけません</h2>' +
      "<p>20歳未満の方はこのサイトをご覧いただけません。</p>" +
      '<p class="age-small">お酒は二十歳になってから。20歳未満の者の飲酒は法律で禁じられています。</p>';
  });
})();
