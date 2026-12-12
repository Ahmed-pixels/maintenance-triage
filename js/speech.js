/* =====================================================================
   speech.js — Read aloud + voice typing (accessibility additions)
   ---------------------------------------------------------------------
   Uses the browser's built-in Web Speech API, so nothing is sent to us
   and no API key is needed:
     • Read aloud  → speechSynthesis (works in all modern browsers)
     • Voice typing → SpeechRecognition (Chrome, Edge and Safari; the
       browser may use its own online service to turn speech into text).
   If a browser does not support a feature, its button is not shown.
   Both follow the language chosen in the app (English or Arabic).
   ===================================================================== */

window.Speech = (function () {
  "use strict";

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canListen = !!SR;
  const canSpeak = "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
  const isAr = () => !!(window.I18N && window.I18N.lang === "ar");
  const lang = () => (isAr() ? "ar-SA" : "en-US");
  const icon = (n) => window.UI.icon(n);
  const T = (en, ar) => (isAr() ? ar : en);   // tiny helper for live status text

  /* ------------------------------------------------------------------
     Read aloud
     ------------------------------------------------------------------ */
  let reading = false;

  /** Header button. Hidden if the browser cannot speak. */
  function readButton() {
    if (!canSpeak) return "";
    return `<button type="button" class="btn btn-tool" data-read-aloud aria-pressed="false">
      ${icon("volume")}<span class="ra-label">Read aloud</span><span class="ra-bars" aria-hidden="true"><i></i><i></i><i></i></span></button>`;
  }

  /** Pick a voice for the current language, if the device has one. */
  function pickVoice() {
    const want = lang().slice(0, 2);
    const voices = window.speechSynthesis.getVoices();
    return voices.find(v => v.lang === lang()) || voices.find(v => v.lang && v.lang.slice(0, 2) === want) || null;
  }

  /** Split long text into short pieces (some browsers stop after ~15 s). */
  function chunks(text) {
    const parts = text.split(/\n+|(?<=[.!?؟])\s+/).map(t => t.trim()).filter(Boolean);
    const out = [];
    parts.forEach(p => {
      if (out.length && (out[out.length - 1] + " " + p).length < 180) out[out.length - 1] += " " + p;
      else out.push(p);
    });
    return out;
  }

  /** What to read: an open dialog first, otherwise the main content. */
  function pageText() {
    const d = document.getElementById("confirm-dialog");
    const root = d && d.open ? d : document.getElementById("main");
    return (root ? root.innerText : "").replace(/[★•·]/g, " ").replace(/[ \t]+/g, " ");
  }

  function setButtons(on) {
    document.querySelectorAll("[data-read-aloud]").forEach(b => {
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("is-reading", on);
      const l = b.querySelector(".ra-label");
      if (l) l.textContent = on ? T("Stop reading", "إيقاف القراءة") : T("Read aloud", "اقرأ لي");
    });
  }

  function stopReading() {
    if (!canSpeak) return;
    reading = false;
    window.speechSynthesis.cancel();
    setButtons(false);
  }

  function readPage() {
    if (!canSpeak) return;
    if (reading) { stopReading(); return; }
    const list = chunks(pageText());
    if (!list.length) return;
    window.speechSynthesis.cancel();
    reading = true; setButtons(true);
    const voice = pickVoice();
    list.forEach((txt, i) => {
      const u = new SpeechSynthesisUtterance(txt);
      u.lang = lang(); u.rate = 0.92;            // a little slower than normal
      if (voice) u.voice = voice;
      if (i === list.length - 1) u.onend = () => { reading = false; setButtons(false); };
      u.onerror = () => { reading = false; setButtons(false); };
      window.speechSynthesis.speak(u);
    });
  }

  /* ------------------------------------------------------------------
     Voice typing
     ------------------------------------------------------------------ */
  let active = null;   // { rec, btn }

  /** A "Speak instead of typing" button for the field with this id. */
  function micButton(targetId) {
    if (!canListen) return "";
    return `<span class="mic-wrap"><button type="button" class="btn btn-mic" data-mic="${targetId}" aria-pressed="false" aria-controls="${targetId}">
      ${icon("mic")}<span class="mic-label">Speak instead of typing</span></button>
      <span class="mic-status" aria-live="polite"></span></span>`;
  }

  function stopListening() {
    if (active) { try { active.rec.stop(); } catch (e) { /* already stopped */ } }
  }

  /** Connect every mic button inside root. onChange runs after text is added. */
  function bindMics(root, onChange) {
    if (!canListen) return;
    root.querySelectorAll("[data-mic]").forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        if (active && active.btn === btn) { stopListening(); return; }
        stopListening();
        start(btn, root.querySelector("#" + btn.dataset.mic), onChange);
      });
    });
  }

  function start(btn, field, onChange) {
    if (!field) return;
    const status = btn.parentElement.querySelector(".mic-status");
    const label = btn.querySelector(".mic-label");
    const rec = new SR();
    rec.lang = lang(); rec.interimResults = true; rec.continuous = true;
    const base = field.value.replace(/\s+$/, "");
    let finalText = "";

    const setState = (on, msg) => {
      btn.classList.toggle("is-listening", on);
      btn.setAttribute("aria-pressed", String(on));
      label.textContent = on ? T("Stop listening", "إيقاف الاستماع") : T("Speak instead of typing", "تحدّث بدل الكتابة");
      status.textContent = msg || "";
    };

    rec.onstart = () => setState(true, T("Listening… speak now. Press the button again when you finish.", "أستمع الآن… تحدّث، ثم اضغط الزر مرة أخرى عند الانتهاء."));
    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finalText += t; else interim += t;
      }
      const spoken = (finalText + interim).trim();
      const max = Number(field.getAttribute("maxlength")) || 100000;
      field.value = ((base ? base + " " : "") + spoken).slice(0, max);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      if (onChange) onChange();
    };
    rec.onerror = (ev) => {
      const msg = {
        "not-allowed": T("The microphone is blocked. Please allow it in your browser settings, or type instead.", "الميكروفون غير مسموح. اسمح به من إعدادات المتصفح، أو اكتب بدلاً من ذلك."),
        "service-not-allowed": T("Voice typing is not available here. Please type instead.", "الكتابة بالصوت غير متاحة هنا. يرجى الكتابة."),
        "no-speech": T("We did not hear anything. Please press the button and try again.", "لم نسمع شيئاً. اضغط الزر وحاول مرة أخرى."),
        "network": T("Voice typing needs an internet connection. Please type instead.", "الكتابة بالصوت تحتاج إلى اتصال بالإنترنت. يرجى الكتابة.")
      }[ev.error] || T("Voice typing stopped. Please try again or type instead.", "توقفت الكتابة بالصوت. حاول مرة أخرى أو اكتب.");
      setState(false, msg);
      active = null;
    };
    rec.onend = () => {
      if (active && active.rec === rec) {
        setState(false, finalText ? T("Done. Please check the text and correct it if needed.", "تم. يرجى مراجعة النص وتصحيحه إذا لزم.") : status.textContent);
        active = null;
        field.focus();
      }
    };
    active = { rec, btn };
    try { rec.start(); } catch (e) { setState(false, T("Voice typing could not start. Please type instead.", "تعذّر بدء الكتابة بالصوت. يرجى الكتابة.")); active = null; }
  }

  /* ------------------------------------------------------------------ */
  function init() {
    // One listener for every read-aloud button (they are re-drawn often).
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-read-aloud]");
      if (b) readPage();
    });
    // Stop when the page changes.
    window.addEventListener("hashchange", () => { stopReading(); stopListening(); });
    if (canSpeak) window.speechSynthesis.getVoices();   // start loading voices
  }

  return { canListen, canSpeak, readButton, micButton, bindMics, readPage, stopReading, init };
})();
