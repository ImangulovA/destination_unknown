// Share, copy or save an image File made in the browser (no upload anywhere).
// Phones: the OS share sheet via navigator.share({files}). Desktop (fine pointer) or no file sharing: copy the PNG
// to the clipboard; if the browser refuses, download it. Safari needs share/clipboard calls straight from the click
// handler, so the caller must have the File ready before the click.
// Separate from share.js on purpose: share.js is kept byte-identical across game repos.

/** Put a PNG on the clipboard. Resolves true on success. */
export async function copyImageFile(file) {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ [file.type || 'image/png']: file })]);
    return true;
  } catch {
    return false;
  }
}

export function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Returns 'shared' | 'aborted' | 'copied' | 'downloaded'. */
export async function shareImageFile(file, title = '') {
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'aborted';
      // NotAllowedError and friends: fall through to copy / download
    }
  }
  if (await copyImageFile(file)) return 'copied';
  downloadFile(file);
  return 'downloaded';
}
