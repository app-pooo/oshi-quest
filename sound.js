
/* ========================================
   OSHI QUEST - Original 8bit Sound System
   Created for app-pooo
======================================== */

(() => {
  "use strict";

  let context = null;
  let master = null;
  let enabled = false;
  let volume = 0.3;
  let timer = null;
  let currentTrack = null;
  let generation = 0;

  const activeNotes = new Set();

  /* ========================================
     オリジナル楽曲データ
     MIDIノート番号 / 0は休符
  ======================================== */

  const tracks = {

    title: {
      bpm: 112,
      loop: true,

      melody: [
        60, 64, 67, 72, 71, 67, 64, 67,
        62, 65, 69, 74, 72, 69, 65, 69,
        64, 67, 72, 76, 74, 72, 67, 64,
        65, 69, 72, 77, 76, 74, 72, 0,
        69, 72, 76, 79, 77, 76, 72, 69,
        65, 69, 74, 77, 76, 74, 69, 65,
        67, 71, 74, 79, 77, 74, 71, 67,
        72, 67, 64, 67, 72, 0, 0, 0
      ],

      bass: [
        36, 36, 43, 43, 36, 36, 43, 43,
        38, 38, 45, 45, 38, 38, 45, 45,
        40, 40, 43, 43, 40, 40, 43, 43,
        41, 41, 48, 48, 41, 41, 48, 48,
        45, 45, 52, 52, 45, 45, 52, 52,
        38, 38, 45, 45, 38, 38, 45, 45,
        43, 43, 50, 50, 43, 43, 50, 50,
        36, 36, 43, 43, 36, 0, 0, 0
      ]
    },

    town: {
      bpm: 94,
      loop: true,

      melody: [
        67, 69, 72, 69, 67, 64, 62, 64,
        65, 67, 69, 72, 69, 67, 65, 0,
        64, 67, 71, 67, 64, 62, 64, 67,
        65, 69, 67, 62, 64, 60, 0, 0,
        72, 71, 69, 67, 69, 72, 76, 72,
        74, 72, 69, 65, 67, 69, 65, 0,
        67, 64, 62, 64, 65, 67, 69, 71,
        72, 67, 64, 62, 60, 0, 0, 0
      ],

      bass: [
        36, 43, 48, 43, 36, 43, 48, 43,
        41, 48, 53, 48, 41, 48, 53, 48,
        40, 47, 52, 47, 40, 47, 52, 47,
        43, 50, 43, 50, 36, 43, 48, 43
      ]
    },

    result: {
      bpm: 140,
      loop: false,

      melody: [
        60, 64, 67, 72,
        74, 76, 79, 84,
        79, 76, 72, 76,
        84, 0, 0, 0
      ],

      bass: [
        36, 40, 43, 48,
        43, 47, 50, 55,
        48, 43, 40, 43,
        36, 0, 0, 0
      ]
    },

    shop: {
      bpm: 125,
      loop: true,

      melody: [
        72, 0, 67, 69, 72, 76, 74, 72,
        69, 0, 65, 67, 69, 72, 71, 69,
        67, 71, 74, 71, 67, 65, 64, 62,
        64, 67, 72, 67, 60, 0, 0, 0,
        76, 74, 72, 69, 72, 0, 69, 67,
        74, 72, 71, 67, 69, 0, 65, 67,
        72, 69, 65, 69, 71, 67, 74, 71,
        72, 76, 79, 76, 72, 0, 0, 0
      ],

      bass: [
        36, 43, 48, 43, 36, 43, 48, 43,
        41, 48, 53, 48, 41, 48, 53, 48,
        43, 50, 55, 50, 43, 50, 55, 50,
        36, 43, 48, 43, 36, 43, 48, 43
      ]
    },

    poor: {
      bpm: 72,
      loop: false,

      melody: [
        69, 67, 65, 64,
        62, 60, 59, 0,
        60, 62, 60, 57,
        57, 0, 0, 0
      ],

      bass: [
        45, 45, 40, 40,
        38, 38, 40, 40,
        45, 45, 40, 40,
        33, 0, 0, 0
      ]
    }

  };

  /* ========================================
     オーディオ初期化
  ======================================== */

  async function initAudio() {

    if (!context) {

      const AudioClass =
        window.AudioContext ||
        window.webkitAudioContext;

      if (!AudioClass) {
        throw new Error("Audio API unsupported");
      }

      context = new AudioClass();

      master = context.createGain();

      master.gain.value = volume;

      master.connect(context.destination);
    }

    if (context.state === "suspended") {
      await context.resume();
    }
  }

  /* MIDI番号を周波数へ変換 */

  function frequency(note) {
    return 440 * Math.pow(2, (note - 69) / 12);
  }

  /* ========================================
     8bit音源
  ======================================== */

  function playNote(
    note,
    start,
    duration,
    wave,
    loudness
  ) {

    if (!note || !context) return;

    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = wave;

    oscillator.frequency.value =
      frequency(note);

    gain.gain.setValueAtTime(
      0.0001,
      start
    );

    gain.gain.linearRampToValueAtTime(
      loudness,
      start + 0.008
    );

    gain.gain.setValueAtTime(
      loudness,
      start + duration * 0.65
    );

    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      start + duration
    );

    oscillator.connect(gain);
    gain.connect(master);

    activeNotes.add(oscillator);

    oscillator.onended = () => {

      activeNotes.delete(oscillator);

      oscillator.disconnect();
      gain.disconnect();
    };

    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  /* ========================================
     BGM再生
  ======================================== */

  function playTrack(name, force = false) {

    if (!enabled || !context || !tracks[name]) {
      return;
    }

    if (currentTrack === name && !force) {
      return;
    }

    stopTrack();

    currentTrack = name;

    const token = generation;
    const track = tracks[name];

    const step = 60 / track.bpm / 2;

    let index = 0;
    let nextTime = context.currentTime + 0.06;
    let finished = false;

    function schedule() {

      if (!enabled || token !== generation) {
        return;
      }

      while (
        nextTime < context.currentTime + 0.2 &&
        !finished
      ) {

        const melody =
          track.melody[index];

        const bass =
          track.bass[index % track.bass.length];

        // 主旋律：矩形波

        playNote(
          melody,
          nextTime,
          step * 0.88,
          "square",
          0.12
        );

        // ベース：三角波

        playNote(
          bass,
          nextTime,
          step * 0.96,
          "triangle",
          0.18
        );

        // 補助音：オクターブ下

        if (melody && index % 4 === 0) {

          playNote(
            melody - 12,
            nextTime,
            step * 0.6,
            "triangle",
            0.035
          );
        }

        nextTime += step;
        index++;

        if (index >= track.melody.length) {

          if (track.loop) {

            index = 0;

          } else {

            finished = true;
          }
        }
      }

      if (finished) {

        timer = setTimeout(() => {

          if (
            enabled &&
            token === generation
          ) {
            playTrack("town");
          }

        }, Math.max(
          0,
          (nextTime - context.currentTime) * 1000
        ));

      } else {

        timer = setTimeout(schedule, 35);
      }
    }

    schedule();
  }

  /* ========================================
     BGM停止
  ======================================== */

  function stopTrack() {

    generation++;

    clearTimeout(timer);
    timer = null;

    activeNotes.forEach(note => {
      try {
        note.stop();
      } catch (error) {}
    });

    activeNotes.clear();

    currentTrack = null;
  }

  /* ========================================
     BGM設定UI
  ======================================== */

  function createSoundControls() {

    const seButton =
      document.getElementById("sound-toggle");

    if (!seButton) return;

    const controls =
      document.createElement("div");

    controls.className = "rpg-sound-controls";

    const bgmButton =
      document.createElement("button");

    bgmButton.type = "button";
    bgmButton.id = "bgm-toggle";
    bgmButton.className = "sound-toggle";

    bgmButton.textContent = "BGM : OFF";

    bgmButton.setAttribute(
      "aria-pressed",
      "false"
    );

    const volumeRow =
      document.createElement("label");

    volumeRow.className = "bgm-volume-row";

    const volumeText =
      document.createElement("span");

    volumeText.textContent = "BGM VOL";

    const volumeInput =
      document.createElement("input");

    volumeInput.type = "range";
    volumeInput.min = "0";
    volumeInput.max = "100";
    volumeInput.value = "30";

    volumeInput.setAttribute(
      "aria-label",
      "BGMの音量"
    );

    const valueLabel =
      document.createElement("span");

    valueLabel.textContent = "30%";

    volumeRow.append(
      volumeText,
      volumeInput,
      valueLabel
    );

    seButton.before(controls);

    controls.append(
      bgmButton,
      seButton,
      volumeRow
    );

    seButton.textContent = "SE : OFF";

    /* 効果音ボタンの表示をSEに変更 */

    const observer = new MutationObserver(() => {

      const on =
        seButton.getAttribute(
          "aria-pressed"
        ) === "true";

      const label = on
        ? "SE : ON"
        : "SE : OFF";

      if (seButton.textContent !== label) {
        seButton.textContent = label;
      }
    });

    observer.observe(seButton, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-pressed"]
    });

    /* BGM ON / OFF */

    bgmButton.addEventListener(
      "click",
      async () => {

        if (enabled) {

          enabled = false;

          stopTrack();

        } else {

          try {

            await initAudio();

            enabled = true;

            playTrack("title");

          } catch (error) {

            enabled = false;

            console.warn(
              "BGM unavailable",
              error
            );
          }
        }

        bgmButton.textContent = enabled
          ? "BGM : ON"
          : "BGM : OFF";

        bgmButton.setAttribute(
          "aria-pressed",
          String(enabled)
        );
      }
    );

    /* 音量調整 */

    volumeInput.addEventListener(
      "input",
      () => {

        volume =
          Number(volumeInput.value) / 100;

        valueLabel.textContent =
          volumeInput.value + "%";

        if (master && context) {

          master.gain.setTargetAtTime(
            volume,
            context.currentTime,
            0.04
          );
        }
      }
    );
  }

  /* ========================================
     場面別BGM切り替え
  ======================================== */

  function bindScenes() {

    document.querySelectorAll(
      ".command-button"
    ).forEach(button => {

      button.addEventListener(
        "click",
        () => playTrack("town")
      );
    });

    const result =
      document.getElementById(
        "result-section"
      );

    if (result) {

      const observer = new MutationObserver(() => {

        if (result.hidden) return;

        const quantity =
          document.getElementById(
            "result-quantity"
          );

        const count = Number(
          quantity.textContent.replace(
            /[^0-9]/g,
            ""
          )
        );

        if (count === 0) {

          playTrack("poor", true);

        } else {

          playTrack("result", true);
        }
      });

      observer.observe(result, {
        attributes: true,
        attributeFilter: ["hidden"]
      });
    }

    const compareButton =
      document.getElementById(
        "compare-button"
      );

    if (compareButton) {

      compareButton.addEventListener(
        "click",
        () => playTrack("shop")
      );
    }

    document.addEventListener(
      "visibilitychange",
      () => {

        if (!context || !enabled) return;

        if (document.hidden) {

          context.suspend().catch(() => {});

        } else {

          context.resume().catch(() => {});
        }
      }
    );
  }

  /* ========================================
     初期化
  ======================================== */

  function init() {

    createSoundControls();
    bindScenes();
  }

  if (document.readyState === "loading") {

    document.addEventListener(
      "DOMContentLoaded",
      init
    );

  } else {

    init();
  }

})();
