import assert from "node:assert/strict"
import test from "node:test"
import {
  createShakeEvaluator,
  eulerToQuaternion,
  quaternionAngleDegrees,
  SHAKE_THRESHOLD_DEGREES,
  startShakeDetection,
} from "../src/shake-detector.ts"
import { openExternalUrl, pickRandomTargetUrl, TARGET_URLS } from "../src/targets.ts"
import { createVideoAssetController } from "../src/video-asset.ts"

test("TARGET_URLS contains the exact four required destinations", () => {
  assert.deepEqual(TARGET_URLS, [
    "https://www.bilibili.com/video/BV1GJ411x7h7/",
    "https://www.yuna.team/",
    "https://www.ysu.edu.cn/",
    "https://ys.mihoyo.com/",
  ])
})

test("pickRandomTargetUrl selects uniformly across all four URLs", () => {
  assert.equal(pickRandomTargetUrl(() => 0), TARGET_URLS[0])
  assert.equal(pickRandomTargetUrl(() => 0.25), TARGET_URLS[1])
  assert.equal(pickRandomTargetUrl(() => 0.5), TARGET_URLS[2])
  assert.equal(pickRandomTargetUrl(() => 0.75), TARGET_URLS[3])
  assert.equal(pickRandomTargetUrl(() => 0.9999), TARGET_URLS[3])
})

test("openExternalUrl prefers window.open and falls back to location.assign", () => {
  const opened: Array<{ url: string; target?: string }> = []
  const assigned: string[] = []

  const okPopup = openExternalUrl("https://www.yuna.team/", {
    open(url, target) {
      opened.push({ url: String(url), target })
      return {}
    },
    location: {
      assign(url) {
        assigned.push(url)
      },
    },
  })
  assert.equal(okPopup, true)
  assert.equal(opened.length, 1)
  assert.equal(assigned.length, 0)

  const okFallback = openExternalUrl("https://ys.mihoyo.com/", {
    open() {
      return null
    },
    location: {
      assign(url) {
        assigned.push(url)
      },
    },
  })
  assert.equal(okFallback, true)
  assert.deepEqual(assigned, ["https://ys.mihoyo.com/"])
})

test("quaternionAngleDegrees computes accurate 3D angles and avoids 360° wrap spikes", () => {
  const q0 = eulerToQuaternion(359, 45, 0)
  const q2 = eulerToQuaternion(1, 45, 0)
  const q4 = eulerToQuaternion(3, 45, 0)

  const deltaSmall = quaternionAngleDegrees(q0, q2)
  const deltaLarge = quaternionAngleDegrees(q0, q4)

  assert.ok(deltaSmall > 1.9 && deltaSmall < 2.1, `expected ~2°, got ${deltaSmall}`)
  assert.ok(deltaLarge > 3.9 && deltaLarge < 4.1, `expected ~4°, got ${deltaLarge}`)
})

test("createShakeEvaluator triggers at 3° on gameRotationVector", () => {
  assert.equal(SHAKE_THRESHOLD_DEGREES, 3)
  const evaluator = createShakeEvaluator(3)

  const base = eulerToQuaternion(0, 60, 0)
  const tilt2 = eulerToQuaternion(0, 62.5, 0)
  const tilt3 = eulerToQuaternion(0, 63.1, 0)

  assert.equal(
    evaluator.pushRotationVector({
      sensor: "gameRotationVector",
      ...base,
      azimuth: 0,
      pitch: 1,
      roll: 0,
      timestamp: 100,
    }),
    false
  )

  assert.equal(
    evaluator.pushRotationVector({
      sensor: "gameRotationVector",
      ...tilt2,
      azimuth: 0,
      pitch: 1.04,
      roll: 0,
      timestamp: 120,
    }),
    false
  )

  assert.equal(
    evaluator.pushRotationVector({
      sensor: "gameRotationVector",
      ...tilt3,
      azimuth: 0,
      pitch: 1.055,
      roll: 0,
      timestamp: 140,
    }),
    true
  )
})

