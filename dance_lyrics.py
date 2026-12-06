# /// script
# requires-python = ">=3.13"
# dependencies = ["faster-whisper>=1.2,<2", "socksio", "av>=14,<17"]
# ///
"""Transcribe the music locally, emitting timed lines in seconds."""
import json
import sys
from faster_whisper import WhisperModel

def main():
    speech = "--speech" in sys.argv[2:]
    if speech:
        import av
        with av.open(sys.argv[1]) as media:
            if not media.streams.audio:
                sys.exit("文件里没有音轨")
            if media.duration and media.duration > 16 * av.time_base:
                sys.exit("请选择 15 秒以内的录音片段")
    model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4)
    segments, _ = model.transcribe(sys.argv[1], language="zh", vad_filter=speech, temperature=0,
                                   condition_on_previous_text=False, word_timestamps=False)
    print(json.dumps([{"start": s.start, "end": s.end, "text": s.text.strip()}
                      for s in segments if s.text.strip() and s.text.strip().casefold() != "zither harp"
                      and s.avg_logprob > -1.05 and s.compression_ratio < 2.5],
                     ensure_ascii=False))

if __name__ == "__main__":
    main()
