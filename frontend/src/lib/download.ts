/**
 * File downloads (05-business/frontend.md §3.5): the server's filename from `Content-Disposition` (`filename*=` first, then
 * `filename=`), path characters stripped and the extension enforced, else `fallback`; saved through a temporary `<a download>`
 * on an object URL that is revoked afterwards. Nothing is kept in browser storage.
 */

const UNSAFE = /[\\/:*?"<>|]/g
const CONTROL = /\p{Cc}/gu

export function filenameFrom(disposition: string | null, fallback: string, extension = '.csv'): string {
  let name: string | null = null
  if (disposition) {
    const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(disposition)
    if (star?.[1]) {
      try {
        name = decodeURIComponent(star[1].trim())
      } catch {
        name = null
      }
    }
    if (!name) {
      const plain = /filename\s*=\s*"([^"]*)"|filename\s*=\s*([^;]+)/.exec(disposition)
      name = (plain?.[1] ?? plain?.[2] ?? '').trim() || null
    }
  }
  const clean = name?.replace(UNSAFE, '_').replace(CONTROL, '_').replace(/^\.+/, '').trim()
  return clean && clean.toLowerCase().endsWith(extension) ? clean : fallback
}

/** Saves `blob` as `filename` in the browser's downloads. */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.append(link)
  link.click()
  link.remove()
  // revoke after the click has been handled
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
