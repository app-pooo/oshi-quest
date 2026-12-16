
"use strict";

/* ========================================
   OSHI QUEST
   勇者よ、所持金を見よ。
   Created by app-pooo
======================================== */

const $ = id => document.getElementById(id);

const SITE_URL =
  "https://app-pooo.github.io/oshi-quest/";

const yen = value =>
  value.toLocaleString("ja-JP") + "円";

const number = value =>
  value.toLocaleString("ja-JP");

let currentMode = "oshi";
let lastResult = null;
let soundEnabled = false;
let audioContext = null;
let dialogueTimer = null;

const reducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
);

/* ========================================
   モード設定
======================================== */

const MODES = {
  oshi: {
    name: "推しを探す",
    description:
      "欲しいグッズが1個以上出る確率を調べるぞ。",
    label: "欲しいグッズが1個以上出る確率",
    failure: "1個も出ない確率"
  },

  complete: {
    name: "全種を集める",
    description:
      "すべての種類のグッズが揃う確率を調べるぞ。",
    label: "全種類コンプリートする確率",
    failure: "全種類揃わない確率"
  },

  duplicate: {
    name: "ダブりを知る",
    description:
      "同じ種類のグッズが重複する確率を調べるぞ。",
    label: "ダブりが1個以上発生する確率",
    failure: "ダブりが発生しない確率"
  },

  budget: {
    name: "所持金で挑む",
    description:
      "予算内で何個買えて、推しを引けるか調べるぞ。",
    label: "予算内で欲しいグッズが出る確率",
    failure: "1個も出ない確率"
  }
};

/* ========================================
   確率表示
======================================== */

function formatProbability(p, certain = false) {

  p = Math.max(0, Math.min(1, p));

  if (certain) {
    return p === 1 ? "100%" : "0%";
  }

  if (p > 0.9999) {
    return ">99.99%";
  }

  if (p < 0.0001) {
    return "<0.01%";
  }

  return (p * 100).toFixed(2) + "%";
}

function probabilityPair(
  success,
  failure,
  certain = false
) {
  return {
    p: Math.max(0, Math.min(1, success)),
    q: Math.max(0, Math.min(1, failure)),
    certain
  };
}

/* ========================================
   推しを引く確率
======================================== */

function oshiProbability(n, k, count) {

  if (count === 0) {
    return probabilityPair(0, 1, true);
  }

  if (k === n) {
    return probabilityPair(1, 0, true);
  }

  const logFailure =
    count * Math.log1p(-k / n);

  return probabilityPair(
    -Math.expm1(logFailure),
    Math.exp(logFailure)
  );
}

/* ========================================
   コンプ確率
   動的計画法で計算
======================================== */

function completeProbability(n, count) {

  if (count < n) {
    return probabilityPair(0, 1, true);
  }

  if (n === 1) {
    return probabilityPair(1, 0, true);
  }

  /*
    未取得の種類が残る確率の上限。
    極端に購入数が多い場合の負荷を抑える。
  */

  const upperBound =
    n * Math.exp(
      count * Math.log1p(-1 / n)
    );

  if (upperBound < 1e-12) {
    return probabilityPair(
      1 - upperBound,
      upperBound
    );
  }

  let dp = new Float64Array(n + 1);

  dp[0] = 1;

  for (let i = 0; i < count; i++) {

    const next = new Float64Array(n + 1);
    const max = Math.min(i, n);

    for (let j = 0; j <= max; j++) {

      next[j] += dp[j] * j / n;

      if (j < n) {
        next[j + 1] +=
          dp[j] * (n - j) / n;
      }
    }

    dp = next;
  }

  let failure = 0;

  for (let j = 0; j < n; j++) {
    failure += dp[j];
  }

  return probabilityPair(dp[n], failure);
}

/* ========================================
   ダブり確率
======================================== */

