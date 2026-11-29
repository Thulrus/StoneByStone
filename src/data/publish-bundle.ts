/**
 * Publish bundle (plan §13.2): a zip that unpacks into `public/` as
 * `data/<country>/<region>/<slug>/` with the privacy-filtered `cemetery.sbs.json`,
 * downscaled photos and thumbnails. docs/PUBLISHING.md describes the PR step.
 */
import { zipSync, type Zippable } from 'fflate';
import type { ID } from '../domain';
import { PUBLISHED_FILE, publishDir } from './format/catalog';
import { collectArchive } from './format/export';
import {
  PUBLISH_PHOTO_BYTES,
  PUBLISH_PHOTO_PX,
  publicArchive,
  type PublishReport,
} from './format/publish';
import { readmeText } from './format/readme';
import { writeSbsJson } from './format/sbs';
import { sha256Hex } from './hash';
import type { Store } from './store';

export type Shrink = (
  blob: Blob,
  maxPx: number,
  maxBytes: number,
) => Promise<{ blob: Blob; width: number; height: number }>;

export interface BundleOptions {
  slug: string;
  /** Leave out deaths and burials within this many years. */
  recentYears?: number;
  /** Downscales photos; the browser one lives in the photo pipeline. */
  shrink: Shrink;
  now?: Date;
}

export interface PublishBundle {
  file: File;
  /** Folder under `public/data/`. */
  dir: string;
  report: PublishReport;
}

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

export async function buildPublishBundle(
  store: Store,
  cemeteryId: ID,
  { slug, recentYears, shrink, now = new Date() }: BundleOptions,
): Promise<PublishBundle> {
  const full = await collectArchive(store, cemeteryId, { photos: true, now });
  const { archive, binaries, report } = publicArchive(full.archive, full.binaries, {
    now,
    recentYears,
  });
  const dir = publishDir(archive.cemetery, slug);
  const base = `data/${dir}/`;
  const files: Zippable = {};
  for (const photo of archive.data.photos) {
    const src = binaries.photos.get(photo.id);
    if (src) {
      const small = await shrink(src, PUBLISH_PHOTO_PX, PUBLISH_PHOTO_BYTES);
      photo.width = small.width;
      photo.height = small.height;
      photo.bytes = small.blob.size;
      photo.sha256 = await sha256Hex(small.blob);
      files[`${base}photos/${photo.id}.jpg`] = [await bytes(small.blob), { level: 0 }];
    }
    const thumb = binaries.thumbs.get(photo.id);
    if (thumb) files[`${base}thumbs/${photo.id}.jpg`] = [await bytes(thumb), { level: 0 }];
  }
  const enc = new TextEncoder();
  files[`${base}${PUBLISHED_FILE}`] = enc.encode(writeSbsJson(archive));
  files[`${base}README.txt`] = enc.encode(
    readmeText(
      archive.manifest,
      archive.cemetery.name,
      archive.cemetery.license,
      archive.cemetery.settings.transcriptionConvention,
    ),
  );
  const zip = zipSync(files, { level: 6 });
  const name = `${dir.split('/').pop()}-publish.zip`;
  return {
    file: new File([zip as BlobPart], name, { type: 'application/zip' }),
    dir,
    report,
  };
}
