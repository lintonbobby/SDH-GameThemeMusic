/* eslint-disable @typescript-eslint/no-explicit-any */
// Context menu lookup and patching adapted from SteamGridDB's Decky plugin
// (https://github.com/SteamGridDB/decky-steamgriddb, GPL-3.0), which tracks
// the current Steam client. Every step here is guarded so a Steam UI change can
// only hide the "Change Theme Music..." menu item, never crash the plugin.
import {
  afterPatch,
  fakeRenderComponent,
  findInReactTree,
  findInTree,
  findModuleByExport,
  MenuItem,
  Navigation,
  Patch
} from '@decky/ui'
import useTranslations from '../hooks/useTranslations'

const MENU_ITEM_KEY = 'game-theme-music-change-music'

// Some Steam modules export values that throw when stringified (e.g. arrays
// holding Symbols). Calling .toString() on those is what crashed the plugin.
const safeToString = (value: unknown): string => {
  try {
    return typeof value === 'function' ? value.toString() : ''
  } catch {
    return ''
  }
}

function ChangeMusicButton({ appId }: { appId: number }) {
  const t = useTranslations()
  return (
    <MenuItem
      key={MENU_ITEM_KEY}
      onSelected={() => {
        Navigation.Navigate(`/gamethememusic/${appId}`)
      }}
    >
      {t('changeThemeMusic')}...
    </MenuItem>
  )
}

// Always add before "Properties..."
const spliceChangeMusic = (children: any[], appid: number) => {
  if (!Array.isArray(children)) return
  const propertiesMenuItemIdx = children.findIndex((item) =>
    findInReactTree(item, (x) =>
      safeToString(x?.onSelected).includes('AppProperties')
    )
  )
  // Submenus (e.g. "Manage") have no "Properties...", so leave them alone.
  if (propertiesMenuItemIdx === -1) return
  children.splice(
    propertiesMenuItemIdx,
    0,
    <ChangeMusicButton key={MENU_ITEM_KEY} appId={appid} />
  )
}

// Only patch the game context menu, not screenshot or other menus.
const isOpeningAppContextMenu = (items: any[]) => {
  if (!items?.length) return false
  return !!findInReactTree(items, (x) =>
    safeToString(x?.props?.onSelected).includes('launchSource')
  )
}

const removeExistingItem = (items: any[]) => {
  const idx = items.findIndex((x: any) => x?.key === MENU_ITEM_KEY)
  if (idx !== -1) items.splice(idx, 1)
}

const findAppIdInTree = (tree: any): number | undefined =>
  findInTree(tree, (x) => x?.app?.appid, {
    walkable: ['props', 'children']
  })?.app?.appid

const patchMenuItems = (menuItems: any[], appid: number) => {
  let updatedAppid: number = appid
  // The appid passed in can be cached from another context menu, so prefer
  // the one found on the menu items themselves.
  const parentOverview = menuItems.find(
    (x: any) =>
      x?._owner?.pendingProps?.overview?.appid &&
      x._owner.pendingProps.overview.appid !== appid
  )
  if (parentOverview) {
    updatedAppid = parentOverview._owner.pendingProps.overview.appid
  }
  // Steam client from October 2025 onward
  if (updatedAppid === appid) {
    const found = findAppIdInTree(menuItems)
    if (found) updatedAppid = found
  }
  spliceChangeMusic(menuItems, updatedAppid)
}

/**
 * Patches the game context menu.
 * @param LibraryContextMenu The game context menu.
 * @returns A patch to remove when the plugin dismounts.
 */
const contextMenuPatch = (LibraryContextMenu: any) => {
  const patches: {
    outer?: Patch
    inner?: Patch
    unpatch: () => void
  } = {
    unpatch: () => {
      return null
    }
  }
  if (!LibraryContextMenu?.prototype) {
    console.warn(
      '[Game Theme Music] Could not find the game context menu; "Change Theme Music" will not be shown there.'
    )
    return patches
  }

  patches.outer = afterPatch(
    LibraryContextMenu.prototype,
    'render',
    (_: Record<string, unknown>[], component: any) => {
      try {
        let appid: number | undefined =
          component?._owner?.pendingProps?.overview?.appid
        if (!appid) {
          // Steam client from October 2025 onward
          appid = findAppIdInTree(component?.props?.children)
        }
        if (!appid) return component

        if (!patches.inner) {
          patches.inner = afterPatch(component, 'type', (_: any, ret: any) => {
            try {
              // Initial render
              afterPatch(ret.type.prototype, 'render', (_: any, ret2: any) => {
                try {
                  const menuItems = ret2?.props?.children?.[0] // always the first child
                  if (!isOpeningAppContextMenu(menuItems)) return ret2
                  removeExistingItem(menuItems)
                  patchMenuItems(menuItems, appid)
                } catch (e) {
                  console.error('[Game Theme Music]', e)
                }
                return ret2
              })

              // When Steam refreshes the app overview
              afterPatch(
                ret.type.prototype,
                'shouldComponentUpdate',
                ([nextProps]: any, shouldUpdate: any) => {
                  try {
                    removeExistingItem(nextProps.children)
                    if (shouldUpdate === true) {
                      patchMenuItems(nextProps.children, appid)
                    }
                  } catch {
                    // Wrong context menu (probably)
                  }
                  return shouldUpdate
                }
              )
            } catch (e) {
              console.error('[Game Theme Music]', e)
            }
            return ret
          })
        } else {
          spliceChangeMusic(component.props.children, appid)
        }
      } catch (e) {
        console.error('[Game Theme Music]', e)
      }
      return component
    }
  )
  patches.unpatch = () => {
    patches.outer?.unpatch()
    patches.inner?.unpatch()
  }
  return patches
}

/**
 * Game context menu component, or undefined if it can't be found.
 */
const findLibraryContextMenu = (): any => {
  try {
    // findModuleByExport catches filters that throw, unlike the old
    // findModuleChild, so one odd Steam module can't take the plugin down.
    const module = findModuleByExport((e) =>
      safeToString(e).includes('().LibraryContextMenu')
    )
    if (!module) return undefined
    const component = Object.values(module).find((sibling) =>
      safeToString(sibling).includes('navigator:')
    )
    if (!component) return undefined
    return fakeRenderComponent(component as any)?.type
  } catch (e) {
    console.error('[Game Theme Music] Failed to find context menu', e)
    return undefined
  }
}

export const LibraryContextMenu = findLibraryContextMenu()

export default contextMenuPatch