function duplicateProbability(n, count) {

  if (count <= 1) {
    return probabilityPair(0, 1, true);
  }

  if (count > n) {
    return probabilityPair(1, 0, true);
  }

  let logNoDuplicate = 0;

  for (let i = 0; i < count; i++) {
    logNoDuplicate += Math.log1p(-i / n);
  }

  return probabilityPair(
    -Math.expm1(logNoDuplicate),
    Math.exp(logNoDuplicate)
  );
}

/* ========================================
   モード別計算
======================================== */

function calculateProbability(mode, n, k, count) {

  switch (mode) {

    case "complete":
      return completeProbability(n, count);

    case "duplicate":
      return duplicateProbability(n, count);

    default:
      return oshiProbability(n, k, count);
  }
}

/* ========================================
   目標確率から必要個数を逆算
======================================== */

function requiredCount(n, k, goal) {

  if (k === n) {
    return 1;
  }

  let count = Math.ceil(
    Math.log1p(-goal) /
    Math.log1p(-k / n)
  );

  while (
    count > 1 &&
    oshiProbability(n, k, count - 1).p >= goal
  ) {
    count--;
  }

  while (
    oshiProbability(n, k, count).p < goal
  ) {
    count++;
  }

  return count;
}

/* ========================================
   コンプまでの平均購入個数
======================================== */

function expectedCompleteCount(n) {

  let harmonic = 0;

  for (let i = 1; i <= n; i++) {
    harmonic += 1 / i;
  }

  return n * harmonic;
}

/* ========================================
   オリジナル8bit効果音
======================================== */

function playSound(type = "select") {

  if (!soundEnabled) return;

  try {

    const AudioClass =
      window.AudioContext ||
      window.webkitAudioContext;

    if (!AudioClass) return;

    if (!audioContext) {
      audioContext = new AudioClass();
    }

    if (audioContext.state === "suspended") {
      audioContext.resume().catch(() => {});
    }

    const sounds = {
      select: [440],
      calculate: [523.25, 659.25, 783.99],
      error: [220, 164.81],
      save: [392, 523.25, 659.25]
    };

    const notes =
      sounds[type] || sounds.select;

    notes.forEach((frequency, index) => {

      const oscillator =
        audioContext.createOscillator();

      const gain =
        audioContext.createGain();

      const start =
        audioContext.currentTime +
        index * 0.09;

      oscillator.type = "square";

      oscillator.frequency.setValueAtTime(
        frequency,
        start
      );

      gain.gain.setValueAtTime(
        0.025,
        start
      );

      gain.gain.exponentialRampToValueAtTime(
        0.001,
        start + 0.085
      );

      oscillator.connect(gain);
      gain.connect(audioContext.destination);

      oscillator.start(start);
      oscillator.stop(start + 0.09);
    });

  } catch (error) {
    console.warn("Sound unavailable", error);
  }
}

$("sound-toggle").addEventListener(
  "click",
  () => {

    soundEnabled = !soundEnabled;

    $("sound-toggle").textContent =
      soundEnabled
        ? "SOUND : ON"
        : "SOUND : OFF";

    $("sound-toggle").setAttribute(
      "aria-pressed",
      String(soundEnabled)
    );

    if (soundEnabled) {
      playSound("select");
    }
  }
);

/* ========================================
   結果のリセット
======================================== */

function resetResults() {

  lastResult = null;

  clearTimeout(dialogueTimer);

  [
    "result-section",
    "dialogue-section",
    "simulation-section",
    "goal-section",
    "compare-section",
    "compare-result",
    "share-section"
  ].forEach(id => {
    $(id).hidden = true;
  });

  $("share-status").textContent = "";
  $("form-error").hidden = true;
}

/* ========================================
   コマンド切り替え
======================================== */

