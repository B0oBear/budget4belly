import assert from "node:assert/strict";
import { test } from "node:test";
import { Worker } from "node:worker_threads";
import { strToU8, zipSync } from "fflate";

/** A big-file (ZIP64) zip whose list of files says the sizes are in an extra field that isn't there (GHSA-px8p-9vwx-vf98). */
function damagedZip() {
  const zip = zipSync({ "xl/workbook.xml": strToU8("<workbook/>") });
  const end = zip.length - 22;
  const list = new DataView(zip.buffer, zip.byteOffset).getUint32(end + 16, true);
  // the ZIP64 end record (56 bytes) and the pointer to it (20) go before the ordinary end record
  const out = new Uint8Array(zip.length + 76);
  out.set(zip.subarray(0, end));
  out.set(zip.subarray(end), end + 76);
  const view = new DataView(out.buffer);
  view.setUint32(list + 20, 0xffffffff, true);
  view.setUint32(end, 0x06064b50, true);
  view.setUint32(end + 32, 1, true);
  view.setUint32(end + 48, list, true);
  view.setUint32(end + 56, 0x07064b50, true);
  view.setUint32(end + 64, end, true);
  view.setUint32(end + 76 + 16, 0xffffffff, true);
  return out;
}

test("a damaged workbook is refused, and doesn't freeze the page", { timeout: 20_000 }, async () => {
  // in a worker, because a loop that never ends would stop this test from timing out
  const worker = new Worker(`
    const { parentPort, workerData } = require("node:worker_threads");
    import(workerData.reader).then(({ readXlsx }) => {
      try { readXlsx(workerData.zip); parentPort.postMessage("read it"); } catch (e) { parentPort.postMessage(e.message); }
    });
  `, { eval: true, workerData: { reader: new URL("../src/lib/xlsx.ts", import.meta.url).href, zip: damagedZip() } });
  let timer: NodeJS.Timeout | undefined;
  const answer = await Promise.race([
    new Promise((resolve, reject) => { worker.once("message", resolve); worker.once("error", reject); }),
    new Promise((resolve) => { timer = setTimeout(resolve, 10_000, "still going"); }),
  ]);
  clearTimeout(timer);
  await worker.terminate();
  assert.equal(answer, "invalid zip data");
});
