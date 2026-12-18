import dayjs from "dayjs";
import i18n from "../i18n";
import { playClips, preloadClips } from "./alertClips";

// ─────────────────────────────────────────────────────────
// 警示語音播報，順序固定為 床號 → 時間 → 標題 → 次數：
//   「床號三零五，14點5分，已離床，第3次」
// 閒置後的第一則會先播提示音喚醒喇叭；每則開始前都停頓 LEAD_PAUSE。
//
// - 語言跟著介面語言：中文用瀏覽器內建的 speechSynthesis；
//   英文播放預錄片段(alertClips.js)，失敗時才改用 speechSynthesis。
// - 一次只念一則，其餘排隊；urgent（離床、第 2 級）排在一般警示前面。
// - 同一 MAC 只保留最新一則待播，與警示列表「一個 MAC 一張卡」一致。
// - 只用本機語音(localService)：線上語音會把床號等文字送到外部伺服器。
// - 沒有對應的本機語音、被瀏覽器阻擋或念不出來時，退回播放原本的 mp3，
//   不能讓警示變成完全無聲。
// ─────────────────────────────────────────────────────────
const FALLBACK_URGENT = "/src/assets/AlertLeftBed.mp3";
const FALLBACK_NORMAL = "/src/assets/AlertAboutToLeave.mp3";

const START_TIMEOUT = 8000; // speak() 後這麼久還沒出聲 → 視為失敗(語音引擎第一次啟動可能要數秒)
const SPEAK_TIMEOUT = 20000; // 部分瀏覽器偶爾不觸發 onend，避免佇列卡死
const FALLBACK_TIMEOUT = 6000; // mp3 最長播放時間
const LEAD_PAUSE = 500; // 每則語音開始前的停頓
const CHIME_MS = 800; // 提示音長度，用來喚醒休眠的藍牙／HDMI 喇叭，避免第一個字被切掉
const CHIME_IDLE = 3000; // 超過這麼久沒播音才需要提示音；連續播報時喇叭還醒著
const RATE = 0.9; // 語速，1 = 正常

const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
synth?.getVoices(); // Chrome 的語音清單是非同步載入，先觸發一次

let queue = [];
let current = null; // { item, stop }
let lastSoundAt = -Infinity; // 上一次播完的時間
let audioCtx = null;
let activeUtterance = null; // 保留參考，避免播放中被 GC 而收不到 onend

const isZh = () =>
  (i18n.resolvedLanguage || i18n.language || "").toLowerCase().startsWith("zh");

// 英文介面 → 先下載英文語音檔
const preloadForLanguage = () => {
  if (i18n.isInitialized && !isZh()) preloadClips();
};
preloadForLanguage();
i18n.on("languageChanged", preloadForLanguage);

const pickVoice = (voices, zh) => {
  const langOf = (v) => v.lang.toLowerCase().replace("_", "-");
  const rank = (v) => {
    const lang = langOf(v);
    if (!zh) return lang.startsWith("en-us") ? 1 : 0;
    if (lang.startsWith("zh-tw") || lang.startsWith("zh-hant-tw")) return 2;
    return lang.includes("hk") ? 0 : 1; // 粵語最後才用
  };
  return voices
    .filter((v) => v.localService && langOf(v).startsWith(zh ? "zh" : "en"))
    .sort((a, b) => rank(b) - rank(a))[0];
};

// 床號：數字逐字念，符號一律念「之」(英文念 dash)，英文／數字／符號交界處停頓
//   A301-1 → A，三零一，之，一
// 停頓用逗號：實測 Windows 中文語音在 0.9 倍速下約 0.2 秒。
// ⚠ 不要改成分段 speak()：每段結尾自帶約 1 秒空白，而且網頁在背景時 setTimeout 會被
//   瀏覽器放慢，聽起來會斷斷續續。
const speakableBed = (bed, zh) => {
  const parts =
    String(bed ?? "")
      .normalize("NFKC") // 全形 → 半形
      .match(/\d+|[\p{L}\p{M}]+|[^\p{L}\p{M}\d\s]+/gu) ?? [];
  // 只有符號(後端沒有床號時會送 "--") → 視為沒有床號
  if (!parts.some((part) => /[\p{L}\d]/u.test(part))) return "";
  return parts
    .map((part) => {
      if (/^\d/.test(part)) {
        const digits = [...part];
        return zh
          ? digits.map((d) => "零一二三四五六七八九"[d]).join("")
          : digits.join(" ");
      }
      return /^[\p{L}\p{M}]/u.test(part) ? part : i18n.t("AlertList.VoiceSymbol");
    })
    .join(zh ? "，" : ", ");
};

