import { useEffect, useState } from 'react'

import {
  findAudioForGame,
  getAudioUrl,
  saveInBackground
} from '../actions/audio'
import { getCache, updateCache } from '../cache/musicCache'
import { useSettings } from '../hooks/useSettings'

const useThemeMusic = (appId: number) => {
  const { settings, isLoading: settingsLoading } = useSettings()
  const [audio, setAudio] = useState<{ videoId: string; audioUrl: string }>({
    videoId: '',
    audioUrl: ''
  })
  const appDetails = appStore.GetAppOverviewByGameID(appId)
  const appName = appDetails?.display_name?.replace(/(™|®|©)/g, '')

  useEffect(() => {
    let ignore = false
    const none = { videoId: '', audioUrl: '' }

    async function getData() {
      const cache = await getCache(appId)
      if (cache?.videoId === '') {
        // "No Music" was picked for this game.
        return setAudio(none)
      }
      if (cache?.videoId?.length) {
        const audioUrl = await getAudioUrl(cache.videoId)
        if (ignore) return
        if (settings.saveSongs) saveInBackground(cache.videoId)
        return setAudio(
          audioUrl?.length ? { videoId: cache.videoId, audioUrl } : none
        )
      }
      if (settings.defaultMuted) {
        return setAudio(none)
      }
      const found = await findAudioForGame(appName as string)
      if (ignore) return
      if (!found?.audioUrl?.length) {
        return setAudio(none)
      }
      await updateCache(appId, { videoId: found.videoId })
      if (settings.saveSongs) saveInBackground(found.videoId)
      return setAudio(found)
    }

    if (appName?.length && !settingsLoading) {
      getData()
    }
    return () => {
      ignore = true
    }
  }, [appName, settingsLoading])

  return { audio }
}

export default useThemeMusic
