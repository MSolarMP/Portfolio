/**
 * Media module (the vault). Public API for pages and other modules.
 * Server actions: `./media.actions`; schemas: `./media.schema`. Storage, image
 * processing and the repository are private to this module.
 */
export {
  deleteMedia,
  documentUrl,
  finishVideoUpload,
  getMedia,
  getPublicImage,
  listMedia,
  listMediaOptions,
  listVideoOptions,
  mediaExists,
  publicImageSelect,
  publicVideoSelect,
  removeDocument,
  startVideoUpload,
  storeDocument,
  toPublicImage,
  toPublicVideo,
  updateMediaDetails,
  uploadImage,
  type MediaOption,
  type PublicImage,
  type PublicVideo,
  type VariantMap,
} from "./media.service";