// 英文次數念法，與預錄片段(tools/alert-voice/generate.py)一致；超過 10 次念 VoiceExitCountMany
const EN_ORDINALS = [
  "", "first", "second", "third", "fourth", "fifth",
  "sixth", "seventh", "eighth", "ninth", "tenth",
];

// 床號 → 時間 → 標題 → 次數；沒有的片段略過
const buildText = ({ titleKey, bedNo, alertTime, nightExitCount }, zh) => {
  const parts = [];
  const bed = speakableBed(bedNo, zh);
  if (bed) parts.push(i18n.t("AlertList.VoiceBed", { bed }));
  const time = dayjs(alertTime);
  if (alertTime && time.isValid()) {
    parts.push(
      i18n.t("AlertList.VoiceTime", {
        hour: time.hour(),
        minute: time.minute(),
        time: time.format("h:mm A"),
      }),
    );
  }
  parts.push(i18n.t(titleKey));
  if (nightExitCount > 0) {
    const key =
      !zh && nightExitCount > 10 ? "VoiceExitCountMany" : "VoiceExitCount";
    parts.push(
      i18n.t(`AlertList.${key}`, {
        n: nightExitCount,
        ordinal: EN_ORDINALS[nightExitCount],
      }),
    );
  }
  return parts.join(zh ? "，" : ", ");
};

// 以下兩個播放函式都回傳 stop()；stop 之後不會再呼叫任何 callback
const playFallback = (item, onDone) => {
  const audio = new Audio(item.urgent ? FALLBACK_URGENT : FALLBACK_NORMAL);
  let settled = false;
  const stop = () => {
    settled = true;
    clearTimeout(timer);
    audio.pause();
  };
  const finish = () => {
    if (settled) return;
    stop();
    onDone();
  };
  const timer = setTimeout(finish, FALLBACK_TIMEOUT);
  audio.onended = finish;
  audio.play().catch((error) => {
    if (settled) return;
    console.error("Error playing sound:", error);
    finish();
  });
  return stop;
};

// 語音前導：(提示音) → 停頓。停頓期間持續輸出幾乎聽不到的訊號，避免喇叭又睡著。
// 用音訊時鐘計時，不受背景分頁放慢 setTimeout 影響；音訊被瀏覽器擋住時由 setTimeout 保底。
const playLeadIn = (withChime, onDone) => {
  const total = (withChime ? CHIME_MS : 0) + LEAD_PAUSE;
  let settled = false;
  let timer;
  let output;
  const stop = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    output?.disconnect();
    audioCtx?.suspend().catch(() => {});
  };
  const finish = () => {
    if (settled) return;
    stop();
    onDone();
  };

  try {
    audioCtx ??= new AudioContext();
    const ctx = audioCtx;
    ctx.resume().catch(() => {});
    output = ctx.createGain();
    output.connect(ctx.destination);
    const start = ctx.currentTime;
    const tone = (frequency, volume, from, to, fade) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, start + from);
      if (fade) gain.gain.exponentialRampToValueAtTime(0.0001, start + to);
      osc.connect(gain).connect(output);
      osc.start(start + from);
      osc.stop(start + to);
      return osc;
    };
    if (withChime) {
      const half = CHIME_MS / 2000;
      tone(880, 0.3, 0, half, true);
      tone(660, 0.3, half, half * 2, true);
    }
    tone(100, 0.0005, 0, total / 1000, false).onended = finish;
    timer = setTimeout(finish, total + 1000);
  } catch {
    timer = setTimeout(finish, total); // 不支援 Web Audio
  }
  return stop;
};

