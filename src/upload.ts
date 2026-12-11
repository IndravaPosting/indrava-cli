// The resumable upload of packages/sdk's uploadFile, ported (the CLI has no runtime dependency):
// /media/uploads creates an upload, pieces go at their offsets (PATCH, or a presigned PUT where
// the server says `direct`), /complete files it. `openAsBlob` reads only the piece being sent.
import { openAsBlob } from "node:fs";
import { basename } from "node:path";

export type UploadDeps = {
  base: string;
  bearer: () => Promise<string>;
  fetch?: typeof fetch;
  /** an upload started earlier (a rerun): goes on from the server's offset */
  resume?: string;
  /** told the upload id as soon as there is one, so a rerun can continue it */
  started?: (uploadId: string) => void;
  pause?: (ms: number) => Promise<void>;
};

class UploadError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function resumableUpload(file: string, d: UploadDeps): Promise<string> {
  const send = d.fetch ?? fetch;
  const pause = d.pause ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const call = async (path: string, init: RequestInit = {}) =>
    send(`${d.base}/media/uploads${path}`, {
      ...init,
      headers: { authorization: `Bearer ${await d.bearer()}`, ...init.headers },
    });
  const answer = async <T>(res: Response): Promise<T> => {
    const body = (await res.json().catch(() => ({}))) as T & { message?: string };
    if (!res.ok) throw new UploadError(res.status, body.message ?? res.statusText);
    return body;
  };
  const blob = await openAsBlob(file);
  const size = blob.size;
  let id = d.resume;
  let offset = 0;
  let chunkBytes = 16 * 1024 ** 2;
  let direct = false;
  if (id) {
    const at = await call(`/${id}`);
    // gone or finished elsewhere: start again
    if (at.ok) {
      offset = (await answer<{ offset: number }>(at)).offset;
      direct = (await call(`/${id}/part?offset=${offset}`)).ok;
    } else id = undefined;
  }
  if (!id) {
    const made = await answer<{ id: string; chunkBytes: number; direct: boolean }>(
      await call("", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: basename(file), size }),
      }),
    );
    ({ id, chunkBytes, direct } = made);
  }
  const uploadId = id as string;
  d.started?.(uploadId);
  let failures = 0;
  while (offset < size) {
    const piece = blob.slice(offset, offset + chunkBytes);
    try {
      if (direct) {
        const { url } = await answer<{ url: string }>(
          await call(`/${uploadId}/part?offset=${offset}`),
        );
        // a presigned address: our bearer must not go to the store
        const put = await send(url, { method: "PUT", body: piece });
        if (!put.ok) throw new UploadError(put.status, "The storage refused a piece");
        offset += piece.size;
      } else {
        const res = await call(`/${uploadId}`, {
          method: "PATCH",
          headers: {
            "upload-offset": String(offset),
            "content-type": "application/offset+octet-stream",
          },
          body: piece,
        });
        // 409: the server has more or less than we thought; it says how much
        const body = (await res.json().catch(() => ({}))) as { offset?: number; message?: string };
        if (!res.ok && res.status !== 409)
          throw new UploadError(res.status, body.message ?? res.statusText);
        offset = body.offset ?? offset;
      }
      failures = 0;
    } catch (e) {
      if ((e instanceof UploadError && e.status < 500 && e.status !== 429) || ++failures > 5)
        throw e;
      await pause(1000 * 2 ** failures);
      // where the server is now: a piece that arrived before the line dropped is not sent again
      offset = (await answer<{ offset: number }>(await call(`/${uploadId}`))).offset;
    }
  }
  return (await answer<{ id: string }>(await call(`/${uploadId}/complete`, { method: "POST" }))).id;
}
