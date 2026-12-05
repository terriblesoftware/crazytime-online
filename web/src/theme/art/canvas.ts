/**
 * Context settings for every canvas that becomes a GPU texture.
 *
 * Chrome moves 2D canvases of about 256×256 px and up onto the GPU. Uploading such a canvas into a
 * WebGL/WebGPU texture swaps red and blue on some Linux drivers (seen in real play: purple space
 * turned pink, gold turned cyan, while the small hand canvases were fine). `willReadFrequently`
 * keeps the canvas in CPU memory, so the upload is a plain, correct pixel copy. These canvases are
 * drawn once and cached, so the software path costs nothing noticeable.
 */
export const TEXTURE_CANVAS: CanvasRenderingContext2DSettings = { willReadFrequently: true };
