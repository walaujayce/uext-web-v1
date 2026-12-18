import spriteUrl from "../assets/voice/alert-en.wav";
import clipIndex from "../assets/voice/alert-en.json";

// ─────────────────────────────────────────────────────────
// 英文警示語音：播放預錄片段(Piper en_US-ljspeech-high)，客戶端不用安裝英文語音。
// 音檔由 tools/alert-voice/generate.py 產生；要改念的內容必須重新產生音檔，
// 只改 translation.json 不會生效。
// ─────────────────────────────────────────────────────────
const PHRASE_GAP = 0.2; // 片段之間、床號中英文／數字／符號交界處的停頓(秒)
const CHAR_GAP = 0.04; // 連續數字或字母之間
const LOAD_TIMEOUT = 5000;
const RESUME_TIMEOUT = 1500; // 沒有使用者操作過時，瀏覽器會讓 resume() 一直等待
const MAX_COUNT = 10; // 有預錄的次數上限，超過就念 "more than ten times"

const TITLE_CLIPS = {
  "AlertList.VoiceBedExit": "exit",
  "AlertList.VoiceLeaving": "leaving",
  "AlertList.VoiceTurnOver": "turnOver",
  "AlertList.VoiceRisk": "risk",
};

// 組出播放清單 [{ name, gap }]，gap = 與前一個片段的間隔秒數
// 順序與中文一致：床號 → 時間 → 標題 → 次數
export const buildClipList = ({ titleKey, bedNo, alertTime, nightExitCount }) => {
  const list = [];
  const add = (name, gap = PHRASE_GAP) => list.push({ name, gap });

  // 沒有預錄的字(例如中文床名)略過不念
  const groups =
    String(bedNo ?? "")
      .normalize("NFKC")
      .toUpperCase()
      .match(/\d+|[A-Z]+|[^\p{L}\p{M}\d\s]+/gu) ?? [];
  if (groups.some((group) => /^[A-Z\d]/.test(group))) {
    add("bed");
    groups.forEach((group) => {
      if (!/^[A-Z\d]/.test(group)) return add("dash");
      [...group].forEach((char, i) =>
        add(
          /\d/.test(char) ? `digit${char}` : `letter${char}`,
          i ? CHAR_GAP : PHRASE_GAP,
        ),
      );
    });
  }

  const time = alertTime ? new Date(alertTime) : null;
  if (time && !Number.isNaN(time.getTime())) {
    const hour = time.getHours();
    add(`hour${hour % 12 || 12}`);
    add(`minute${time.getMinutes()}${hour < 12 ? "AM" : "PM"}`, CHAR_GAP);
  }

  add(TITLE_CLIPS[titleKey]);
  if (nightExitCount > 0) {
    add(nightExitCount > MAX_COUNT ? "countMany" : `count${nightExitCount}`);
  }
  return list;
};

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

let bytesPromise = null;
const fetchSprite = () => {
  bytesPromise ??= fetch(spriteUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`voice file HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .catch((error) => {
      bytesPromise = null; // 下次再試
      throw error;
    });
  return bytesPromise;
};

let spritePromise = null;
const loadSprite = (ctx) => {
  spritePromise ??= fetchSprite()
    .then((data) => ctx.decodeAudioData(data))
    .catch((error) => {
      spritePromise = null;
      bytesPromise = null; // 解碼後原始資料就不能再用，重新下載
      throw error;
    });
  return spritePromise;
};

// 先載入音檔，第一則警示才不用等下載；沒有 ctx 時只下載不解碼。錯誤留給 playClips 處理
export const preloadClips = (ctx) => {
  (ctx ? loadSprite(ctx) : fetchSprite()).catch(() => {});
};

// 播放一則警示；回傳 stop()，stop 之後不會再呼叫任何 callback
export const playClips = (ctx, item, onDone, onFail) => {
  let settled = false;
  let timer;
  let output;
  const stop = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    output?.disconnect();
    ctx?.suspend().catch(() => {});
  };
  const settle = (callback, arg) => {
    if (settled) return;
    stop();
    callback(arg);
  };

  const run = async () => {
    if (!ctx) throw new Error("Web Audio not supported");
    const sprite = await withTimeout(loadSprite(ctx), LOAD_TIMEOUT, "voice file timeout");
    if (settled) return;
    await withTimeout(ctx.resume(), RESUME_TIMEOUT, "audio blocked by browser");
    if (settled) return;

    const clips = buildClipList(item).map(({ name, gap }) => {
      if (!clipIndex[name]) throw new Error(`missing clip ${name}`);
      return { gap, offset: clipIndex[name][0], duration: clipIndex[name][1] };
    });
    output = ctx.createGain();
    output.connect(ctx.destination);
    let at = ctx.currentTime + 0.05;
    let last;
    clips.forEach(({ gap, offset, duration }, i) => {
      if (i) at += gap;
      last = ctx.createBufferSource();
      last.buffer = sprite;
      last.connect(output);
      last.start(at, offset, duration);
      at += duration;
    });
    last.onended = () => settle(onDone);
    // 保底：音訊裝置中途異常而收不到 onended 時，避免佇列卡死
    timer = setTimeout(() => settle(onDone), (at - ctx.currentTime) * 1000 + 3000);
  };
  run().catch((error) => settle(onFail, error.message));
  return stop;
};
