export type QueueFile = {
  read(data: Uint8Array<ArrayBuffer>, options: { at: number }): number;
  write(data: Uint8Array<ArrayBuffer>, options: { at: number }): number;
  close(): void;
};

const headerSize = 24;
const pageSize = 1024 * 1024;
const buckets = 2 ** 21;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });

function keyHash(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++)
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h;
}

export class DiskQueue {
  private file: QueueFile;
  private heads = new Float64Array(buckets).fill(-1);
  private signatures = new Uint32Array(buckets);
  private tail = new Uint8Array(pageSize);
  private written = 0;
  private used = 0;
  private cursor = 0;
  private page = new Uint8Array(pageSize);
  private start = 0;
  private end = 0;
  private scratch = new Uint8Array(128);

  constructor(file: QueueFile) {
    this.file = file;
  }

  get bytes() {
    return this.written + this.used;
  }

  private write(data: Uint8Array<ArrayBuffer>) {
    let done = 0;
    while (done < data.length) {
      const n = this.file.write(data.subarray(done), { at: this.written });
      if (!n)
        throw Error(
          "Could not write the search queue. Check available storage.",
        );
      this.written += n;
      done += n;
    }
  }

  private read(at: number, length: number, sequential = false) {
    if (at >= this.written) return this.tail.subarray(at - this.written);
    if (at >= this.start && at + length <= this.end)
      return this.page.subarray(at - this.start);
    const buffer = sequential ? this.page : this.scratch;
    const data = length > buffer.length ? new Uint8Array(length) : buffer;
    const size = Math.min(data.length, this.written - at);
    let done = 0;
    while (done < size) {
      const n = this.file.read(data.subarray(done, size), { at: at + done });
      if (!n) throw Error("Incomplete search queue.");
      done += n;
    }
    if (data === this.page) {
      this.start = at;
      this.end = at + size;
    }
    return data;
  }

  intern(key: string, payload: string, parent: number) {
    const hash = keyHash(key);
    const index = hash & (buckets - 1);
    const mask = (1 << (hash >>> 21)) | (1 << (hash >>> 26));
    const possible = (this.signatures[index] & mask) === mask;
    const head = this.heads[index];
    const keyBytes = encoder.encode(key);
    for (let offset = possible ? head : -1; offset !== -1;) {
      let data = this.read(offset, headerSize);
      const header = new DataView(data.buffer, data.byteOffset);
      const next = header.getFloat64(0);
      if (header.getUint32(16) === keyBytes.length) {
        const size = headerSize + keyBytes.length;
        if (size > data.length) data = this.read(offset, size);
        if (keyBytes.every((b, i) => data[headerSize + i] === b))
          return { offset, fresh: false };
      }
      offset = next;
    }

    const offset = this.bytes;
    const body = encoder.encode(payload);
    const size = headerSize + keyBytes.length + body.length;
    if (size > pageSize - this.used) {
      this.write(this.tail.subarray(0, this.used));
      this.used = 0;
    }
    const record =
      size > pageSize
        ? new Uint8Array(size)
        : this.tail.subarray(this.used, this.used + size);
    const header = new DataView(record.buffer, record.byteOffset);
    header.setFloat64(0, head);
    header.setFloat64(8, parent);
    header.setUint32(16, keyBytes.length);
    header.setUint32(20, body.length);
    record.set(keyBytes, headerSize);
    record.set(body, headerSize + keyBytes.length);
    if (size > pageSize) this.write(record);
    else this.used += size;
    this.signatures[index] |= mask;
    this.heads[index] = offset;
    return { offset, fresh: true };
  }

  private record(offset: number, sequential: boolean) {
    const data = this.read(offset, headerSize, sequential);
    const header = new DataView(data.buffer, data.byteOffset);
    const parent = header.getFloat64(8);
    const start = headerSize + header.getUint32(16);
    const length = header.getUint32(20);
    const payload = decoder.decode(
      start + length <= data.length
        ? data.subarray(start, start + length)
        : this.read(offset + start, length, sequential).subarray(0, length),
    );
    return { parent, payload, next: offset + start + length };
  }

  shift() {
    const offset = this.cursor;
    if (offset === this.bytes) return;
    const { payload, next } = this.record(offset, true);
    this.cursor = next;
    return { offset, payload };
  }

  path(offset: number) {
    const path: string[] = [];
    while (offset !== -1) {
      const { payload, parent } = this.record(offset, false);
      path.push(payload);
      offset = parent;
    }
    return path.reverse();
  }
}