function setMode(mode) {

  if (!MODES[mode]) return;

  currentMode = mode;

  document.querySelectorAll(
    ".command-button"
  ).forEach(button => {

    const active =
      button.dataset.mode === mode;

    button.classList.toggle(
      "active",
      active
    );

    button.setAttribute(
      "aria-pressed",
      String(active)
    );
  });

  const usesTarget =
    mode === "oshi" ||
    mode === "budget";

  const usesBudget =
    mode === "budget";

  $("mode-description").textContent =
    MODES[mode].description;

  $("target-group").hidden = !usesTarget;
  $("target-types").disabled = !usesTarget;

  $("quantity-group").hidden = usesBudget;
  $("quantity").disabled = usesBudget;

  $("budget-group").hidden = !usesBudget;
  $("budget").disabled = !usesBudget;
  $("budget").required = usesBudget;

  resetResults();
}

document.querySelectorAll(
  ".command-button"
).forEach(button => {

  button.addEventListener("click", () => {

    playSound("select");

    setMode(button.dataset.mode);
  });
});

/* ========================================
   入力項目
======================================== */

$("total-types").addEventListener(
  "input",
  () => {

    const total = Number(
      $("total-types").value
    );

    $("target-types").max =
      Number.isInteger(total) &&
      total >= 1 &&
      total <= 500
        ? total
        : 500;
  }
);

function updateQuantity(change) {

  const input = $("quantity");

  const current =
    Number(input.value) || 1;

  input.value = Math.max(
    1,
    Math.min(
      10000,
      Math.floor(current) + change
    )
  );

  playSound("select");
  resetResults();
}

$("quantity-minus").addEventListener(
  "click",
  () => updateQuantity(-1)
);

$("quantity-plus").addEventListener(
  "click",
  () => updateQuantity(1)
);

function updateBudgetButtons() {

  document.querySelectorAll(
    "[data-budget]"
  ).forEach(button => {

    const active =
      Number(button.dataset.budget) ===
      Number($("budget").value);

    button.classList.toggle(
      "active",
      active
    );

    button.setAttribute(
      "aria-pressed",
      String(active)
    );
  });
}

document.querySelectorAll(
  "[data-budget]"
).forEach(button => {

  button.addEventListener("click", () => {

    $("budget").value =
      button.dataset.budget;

    updateBudgetButtons();
    resetResults();
    playSound("select");
  });
});

$("budget").addEventListener(
  "input",
  updateBudgetButtons
);

$("quest-form").addEventListener(
  "input",
  resetResults
);

/* ========================================
   入力チェック
======================================== */

function readInteger(id, min, max, label) {

  const raw = $(id).value.trim();
  const value = Number(raw);

  if (
    raw === "" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(
      label + "は" +
      number(min) + "〜" +
      number(max) +
      "の整数で入力するのじゃ。"
    );
  }

  return value;
}

function showError(message) {

  resetResults();

  $("form-error").textContent =
    "＊ " + message;

  $("form-error").hidden = false;

  playSound("error");
}

/* ========================================
   RPG風メッセージ表示
======================================== */

function typeMessage(element, message) {

  clearTimeout(dialogueTimer);

  if (reducedMotion.matches) {
    element.textContent = message;
    return;
  }

  const letters = Array.from(message);

  element.textContent = "";

  let index = 0;

  function next() {

    element.textContent +=
      letters[index] || "";

    index++;

    if (index < letters.length) {
      dialogueTimer =
        setTimeout(next, 18);
    }
  }

  next();
}

/* ========================================
   冒険の結果メッセージ
======================================== */

