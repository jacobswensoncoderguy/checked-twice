#!/bin/sh
# Sticker heads (Jake, Dec 16): the files the page loads, on first use, to cut a face and hair out of a profile photo.
# MediaPipe's image segmenter (from web/node_modules) and Google's selfie multiclass model (hair, face skin, body skin, clothes), checked by its sha256.
# Usage: scripts/mp.sh <out dir>   (makes <out dir>/mp/)
set -e
O="$1/mp"; N="$(dirname "$0")/../web/node_modules/@mediapipe/tasks-vision"
mkdir -p "$O"
cp "$N/vision_bundle.mjs" "$O/vision.js"
cp "$N/wasm/vision_wasm_internal.js" "$N/wasm/vision_wasm_internal.wasm" "$O/"
M=https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite
[ -f "$O/head.txt" ] && exit 0
[ -f "$O/head.tflite" ] || curl -sSfL -o "$O/head.tflite" "$M"
echo "c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0  $O/head.tflite" | sha256sum -c - >/dev/null
# Claude pages serve no .tflite files, so every version loads the model as base64 text (head.txt), the same way.
base64 -w0 "$O/head.tflite" > "$O/head.txt" && rm "$O/head.tflite"
