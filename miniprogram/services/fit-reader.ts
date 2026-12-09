/**
 * 最小 FIT reader：只解析首版需要的 message。
 *
 * 依据 `docs/poc/fit-import.md` 的结论，不做完整 FIT 协议实现：
 * - 只读 `file_id` / `record` / `session` / `lap` / `activity`，其余 message 按 size 跳过；
 * - 处理 definition message、normal header 与 compressed timestamp header、大小端、CRC；
 * - 字段缺失或类型不支持时跳过该字段（不抛错），整文件结构损坏才抛 `FitError`。
 *
 * 纯函数、只依赖 DataView，可以被 Node 测试直接加载，也不需要 TextDecoder。
 */

export type FitErrorCode = 'NOT_FIT' | 'TRUNCATED' | 'BAD_DEFINITION' | 'BAD_CRC';

export class FitError extends Error {
  readonly code: FitErrorCode;

  constructor(code: FitErrorCode, message: string) {
    super(message);
    this.name = 'FitError';
    this.code = code;
  }
}

/** FIT epoch：1989-12-31T00:00:00Z，比 Unix epoch 早 631065600 秒 */
export const FIT_EPOCH_OFFSET_SEC = 631065600;

export interface FitRecordMessage {
  timestamp?: number;
  /** 度 */
  latitude?: number;
  /** 度 */
  longitude?: number;
  distanceMeters?: number;
  heartRate?: number;
  cadence?: number;
  speedMps?: number;
}

export interface FitSessionMessage {
  timestamp?: number;
  startTime?: number;
  totalElapsedTimeSec?: number;
  totalTimerTimeSec?: number;
  totalDistanceMeters?: number;
  totalCalories?: number;
  avgHeartRate?: number;
  avgCadence?: number;
  sport?: number;
}

export interface FitLapMessage {
  timestamp?: number;
  startTime?: number;
  totalElapsedTimeSec?: number;
  totalTimerTimeSec?: number;
  totalDistanceMeters?: number;
  avgHeartRate?: number;
  avgCadence?: number;
}

export interface FitActivityMessage {
  timestamp?: number;
  totalTimerTimeSec?: number;
  numSessions?: number;
  /** UTC + 设备本地时区偏移，用于还原开始时间的本地墙钟 */
  localTimestamp?: number;
}

export interface FitFileIdMessage {
  type?: number;
  manufacturer?: number;
  product?: number;
  timeCreated?: number;
}

export interface FitParseResult {
  fileId: FitFileIdMessage;
  /** 只保留带时间戳或位置的 record，避免把空记录带进轨迹 */
  records: FitRecordMessage[];
  sessions: FitSessionMessage[];
  laps: FitLapMessage[];
  activities: FitActivityMessage[];
  /** 原始 record 条数（含没有位置的），用于展示解析规模 */
  recordCount: number;
  crcVerified: boolean;
}

interface FitFieldDefinition {
  number: number;
  size: number;
  baseType: number;
}

interface FitDefinition {
  globalMessageNumber: number;
  littleEndian: boolean;
  fields: FitFieldDefinition[];
  /** developer fields 不是首版要读的内容，只要知道总长度用于跳过 */
  developerSize: number;
}

const GLOBAL_FILE_ID = 0;
const GLOBAL_SESSION = 18;
const GLOBAL_LAP = 19;
const GLOBAL_RECORD = 20;
const GLOBAL_ACTIVITY = 34;

const BASE_TYPE_BYTE = 0x0d;
const BASE_TYPE_UINT8 = 0x02;
const BASE_TYPE_SINT8 = 0x01;
const BASE_TYPE_UINT8Z = 0x0a;
const BASE_TYPE_SINT16 = 0x03;
const BASE_TYPE_UINT16 = 0x04;
const BASE_TYPE_UINT16Z = 0x0b;
const BASE_TYPE_SINT32 = 0x05;
const BASE_TYPE_UINT32 = 0x06;
const BASE_TYPE_UINT32Z = 0x0c;
const BASE_TYPE_FLOAT32 = 0x08;
const BASE_TYPE_FLOAT64 = 0x09;

