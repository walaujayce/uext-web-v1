"""產生英文警示語音片段：src/assets/voice/alert-en.wav + alert-en.json

只在開發時執行，產品不含 Piper(GPL-3.0)，只含產生出來的音檔。
聲音：en_US-ljspeech-high（訓練錄音為公共領域，見同資料夾的 MODEL_CARD）。
⚠ 換聲音前先確認授權：https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md

  pip install piper-tts onnx
  python -m piper_tts.download_voices en_US-ljspeech-high
  python -m piper_tts.patch_voice_with_alignment en_US-ljspeech-high.onnx
  python tools/alert-voice/generate.py en_US-ljspeech-high.onnx

只重錄部分片段，其他保持不變：在後面加片段名稱，例如
  python tools/alert-voice/generate.py en_US-ljspeech-high.onnx exit minute30PM

輸出：一個 WAV 內含所有片段，JSON 記錄各片段的 [開始秒數, 長度秒數]。
片段名稱要與 src/JS/alertClips.js 一致。
"""
import json
import string
import sys
import wave
from pathlib import Path

import numpy as np
from piper_tts import PiperVoice, SynthesisConfig

OUT = Path(__file__).resolve().parents[2] / "src/assets/voice"
SPEED = 0.9  # 與 alertVoice.js 的 RATE 一致
LETTER_SPEED = 0.75  # 單一字母太短容易聽錯(E/A、N/and)，念慢一點
MAX_COUNT = 10

ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty".split()
ORDINALS = "_ First Second Third Fourth Fifth Sixth Seventh Eighth Ninth Tenth".split()


def number(n):
    if n < 20:
        return ONES[n]
    return TENS[n // 10] + (f"-{ONES[n % 10]}" if n % 10 else "")  # 要有連字號，否則中間會停頓


# 整句片段：單獨合成
PHRASES = {
    "exit": "Bed Exit Alert.",
    "leaving": "About to leave Alert.",
    "turnOver": "Turn Over Alert.",
    "risk": "Pressure Alert.",
    "countMany": "More than ten times.",
    **{f"count{n}": f"{ORDINALS[n]} time." for n in range(1, MAX_COUNT + 1)},
}

# 短字：單獨合成容易含糊 → 放在 "Number; X; now." 裡合成，再依音標時間切出中間
WORDS = {
    "bed": "bed number",
    "dash": "dash",
    **{f"digit{d}": ONES[d] for d in range(10)},
    **{f"letter{c}": c for c in string.ascii_uppercase},
    "letterZ": "zee",
    **{f"hour{h}": number(h) for h in range(1, 13)},
}
# 要寫 "AM" 不能寫 "A M"：後者會被念成 "uh em"
for half in ("AM", "PM"):
    for m in range(60):
        minute = "" if m == 0 else f"oh {number(m)} " if m < 10 else f"{number(m)} "
        WORDS[f"minute{m}{half}"] = f"{minute}{half}"
WORDS["minute0AM"] = "[[ˌeɪˈɛm;]]"  # 單獨的 AM 會被念成單字 "am"，直接指定音標


def config(noise, speed=SPEED):
    return SynthesisConfig(length_scale=1 / speed, noise_scale=noise, noise_w_scale=noise)


def synth(voice, text, noise):
    return np.concatenate([c.audio_float_array for c in voice.synthesize(text, config(noise))])


def voiced_range(audio, rate, start=0, end=None):
    """在 [start, end) 內去掉頭尾無聲，回傳有聲範圍"""
    hop = rate // 200
    part = audio[start:end]
    frames = part[: len(part) // hop * hop].reshape(-1, hop)
    rms = np.sqrt((frames**2).mean(axis=1))
    loud = np.flatnonzero(rms > rms.max() * 0.03)
    return start + loud[0] * hop, start + (loud[-1] + 1) * hop


def cut(audio, rate, start, end):
    a = max(0, start - int(rate * 0.04))
    b = min(len(audio), end + int(rate * 0.05))
    clip = audio[a:b].copy()
    clip *= min(0.12 / np.sqrt((clip**2).mean()), 0.95 / np.abs(clip).max())
    fade = int(rate * 0.008)
    clip[:fade] *= np.linspace(0, 1, fade)
    clip[-fade:] *= np.linspace(1, 0, fade)
    return clip


def make_word(voice, rate, text, speed):
    """試幾次取最短的：偶爾會在字中間多停頓一下(twenty... three)"""
    best = None
    tail = "" if text.endswith("]]") else ";"
    for _ in range(5 if " " in text else 1):
        (chunk,) = voice.synthesize(f"Number; {text}{tail} now.", config(0.333, speed), include_alignments=True)
        if not chunk.phoneme_alignments:
            raise RuntimeError("模型沒有對時資訊，請先執行 patch_voice_with_alignment")
        marks, pos = [], 0
        for a in chunk.phoneme_alignments:
            if a.phoneme == ";":
                marks.append((pos, pos + int(a.num_samples)))
            pos += int(a.num_samples)
        if len(marks) != 2:
            raise RuntimeError(f"無法切出片段：{text}")
        audio = chunk.audio_float_array
        # 字尾的餘音會延伸到分號裡，所以取到第二個分號的中間
        clip = cut(audio, rate, *voiced_range(audio, rate, marks[0][1], sum(marks[1]) // 2))
        if best is None or len(clip) < len(best):
            best = clip
    return best


def load_existing(rate):
    with wave.open(str(OUT / "alert-en.wav"), "rb") as w:
        audio = np.frombuffer(w.readframes(w.getnframes()), "<i2") / 32767
    index = json.loads((OUT / "alert-en.json").read_text(encoding="utf-8"))
    return {
        name: audio[round(start * rate) : round((start + length) * rate)]
        for name, (start, length) in index.items()
    }


def main(model, *only):
    unknown = set(only) - PHRASES.keys() - WORDS.keys()
    if unknown:
        raise SystemExit(f"沒有這些片段：{', '.join(sorted(unknown))}")
    voice = PiperVoice.load(model)
    rate = voice.config.sample_rate
    clips = load_existing(rate) if only else {}
    for name, text in PHRASES.items():
        if not only or name in only:
            audio = synth(voice, text, 0.333)
            clips[name] = cut(audio, rate, *voiced_range(audio, rate))
    for name, text in WORDS.items():
        if not only or name in only:
            speed = LETTER_SPEED if name.startswith("letter") else SPEED
            clips[name] = make_word(voice, rate, text, speed)

    silence = np.zeros(int(rate * 0.05))
    parts, index, pos = [], {}, 0
    for name, clip in clips.items():
        index[name] = [round(pos / rate, 4), round(len(clip) / rate, 4)]
        parts += [clip, silence]
        pos += len(clip) + len(silence)
    data = (np.concatenate(parts) * 32767).astype("<i2")

    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / "alert-en.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(data.tobytes())
    (OUT / "alert-en.json").write_text(json.dumps(index, indent=0) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(clips)} clips, {pos / rate:.1f}s, {data.nbytes / 1e6:.1f} MB")


if __name__ == "__main__":
    main(*sys.argv[1:])
