# P4 — NumPy Image–Text Encoding and Retrieval

Reimplementation of the OpenCLIP ViT-B-32 image/text encoders, cosine similarity and
symmetric CLIP contrastive loss using **NumPy only** (no GPU, no deep-learning framework).
Nine TODO groups / 45 blanks were completed in `image_encoder.py`, `text_encoder.py` and
`clip.py`. The official check reports FP32 agreement with the teacher reference and 10/10
curated retrieval cases.

## Repository contents

| File | Purpose |
| --- | --- |
| `image_encoder.py` | ViT image tower: patchify, multi-head attention, transformer, CLS + position embedding, L2 norm (TODO-01..06) |
| `text_encoder.py` | Causal text transformer + EOT pooling + projection (TODO-07) |
| `clip.py` | Cosine similarity matrix + symmetric contrastive loss (TODO-08..09) |
| `helpers.py` | Provided tokenizer and utility functions (unchanged) |
| `preprocess_image.py`, `preprocess_text.py` | Provided preprocessing (unchanged) |
| `test.py` | Official check and retrieval CLI (`--check`, `--text`, `--image`, `--interactive`) |
| `web_app.py` + `web/` | Local retrieval web app (text→image, image→text), standard-library HTTP server |
| `启动网站.cmd` | One-click launcher: starts the server and opens the browser |
| `demo_data/` | 10 demo images, `cases.json`, teacher `reference.npz` for the check |
| `CHECKS.json` | Check metadata |
| `requirements.txt` | Dependencies: numpy, Pillow |

## Setup

Python 3.9+ is required. Only NumPy and Pillow are needed; no GPU or internet at runtime.

```bash
python -m pip install -r requirements.txt
```

### Model weights (required, not included in this repository)

`openclip.npz` (about 585 MB) contains the pretrained OpenCLIP ViT-B-32 weights and is
**too large for a normal GitHub file** (100 MB limit). Obtain the course-provided
`openclip.npz` and place it in this directory before running. The checker and web app both
load it at startup.

## Reproduce the results

Run from this directory:

```bash
python -B test.py --check
```

Expected output:

```
PASS: image/text embeddings agree with teacher FP32 reference
PASS: symmetric CLIP loss = 1.2921942248535493e-05
T2I-01 PASS ... T2I-05 PASS
I2T-01 PASS ... I2T-05 PASS
Passed 10/10 curated examples; 10 candidates; this is not dataset accuracy.
```

Text-to-image and image-to-text retrieval:

```bash
python -B test.py --text "a panda"
python -B test.py --image "demo_data/images/n24_017ea726-ccc3-5ace-840d-11dac408bbea.jpg"
```

## Web app (matches the course demo)

```bash
python -B web_app.py
```

Then open <http://127.0.0.1:8000>. On Windows you can also double-click `启动网站.cmd`,
which starts the service and opens the browser automatically. Type a query to retrieve
images, or upload / drag an image to retrieve captions and headlines.

## Notes

- Linear layers store weights as `[out, in]` and are applied via `weight.T`; `visual.proj`
  and `text_projection` are `[in, out]` and are applied as-is.
- Attention is scaled by `sqrt(head_dim)`; softmax subtracts the row maximum for stability;
  vectors are L2-normalized with a 1e-12 floor.
- The 10/10 curated cases verify implementation correctness on a 10-candidate demo set;
  they are **not** full-dataset accuracy.