/** 每种 base type 的标量字节数；64-bit 与 string 不解析，只按 size 跳过 */
const BASE_TYPE_SIZE: Record<number, number> = {
  0x00: 1,
  0x01: 1,
  0x02: 1,
  0x03: 2,
  0x04: 2,
  0x05: 4,
  0x06: 4,
  0x07: 1,
  0x08: 4,
  0x09: 8,
  0x0a: 1,
  0x0b: 2,
  0x0c: 4,
  0x0d: 1,
  0x0e: 8,
  0x0f: 8,
  0x10: 8,
};

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401,
  0x5000, 0x9c01, 0x8801, 0x4400,
];

/** FIT 的 CRC-16：nibble 查表实现，与官方 SDK 一致（多项式 0x8005 反射） */
export function fitCrc16(bytes: Uint8Array, start = 0, end = bytes.length): number {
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

/** FIT date_time → 本地墙钟时间（配合调用方时区使用） */
export function fitTimestampToDate(timestamp: number, localOffsetSec = 0): Date {
  return new Date((timestamp + localOffsetSec + FIT_EPOCH_OFFSET_SEC) * 1000);
}

type FitMessage = FitRecordMessage | FitSessionMessage | FitLapMessage | FitActivityMessage;

function semicirclesToDegrees(value: number): number {
  return (value * 180) / 2147483648;
}

function scaled(value: number, scale: number): number {
  return value / scale;
}

function readScalar(
  view: DataView,
  offset: number,
  baseType: number,
  size: number,
  littleEndian: boolean,
): number | null {
  const scalarSize = BASE_TYPE_SIZE[baseType];
  if (!scalarSize || size < scalarSize) {
    return null;
  }

  switch (baseType) {
    case 0x00:
    case BASE_TYPE_UINT8: {
      const value = view.getUint8(offset);
      return baseType === 0x00 && value === 0xff ? null : value;
    }
    case BASE_TYPE_SINT8: {
      const value = view.getInt8(offset);
      return value === 0x7f ? null : value;
    }
    case BASE_TYPE_BYTE:
      return view.getUint8(offset);
    case BASE_TYPE_UINT8Z: {
      const value = view.getUint8(offset);
      return value === 0 ? null : value;
    }
    case BASE_TYPE_SINT16: {
      const value = view.getInt16(offset, littleEndian);
      return value === 0x7fff ? null : value;
    }
    case BASE_TYPE_UINT16: {
      const value = view.getUint16(offset, littleEndian);
      return value === 0xffff ? null : value;
    }
    case BASE_TYPE_UINT16Z: {
      const value = view.getUint16(offset, littleEndian);
      return value === 0 ? null : value;
    }
    case BASE_TYPE_SINT32: {
      const value = view.getInt32(offset, littleEndian);
      return value === 0x7fffffff ? null : value;
    }
    case BASE_TYPE_UINT32: {
      const value = view.getUint32(offset, littleEndian);
      return value === 0xffffffff ? null : value;
    }
    case BASE_TYPE_UINT32Z: {
      const value = view.getUint32(offset, littleEndian);
      return value === 0 ? null : value;
    }
    case BASE_TYPE_FLOAT32: {
      const value = view.getFloat32(offset, littleEndian);
      return Number.isFinite(value) ? value : null;
    }
    case BASE_TYPE_FLOAT64: {
      const value = view.getFloat64(offset, littleEndian);
      return Number.isFinite(value) ? value : null;
    }
    default:
      // 64-bit 整数与字符串：首版不需要，按 size 跳过
      return null;
  }
}

function assignField(
  message: FitMessage,
  globalMessageNumber: number,
  fieldNumber: number,
  value: number,
): void {
  switch (globalMessageNumber) {
    case GLOBAL_FILE_ID: {
      const fileId = message as FitFileIdMessage;
      switch (fieldNumber) {
        case 0:
          fileId.type = value;
          break;
        case 1:
          fileId.manufacturer = value;
          break;
        case 2:
          fileId.product = value;
          break;
        case 4:
          fileId.timeCreated = value;
          break;
        default:
          break;
      }
      break;
    }
    case GLOBAL_RECORD: {
      const record = message as FitRecordMessage;
      switch (fieldNumber) {
        case 253:
          record.timestamp = value;
          break;
        case 0:
          record.latitude = semicirclesToDegrees(value);
          break;
        case 1:
          record.longitude = semicirclesToDegrees(value);
          break;
        case 3:
          record.heartRate = value;
          break;
        case 4:
          record.cadence = value;
          break;
        case 5:
          record.distanceMeters = scaled(value, 100);
          break;
        case 6:
          record.speedMps = scaled(value, 1000);
          break;
        default:
          break;
      }
      break;
    }
    case GLOBAL_SESSION: {
      const session = message as FitSessionMessage;
      switch (fieldNumber) {
        case 253:
          session.timestamp = value;
          break;
        case 2:
          session.startTime = value;
          break;
        case 5:
          session.sport = value;
          break;
        case 7:
          session.totalElapsedTimeSec = scaled(value, 1000);
          break;
        case 8:
          session.totalTimerTimeSec = scaled(value, 1000);
          break;
        case 9:
          session.totalDistanceMeters = scaled(value, 100);
          break;
        case 11:
          session.totalCalories = value;
          break;
        case 16:
          session.avgHeartRate = value;
          break;
        case 18:
          session.avgCadence = value;
          break;
        default:
          break;
      }
      break;
    }
    case GLOBAL_LAP: {
      const lap = message as FitLapMessage;
      switch (fieldNumber) {
        case 253:
          lap.timestamp = value;
          break;
        case 2:
          lap.startTime = value;
          break;
        case 7:
          lap.totalElapsedTimeSec = scaled(value, 1000);
          break;
        case 8:
          lap.totalTimerTimeSec = scaled(value, 1000);
          break;
        case 9:
          lap.totalDistanceMeters = scaled(value, 100);
          break;
        case 15:
          lap.avgHeartRate = value;
          break;
        case 17:
          lap.avgCadence = value;
          break;
        default:
          break;
      }
      break;
    }
    case GLOBAL_ACTIVITY: {
      const activity = message as FitActivityMessage;
      switch (fieldNumber) {
        case 253:
          activity.timestamp = value;
          break;
        case 0:
          activity.totalTimerTimeSec = scaled(value, 1000);
          break;
        case 1:
          activity.numSessions = value;
          break;
        case 5:
          activity.localTimestamp = value;
          break;
        default:
          break;
      }
      break;
    }
    default:
      break;
  }
}

function readGlobalMessageNumber(view: DataView, offset: number, littleEndian: boolean): number {
  return view.getUint16(offset, littleEndian);
}

function parseDefinition(
  view: DataView,
  offset: number,
  end: number,
  hasDeveloperFields: boolean,
): { definition: FitDefinition; next: number } {
  let cursor = offset;
  if (cursor + 5 > end) {
    throw new FitError('TRUNCATED', 'FIT 文件在定义消息处中断。');
  }
  // reserved byte
  cursor += 1;
  const architecture = view.getUint8(cursor);
  cursor += 1;
  if (architecture !== 0 && architecture !== 1) {
    throw new FitError('BAD_DEFINITION', 'FIT 定义消息的字节序标记无效。');
  }
  const littleEndian = architecture === 0;
  const globalMessageNumber = readGlobalMessageNumber(view, cursor, littleEndian);
  cursor += 2;
  const fieldCount = view.getUint8(cursor);
  cursor += 1;

  if (cursor + fieldCount * 3 > end) {
    throw new FitError('TRUNCATED', 'FIT 文件在字段定义处中断。');
  }

  const fields: FitFieldDefinition[] = [];
  for (let index = 0; index < fieldCount; index += 1) {
    const number = view.getUint8(cursor);
    const size = view.getUint8(cursor + 1);
    const baseType = view.getUint8(cursor + 2) & 0x1f;
    cursor += 3;
    if (size === 0) {
      throw new FitError('BAD_DEFINITION', 'FIT 字段定义的长度为 0。');
    }
    fields.push({ number, size, baseType });
  }

  let developerSize = 0;
  if (hasDeveloperFields) {
    if (cursor + 1 > end) {
      throw new FitError('TRUNCATED', 'FIT 文件在 developer field 定义处中断。');
    }
    const developerCount = view.getUint8(cursor);
    cursor += 1;
    if (cursor + developerCount * 3 > end) {
      throw new FitError('TRUNCATED', 'FIT 文件在 developer field 定义处中断。');
    }
    for (let index = 0; index < developerCount; index += 1) {
      developerSize += view.getUint8(cursor + 1);
      cursor += 3;
    }
  }

  return {
    definition: { globalMessageNumber, littleEndian, fields, developerSize },
    next: cursor,
  };
}

const WANTED_MESSAGES = [
  GLOBAL_FILE_ID,
  GLOBAL_RECORD,
  GLOBAL_SESSION,
  GLOBAL_LAP,
  GLOBAL_ACTIVITY,
];

function parseDataMessage(
  view: DataView,
  offset: number,
  end: number,
  definition: FitDefinition,
  compressedTimestamp: number | null,
): { message: FitMessage; next: number } {
  const message: FitMessage = {};
  const wanted = WANTED_MESSAGES.includes(definition.globalMessageNumber);
  let cursor = offset;
  let hasTimestampField = false;

  definition.fields.forEach((field) => {
    if (cursor + field.size > end) {
      throw new FitError('TRUNCATED', 'FIT 文件在数据消息处中断。');
    }
    if (!wanted) {
      // 不关心的 message 只按 size 跳过，不构造对象
      cursor += field.size;
      return;
    }
    const value = readScalar(view, cursor, field.baseType, field.size, definition.littleEndian);
    cursor += field.size;
    if (value === null) {
      return;
    }
    if (field.number === 253) {
      hasTimestampField = true;
    }
    assignField(message, definition.globalMessageNumber, field.number, value);
  });

  cursor += definition.developerSize;
  if (cursor > end) {
    throw new FitError('TRUNCATED', 'FIT 文件在 developer field 数据处中断。');
  }

  // 压缩时间戳 header 省略了 timestamp 字段，按上一个时间戳 + 5bit 偏移还原
  if (compressedTimestamp !== null && !hasTimestampField) {
    (message as { timestamp?: number }).timestamp = compressedTimestamp;
  }

  return { message, next: cursor };
}

/**
 * 解析 FIT。传入 ArrayBuffer 或 Uint8Array（小程序 readFile / Node 测试都走这里）。
 */
export function parseFit(input: ArrayBuffer | Uint8Array): FitParseResult {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 14) {
    throw new FitError('NOT_FIT', '文件太小，不像是 FIT 文件。');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = view.getUint8(0);
  if (headerSize !== 12 && headerSize !== 14) {
    throw new FitError('NOT_FIT', '文件头长度不对，不是 FIT 文件。');
  }
  if (bytes.length < headerSize) {
    throw new FitError('TRUNCATED', 'FIT 文件头不完整。');
  }
  const signature = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (signature !== '.FIT') {
    throw new FitError('NOT_FIT', '文件缺少 .FIT 标识，不是 FIT 文件。');
  }

  if (headerSize === 14) {
    const headerCrc = view.getUint16(12, true);
    if (headerCrc !== 0 && headerCrc !== fitCrc16(bytes, 0, 12)) {
      throw new FitError('BAD_CRC', 'FIT 文件头校验失败（header CRC 不匹配）。');
    }
  }

  const dataSize = view.getUint32(4, true);
  const dataStart = headerSize;
  const dataEnd = dataStart + dataSize;
  if (dataEnd + 2 > bytes.length) {
    throw new FitError('TRUNCATED', 'FIT 数据区不完整，文件可能被截断。');
  }

  const result: FitParseResult = {
    fileId: {},
    records: [],
    sessions: [],
    laps: [],
    activities: [],
    recordCount: 0,
    crcVerified: false,
  };

  const definitions = new Map<number, FitDefinition>();
  let lastTimestamp: number | null = null;
  let lastOffset: number | null = null;
  let cursor = dataStart;

  while (cursor < dataEnd) {
    const recordHeader = view.getUint8(cursor);
    cursor += 1;

    if ((recordHeader & 0x80) !== 0) {
      // compressed timestamp header：bit5-6 本地 message type，bit0-4 时间偏移
      const localMessageType = (recordHeader >> 5) & 0x03;
      const timeOffset = recordHeader & 0x1f;
      const definition = definitions.get(localMessageType);
      if (!definition) {
        throw new FitError('BAD_DEFINITION', 'FIT 压缩时间戳消息引用了未定义的消息类型。');
      }
      let compressedTimestamp: number | null = null;
      if (lastTimestamp !== null && lastOffset !== null) {
        const delta = (timeOffset - lastOffset) & 0x1f;
        compressedTimestamp = lastTimestamp + delta;
      }
      const parsed = parseDataMessage(view, cursor, dataEnd, definition, compressedTimestamp);
      cursor = parsed.next;
      collect(result, definition.globalMessageNumber, parsed.message);
      const messageTimestamp = (parsed.message as { timestamp?: number }).timestamp;
      if (typeof messageTimestamp === 'number') {
        lastTimestamp = messageTimestamp;
        lastOffset = timeOffset;
      }
      continue;
    }

    const isDefinition = (recordHeader & 0x40) !== 0;
    const hasDeveloperFields = (recordHeader & 0x20) !== 0;
    const localMessageType = recordHeader & 0x0f;

    if (isDefinition) {
      const parsed = parseDefinition(view, cursor, dataEnd, hasDeveloperFields);
      cursor = parsed.next;
      definitions.set(localMessageType, parsed.definition);
      continue;
    }

    const definition = definitions.get(localMessageType);
    if (!definition) {
      throw new FitError('BAD_DEFINITION', 'FIT 数据消息引用了未定义的消息类型。');
    }
    const parsed = parseDataMessage(view, cursor, dataEnd, definition, null);
    cursor = parsed.next;
    collect(result, definition.globalMessageNumber, parsed.message);
    const timestamp = (parsed.message as { timestamp?: number }).timestamp;
    if (typeof timestamp === 'number') {
      lastTimestamp = timestamp;
      lastOffset = timestamp & 0x1f;
    }
  }

  if (cursor !== dataEnd) {
    throw new FitError('BAD_DEFINITION', 'FIT 消息长度与数据区不一致。');
  }

  // 文件 CRC 覆盖 header + data（14 字节 header 时包含 header CRC 本身）
  const expectedCrc = view.getUint16(dataEnd, true);
  const actualCrc = fitCrc16(bytes, 0, dataEnd);
  if (expectedCrc !== 0 && expectedCrc !== actualCrc) {
    throw new FitError('BAD_CRC', 'FIT 文件校验失败（CRC 不匹配）。');
  }
  result.crcVerified = expectedCrc !== 0;

  return result;
}

function collect(result: FitParseResult, globalMessageNumber: number, message: FitMessage): void {
  switch (globalMessageNumber) {
    case GLOBAL_FILE_ID: {
      const fileId = message as FitFileIdMessage;
      result.fileId = { ...result.fileId, ...fileId };
      break;
    }
    case GLOBAL_RECORD: {
      result.recordCount += 1;
      const record = message as FitRecordMessage;
      if (
        record.timestamp !== undefined ||
        record.latitude !== undefined ||
        record.distanceMeters !== undefined
      ) {
        result.records.push(record);
      }
      break;
    }
    case GLOBAL_SESSION:
      result.sessions.push(message as FitSessionMessage);
      break;
    case GLOBAL_LAP:
      result.laps.push(message as FitLapMessage);
      break;
    case GLOBAL_ACTIVITY:
      result.activities.push(message as FitActivityMessage);
      break;
    default:
      break;
  }
}
