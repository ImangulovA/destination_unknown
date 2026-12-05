// Share or save an image File made in the browser (no upload anywhere).
// Phones: the OS share sheet via navigator.share({files}); Safari needs it called straight from the click handler,
// so the caller must have the File ready before the click. Desktop (fine pointer) or no file sharing: download.
// Separate from share.js on purpose: share.js is kept byte-identical across game repos.

export async function shareImageFile(file, title = '') {
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'aborted';
      // NotAllowedError and friends: fall through to a download
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