function createDialogue(result) {

  const {
    mode,
    count,
    cost,
    probability
  } = result;

  const success = formatProbability(
    probability.p,
    probability.certain
  );

  const failure = formatProbability(
    probability.q,
    probability.certain
  );

  if (count === 0) {
    return (
      "＊ 所持金が　足りないようじゃ！\n\n" +
      "今回の予算では　グッズを\n" +
      "1個も購入できないぞ。\n\n" +
      "無理をする必要は　ないのじゃ。"
    );
  }

  if (mode === "complete") {

    return (
      "＊ 勇者よ。\n\n" +
      number(count) +
      "個のグッズを　手に入れても\n" +
      "全種類が　揃う確率は\n" +
      success + "　なのじゃ。\n\n" +
      "コンプできない確率は\n" +
      failure + "。\n\n" +
      "所持金も　大切にな。"
    );
  }

  if (mode === "duplicate") {

    return (
      "＊ 冒険の結果が　出たぞ！\n\n" +
      "同じグッズを　引く確率は\n" +
      success + "。\n\n" +
      "ダブりなしで　終えられる確率は\n" +
      failure + "　のようじゃ。\n\n" +
      "交換という手段も　あるぞ。"
    );
  }

  return (
    "＊ 勇者よ、所持金を見よ。\n\n" +
    yen(cost) +
    "を　使ったとき\n" +
    "欲しいグッズが出る確率は\n" +
    success + "。\n\n" +
    "1個も出ない確率は\n" +
    failure + "　なのじゃ。\n\n" +
    "確率は　約束ではない。\n" +
    "無理のない冒険を　心がけるのじゃぞ。"
  );
}

/* ========================================
   計算結果の表示
======================================== */

function renderResult(result) {

  const {
    mode,
    count,
    cost,
    remaining,
    probability
  } = result;

  $("result-label").textContent =
    MODES[mode].label;

  $("failure-label").textContent =
    MODES[mode].failure;

  $("result-probability").textContent =
    formatProbability(
      probability.p,
      probability.certain
    );

  $("failure-probability").textContent =
    formatProbability(
      probability.q,
      probability.certain
    );

  $("result-quantity").textContent =
    number(count) + " 個";

  $("result-cost").textContent =
    yen(cost);

  $("remaining-row").hidden =
    mode !== "budget";

  $("result-remaining").textContent =
    yen(remaining);

  const meterPercent =
    probability.certain
      ? probability.p * 100
      : Math.min(
          99.999,
          probability.p * 100
        );

  $("probability-meter").setAttribute(
    "aria-valuenow",
    String(meterPercent)
  );

  $("probability-meter").setAttribute(
    "aria-valuetext",
    $("result-probability").textContent
  );

  $("probability-bar").style.width = "0%";

  $("result-section").hidden = false;
  $("dialogue-section").hidden = false;

  $("probability-bar").getBoundingClientRect();

  $("probability-bar").style.width =
    meterPercent + "%";

  typeMessage(
    $("result-dialogue"),
    createDialogue(result)
  );

  renderSimulation(result);
  renderGoals(result);

  $("compare-section").hidden = false;
  $("compare-result").hidden = true;
  $("share-section").hidden = false;

  $("share-status").textContent = "";

  $("result-section").scrollIntoView({
    behavior:
      reducedMotion.matches
        ? "auto"
        : "smooth",
    block: "start"
  });
}

/* ========================================
   購入個数別シミュレーション
======================================== */

function renderSimulation(result) {

  const {
    mode,
    n,
    k,
    price,
    count,
    budget
  } = result;

  const list = $("simulation-list");

  list.textContent = "";

  const description = $(
    "simulation-section"
  ).querySelector(".section-description");

  let rows;

  if (mode === "budget") {

    description.textContent =
      "予算ごとの購入可能数と確率";

    const budgets = [
      3000,
      5000,
      10000,
      20000,
      30000,
      budget
    ];

    rows = [...new Set(budgets)]
      .sort((a, b) => a - b)
      .map(amount => ({
        count: Math.floor(amount / price),
        label: "予算 " + yen(amount),
        current: amount === budget
      }));

  } else {

    description.textContent =
      "購入個数ごとの確率と消費金額";

    const counts = [
      1, 3, 5, 10, 20, 30, 50, count
    ];

    if (mode === "complete") {
      counts.push(n, n * 2, n * 3);
    }

    rows = [...new Set(counts)]
      .sort((a, b) => a - b)
      .map(c => ({
        count: c,
        label: number(c) + "個",
        current: c === count
      }));
  }

  rows.forEach(item => {

    const probability =
      calculateProbability(
        mode,
        n,
        k,
        item.count
      );

    const row =
      document.createElement("div");

    row.className =
      "simulation-row" +
      (item.current ? " current" : "");

    const info =
      document.createElement("div");

    info.className = "simulation-info";

    const name =
      document.createElement("span");

    name.textContent =
      (item.current ? "▶ " : "") +
      item.label;

    const rate =
      document.createElement("strong");

    rate.textContent = formatProbability(
      probability.p,
      probability.certain
    );

    info.append(name, rate);

    const track =
      document.createElement("div");

    track.className = "simulation-track";

    const fill =
      document.createElement("div");

    fill.className = "simulation-fill";

    fill.style.width =
      probability.p * 100 + "%";

    track.appendChild(fill);

    const cost =
      document.createElement("div");

    cost.className = "simulation-cost";

    cost.textContent =
      number(item.count) +
      "個 ／ 消費金額 " +
      yen(item.count * price);

    row.append(info, track, cost);

    list.appendChild(row);
  });

  $("simulation-section").hidden = false;
}