const needChime = () => Date.now() - lastSoundAt > CHIME_IDLE;

const speakSynth = (item, zh, onDone, onFail) => {
  const voice = pickVoice(synth?.getVoices() ?? [], zh);
  // 沒選到就不能 speak()：不指定 voice 時瀏覽器可能自行改用線上語音
  if (!voice) {
    onFail("no local voice available");
    return () => {};
  }

  const utterance = new SpeechSynthesisUtterance(buildText(item, zh));
  utterance.lang = voice.lang;
  utterance.voice = voice;
  utterance.rate = RATE;
  activeUtterance = utterance;

  let settled = false;
  let timer;
  const settle = (callback, arg) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    stopLeadIn();
    if (activeUtterance === utterance) activeUtterance = null;
    lastSoundAt = Date.now();
    callback?.(arg);
  };
  const abort = (callback, arg) => {
    if (settled) return;
    settle(() => {
      synth.cancel();
      callback?.(arg);
    });
  };
  utterance.onstart = () => {
    if (settled) return;
    clearTimeout(timer);
    timer = setTimeout(() => abort(onDone), SPEAK_TIMEOUT);
  };
  utterance.onend = () => settle(onDone);
  utterance.onerror = (event) => settle(onFail, event.error);
  const stopLeadIn = playLeadIn(needChime(), () => {
    timer = setTimeout(() => abort(onFail, "start timeout"), START_TIMEOUT);
    synth.speak(utterance);
  });
  return () => abort();
};

// 英文：前導 → 預錄片段；片段播不出來 → 改用本機英文語音(再失敗由呼叫端播 mp3)
const speakClips = (item, onDone, onFail) => {
  let stop = playLeadIn(needChime(), () => {
    stop = playClips(
      audioCtx,
      item,
      () => {
        lastSoundAt = Date.now();
        onDone();
      },
      (reason) => {
        console.warn("Alert voice clips unavailable:", reason);
        lastSoundAt = Date.now();
        stop = speakSynth(item, false, onDone, onFail);
      },
    );
  });
  preloadClips(audioCtx);
  return () => {
    lastSoundAt = Date.now();
    stop();
  };
};

// 播放當下才決定語言，排隊中切換語言也會生效
const speak = (item, onDone, onFail) =>
  isZh()
    ? speakSynth(item, true, onDone, onFail)
    : speakClips(item, onDone, onFail);

const playNext = () => {
  if (current || !queue.length) return;
  const item = queue.shift();
  const entry = { item, stop: () => {} };
  current = entry;

  // 直接接下一則，兩則之間的間隔由 LEAD_PAUSE 提供
  const done = () => {
    current = null;
    playNext();
  };
  const fail = (reason) => {
    console.warn("Alert voice unavailable, playing sound instead:", reason);
    entry.failed = true;
    entry.stop = playFallback(item, done);
  };
  const stopSpeech = speak(item, done, fail);
  if (!entry.failed) entry.stop = stopSpeech;
};

// item: { id, mac, titleKey, bedNo, alertTime, urgent, nightExitCount? }
export const announceAlert = (item) => {
  // 正在念的就是同一則（後端重送）→ 不重複排入
  if (current && current.item.mac === item.mac && current.item.id === item.id) {
    return;
  }
  queue = queue.filter((q) => q.mac !== item.mac);
  const firstNormal = queue.findIndex((q) => !q.urgent);
  if (item.urgent && firstNormal !== -1) queue.splice(firstNormal, 0, item);
  else queue.push(item);
  playNext();
};

// 取消符合條件的播報（已被確認的警示不用再念），其他床的照常播
export const cancelAnnouncements = (predicate) => {
  queue = queue.filter((item) => !predicate(item));
  if (current && predicate(current.item)) {
    current.stop();
    current = null;
    playNext();
  }
};

export const stopAllAnnouncements = () => cancelAnnouncements(() => true);
