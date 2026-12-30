import annualReport from './annualReport'
import invoice from './invoice'
import guideManager from './guideManager'
import guideSearch from './guideSearch'
import guideReader from './guideReader'
import promptLibrary from './promptLibrary'
import imageStudio from './imageStudio'
import studioAdmin from './studioAdmin'
import adminAccessKeys from './adminAccessKeys'
import mcp from './mcp'
import landing from './landing'
import common from './common'
import dashboard from './dashboard'
import channelMonitorV2 from './channelMonitorV2'
import batchImage from './batchImage'
import admin from './admin'
import misc from './misc'
import fork from './fork'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const mergeMessages = <T extends Record<string, unknown>>(base: T, override: Record<string, unknown>): T => {
  for (const [key, value] of Object.entries(override)) {
    if (isRecord(value) && isRecord(base[key])) {
      mergeMessages(base[key] as Record<string, unknown>, value)
    } else {
      const target = base as Record<string, unknown>
      target[key] = value
    }
  }
  return base
}

import production from './production'
import videoStudio from './videoStudio'
import ecommerceCatalog from './ecommerceCatalog'
export default mergeMessages({
  annualReport,
  invoice,
  guideManager,
  guideReader,
  guideSearch,
  production,
  ...videoStudio,
  ...ecommerceCatalog,
  ...promptLibrary,
  ...imageStudio,
  ...studioAdmin,
  adminAccessKeys,
  mcp,
  ...landing,
  ...common,
  ...dashboard,
  ...channelMonitorV2,
  ...batchImage,
  admin,
  ...misc,
}, fork)
