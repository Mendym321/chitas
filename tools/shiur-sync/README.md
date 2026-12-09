# Shiur sync (prototype)

Lines a day's audio shiur up with the reader's text, so the player can light
the paragraph being taught. Output: `data/shiur-sync/<section>-<date>.json`

```json
{ "audio": "4900786", "marks": { "t0": 25.6, "t1": 230.1 } }
```

- `audio`: the number in the mp3's address (`…/file/4900786.mp3`). The player
  ignores a sync made from a different recording.
- `marks`: where each paragraph starts, in seconds. The keys are the reader's
  `data-u` labels (`t0`, `t1`, … in Tanya).

## How a sync is made

1. **Get the audio**: `/api/shiur?section=tanya&date=2026-12-09` gives the mp3 link.
2. **Transcribe it** with Whisper, with a time for every word:
   ```
   python3 -m venv venv && ./venv/bin/pip install faster-whisper
   ./venv/bin/python transcribe.py shiur.mp3 transcript.json
   ```
3. **Find the anchors.** Rabbi Gordon reads each phrase of the Hebrew and then
   explains it, so each paragraph starts where its opening Hebrew words are
   read. Whisper spells them out phonetically ("Shekkeshe ha-odom bekayim"
   for שכשהאדם מקיים), so look for them in the transcript.
4. **Write the file**, half a second before each anchor.

Step 3 is done by hand (or by asking Claude) for now. Doing it automatically
every day is the next step, and it needs Chabad.org's permission first.
