import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'

export type Quality = 'Fast' | 'Detailed'
export async function detector(mode: 'VIDEO' | 'IMAGE', quality: Quality, root: string) {
  return PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(root + 'wasm'), {
    baseOptions: { modelAssetPath: root + (quality === 'Fast' ? 'lite.task' : 'full.task'), delegate: 'CPU' },
    runningMode: mode,
    numPoses: 1,
    minPoseDetectionConfidence: 0.4,
    minPosePresenceConfidence: 0.4,
    minTrackingConfidence: 0.45,
  })
}