/* ========================================
   目標確率から金額を逆算
======================================== */

function renderGoals(result) {

  const { mode, n, k, price } = result;

  const table = $("goal-table");

  table.textContent = "";

  const goals = [
    0.5,
    0.8,
    0.9,
    0.95,
    0.99
  ];

  if (mode === "duplicate") {

    $("goal-section").hidden = true;

    return;
  }

  let completeCounts = [];

  if (mode === "complete") {

    /*
      全種類揃う確率を順番に計算し、
      各目標確率に初めて到達した個数を記録。
    */

    let dp = new Float64Array(n + 1);

    dp[0] = 1;

    let targetIndex = 0;

    for (
      let count = 1;
      count <= 10000 &&
      targetIndex < goals.length;
      count++
    ) {

      const next =
        new Float64Array(n + 1);

      const max =
        Math.min(count - 1, n);

      for (let j = 0; j <= max; j++) {

        next[j] += dp[j] * j / n;

        if (j < n) {
          next[j + 1] +=
            dp[j] * (n - j) / n;
        }
      }

      dp = next;

      while (
        targetIndex < goals.length &&
        dp[n] >= goals[targetIndex]
      ) {

        completeCounts[targetIndex] =
          count;

        targetIndex++;
      }
    }
  }

  goals.forEach((goal, index) => {

    const count =
      mode === "complete"
        ? completeCounts[index]
        : requiredCount(n, k, goal);

    const tr =
      document.createElement("tr");

    const values = [
      Math.round(goal * 100) + "%",
      count
        ? number(count) + "個"
        : "10,000個超",
      count
        ? yen(count * price)
        : "—"
    ];

    values.forEach(value => {

      const td =
        document.createElement("td");

      td.textContent = value;

      tr.appendChild(td);
    });

    table.appendChild(tr);
  });

  $("goal-section").hidden = false;
}

/* ========================================
   計算ボタン
======================================== */

$("quest-form").addEventListener(
  "submit",
  event => {

    event.preventDefault();

    try {

      const n = readInteger(
        "total-types",
        1,
        500,
        "全種類数"
      );

      const usesTarget =
        currentMode === "oshi" ||
        currentMode === "budget";

      const k = usesTarget
        ? readInteger(
            "target-types",
            1,
            n,
            "欲しい種類数"
          )
        : 1;

      const price = readInteger(
        "unit-price",
        1,
        100000000,
        "グッズの価格"
      );

      const budget =
        currentMode === "budget"
          ? readInteger(
              "budget",
              0,
              100000000,
              "所持金"
            )
          : 0;

      const count =
        currentMode === "budget"
          ? Math.floor(budget / price)
          : readInteger(
              "quantity",
              1,
              10000,
              "購入個数"
            );

      const cost = price * count;

      const remaining =
        currentMode === "budget"
          ? budget - cost
          : 0;

      const probability =
        calculateProbability(
          currentMode,
          n,
          k,
          count
        );

      lastResult = {
        mode: currentMode,
        n,
        k,
        price,
        budget,
        count,
        cost,
        remaining,
        probability
      };

      $("form-error").hidden = true;

      playSound("calculate");

      renderResult(lastResult);

    } catch (error) {
      showError(error.message);
    }
  }
);

