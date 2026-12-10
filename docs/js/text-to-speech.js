(function () {
  "use strict";

  var synth = window.speechSynthesis;
  var toggle = document.getElementById("tts-toggle");
  var panel = document.getElementById("tts-panel");
  var playButton = document.getElementById("tts-play");
  var stopButton = document.getElementById("tts-stop");
  var prevButton = document.getElementById("tts-prev");
  var nextButton = document.getElementById("tts-next");
  var rateSelect = document.getElementById("tts-rate");
  var voiceSelect = document.getElementById("tts-voice");
  var status = document.getElementById("tts-status");
  var segments = [];
  var currentIndex = -1;
  var paused = false;
  var routeKey = "";

  var Utterance = window.SpeechSynthesisUtterance;
  var supported = Boolean(toggle && panel && synth && typeof Utterance === "function");

  if (!supported) {
    if (toggle) {
      toggle.title = "当前浏览器不支持听书";
      toggle.setAttribute("aria-label", "当前浏览器不支持听书");
    }
    if (toggle && panel) {
      toggle.addEventListener("click", function () {
        panel.hidden = false;
        toggle.setAttribute("aria-expanded", "true");
        var unsupportedStatus = document.getElementById("tts-status");
        if (unsupportedStatus) unsupportedStatus.textContent = "当前浏览器不支持听书，请使用 Chrome 或 Safari";
      });
    }
    console.warn("Text-to-speech: speechSynthesis is not supported.");
    return;
  }

  function normalizeRoute(route) {
    var hashIndex = route.indexOf("#");
    if (hashIndex !== -1) route = route.slice(hashIndex + 1);
    route = route.split("?")[0].replace(/^\/+|\/+$/g, "");
    return route || "README";
  }

  function progressKey() {
    return "docsify-tts-progress:" + routeKey;
  }

  function setStatus(text) {
    status.textContent = text;
  }

  function clearHighlight() {
    segments.forEach(function (segment) {
      segment.element.classList.remove("tts-speaking");
    });
  }

  function collectSegments() {
    var article = document.querySelector(".markdown-section");
    clearHighlight();
    segments = [];

    if (!article) return;

    var nodes = article.querySelectorAll("h1, h2, h3, h4, h5, h6, p, li, blockquote");
    Array.prototype.forEach.call(nodes, function (element) {
      if (element.closest("code, pre, table, .article-pagination")) return;
      var text = element.innerText || element.textContent || "";
      text = text.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
      if (!text) return;
      segments.push({ element: element, text: text });
    });
  }

  function saveProgress() {
    if (!routeKey) return;
    try {
      window.localStorage.setItem(progressKey(), String(Math.max(0, currentIndex)));
    } catch (error) {
      console.warn("Text-to-speech: unable to save progress.", error);
    }
  }

  function restoreProgress() {
    try {
      var value = parseInt(window.localStorage.getItem(progressKey()), 10);
      currentIndex = isNaN(value) ? -1 : Math.min(value, segments.length - 1);
    } catch (error) {
      currentIndex = -1;
    }
  }

  function updateVoiceOptions() {
    var voices = typeof synth.getVoices === "function" ? synth.getVoices() : [];
    var previous = voiceSelect.value;
    voiceSelect.innerHTML = '<option value="">自动选择</option>';

    voices.forEach(function (voice, index) {
      var option = document.createElement("option");
      option.value = String(index);
      option.textContent = voice.name + " (" + voice.lang + ")";
      voiceSelect.appendChild(option);
    });

    if (previous) voiceSelect.value = previous;
  }

  function chooseVoice() {
    var voices = typeof synth.getVoices === "function" ? synth.getVoices() : [];
    var selectedIndex = parseInt(voiceSelect.value, 10);
    if (!isNaN(selectedIndex) && voices[selectedIndex]) return voices[selectedIndex];

    return voices.find(function (voice) {
      return /^zh(-|_)/i.test(voice.lang);
    }) || voices.find(function (voice) {
      return /^cmn/i.test(voice.lang);
    }) || null;
  }

  function speakCurrent() {
    if (!segments.length) {
      setStatus("当前页面没有可朗读内容");
      return;
    }

    if (currentIndex < 0) currentIndex = 0;
    if (currentIndex >= segments.length) {
      stop(false);
      setStatus("朗读完成");
      return;
    }

    synth.cancel();
    clearHighlight();
    var segment = segments[currentIndex];
    segment.element.classList.add("tts-speaking");
    segment.element.scrollIntoView({ behavior: "smooth", block: "center" });

    try {
      var utterance = new Utterance(segment.text);
      var voice = chooseVoice();
      if (voice) utterance.voice = voice;
      utterance.lang = voice ? voice.lang : "zh-CN";
      utterance.rate = parseFloat(rateSelect.value) || 1;

      utterance.onend = function () {
        segment.element.classList.remove("tts-speaking");
        currentIndex += 1;
        saveProgress();
        if (paused) return;
        speakCurrent();
      };

      utterance.onerror = function (event) {
        if (event.error === "canceled" || event.error === "interrupted") return;
        console.warn("Text-to-speech: utterance failed.", event);
        setStatus("朗读失败，请更换浏览器或音色");
      };

      paused = false;
      playButton.textContent = "Ⅱ";
      playButton.title = "暂停";
      playButton.setAttribute("aria-label", "暂停");
      setStatus("正在朗读 " + (currentIndex + 1) + "/" + segments.length);
      synth.speak(utterance);
    } catch (error) {
      console.error("Text-to-speech: unable to start speech.", error);
      setStatus("启动朗读失败，请重试或更换浏览器");
    }
  }

  function play() {
    if (paused) {
      paused = false;
      if (typeof synth.resume === "function") synth.resume();
      playButton.textContent = "Ⅱ";
      playButton.title = "暂停";
      playButton.setAttribute("aria-label", "暂停");
      setStatus("继续朗读 " + (currentIndex + 1) + "/" + segments.length);
      return;
    }
    speakCurrent();
  }

  function pause() {
    if (!synth.speaking) return;
    paused = true;
    if (typeof synth.pause === "function") synth.pause();
    playButton.textContent = "▶";
    playButton.title = "继续";
    playButton.setAttribute("aria-label", "继续");
    setStatus("已暂停 " + (currentIndex + 1) + "/" + segments.length);
  }

  function stop(clearSaved) {
    synth.cancel();
    paused = false;
    clearHighlight();
    playButton.textContent = "▶";
    playButton.title = "播放";
    playButton.setAttribute("aria-label", "播放");
    if (clearSaved !== false) {
      currentIndex = -1;
      saveProgress();
    }
    setStatus("已停止");
  }

  toggle.addEventListener("click", function () {
    var open = panel.hidden;
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  });

  playButton.addEventListener("click", function () {
    if (paused || (synth.speaking && !synth.paused)) pause();
    else play();
  });
  stopButton.addEventListener("click", function () { stop(true); });
  prevButton.addEventListener("click", function () {
    currentIndex = Math.max(0, currentIndex - 1);
    speakCurrent();
  });
  nextButton.addEventListener("click", function () {
    currentIndex = Math.min(segments.length - 1, currentIndex + 1);
    speakCurrent();
  });

  rateSelect.addEventListener("change", function () {
    if (synth.speaking && !synth.paused) speakCurrent();
  });
  voiceSelect.addEventListener("change", function () {
    if (synth.speaking && !synth.paused) speakCurrent();
  });

  if (typeof synth.addEventListener === "function") {
    synth.addEventListener("voiceschanged", updateVoiceOptions);
  } else {
    synth.onvoiceschanged = updateVoiceOptions;
  }

  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = [function (hook) {
    hook.doneEach(function () {
      synth.cancel();
      paused = false;
      clearHighlight();
      playButton.textContent = "▶";
      routeKey = normalizeRoute(window.location.hash);
      collectSegments();
      restoreProgress();
      if (currentIndex >= 0) {
        setStatus("已记忆到第 " + (currentIndex + 1) + " 段");
      } else {
        setStatus("未开始");
      }
      updateVoiceOptions();
    });
  }].concat(window.$docsify.plugins || []);

  updateVoiceOptions();
})();
