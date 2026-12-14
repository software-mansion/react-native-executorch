# Quality inputs

Real inputs for the untimed quality check (`src/quality.ts`), decoded and served by the collector.

- `photo.jpg`: Grace Hopper, U.S. Navy photo, public domain ([Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Grace_Hopper.jpg)).
- `speech.wav`: John F. Kennedy's 1961 inaugural address, 11 s excerpt, 16 kHz mono, public domain (as shipped in [whisper.cpp](https://github.com/ggml-org/whisper.cpp/tree/master/samples)). Also served scaled to a peak of 0.004, as a quiet recording.
- `librispeech.wav` + `librispeech.json`: 33 utterances (200 s, 492 words) of LibriSpeech dev-clean, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), V. Panayotov et al., from [hf-internal-testing/librispeech_asr_dummy](https://huggingface.co/datasets/hf-internal-testing/librispeech_asr_dummy) at `5be9148`. Concatenated 16 kHz PCM; the JSON lists each utterance's id, sample offset, length and transcript. Utterances with spoken numbers, "Mister" or invented names are left out, since Whisper writes those differently from the reference.
