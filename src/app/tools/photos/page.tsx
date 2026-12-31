import type { Metadata } from 'next'
import { PhotoScrubber } from '@/components/tools/photo-scrubber'
import { ToolkitShell } from '@/components/tools/toolkit-shell'
import { buildPageMetadata } from '@/lib/page-metadata'
import { canonicalUrl } from '@/lib/site-hosts'

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: 'Photo metadata scrubber',
    description: 'Inspect GPS and camera metadata in a photo, then download a clean copy. Files stay in the browser.'
  }),
  alternates: { canonical: `${canonicalUrl('/tools/photos')}` }
}

export default function ToolsPhotosPage() {
  return (
    <ToolkitShell title="Photo metadata scrubber" intro="Drop one or more photos. The page lists GPS, camera, serial, timestamps, software, and thumbnails, then lets you download copies with that metadata removed.">
      <PhotoScrubber />
    </ToolkitShell>
  )
}