/* ========================================
   商人の店
   コンプセットとの比較
======================================== */

$("compare-button").addEventListener(
  "click",
  () => {

    if (!lastResult) return;

    const output = $("compare-result");

    output.textContent = "";
    output.hidden = false;

    try {

      const setPrice = readInteger(
        "set-price",
        1,
        100000000,
        "コンプセットの価格"
      );

      const { n, price } = lastResult;

      const count =
        Math.floor(setPrice / price);

      const complete =
        completeProbability(n, count);

      const expectedCount =
        expectedCompleteCount(n);

      const expectedCost =
        Math.round(expectedCount * price);

      const items = [
        [
          "コンプセットの価格",
          yen(setPrice)
        ],
        [
          "同じ予算で買えるランダムグッズ",
          number(count) + "個"
        ],
        [
          "同じ予算でコンプできる確率",
          formatProbability(
            complete.p,
            complete.certain
          )
        ],
        [
          "ランダムでコンプする平均購入個数",
          expectedCount.toFixed(2) + "個"
        ],
        [
          "ランダムでコンプする平均金額",
          yen(expectedCost)
        ],
        [
          "平均金額との差",
          yen(
            Math.abs(expectedCost - setPrice)
          )
        ]
      ];

      items.forEach(([label, value]) => {

        const row =
          document.createElement("div");

        row.className = "compare-row";

        const text =
          document.createElement("div");

        text.textContent = label;

        const strong =
          document.createElement("strong");

        strong.textContent = value;

        row.append(text, strong);

        output.appendChild(row);
      });

      const message =
        document.createElement("p");

      message.className = "compare-message";

      message.textContent =
        setPrice < expectedCost
          ? "＊ コンプセットの方が、理論上の平均購入金額より安いようじゃ。"
          : setPrice === expectedCost
            ? "＊ 理論上の平均購入金額と、コンプセットの価格は同じじゃ。"
            : "＊ ランダム購入の平均金額の方が安いようじゃ。ただし、予算内で揃う保証はないぞ。";

      const note =
        document.createElement("small");

      note.textContent =
        "※コンプセットは全種類が揃う商品を想定。平均購入金額は、全種類が揃うまで購入し続けた場合の期待値です。";

      output.append(message, note);

      playSound("calculate");

    } catch (error) {

      output.textContent =
        "＊ " + error.message;

      playSound("error");
    }
  }
);

$("set-price").addEventListener(
  "input",
  () => {
    $("compare-result").hidden = true;
  }
);

/* ========================================
   冒険の書
   シェア用テキスト
======================================== */

function createShareText(result) {

  const {
    mode,
    n,
    k,
    price,
    count,
    cost,
    probability
  } = result;

  const lines = [
    "⚔ OSHI QUEST ─ 冒険の書",
    "勇者よ、所持金を見よ。",
    "",
    "全" + number(n) + "種類",
    "単価：" + yen(price),
    "購入：" + number(count) + "個",
    "消費する所持金：" + yen(cost)
  ];

  if (
    mode === "oshi" ||
    mode === "budget"
  ) {

    lines.push(
      "欲しい種類：" + number(k) + "種類"
    );
  }

  if (mode === "budget") {

    lines.push(
      "予算：" + yen(result.budget),
      "残額：" + yen(result.remaining)
    );
  }

  lines.push(
    "",
    MODES[mode].label + "：" +
      formatProbability(
        probability.p,
        probability.certain
      ),
    MODES[mode].failure + "：" +
      formatProbability(
        probability.q,
        probability.certain
      ),
    "",
    "※均等・独立抽選の理論値",
    "#OSHIQUEST #推し活"
  );

  return lines.join("\n");
}

/* ========================================
   結果をコピー
======================================== */

