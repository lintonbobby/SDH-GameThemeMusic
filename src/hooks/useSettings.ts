import { call } from '@decky/api'
import { useEffect, useState } from 'react'

export type Settings = {
  defaultMuted: boolean
  saveSongs: boolean
  fadeMusic: boolean
  volume: number
}

export const defaultSettings: Settings = {
  defaultMuted: false,
  saveSongs: true,
  fadeMusic: true,
  volume: 1
}

// Older versions saved settings this plugin no longer uses (Invidious etc.).
// Merging with the defaults drops nothing important and fills in new options.
function withDefaults(saved: Partial<Settings> | null | undefined): Settings {
  const merged = { ...defaultSettings }
  for (const key of Object.keys(defaultSettings) as (keyof Settings)[]) {
    const value = saved?.[key]
    if (typeof value === typeof defaultSettings[key]) {
      ;(merged as Record<keyof Settings, unknown>)[key] = value
    }
  }
  return merged
}

export const useSettings = () => {
  const [settings, setSettings] = useState<Settings>(defaultSettings)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let ignore = false
    const getData = async () => {
      setIsLoading(true)
      try {
        const saved = await call<[string, Settings], Partial<Settings>>(
          'get_setting',
          'settings',
          defaultSettings
        )
        if (!ignore) setSettings(withDefaults(saved))
      } catch (err) {
        console.error('[Game Theme Music] Could not load settings', err)
      }
      if (!ignore) setIsLoading(false)
    }
    getData()
    return () => {
      ignore = true
    }
  }, [])

  function updateSettings<K extends keyof Settings>(
    key: K,
    value: Settings[K]
  ) {
    setSettings((oldSettings) => {
      const newSettings = { ...oldSettings, [key]: value }
      call<[string, Settings], void>(
        'set_setting',
        'settings',
        newSettings
      ).catch(console.error)
      return newSettings
    })
  }

  return {
    settings,
    isLoading,
    setDefaultMuted: (value: boolean) => updateSettings('defaultMuted', value),
    setSaveSongs: (value: boolean) => updateSettings('saveSongs', value),
    setFadeMusic: (value: boolean) => updateSettings('fadeMusic', value),
    setVolume: (value: number) => updateSettings('volume', value)
  }
}
