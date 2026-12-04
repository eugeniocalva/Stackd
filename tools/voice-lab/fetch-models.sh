#!/usr/bin/env bash
# Add by voice — P0 round 3 (voice/p0-speech-lab only). Fetches the files the
# Android test build needs but git cannot hold (the large model is >100 MB):
#   android/app/libs/sherpa-onnx-2.0.3.aar            sherpa-onnx (Apache-2.0)
#   android/app/src/debug/assets/sherpa/small/        Moonshine tiny English (MIT)
#   android/app/src/debug/assets/sherpa/large/        NeMo FastConformer transducer en, int8
# Run from the repo root: bash tools/voice-lab/fetch-models.sh
set -euo pipefail
B=https://github.com/k2-fsa/sherpa-onnx/releases/download
T=$(mktemp -d)
mkdir -p android/app/libs android/app/src/debug/assets/sherpa/small android/app/src/debug/assets/sherpa/large
curl -fsSL -o android/app/libs/sherpa-onnx-2.0.3.aar $B/v2.0.3/sherpa-onnx-2.0.3.aar
curl -fsSL $B/asr-models/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27.tar.bz2 | tar xj -C "$T"
curl -fsSL $B/asr-models/sherpa-onnx-nemo-fast-conformer-transducer-en-24500-int8.tar.bz2 | tar xj -C "$T"
S="$T/sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27"
L="$T/sherpa-onnx-nemo-fast-conformer-transducer-en-24500-int8"
cp "$S"/encoder_model.ort "$S"/decoder_model_merged.ort "$S"/tokens.txt "$S"/LICENSE android/app/src/debug/assets/sherpa/small/
cp "$L"/encoder.int8.onnx "$L"/decoder.int8.onnx "$L"/joiner.int8.onnx "$L"/tokens.txt android/app/src/debug/assets/sherpa/large/
rm -rf "$T"
echo "sherpa-onnx + models in place"
