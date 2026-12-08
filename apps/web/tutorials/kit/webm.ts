// Makes a MediaRecorder WebM file seekable (owner request 2026-12-05: tutorials need ±10 s and a working progress bar).
// MediaRecorder writes neither the length (Segment → Info → Duration) nor a seek index (Cues), so players cannot jump
// to a moment and must download from the start. This adds both: Duration in Info, and a Cues element placed before the
// first Cluster with one entry per cluster that holds a video keyframe. Only standard WebM/Matroska elements are used.

// Element ids.
const ID = { segment: 0x18538067, info: 0x1549a966, tracks: 0x1654ae6b, trackEntry: 0xae, trackNumber: 0xd7, trackType: 0x83, cluster: 0x1f43b675, timecode: 0xe7, simpleBlock: 0xa3, blockGroup: 0xa0, block: 0xa1, referenceBlock: 0xfb, cues: 0x1c53bb6b, cuePoint: 0xbb, cueTime: 0xb3, cueTrackPositions: 0xb7, cueTrack: 0xf7, cueClusterPosition: 0xf1, duration: 0x4489, timecodeScale: 0x2ad7b1, seekHead: 0x114d9b74, void: 0xec };
const LEVEL1 = new Set([ID.info, ID.tracks, ID.cluster, ID.cues, ID.seekHead, 0x1043a770, 0x1254c367, 0x1941a469]);

// Reads an element id (marker kept) at "at".
function readId(data: Buffer, at: number): { value: number; length: number } {
  const first = data[at]!;
  let length = 1;
  while (length <= 4 && !(first & (0x80 >> (length - 1)))) length++;
  let value = 0;
  for (let i = 0; i < length; i++) value = value * 256 + data[at + i]!;
  return { value, length };
}

// Reads an element size at "at" (unknown = all value bits set).
function readSize(data: Buffer, at: number): { value: number; length: number; unknown: boolean } {
  const first = data[at]!;
  let length = 1;
  while (length <= 8 && !(first & (0x80 >> (length - 1)))) length++;
  let value = first & (0xff >> length);
  let unknown = value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    value = value * 256 + data[at + i]!;
    if (data[at + i] !== 0xff) unknown = false;
  }
  return { value, length, unknown };
}

// Encodes an id (given with its marker) as bytes.
function idBytes(id: number): Buffer {
  const bytes: number[] = [];
  let rest = id;
  while (rest > 0) {
    bytes.unshift(rest & 0xff);
    rest = Math.floor(rest / 256);
  }
  return Buffer.from(bytes);
}

