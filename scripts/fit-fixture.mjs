/**
 * 造 FIT 二进制的小工具：只覆盖最小 reader 需要的 message 与字段。
 * 只用于 Node 测试与自动化验收，不进小程序包。
 */

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401,
  0x5000, 0x9c01, 0x8801, 0x4400,
];

export const FIT_EPOCH_OFFSET_SEC = 631065600;

export function crc16(bytes, start = 0, end = bytes.length) {
  let crc = 0;
  for (let index = start; index < end; index += 1) {
    const byte = bytes[index];
    let temp = CRC_TABLE[crc & 0x0f];
    crc = (crc >> 4) & 0x0fff;
    crc ^= temp ^ CRC_TABLE[byte & 0x0f];
    temp = CRC_TABLE[crc & 0x0f];
    crc = (crc >> 4) & 0x0fff;
    crc ^= temp ^ CRC_TABLE[(byte >> 4) & 0x0f];
  }
  return crc & 0xffff;
}

/** 独立实现：reflected 多项式 0xA001，用来交叉验证查表版 CRC */
export function crc16Bitwise(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
    }
  }
  return crc & 0xffff;
}

export const BASE_TYPE = {
  enum: 0x00,
  sint8: 0x01,
  uint8: 0x02,
  sint16: 0x03,
  uint16: 0x04,
  sint32: 0x05,
  uint32: 0x06,
  string: 0x07,
  float32: 0x08,
  float64: 0x09,
  uint8z: 0x0a,
  uint16z: 0x0b,
  uint32z: 0x0c,
  byte: 0x0d,
  sint64: 0x0e,
  uint64: 0x0f,
  uint64z: 0x10,
};

const TYPE_SIZE = {
  enum: 1,
  sint8: 1,
  uint8: 1,
  sint16: 2,
  uint16: 2,
  sint32: 4,
  uint32: 4,
  float32: 4,
  float64: 8,
  uint8z: 1,
  uint16z: 2,
  uint32z: 4,
  byte: 1,
  sint64: 8,
  uint64: 8,
  uint64z: 8,
  string: 1,
};

/** FIT date_time（FIT epoch 秒）→ Unix 秒 */
export function fitTimestamp(unixSeconds) {
  return unixSeconds - FIT_EPOCH_OFFSET_SEC;
}

export class FitWriter {
  constructor(options = {}) {
    this.chunks = [];
    this.definitions = new Map();
    this.protocolVersion = options.protocolVersion ?? 0x10;
    this.profileVersion = options.profileVersion ?? 2132;
  }

  push(...values) {
    values.forEach((value) => this.chunks.push(value & 0xff));
  }

  pushUint(value, size, littleEndian) {
    for (let index = 0; index < size; index += 1) {
      const shift = littleEndian ? index * 8 : (size - 1 - index) * 8;
      this.chunks.push((value >>> shift) & 0xff);
    }
  }

  definition(localType, globalMessageNumber, fields, options = {}) {
    const littleEndian = options.littleEndian ?? true;
    const developerFields = options.developerFields ?? [];
    const header = 0x40 | (developerFields.length > 0 ? 0x20 : 0) | (localType & 0x0f);
    this.push(header);
    this.push(0); // reserved
    this.push(littleEndian ? 0 : 1);
    this.pushUint(globalMessageNumber, 2, littleEndian);
    this.push(fields.length);
    fields.forEach((field) => {
      const size = field.size ?? TYPE_SIZE[field.type];
      this.push(field.number);
      this.push(size);
      this.push(BASE_TYPE[field.type]);
    });
    if (developerFields.length > 0) {
      this.push(developerFields.length);
      developerFields.forEach((field) => {
        this.push(field.number);
        this.push(field.size);
        this.push(field.devIndex ?? 0);
      });
    }
    this.definitions.set(localType & 0x0f, {
      globalMessageNumber,
      fields,
      littleEndian,
      developerFields,
    });
  }

