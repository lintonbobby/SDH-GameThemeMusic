import { useEffect, useMemo, useRef, useState } from 'react'
import { useAudioLoaderCompatState } from '../state/AudioLoaderCompatState'

const FADE_IN_MS = 1500
const FADE_OUT_MS = 800
const FADE_STEP_MS = 25

const clamp = (value: number) => Math.min(1, Math.max(0, value))

const useAudioPlayer = (
  audioUrl: string | undefined,
  options: { fade?: boolean } = {}
): {
  play: () => void
  pause: () => void
  stop: () => void
  setVolume: (volume: number) => void
  togglePlay: () => void
  isPlaying: boolean
  isReady: boolean
} => {
  const { setOnThemePage, onAppPage } = useAudioLoaderCompatState()
  if (!onAppPage) {
    setOnThemePage(true)
  }

  const audioPlayer: HTMLAudioElement = useMemo(() => {
    const audio = new Audio()
    audio.preload = 'auto'
    audio.loop = true
    return audio
  }, [])

  const [isPlaying, setIsPlaying] = useState(false)
  const [isReady, setIsReady] = useState(false)

  // Refs so fades keep working after the component that started them is gone.
  const fadeEnabled = useRef(Boolean(options.fade))
  fadeEnabled.current = Boolean(options.fade)
  const targetVolume = useRef(1)
  const fadeTimer = useRef<number | undefined>(undefined)
  const fadeTarget = useRef<number | undefined>(undefined)

  audioPlayer.oncanplaythrough = () => {
    setIsReady(true)
    setOnThemePage(true)
  }

  function cancelFade() {
    if (fadeTimer.current !== undefined) {
      window.clearInterval(fadeTimer.current)
      fadeTimer.current = undefined
      fadeTarget.current = undefined
    }
  }

  function fadeTo(volume: number, durationMs: number, done?: () => void) {
    cancelFade()
    const start = audioPlayer.volume
    const end = clamp(volume)
    const steps = Math.max(1, Math.round(durationMs / FADE_STEP_MS))
    let step = 0
    fadeTarget.current = end
    fadeTimer.current = window.setInterval(() => {
      step++
      // Ease in-out so the change sounds smooth rather than linear.
      const t = step / steps
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      audioPlayer.volume = clamp(start + (end - start) * eased)
      if (step >= steps) {
        cancelFade()
        done?.()
      }
    }, FADE_STEP_MS)
  }

  useEffect(() => {
    if (audioUrl?.length) {
      setIsReady(false)
      audioPlayer.src = audioUrl
    }
  }, [audioUrl])

  useEffect(() => {
    return () => {
      unload()
    }
  }, [])

  function play() {
    if (audioPlayer.readyState < HTMLMediaElement.HAVE_ENOUGH_DATA) return
    cancelFade()
    if (fadeEnabled.current) {
      if (audioPlayer.paused) audioPlayer.volume = 0
      fadeTo(targetVolume.current, FADE_IN_MS)
    } else {
      audioPlayer.volume = clamp(targetVolume.current)
    }
    audioPlayer.play().catch((err) => {
      console.error('[Game Theme Music] Could not play audio', err)
      cancelFade()
      setIsPlaying(false)
    })
    setIsPlaying(true)
    setOnThemePage(true)
  }

  function pause() {
    if (!audioPlayer.paused && !audioPlayer.ended) {
      cancelFade()
      audioPlayer.pause()
      setIsPlaying(false)
    }
  }

  function stop() {
    if (audioPlayer.paused && audioPlayer.currentTime === 0) return
    setIsPlaying(false)
    const finish = () => {
      audioPlayer.pause()
      audioPlayer.currentTime = 0
    }
    if (fadeEnabled.current && !audioPlayer.paused) {
      fadeTo(0, FADE_OUT_MS, finish)
    } else {
      cancelFade()
      finish()
    }
  }

  function togglePlay() {
    if (isPlaying) stop()
    else play()
  }

  function setVolume(newVolume: number) {
    targetVolume.current = clamp(newVolume)
    if (fadeTimer.current === undefined) {
      audioPlayer.volume = targetVolume.current
    } else if (fadeTarget.current !== 0) {
      // A fade-in is running: retarget it instead of jumping.
      fadeTo(targetVolume.current, FADE_IN_MS / 2)
    }
  }

  function unload() {
    setOnThemePage(false)
    const release = () => {
      audioPlayer.pause()
      audioPlayer.removeAttribute('src')
      audioPlayer.load()
    }
    if (fadeEnabled.current && !audioPlayer.paused) {
      fadeTo(0, FADE_OUT_MS, release)
    } else {
      cancelFade()
      release()
    }
  }

  return {
    play,
    pause,
    stop,
    setVolume,
    togglePlay,
    isPlaying,
    isReady
  }
}

export default useAudioPlayer