async function copyText(text) {

  if (
    navigator.clipboard &&
    window.isSecureContext
  ) {
    try {
      await navigator.clipboard.writeText(
        text
      );
      return;
    } catch (error) {
      // 非対応ブラウザ用の方法を試す
    }
  }

  const textarea =
    document.createElement("textarea");

  textarea.value = text;

  textarea.style.position = "fixed";
  textarea.style.opacity = "0";

  document.body.appendChild(textarea);

  textarea.select();

  const copied =
    document.execCommand("copy");

  textarea.remove();

  if (!copied) {
    throw new Error("Copy failed");
  }
}

$("copy-result").addEventListener(
  "click",
  async () => {

    if (!lastResult) return;

    try {

      await copyText(
        createShareText(lastResult) +
        "\n" + SITE_URL
      );

      $("share-status").textContent =
        "＊ 冒険の記録を　コピーした！";

      playSound("save");

    } catch (error) {

      $("share-status").textContent =
        "コピーできませんでした。";
    }
  }
);

/* ========================================
   Xで共有
======================================== */

$("share-x").addEventListener(
  "click",
  () => {

    if (!lastResult) return;

    const url =
      "https://twitter.com/intent/tweet" +
      "?text=" +
      encodeURIComponent(
        createShareText(lastResult)
      ) +
      "&url=" +
      encodeURIComponent(SITE_URL);

    playSound("select");

    window.open(
      url,
      "_blank",
      "noopener,noreferrer"
    );
  }
);

/* ========================================
   冒険の書の画像を生成
======================================== */

function drawTreasure(ctx, x, y, scale) {

  ctx.save();

  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = "#392710";
  ctx.fillRect(2, 2, 20, 20);

  ctx.fillStyle = "#b87a32";
  ctx.fillRect(4, 3, 16, 8);

  ctx.fillStyle = "#e6b760";
  ctx.fillRect(4, 3, 16, 2);

  ctx.fillStyle = "#935022";
  ctx.fillRect(2, 12, 20, 8);

  ctx.fillStyle = "#d49b3c";
  ctx.fillRect(1, 10, 22, 2);
  ctx.fillRect(1, 20, 22, 2);

  ctx.fillStyle = "#f1cd69";
  ctx.fillRect(5, 12, 2, 8);
  ctx.fillRect(17, 12, 2, 8);

  ctx.fillStyle = "#ffe69a";
  ctx.fillRect(10, 9, 4, 6);

  ctx.fillStyle = "#453119";
  ctx.fillRect(11, 11, 2, 3);

  ctx.restore();
}