test("createShakeEvaluator triggers at 3° on gyroscope and ignores stationary drift", () => {
  const evaluator = createShakeEvaluator(3)

  assert.equal(
    evaluator.pushGyroscope({ sensor: "gyroscope", x: 0.01, y: 0.01, z: 0, timestamp: 1000 }),
    false
  )

  for (let i = 1; i <= 40; i++) {
    assert.equal(
      evaluator.pushGyroscope({
        sensor: "gyroscope",
        x: 0.02,
        y: -0.02,
        z: 0.01,
        timestamp: 1000 + i * 20,
      }),
      false
    )
  }

  assert.equal(
    evaluator.pushGyroscope({ sensor: "gyroscope", x: 1.5, y: 0, z: 0, timestamp: 1820 }),
    false
  )
  assert.equal(
    evaluator.pushGyroscope({ sensor: "gyroscope", x: 1.5, y: 0, z: 0, timestamp: 1840 }),
    true
  )
})

test("createShakeEvaluator handles Web deviceorientation with and without alpha", () => {
  const eval3Axis = createShakeEvaluator(3)
  assert.equal(eval3Axis.pushDeviceOrientation(359, 20, 0), false)
  assert.equal(eval3Axis.pushDeviceOrientation(1, 20, 0), false)
  assert.equal(eval3Axis.pushDeviceOrientation(2.5, 20, 0), true)

  const eval2Axis = createShakeEvaluator(3)
  assert.equal(eval2Axis.pushDeviceOrientation(null, 30, 5), false)
  assert.equal(eval2Axis.pushDeviceOrientation(null, 32, 6), false)
  assert.equal(eval2Axis.pushDeviceOrientation(null, 32.5, 7.5), true)
})

test("startShakeDetection fires once and cleans up native subscription", () => {
  let listener: ((sample: any) => void) | null = null
  let stopped = false
  let firedCount = 0

  const mockMotion = {
    active: { getSnapshot: () => true, subscribe: () => () => {} },
    isAvailable: () => true,
    getCapabilities: async () => ({
      hasGyroscope: true,
      hasAccelerometer: true,
      hasGameRotationVector: true,
    }),
    subscribe(fn: (sample: any) => void) {
      listener = fn
      return {
        ready: Promise.resolve(true),
        stop() {
          stopped = true
        },
      }
    },
  }

  const stop = startShakeDetection({
    motion: mockMotion,
    thresholdDeg: 3,
    onShake: () => {
      firedCount += 1
    },
  })

  assert.ok(listener)
  const base = eulerToQuaternion(0, 0, 0)
  const moved = eulerToQuaternion(0, 4, 0)

  listener!({ sensor: "gameRotationVector", ...base, azimuth: 0, pitch: 0, roll: 0, timestamp: 10 })
  assert.equal(firedCount, 0)
  listener!({ sensor: "gameRotationVector", ...moved, azimuth: 0, pitch: 0.07, roll: 0, timestamp: 30 })
  listener!({ sensor: "gameRotationVector", ...moved, azimuth: 0, pitch: 0.07, roll: 0, timestamp: 50 })

  assert.equal(firedCount, 1)
  assert.equal(stopped, true)
  stop()
})

test("createVideoAssetController re-wraps MP4 blob with video/mp4 MIME type and revokes on dispose", async () => {
  const createdBlobs: Blob[] = []
  const revokedUrls: string[] = []

  const controller = createVideoAssetController("blob:raw-octet-stream", {
    async fetchFn() {
      return {
        ok: true,
        async arrayBuffer() {
          return new Uint8Array([0, 0, 0, 24]).buffer
        },
      }
    },
    createObjectURL(blob) {
      createdBlobs.push(blob)
      return "blob:typed-mp4"
    },
    revokeObjectURL(url) {
      revokedUrls.push(url)
    },
  })

  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(createdBlobs.length, 1)
  assert.equal(createdBlobs[0]?.type, "video/mp4")
  assert.equal(controller.url.getSnapshot(), "blob:typed-mp4")

  controller.dispose()
  assert.deepEqual(revokedUrls, ["blob:typed-mp4"])
  assert.equal(controller.url.getSnapshot(), null)
})

test("createVideoAssetController falls back to raw URL if fetch fails", async () => {
  const controller = createVideoAssetController("blob:raw-fallback", {
    async fetchFn() {
      throw new Error("network unavailable")
    },
  })

  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(controller.url.getSnapshot(), "blob:raw-fallback")
  controller.dispose()
})
