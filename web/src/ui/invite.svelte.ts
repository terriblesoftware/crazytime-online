import { generate } from "lean-qr";

/**
 * The lobby's invite, shared by both looks' invite boxes: the link, copying it, and its QR code.
 */

/** the link that joins this lobby */
export function inviteUrl(code: string): string {
  return `${location.origin}${location.pathname}#${code}`;
}

/** copies the link; false when the clipboard is not available (show the QR code instead) */
export async function copyInvite(code: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(inviteUrl(code));
    return true;
  } catch {
    return false;
  }
}

/** draws the link's QR code into `canvas`, one canvas pixel per module, with a quiet zone */
export function drawInviteQr(canvas: HTMLCanvasElement, code: string, light: string, dark: string): void {
  const matrix = generate(inviteUrl(code));
  const size = matrix.size + 4;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = dark;
  for (let y = 0; y < matrix.size; y++) {
    for (let x = 0; x < matrix.size; x++) if (matrix.get(x, y)) ctx.fillRect(x + 2, y + 2, 1, 1);
  }
}

/** an invite box's state, for either look: the link was just copied, the QR code is showing */
export class InviteBox {
  copied = $state(false);
  showQr = $state(false);

  /** copy the link; without a clipboard (plain http, an old browser) show the QR code instead */
  async copy(code: string): Promise<void> {
    if (await copyInvite(code)) {
      this.copied = true;
      setTimeout(() => (this.copied = false), 1600);
    } else this.showQr = true;
  }
}
