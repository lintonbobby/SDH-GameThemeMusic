import { call } from '@decky/api'
import { YouTubeVideoPreview } from '../../types/YouTube'

export type ToolInfo = { ytDlpVersion: string | null; deno: boolean }
export type UpdateResult = {
  ok: boolean
  updated: boolean
  version: string | null
}

/** Streams YouTube search results from yt-dlp as they arrive. */
export async function* searchYouTube(
  searchTerm: string
): AsyncIterable<YouTubeVideoPreview> {
  try {
    await call<[string]>('search_yt', searchTerm)
    let result = await call<[], YouTubeVideoPreview | null>('next_yt_result')
    while (result) {
      yield result
      result = await call<[], YouTubeVideoPreview | null>('next_yt_result')
    }
  } catch (err) {
    console.error('[Game Theme Music] Search failed', err)
  }
}

/** Returns a playable URL: the saved copy if there is one, otherwise a stream. */
export async function getAudioUrl(
  videoId: string
): Promise<string | undefined> {
  try {
    const result = await call<[string], string | null>('single_yt_url', videoId)
    return result || undefined
  } catch (err) {
    console.error('[Game Theme Music] Could not get audio', err)
    return undefined
  }
}

/** Saves a song on the device. Resolves to true once it is saved. */
export async function downloadAudio(videoId: string): Promise<boolean> {
  try {
    return await call<[string], boolean>('download_yt_audio', videoId)
  } catch (err) {
    console.error('[Game Theme Music] Could not save song', err)
    return false
  }
}

/** Saves a song in the background without waiting for it. */
export function saveInBackground(videoId: string) {
  if (videoId.length) void downloadAudio(videoId)
}

/** Searches for a game's theme and returns the first result that plays. */
export async function findAudioForGame(
  appName: string
): Promise<{ videoId: string; audioUrl: string } | undefined> {
  for await (const video of searchYouTube(`${appName} Theme Music`)) {
    const audioUrl = await getAudioUrl(video.id)
    if (audioUrl?.length) {
      return { videoId: video.id, audioUrl }
    }
  }
  return undefined
}

export async function getToolInfo(): Promise<ToolInfo | undefined> {
  try {
    return await call<[], ToolInfo>('get_tool_info')
  } catch (err) {
    console.error(err)
    return undefined
  }
}

export async function updateYtDlp(): Promise<UpdateResult> {
  try {
    return await call<[], UpdateResult>('update_yt_dlp')
  } catch (err) {
    console.error(err)
    return { ok: false, updated: false, version: null }
  }
}