// Encodes a size as an 8-byte EBML number (fixed length keeps layouts predictable).
function size8(size: number): Buffer {
  const bytes = Buffer.alloc(8);
  bytes[0] = 0x01;
  let rest = size;
  for (let i = 7; i >= 1; i--) {
    bytes[i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  return bytes;
}

// An element with the given body.
function element(id: number, body: Buffer): Buffer {
  return Buffer.concat([idBytes(id), size8(body.length), body]);
}

// An unsigned-integer element stored in 8 bytes.
function uint8(id: number, value: number): Buffer {
  const body = Buffer.alloc(8);
  body.writeBigUInt64BE(BigInt(Math.round(value)));
  return element(id, body);
}

// One level-1 child of the Segment: where it starts and ends in the file.
interface Child {
  id: number;
  start: number;
  bodyStart: number;
  end: number;
}

// Lists the Segment's children; clusters of unknown size end where the next level-1 element begins.
function segmentChildren(data: Buffer, from: number): Child[] {
  const children: Child[] = [];
  let at = from;
  while (at < data.length) {
    const id = readId(data, at);
    const size = readSize(data, at + id.length);
    const bodyStart = at + id.length + size.length;
    let end: number;
    if (!size.unknown) end = bodyStart + size.value;
    else {
      // Walks the cluster's own children until a level-1 id appears.
      let inner = bodyStart;
      while (inner < data.length) {
        const innerId = readId(data, inner);
        if (LEVEL1.has(innerId.value)) break;
        const innerSize = readSize(data, inner + innerId.length);
        inner += innerId.length + innerSize.length + innerSize.value;
      }
      end = inner;
    }
    children.push({ id: id.value, start: at, bodyStart, end: Math.min(end, data.length) });
    at = end;
  }
  return children;
}

// Adds Duration and Cues; returns the new file.
export function makeSeekable(data: Buffer, milliseconds: number): Buffer {
  let at = 0;
  const header = readId(data, at);
  const headerSize = readSize(data, at + header.length);
  at += header.length + headerSize.length + headerSize.value;
  const segment = readId(data, at);
  if (segment.value !== ID.segment) throw new Error('Not a WebM file (no Segment).');
  const segmentSize = readSize(data, at + segment.length);
  const segmentDataStart = at + segment.length + segmentSize.length;
  const children = segmentChildren(data, segmentDataStart);

  // Info: TimecodeScale, and every child except an old Duration; then the new Duration.
  const infoChild = children.find((child) => child.id === ID.info);
  if (!infoChild) throw new Error('No Info element.');
  let scale = 1_000_000;
  const infoParts: Buffer[] = [];
  for (let inner = infoChild.bodyStart; inner < infoChild.end; ) {
    const id = readId(data, inner);
    const size = readSize(data, inner + id.length);
    const end = inner + id.length + size.length + size.value;
    if (id.value === ID.timecodeScale) scale = data.readUIntBE(inner + id.length + size.length, size.value);
    if (id.value !== ID.duration) infoParts.push(data.subarray(inner, end));
    inner = end;
  }
  const durationBody = Buffer.alloc(8);
  durationBody.writeDoubleBE((milliseconds * 1_000_000) / scale);
  const info = element(ID.info, Buffer.concat([...infoParts, Buffer.concat([idBytes(ID.duration), Buffer.from([0x88]), durationBody])]));

  // The video track's number.
  let videoTrack = 1;
  const tracksChild = children.find((child) => child.id === ID.tracks);
  if (tracksChild) {
    for (let entry = tracksChild.bodyStart; entry < tracksChild.end; ) {
      const id = readId(data, entry);
      const size = readSize(data, entry + id.length);
      const body = entry + id.length + size.length;
      if (id.value === ID.trackEntry) {
        let number = 0;
        let type = 0;
        for (let inner = body; inner < body + size.value; ) {
          const innerId = readId(data, inner);
          const innerSize = readSize(data, inner + innerId.length);
          const value = data.readUIntBE(inner + innerId.length + innerSize.length, Math.min(6, innerSize.value || 1));
          if (innerId.value === ID.trackNumber) number = value;
          if (innerId.value === ID.trackType) type = value;
          inner += innerId.length + innerSize.length + innerSize.value;
        }
        if (type === 1) videoTrack = number;
      }
      entry = body + size.value;
    }
  }

  // Clusters with a video keyframe: their timecode and the keyframe's time.
  const kept = children.filter((child) => child.id !== ID.info && child.id !== ID.cues && child.id !== ID.seekHead && child.id !== ID.void);
  const points: { time: number; child: Child }[] = [];
  for (const child of kept.filter((item) => item.id === ID.cluster)) {
    let clusterTime = 0;
    for (let inner = child.bodyStart; inner < child.end; ) {
      const id = readId(data, inner);
      const size = readSize(data, inner + id.length);
      const body = inner + id.length + size.length;
      if (id.value === ID.timecode) clusterTime = data.readUIntBE(body, size.value);
      if (id.value === ID.simpleBlock) {
        const track = readSize(data, body);
        const relative = data.readInt16BE(body + track.length);
        const flags = data[body + track.length + 2]!;
        if (track.value === videoTrack && flags & 0x80) {
          points.push({ time: clusterTime + relative, child });
          break;
        }
      }
      if (id.value === ID.blockGroup) {
        // A BlockGroup is a keyframe when it has no ReferenceBlock (Chrome's MediaRecorder writes these).
        let block = -1;
        let referenced = false;
        for (let part = body; part < body + size.value; ) {
          const partId = readId(data, part);
          const partSize = readSize(data, part + partId.length);
          if (partId.value === ID.block) block = part + partId.length + partSize.length;
          if (partId.value === ID.referenceBlock) referenced = true;
          part += partId.length + partSize.length + partSize.value;
        }
        if (block >= 0 && !referenced) {
          const track = readSize(data, block);
          if (track.value === videoTrack) {
            points.push({ time: clusterTime + data.readInt16BE(block + track.length), child });
            break;
          }
        }
      }
      inner = body + size.value;
    }
  }

  // Layout: Info, Tracks and other headers, Cues, then the clusters. Cue entries have a fixed size, so the Cues length
  // is known before the cluster positions are.
  const headers = kept.filter((child) => child.id !== ID.cluster && child.start < (kept.find((item) => item.id === ID.cluster)?.start ?? Infinity));
  const rest = kept.filter((child) => !headers.includes(child));
  const cuePoint = (time: number, position: number) => element(ID.cuePoint, Buffer.concat([uint8(ID.cueTime, time), element(ID.cueTrackPositions, Buffer.concat([uint8(ID.cueTrack, videoTrack), uint8(ID.cueClusterPosition, position)]))]));
  const cuesLength = element(ID.cues, Buffer.concat(points.map(() => cuePoint(0, 0)))).length;
  const headerBytes = Buffer.concat([info, ...headers.map((child) => data.subarray(child.start, child.end))]);
  const clusterStart = headerBytes.length + (points.length > 0 ? cuesLength : 0);
  const positions = new Map<Child, number>();
  let offset = clusterStart;
  for (const child of rest) {
    positions.set(child, offset);
    offset += child.end - child.start;
  }
  const cues = points.length > 0 ? element(ID.cues, Buffer.concat(points.map((point) => cuePoint(point.time, positions.get(point.child)!)))) : Buffer.alloc(0);
  const body = Buffer.concat([headerBytes, cues, ...rest.map((child) => data.subarray(child.start, child.end))]);
  return Buffer.concat([data.subarray(0, at), idBytes(ID.segment), size8(body.length), body]);
}


// The number of cue points in a file (0 when it has no seek index).
export function countCuePoints(data: Buffer): number {
  let at = 0;
  const header = readId(data, at);
  const headerSize = readSize(data, at + header.length);
  at += header.length + headerSize.length + headerSize.value;
  const segment = readId(data, at);
  const segmentSize = readSize(data, at + segment.length);
  const cues = segmentChildren(data, at + segment.length + segmentSize.length).find((child) => child.id === ID.cues);
  if (!cues) return 0;
  let count = 0;
  for (let inner = cues.bodyStart; inner < cues.end; ) {
    const id = readId(data, inner);
    const size = readSize(data, inner + id.length);
    if (id.value === ID.cuePoint) count++;
    inner += id.length + size.length + size.value;
  }
  return count;
}
