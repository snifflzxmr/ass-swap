export function HiddenPreview({ previewName }: { previewName: string | null }) {
  if (!previewName) return null
  return <input type="hidden" name="__subdomain" value={previewName} />
}
