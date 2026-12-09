import { createObservableSource, type ObservableSource } from "@orahako/sdk"

export interface VideoAssetController {
  readonly url: ObservableSource<string | null>
  dispose(): void
}

export interface VideoAssetLoaderDeps {
  readonly fetchFn?: (input: string) => Promise<{ ok?: boolean; arrayBuffer(): Promise<ArrayBuffer> }>
  readonly createObjectURL?: (blob: Blob) => string
  readonly revokeObjectURL?: (url: string) => void
}

/**
 * Resolves a plugin package MP4 asset URL into a `video/mp4`-typed Blob URL.
 *
 * Orahako's kernel creates asset Blob URLs with `application/octet-stream` for
 * `.mp4` files (since `.mp4` is not in the host's static MIME table). Re-wrapping
 * the local in-memory blob with an explicit `video/mp4` MIME type ensures reliable
 * HTML5 `<video>` decoding across Android WebView, Chrome, and Safari.
 */
export function createVideoAssetController(
  rawAssetUrl: string | undefined,
  deps: VideoAssetLoaderDeps = {}
): VideoAssetController {
  const source = createObservableSource<string | null>(null)
  if (!rawAssetUrl) {
    return {
      url: source,
      dispose() {},
    }
  }

  const fetchFn = deps.fetchFn ?? ((input: string) => fetch(input))
  const createObjectURL = deps.createObjectURL ?? ((blob: Blob) => URL.createObjectURL(blob))
  const revokeObjectURL = deps.revokeObjectURL ?? ((url: string) => URL.revokeObjectURL(url))

  let disposed = false
  let ownedUrl: string | null = null

  void fetchFn(rawAssetUrl)
    .then(async (response) => {
      if (disposed) return
      if (response.ok === false) {
        source.set(rawAssetUrl)
        return
      }
      const buffer = await response.arrayBuffer()
      if (disposed) return
      const typedUrl = createObjectURL(new Blob([buffer], { type: "video/mp4" }))
      if (disposed) {
        revokeObjectURL(typedUrl)
        return
      }
      ownedUrl = typedUrl
      source.set(typedUrl)
    })
    .catch(() => {
      if (!disposed) {
        source.set(rawAssetUrl)
      }
    })

  return {
    url: source,
    dispose() {
      if (disposed) return
      disposed = true
      if (ownedUrl) {
        revokeObjectURL(ownedUrl)
        ownedUrl = null
      }
      source.set(null)
    },
  }
}
