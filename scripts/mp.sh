#!/bin/sh
# Sticker heads (Jake, Dec 16): the files the page loads, on first use, to cut a face and hair out of a profile photo.
# MediaPipe's image segmenter and face detector (from web/node_modules), Google's selfie multiclass model (hair, face skin, body skin, clothes)
# and Google's BlazeFace short-range face finder (Dec 16: finds the faces first, also small ones in a wide shot), each checked by its sha256.
# Usage: scripts/mp.sh <out dir>   (makes <out dir>/mp/)
set -e
O="$1/mp"; N="$(dirname "$0")/../web/node_modules/@mediapipe/tasks-vision"
mkdir -p "$O"
cp "$N/vision_bundle.mjs" "$O/vision.js"
cp "$N/wasm/vision_wasm_internal.js" "$N/wasm/vision_wasm_internal.wasm" "$O/"
# Claude pages serve no .tflite files, so every version loads the models as base64 text (head.txt, face.txt), the same way.
model() { [ -f "$O/$1.txt" ] && return 0; [ -f "$O/$1.tflite" ] || curl -sSfL -o "$O/$1.tflite" "$2"
  echo "$3  $O/$1.tflite" | sha256sum -c - >/dev/null; base64 -w0 "$O/$1.tflite" > "$O/$1.txt" && rm "$O/$1.tflite"; }
model head https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0
model face https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f
