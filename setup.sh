#!/usr/bin/env bash
# Prepares a fresh workspace for the Candii daily video task (all free tools).
set -e
REPO="$(cd "$(dirname "$0")" && pwd)"
mkdir -p /home/claude/ads/products /home/claude/models
cp -n "$REPO"/toolkit/*.py /home/claude/ads/ 2>/dev/null || true
cp -n "$REPO"/toolkit/products/*.png /home/claude/ads/products/ 2>/dev/null || true
python3 -c "import cairocffi, kokoro_onnx, scipy, soundfile, cv2" 2>/dev/null || \
  pip install -q --break-system-packages cairocffi kokoro-onnx scipy soundfile opencv-python-headless numpy
command -v ffmpeg >/dev/null || (apt-get update -qq && apt-get install -y -qq ffmpeg)
M=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
[ -s /home/claude/models/kokoro.onnx ] || curl -sSL -o /home/claude/models/kokoro.onnx $M/kokoro-v1.0.onnx
[ -s /home/claude/models/voices.bin ]  || curl -sSL -o /home/claude/models/voices.bin  $M/voices-v1.0.bin
echo "Candii toolkit ready in /home/claude/ads"
