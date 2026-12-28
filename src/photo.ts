const SIZE = 160

/** Crops a photo to a small square, so it's quick to send to everyone. */
export async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()

    const canvas = document.createElement('canvas')
    canvas.width = SIZE
    canvas.height = SIZE
    const side = Math.min(image.width, image.height)
    const left = (image.width - side) / 2
    const top = (image.height - side) / 2
    canvas.getContext('2d')!.drawImage(image, left, top, side, side, 0, 0, SIZE, SIZE)
    return canvas.toDataURL('image/jpeg', 0.75)
  } finally {
    URL.revokeObjectURL(url)
  }
}
