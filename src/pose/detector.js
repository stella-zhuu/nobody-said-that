// The pose reader: MediaPipe's pose landmarker on the live camera.
// Runs on the phone or laptop; nothing about the video leaves the device.

import { PoseLandmarker, FilesetResolver } from '/vendor/mediapipe/vision_bundle.mjs';

const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export async function poseReader(video) {
  const files = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  const lmk = await PoseLandmarker.createFromOptions(files, opts('GPU')).catch(() => PoseLandmarker.createFromOptions(files, opts('CPU')));
  let last = null, lastVT = -1, lastTS = 0;
  const step = () => {
    if (video.readyState < 2 || video.currentTime === lastVT) return;
    lastVT = video.currentTime;
    const ts = Math.max(lastTS + 1, performance.now());
    lastTS = ts;
    try {
      const res = lmk.detectForVideo(video, ts);
      last = { lm: res.landmarks?.[0] || null, t: performance.now() };
    } catch (e) {
      console.warn('pose reader hiccup', e);
    }
  };
  const loop = () => { step(); frame = requestAnimationFrame(loop); };
  let frame = requestAnimationFrame(loop);
  const polling = setInterval(step, 120); // rAF stalls in background tabs
  return {
    latest: () => last,
    size: () => [video.videoWidth || 1280, video.videoHeight || 720],
    stop() {
      cancelAnimationFrame(frame);
      clearInterval(polling);
      lmk.close();
    },
  };
}
