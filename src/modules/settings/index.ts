/**
 * Settings module: site-wide settings, contact details and the CV file. Public API for
 * pages and route handlers. Server actions: `./settings.actions`; schemas: `./settings.schema`.
 */
export {
  getCvDownload,
  getCvFile,
  getPortrait,
  getPublicSettings,
  getSettings,
  hasPhone,
  revealPhone,
  removeCv,
  saveSettings,
  uploadCv,
} from "./settings.service";
export type { CvFile, PublicSettings, Settings } from "./settings.schema";
