// Instagram only takes JPEG pictures.
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'

export function toJpeg(bytes, mimeType = '') {
  if (mimeType === 'image/jpeg' || (bytes[0] === 0xff && bytes[1] === 0xd8)) return bytes
  const png = PNG.sync.read(bytes)
  return Buffer.from(jpeg.encode({ data: png.data, width: png.width, height: png.height }, 90).data)
}
