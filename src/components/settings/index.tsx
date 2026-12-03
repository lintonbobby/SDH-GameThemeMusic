import {
  ButtonItem,
  ConfirmModal,
  Field,
  Menu,
  MenuItem,
  PanelSection,
  PanelSectionRow,
  ProgressBarWithInfo,
  showContextMenu,
  showModal,
  ShowModalResult,
  SliderField,
  ToggleField
} from '@decky/ui'
import { useEffect, useState } from 'react'
import { SiCrowdin, SiDiscord, SiGithub, SiKofi } from 'react-icons/si'
import { useSettings } from '../../hooks/useSettings'
import useTranslations from '../../hooks/useTranslations'
import {
  FaDownload,
  FaMusic,
  FaSave,
  FaSyncAlt,
  FaUndo,
  FaVolumeMute,
  FaVolumeUp
} from 'react-icons/fa'
import {
  clearCache,
  clearDownloads,
  exportCache,
  getFullCache,
  importCache,
  listCacheBackups
} from '../../cache/musicCache'
import { toaster } from '@decky/api'
import {
  downloadAudio,
  getToolInfo,
  ToolInfo,
  updateYtDlp
} from '../../actions/audio'
import PanelSocialButton from './socialButton'
import Spinner from '../spinner'

export default function Index() {
  const { settings, setDefaultMuted, setSaveSongs, setFadeMusic, setVolume } =
    useSettings()

  const t = useTranslations()

  const [toolInfo, setToolInfo] = useState<ToolInfo | undefined>()
  const [updating, setUpdating] = useState(false)

  useEffect(() => {
    getToolInfo().then(setToolInfo)
  }, [])

  async function runYtDlpUpdate() {
    setUpdating(true)
    const result = await updateYtDlp()
    setUpdating(false)
    setToolInfo((old) => ({
      deno: old?.deno ?? false,
      ytDlpVersion: result.version ?? old?.ytDlpVersion ?? null
    }))
    toaster.toast({
      title: result.ok ? t('ytDlpUpdateDone') : t('ytDlpUpdateFailed'),
      body: result.ok
        ? result.updated
          ? t('ytDlpUpdated', { version: result.version ?? '' })
          : t('ytDlpUpToDate', { version: result.version ?? '' })
        : t('ytDlpUpdateFailedDetail'),
      icon: <FaSyncAlt />,
      duration: 3000
    })
  }

  const confirmClearCache = () => {
    showModal(
      <ConfirmModal
        strTitle={t('deleteOverridesConfirm')}
        strDescription={t('deleteOverridesDescription')}
        onOK={clearCache}
      />
    )
  }

  const confirmClearDownloads = () => {
    showModal(
      <ConfirmModal
        strTitle={t('deleteDownloadsConfirm')}
        onOK={clearDownloads}
      />
    )
  }

  const confirmRestoreDownloads = async () => {
    const num = Object.values(await getFullCache()).length
    const modal = showModal(
      <ConfirmModal
        strTitle={t('restoreDownloadsConfirm')}
        strDescription={t('restoreDownloadsConfirmDescription', {
          num: num.toString()
        })}
        onOK={() => restoreDownloads(modal)}
      />
    )
  }

  function restoreCache(backup: string) {
    showModal(
      <ConfirmModal
        strTitle={t('restoreOverridesConfirm')}
        strDescription={t('restoreOverridesConfirmDetails')}
        onOK={async () => {
          await importCache(backup)
          toaster.toast({
            title: t('restoreSuccessful'),
            body: t('restoreSuccessfulDetails'),
            icon: <FaUndo />,
            duration: 1500
          })
        }}
      />
    )
  }

  async function restoreDownloads(modal: ShowModalResult) {
    function getProgressModal(index: number, total: number) {
      const current = index + 1
      const progress = (current * 100) / total
      return (
        <ConfirmModal
          bHideCloseIcon={true}
          bOKDisabled={true}
          onCancel={modal.Close}
          strCancelButtonText={t('close')}
          strTitle={
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                width: '100%'
              }}
            >
              {t('restoreDownloadsOperationTitle')}
              <div style={{ marginLeft: 'auto' }}>
                <ProgressBarWithInfo
                  nProgress={progress}
                  sOperationText={t('restoreDownloadsOperation', {
                    current: current.toString(),
                    total: total.toString()
                  })}
                />
              </div>
            </div>
          }
        ></ConfirmModal>
      )
    }

    const cached = Object.values(await getFullCache())

    for (let index = 0; index < cached.length; index++) {
      const element = cached[index]
      if (element.videoId?.length) {
        modal.Update(getProgressModal(index, cached.length))
        await downloadAudio(element.videoId)
      }
    }
    modal.Close()
    toaster.toast({
      title: t('downloadRestoreSuccessful'),
      body: t('downloadRestoreSuccessfulDetails'),
      icon: <FaDownload />,
      duration: 1500
    })
  }

  return (
    <div>
      <PanelSection title={t('settings')}>
        <PanelSectionRow>
          <SliderField
            label={t('volume')}
            description={t('volumeDescription')}
            value={settings.volume * 100}
            onChange={(newVal: number) => {
              setVolume(newVal / 100)
            }}
            min={0}
            max={100}
            step={1}
            icon={<FaVolumeUp />}
            editableValue
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            icon={<FaVolumeMute />}
            checked={settings.defaultMuted}
            label={t('defaultMuted')}
            description={t('defaultMutedDescription')}
            onChange={(newVal: boolean) => {
              setDefaultMuted(newVal)
            }}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            icon={<FaMusic />}
            checked={settings.fadeMusic}
            label={t('fadeMusic')}
            description={t('fadeMusicDescription')}
            onChange={(newVal: boolean) => {
              setFadeMusic(newVal)
            }}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            icon={<FaDownload />}
            checked={settings.saveSongs}
            label={t('saveSongs')}
            description={t('saveSongsDescription')}
            onChange={(newVal: boolean) => {
              setSaveSongs(newVal)
            }}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            label={t('deleteDownloadsLabel')}
            description={t('deleteDownloadsDescription')}
            layout="below"
            onClick={() => confirmClearDownloads()}
          >
            {t('deleteDownloads')}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            label={t('restoreDownloadsLabel')}
            description={t('restoreDownloadsDescription')}
            bottomSeparator="none"
            layout="below"
            onClick={() => confirmRestoreDownloads()}
          >
            {t('restoreDownloads')}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title={t('youtubeDownloader')}>
        <PanelSectionRow>
          <Field
            label={t('ytDlpVersion')}
            description={
              toolInfo?.deno
                ? t('denoInstalled')
                : toolInfo
                  ? t('denoMissing')
                  : undefined
            }
            bottomSeparator="none"
          >
            {toolInfo === undefined ? (
              <Spinner />
            ) : (
              (toolInfo.ytDlpVersion ?? t('ytDlpMissing'))
            )}
          </Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            label={t('updateYtDlpLabel')}
            description={t('updateYtDlpDescription')}
            bottomSeparator="none"
            layout="below"
            disabled={updating}
            onClick={runYtDlpUpdate}
          >
            {updating ? <Spinner /> : t('updateYtDlp')}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title={t('overrides')}>
        <PanelSectionRow>
          <ButtonItem
            label={t('deleteOverridesLabel')}
            bottomSeparator="none"
            layout="below"
            onClick={() => confirmClearCache()}
          >
            {t('deleteOverrides')}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            label={t('backupOverridesLabel')}
            bottomSeparator="none"
            layout="below"
            onClick={async () => {
              await exportCache()
              toaster.toast({
                title: t('backupSuccessful'),
                body: t('backupSuccessfulDetails'),
                icon: <FaSave />,
                duration: 1500
              })
            }}
          >
            {t('backupOverrides')}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            label={t('restoreOverridesLabel')}
            bottomSeparator="none"
            layout="below"
            onClick={async () => {
              const backups = await listCacheBackups()
              showContextMenu(
                <Menu label={t('restoreOverridesLabel')}>
                  {backups.map((backup) => (
                    <MenuItem
                      tone="positive"
                      onClick={() => restoreCache(backup)}
                      key={backup}
                    >
                      {backup}
                    </MenuItem>
                  ))}
                </Menu>
              )
            }}
          >
            {t('restoreOverrides')}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title={t('extras')}>
        <PanelSocialButton
          icon={<SiKofi fill="#FF5E5B" />}
          url="https://ko-fi.com/OMGDuke"
        >
          Ko-fi
        </PanelSocialButton>
        <PanelSocialButton
          icon={<SiDiscord fill="#5865F2" />}
          url="https://deckbrew.xyz/discord"
        >
          Discord
        </PanelSocialButton>
        <PanelSocialButton
          icon={<SiGithub fill="#f5f5f5" />}
          url="https://github.com/OMGDuke/SDH-GameThemeMusic/"
        >
          Github
        </PanelSocialButton>
        <PanelSocialButton
          icon={<SiCrowdin fill="#FFFFFF" />}
          url="https://crowdin.com/project/sdh-gamethememusic"
        >
          {t('helpTranslate')}
        </PanelSocialButton>
      </PanelSection>
    </div>
  )
}