  writeField(field, value) {
    const size = field.size ?? TYPE_SIZE[field.type];
    const littleEndian = this.currentLittleEndian;
    if (value === undefined || value === null) {
      const fill = field.type.endsWith('z') ? 0x00 : 0xff;
      for (let index = 0; index < size; index += 1) {
        this.push(fill);
      }
      return;
    }
    switch (field.type) {
      case 'float32': {
        const buffer = new ArrayBuffer(4);
        new DataView(buffer).setFloat32(0, value, littleEndian);
        new Uint8Array(buffer).forEach((byte) => this.push(byte));
        break;
      }
      case 'float64': {
        const buffer = new ArrayBuffer(8);
        new DataView(buffer).setFloat64(0, value, littleEndian);
        new Uint8Array(buffer).forEach((byte) => this.push(byte));
        break;
      }
      case 'sint8':
        this.pushUint(value < 0 ? value + 256 : value, 1, true);
        break;
      case 'sint16':
        this.pushUint(value < 0 ? value + 65536 : value, 2, littleEndian);
        break;
      case 'sint32':
        this.pushUint(value < 0 ? value + 4294967296 : value, 4, littleEndian);
        break;
      default:
        this.pushUint(value, size, littleEndian);
        break;
    }
  }

  data(localType, values) {
    const definition = this.definitions.get(localType & 0x0f);
    if (!definition) {
      throw new Error(`local type ${localType} 未定义`);
    }
    this.push(localType & 0x0f);
    this.currentLittleEndian = definition.littleEndian;
    definition.fields.forEach((field) => this.writeField(field, values[field.number]));
    definition.developerFields.forEach((field) => {
      for (let index = 0; index < field.size; index += 1) {
        this.push(0);
      }
    });
  }

  /** compressed timestamp header：bit7=1，bit5-6 local type，bit0-4 时间偏移 */
  compressed(localType, values, timestamp) {
    const definition = this.definitions.get(localType & 0x0f);
    if (!definition) {
      throw new Error(`local type ${localType} 未定义`);
    }
    const offset = timestamp & 0x1f;
    this.push(0x80 | ((localType & 0x03) << 5) | offset);
    this.currentLittleEndian = definition.littleEndian;
    definition.fields.forEach((field) => this.writeField(field, values[field.number]));
  }

  build({ headerSize = 14 } = {}) {
    const data = Uint8Array.from(this.chunks);
    const header = new Uint8Array(headerSize);
    header[0] = headerSize;
    header[1] = this.protocolVersion;
    new DataView(header.buffer).setUint16(2, this.profileVersion, true);
    new DataView(header.buffer).setUint32(4, data.length, true);
    header.set([0x2e, 0x46, 0x49, 0x54], 8); // .FIT
    if (headerSize === 14) {
      new DataView(header.buffer).setUint16(12, crc16(header, 0, 12), true);
    }
    const total = new Uint8Array(header.length + data.length + 2);
    total.set(header, 0);
    total.set(data, header.length);
    new DataView(total.buffer).setUint16(
      header.length + data.length,
      crc16(total, 0, header.length + data.length),
      true,
    );
    return total;
  }
}

const RECORD_FIELDS = [
  { number: 253, type: 'uint32' },
  { number: 0, type: 'sint32' },
  { number: 1, type: 'sint32' },
  { number: 3, type: 'uint8' },
  { number: 4, type: 'uint8' },
  { number: 5, type: 'uint32' },
  { number: 6, type: 'uint16' },
];

const SESSION_FIELDS = [
  { number: 253, type: 'uint32' },
  { number: 2, type: 'uint32' },
  { number: 5, type: 'enum' },
  { number: 7, type: 'uint32' },
  { number: 8, type: 'uint32' },
  { number: 9, type: 'uint32' },
  { number: 11, type: 'uint16' },
  { number: 16, type: 'uint8' },
  { number: 18, type: 'uint8' },
];

const LAP_FIELDS = [
  { number: 253, type: 'uint32' },
  { number: 2, type: 'uint32' },
  { number: 8, type: 'uint32' },
  { number: 9, type: 'uint32' },
];

const ACTIVITY_FIELDS = [
  { number: 253, type: 'uint32' },
  { number: 0, type: 'uint32' },
  { number: 1, type: 'uint8' },
  { number: 5, type: 'uint32' },
];

const SEMICIRCLE = 2147483648 / 180;

/**
 * 一条「看起来像真实路线」的闭合轨迹：半径带 3 次/7 次谐波，绕一圈有起伏。
 * 返回 [{ lat, lon }]，约 42 km。
 */
