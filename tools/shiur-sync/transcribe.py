import json, sys, subprocess
import numpy as np
from faster_whisper import WhisperModel
m = WhisperModel('small', device='cpu', compute_type='int8', cpu_threads=4)
pcm = subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-i',sys.argv[1],'-f','s16le','-ac','1','-ar','16000','-'], capture_output=True, check=True).stdout
snd = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
segs, info = m.transcribe(snd, language='en', word_timestamps=True, vad_filter=True)
out = []
for s in segs:
    out.append({'start': round(s.start, 2), 'end': round(s.end, 2), 'text': s.text.strip(),
                'words': [[round(w.start, 2), w.word.strip()] for w in s.words]})
    print(f"{s.start:7.1f}  {s.text.strip()}", flush=True)
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False)
print('DONE')
