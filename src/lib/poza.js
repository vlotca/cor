// Poză din chat, micșorată pe telefon înainte de trimitere: latura lungă 2560 px, JPEG la calitate mare
const LATURA = 2560

export async function micsoreaza(file) {
  let bmp
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Poza nu poate fi citită. Încearcă în format JPG.')
  }
  const k = Math.min(1, LATURA / Math.max(bmp.width, bmp.height))
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bmp.width * k)), height: Math.max(1, Math.round(bmp.height * k)) })
  const g = c.getContext('2d')
  g.fillStyle = '#fff' // PNG transparent
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88))
  if (!b) throw new Error('Poza nu poate fi citită. Încearcă în format JPG.')
  if (k === 1 && b.size >= file.size) return file // era deja mică
  return new File([b], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
}
