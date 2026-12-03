import { DialogButton, Focusable } from '@decky/ui'
import { useEffect, useState } from 'react'
import useTranslations from '../../hooks/useTranslations'
import { getAudioUrl } from '../../actions/audio'
import { YouTubeVideoPreview } from '../../../types/YouTube'
import { FaCheck } from 'react-icons/fa'
import Spinner from '../spinner'
import useAudioPlayer from '../../hooks/useAudioPlayer'
import { useSettings } from '../../hooks/useSettings'

export default function AudioPlayer({
  handlePlay,
  selected,
  selectNewAudio,
  video,
  volume
}: {
  video: YouTubeVideoPreview & { isPlaying: boolean }
  volume: number
  handlePlay: (startPlaying: boolean) => void
  selected: boolean
  selectNewAudio: (audio: { title: string; videoId: string }) => Promise<void>
}) {
  const t = useTranslations()
  const { settings } = useSettings()
  // The audio is only looked up when you press Play, so results show up fast.
  const [audioUrl, setAudioUrl] = useState<string | undefined>(video.url)
  const [loading, setLoading] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [selecting, setSelecting] = useState(false)

  const audioPlayer = useAudioPlayer(audioUrl, { fade: settings.fadeMusic })

  useEffect(() => {
    audioPlayer.setVolume(volume)
  }, [volume])

  useEffect(() => {
    let ignore = false
    async function load() {
      setLoading(true)
      const url = await getAudioUrl(video.id)
      setLoading(false)
      if (url?.length) {
        // Plays once it has buffered, if Play is still pressed by then.
        setAudioUrl(url)
      } else {
        setUnavailable(true)
        if (!ignore) handlePlay(false)
      }
    }
    if (video.isPlaying) {
      if (!audioUrl && !loading && !unavailable) load()
      else if (audioPlayer.isReady) audioPlayer.play()
    } else {
      audioPlayer.stop()
    }
    return () => {
      ignore = true
    }
  }, [video.isPlaying, audioPlayer.isReady])

  function togglePlay() {
    handlePlay(!video.isPlaying)
  }

  async function selectAudio() {
    if (!video.id.length) return
    setSelecting(true)
    await selectNewAudio({ title: video.title, videoId: video.id })
    setSelecting(false)
  }

  const waiting = loading || (video.isPlaying && !audioPlayer.isReady)

  return (
    <div>
      <Focusable
        style={{
          background: 'var(--main-editor-bg-color)',
          borderRadius: '6px',
          display: 'grid',
          gridTemplateRows: 'max-content max-content max-content',
          overflow: 'hidden',
          padding: '10px',
          width: '230px'
        }}
      >
        <div
          style={{
            position: 'relative',
            width: '230px',
            height: 0,
            paddingBottom: '56.25%',
            overflow: 'hidden'
          }}
        >
          <img
            src={video.thumbnail}
            alt={video.title}
            style={{
              overflow: 'hidden',
              width: '230px',
              borderRadius: '6px',
              position: 'absolute',
              top: '50%',
              left: 0,
              transform: 'translateY(-50%)',
              height: 'auto'
            }}
          />
        </div>
        <p
          style={{
            color: 'var(--main-editor-text-color)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            width: '230px',
            height: '68px'
          }}
        >
          {video.title}
        </p>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            width: '230px'
          }}
        >
          <DialogButton
            onClick={togglePlay}
            disabled={unavailable}
            focusable={!unavailable}
          >
            {unavailable ? (
              t('unavailable')
            ) : waiting ? (
              <Spinner />
            ) : video.isPlaying ? (
              t('stop')
            ) : (
              t('play')
            )}
          </DialogButton>
          <div style={{ position: 'relative' }}>
            <DialogButton
              disabled={selected || selecting}
              focusable={!selected && !selecting}
              onClick={selectAudio}
            >
              {selecting ? <Spinner /> : selected ? t('selected') : t('select')}
            </DialogButton>
            {selected ? (
              <div
                style={{
                  height: '20px',
                  width: '20px',
                  position: 'absolute',
                  bottom: '-6px',
                  right: '-6px',
                  background: '#59bf40',
                  borderRadius: '50%',
                  color: 'white',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <FaCheck />
              </div>
            ) : (
              ''
            )}
          </div>
        </div>
      </Focusable>
    </div>
  )
}
