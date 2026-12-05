// Keep Drive requests bounded while avoiding one network round trip per file in sequence.
// Wait for every active upload on failure so retries cannot race unfinished uploads.
export async function uploadAttachments(attachments, upload, onUploaded = () => {}) {
  const results = new Array(attachments.length);
  let next = 0;
  let failure;
  async function worker() {
    while (!failure && next < attachments.length) {
      const index = next++;
      const attachment = attachments[index];
      try {
        const result = attachment.base64Data ? await upload(attachment) : attachment;
        results[index] = result;
        onUploaded(attachment, result);
      } catch (error) {
        failure = error;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(2, attachments.length) }, worker));
  if (failure) throw failure;
  return results;
}