export function buildTrackLatLon(count = 1500, options = {}) {
  const centerLat = options.centerLat ?? 30.24;
  const centerLon = options.centerLon ?? 120.16;
  const radiusMeters = options.radiusMeters ?? 2400;
  const metersPerDegreeLat = 110540;
  const metersPerDegreeLon = 111320 * Math.cos((centerLat * Math.PI) / 180);
  const points = [];
  for (let index = 0; index < count; index += 1) {
    const theta = (index / count) * Math.PI * 2;
    const radius = radiusMeters * (1 + 0.22 * Math.sin(3 * theta) + 0.08 * Math.sin(7 * theta));
    const north = Math.sin(theta) * radius;
    const east = Math.cos(theta) * radius;
    points.push({
      lat: centerLat + north / metersPerDegreeLat,
      lon: centerLon + east / metersPerDegreeLon,
    });
  }
  return points;
}

/**
 * 造一个完整 activity FIT：file_id + record + session + lap + activity。
 * 默认 1500 个轨迹点、42.195 km、4 小时 12 分、UTC+8 本地 06:30 起跑。
 */
export function buildActivityFit(options = {}) {
  const track = options.track ?? buildTrackLatLon(options.pointCount ?? 1500);
  const distanceMeters = options.distanceMeters ?? 42195;
  const durationSec = options.durationSec ?? 15120;
  const startUnix = options.startUnix ?? Date.UTC(2026, 11, 8, 22, 30, 0) / 1000;
  const startTime = fitTimestamp(startUnix);
  const localOffset = options.localOffsetSec ?? 8 * 3600;
  const writer = new FitWriter();

  writer.definition(0, 0, [
    { number: 0, type: 'enum' },
    { number: 1, type: 'uint16' },
    { number: 2, type: 'uint16' },
    { number: 4, type: 'uint32' },
  ]);
  writer.data(0, { 0: 4, 1: 1, 2: 3113, 4: startTime });

  // record 用 compressed timestamp（definition 里不含 253）
  writer.definition(1, 20, [
    { number: 0, type: 'sint32' },
    { number: 1, type: 'sint32' },
    { number: 3, type: 'uint8' },
    { number: 4, type: 'uint8' },
    { number: 5, type: 'uint32' },
    { number: 6, type: 'uint16' },
  ]);

  // 先写一条带普通时间戳的 record，后续用 compressed header
  writer.definition(2, 20, RECORD_FIELDS);
  writer.data(2, {
    253: startTime,
    0: Math.round(track[0].lat * SEMICIRCLE),
    1: Math.round(track[0].lon * SEMICIRCLE),
    3: 132,
    4: 176,
    5: 0,
    6: 3100,
  });

  let timestamp = startTime;
  track.slice(1).forEach((point, index) => {
    timestamp = startTime + index + 1;
    writer.compressed(
      1,
      {
        0: Math.round(point.lat * SEMICIRCLE),
        1: Math.round(point.lon * SEMICIRCLE),
        3: 130 + (index % 25),
        4: 174 + (index % 12),
        5: Math.round((distanceMeters * (index + 1)) / track.length),
        6: 3100,
      },
      timestamp,
    );
  });

  const endTime = startTime + durationSec;
  writer.definition(3, 18, SESSION_FIELDS);
  writer.data(3, {
    253: endTime,
    2: startTime,
    5: 1,
    7: durationSec * 1000 + 2000,
    8: durationSec * 1000,
    9: distanceMeters * 100,
    11: 2860,
    16: 148,
    18: 180,
  });

  writer.definition(4, 19, LAP_FIELDS);
  writer.data(4, {
    253: endTime,
    2: startTime,
    8: durationSec * 1000,
    9: distanceMeters * 100,
  });

  writer.definition(5, 34, ACTIVITY_FIELDS);
  writer.data(5, {
    253: endTime,
    0: durationSec * 1000,
    1: 1,
    5: endTime + localOffset,
  });

  return {
    bytes: writer.build(),
    track,
    expected: {
      distanceKm: Math.round(distanceMeters / 100) / 1000,
      durationSec,
      startTime: '06:30',
      recordCount: track.length,
    },
  };
}