async function createResultImage(result) {

  if (document.fonts) {

    try {

      await Promise.all([
        document.fonts.load(
          '24px "DotGothic16"'
        ),
        document.fonts.load(
          '42px "Press Start 2P"'
        )
      ]);

    } catch (error) {
      // フォントが取得できない場合は代替
    }
  }

  const canvas =
    document.createElement("canvas");

  canvas.width = 1200;
  canvas.height = 1200;

  const ctx = canvas.getContext("2d");

  const W = canvas.width;
  const H = canvas.height;

  const {
    mode,
    n,
    k,
    price,
    count,
    cost,
    probability
  } = result;

  const success = formatProbability(
    probability.p,
    probability.certain
  );

  const failure = formatProbability(
    probability.q,
    probability.certain
  );

  const gold = "#f5d478";
  const white = "#f5f5f5";

  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = "#080b14";
  ctx.fillRect(0, 0, W, H);

  // ブラウン管風の走査線

  ctx.fillStyle =
    "rgba(255,255,255,0.018)";

  for (let y = 0; y < H; y += 8) {
    ctx.fillRect(0, y, W, 2);
  }

  // 二重枠

  ctx.strokeStyle = white;
  ctx.lineWidth = 5;

  ctx.strokeRect(36, 36, 1128, 1128);

  ctx.lineWidth = 2;

  ctx.strokeRect(49, 49, 1102, 1102);

  function centered(
    text,
    y,
    size,
    color = white,
    pixel = false
  ) {

    ctx.textAlign = "center";
    ctx.fillStyle = color;

    ctx.font =
      size + "px " +
      (pixel
        ? '"Press Start 2P", monospace'
        : '"DotGothic16", sans-serif');

    ctx.fillText(
      text,
      W / 2,
      y,
      W - 160
    );
  }

  centered(
    "APP-POOO PRESENTS",
    100,
    16,
    "#a4adbf",
    true
  );

  centered(
    "OSHI QUEST",
    190,
    55,
    gold,
    true
  );

  centered(
    "〜 ランダムグッズの試練 〜",
    250,
    30,
    gold
  );

  centered(
    "勇者よ、所持金を見よ。",
    310,
    34,
    white
  );

  drawTreasure(ctx, 540, 345, 5);

  centered(
    MODES[mode].label,
    520,
    32
  );

  centered(
    success,
    630,
    76,
    gold,
    true
  );

  // 確率ゲージ

  ctx.strokeStyle = gold;
  ctx.lineWidth = 4;

  ctx.strokeRect(120, 665, 960, 32);

  ctx.fillStyle = gold;

  ctx.fillRect(
    128,
    673,
    944 * probability.p,
    16
  );

  centered(
    MODES[mode].failure + "：" + failure,
    760,
    33,
    "#ff9292"
  );

  ctx.strokeStyle = "#697384";
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(120, 795);
  ctx.lineTo(1080, 795);
  ctx.stroke();

  function stat(label, value, y) {

    ctx.font =
      '30px "DotGothic16", sans-serif';

    ctx.fillStyle = "#a4adbf";
    ctx.textAlign = "left";

    ctx.fillText(
      label,
      130,
      y,
      470
    );

    ctx.fillStyle = white;
    ctx.textAlign = "right";

    ctx.fillText(
      value,
      1070,
      y,
      430
    );
  }

  stat(
    "全種類数",
    number(n) + "種類",
    850
  );

  stat(
    "購入個数",
    number(count) + "個",
    900
  );

  stat(
    "グッズ単価",
    yen(price),
    950
  );

  stat(
    "消費する所持金",
    yen(cost),
    1000
  );

  if (
    mode === "oshi" ||
    mode === "budget"
  ) {

    centered(
      "欲しいグッズ：" +
      number(k) + "種類",
      1044,
      24
    );
  }

  centered(
    "※均等・独立抽選を仮定した理論値",
    1090,
    23,
    "#a4adbf"
  );

  centered(
    "app-pooo.github.io/oshi-quest/",
    1130,
    20,
    gold
  );

  return canvas;
}

/* ========================================
   結果画像を保存
======================================== */

$("save-image").addEventListener(
  "click",
  async () => {

    if (!lastResult) return;

    const button = $("save-image");

    button.disabled = true;

    $("share-status").textContent =
      "冒険の書を　作成中……";

    try {

      const canvas =
        await createResultImage(lastResult);

      const blob = await new Promise(
        (resolve, reject) => {

          canvas.toBlob(
            result => {

              if (result) {
                resolve(result);
              } else {
                reject(
                  new Error("Image failed")
                );
              }
            },
            "image/png"
          );
        }
      );

      const url =
        URL.createObjectURL(blob);

      const link =
        document.createElement("a");

      link.href = url;

      link.download =
        "oshi-quest-result.png";

      document.body.appendChild(link);

      link.click();
      link.remove();

      setTimeout(
        () => URL.revokeObjectURL(url),
        60000
      );

      $("share-status").textContent =
        "＊ 冒険の書の　画像を作成した！";

      playSound("save");

    } catch (error) {

      $("share-status").textContent =
        "画像を保存できませんでした。";

    } finally {

      button.disabled = false;
    }
  }
);

/* ========================================
   初期化
======================================== */

setMode("oshi");

updateBudgetButtons();

$("target-types").max =
  $("total-types").value;
