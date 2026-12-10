<!-- cspell:ignore EmbeddingGemma mlx XNNPACK MiB pathlib tobytes -->

# EmbeddingGemma 2 example

Run the five-method fused EmbeddingGemma 2 model with text, a photo, four
seconds of audio, and a mixed prompt. The example uses the same
`createGemmaEmbedder` API as an app integrating the model.

## Run on a device

1. From the repository root, run `yarn install --immutable`.
2. From this directory, run `yarn ios --device --configuration Release` or
   `yarn android --device --variant release`, using your development signing
   settings. Open the app once to create the `embedding-gemma` folder.
3. Put the files below in that folder. On iOS it appears under **On My iPhone →
   EmbeddingGemma** in Files. On Android it is under
   `/sdcard/Android/data/com.swmansion.rne.embeddinggemma/files/embedding-gemma`.
4. Enter a text prompt and tap **Run benchmark**. The report is saved as
   `results.json` in the same folder. To run once on launch, put an empty file
   named `run-benchmark` in the folder before opening the app.

| File | Format |
| --- | --- |
| `model.pte` | Fused export with vision and audio preprocessing |
| `tokenizer.json` | Tokenizer for the same checkpoint revision |
| `cat.rgb` | Decoded RGB bytes in height × width × 3 order |
| `cat.json` | Image dimensions as `{"width":960,"height":686}` |
| `jfk.pcm` | Mono 16 kHz little-endian float32 PCM, four seconds |

Use the [EmbeddingGemma export recipes](https://github.com/software-mansion-labs/executorch-export-recipes/pull/28)
to produce the fused model and identify the matching checkpoint. XNNPACK runs
on both platforms. The MLX and Core ML variants require a physical iOS device.

To reproduce the media inputs, use the [cat photo](https://huggingface.co/datasets/huggingface/documentation-images/resolve/main/pipeline-cat-chonk.jpeg)
and [JFK recording](https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/jfk.wav).
With Pillow and FFmpeg installed, run the following in the staging directory.

```sh
python3 - <<'PY'
import json
from pathlib import Path
from PIL import Image

with Image.open('cat.jpg') as source:
    image = source.convert('RGB')
    Path('cat.rgb').write_bytes(image.tobytes())
    Path('cat.json').write_text(json.dumps({'width': image.width, 'height': image.height}))
PY
ffmpeg -i jfk.wav -t 4 -ac 1 -ar 16000 -f f32le jfk.pcm
```

## Measurements

Load time includes model and tokenizer initialization after fixture staging.
Each case records its first call, runs one more warmup, and then times five
calls through the asynchronous API. The wall time includes the worklet hop,
tokenization, image resizing, tensor copies, and model execution. The ExecuTorch
percentage divides the native profiler’s sum over the five timed calls by their
total wall time. The report includes the mean native time per exported method.

Memory is sampled during model load and a separate three-call pass per case.
The probe reports process physical footprint on iOS and PSS on Android, in
MiB. The peak is the highest observed sample and may miss short-lived spikes.
Device and thermal metadata are recorded alongside the timings.
