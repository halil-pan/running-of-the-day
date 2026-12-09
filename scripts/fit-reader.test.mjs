/**
 * FIT reader 回归测试：用测试里自造的 FIT 二进制覆盖正常文件、截断、字段缺失、
 * CRC / 定义异常、压缩时间戳与未知 message。
 *
 *   npm test
 *
 * 用 Node 自带的类型剥离直接加载 TypeScript，不需要构建产物。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FitError, fitCrc16, parseFit } from '../miniprogram/services/fit-reader.ts';
import {
  appendTrackMissing,
  isSummaryWritable,
  summarizeFit,
} from '../miniprogram/services/fit-import.ts';
import { buildTrackShape } from '../miniprogram/services/track.ts';
import {
  FitWriter,
  buildActivityFit,
  crc16,
  crc16Bitwise,
  fitTimestamp,
  buildTrackLatLon,
} from './fit-fixture.mjs';

const SESSION_FIELDS = [
  { number: 253, type: 'uint32' },
  { number: 2, type: 'uint32' },
  { number: 8, type: 'uint32' },
  { number: 9, type: 'uint32' },
];

test('CRC：查表实现与位运算实现一致', () => {
  const bytes = Uint8Array.from({ length: 257 }, (_value, index) => (index * 37 + 11) & 0xff);
  assert.equal(crc16(bytes), crc16Bitwise(bytes));
  assert.equal(fitCrc16(bytes), crc16Bitwise(bytes));
  assert.equal(crc16(new Uint8Array([0, 0, 0, 0])), 0);
});

test('正常文件：record / session / lap / activity 都解析出来，CRC 通过', () => {
  const fixture = buildActivityFit();
  const fit = parseFit(fixture.bytes);

  assert.equal(fit.crcVerified, true);
  assert.equal(fit.fileId.manufacturer, 1);
  assert.equal(fit.recordCount, fixture.track.length);
  assert.equal(fit.records.length, fixture.track.length);
  assert.equal(fit.sessions.length, 1);
  assert.equal(fit.laps.length, 1);
  assert.equal(fit.activities.length, 1);

  const session = fit.sessions[0];
  assert.equal(session.totalDistanceMeters, 42195);
  assert.equal(session.totalTimerTimeSec, 15120);
  assert.equal(session.totalElapsedTimeSec, 15122);
  assert.equal(session.avgHeartRate, 148);
  assert.equal(session.avgCadence, 180);
  assert.equal(session.totalCalories, 2860);

  // 半圆 → 度
  const first = fit.records[0];
  assert.ok(Math.abs(first.latitude - fixture.track[0].lat) < 0.0001);
  assert.ok(Math.abs(first.longitude - fixture.track[0].lon) < 0.0001);

  const summary = summarizeFit(fit);
  assert.equal(summary.distanceKm, 42.2);
  assert.equal(summary.durationSec, 15120);
  assert.equal(summary.startedAt, '06:30');
  assert.ok(summary.paceSecPerKm > 300 && summary.paceSecPerKm < 400);
  assert.equal(summary.avgHeartRate, 148);
  assert.equal(summary.avgCadence, 180);
  assert.equal(summary.calories, 2860);
  assert.equal(summary.positions.length, fixture.track.length);
  assert.deepEqual(summary.missingFields, []);
  assert.equal(isSummaryWritable(summary), true);

  const track = buildTrackShape(summary.positions);
  assert.ok(track, '轨迹应该抽稀成功');
  assert.equal(track.sourceCount, fixture.track.length);
  assert.ok(track.points.length > 10, `抽稀后点数过少：${track.points.length}`);
  assert.ok(track.points.length < fixture.track.length / 2);
  assert.deepEqual(appendTrackMissing(summary.missingFields, track), []);
});

test('压缩时间戳 header：时间戳按 5bit 偏移还原', () => {
  const fixture = buildActivityFit({ pointCount: 40 });
  const fit = parseFit(fixture.bytes);
  const timestamps = fit.records.map((record) => record.timestamp);

  for (let index = 1; index < timestamps.length; index += 1) {
    assert.equal(timestamps[index] - timestamps[index - 1], 1);
  }
});

test('截断文件：明确报错，不返回半份数据', () => {
  const fixture = buildActivityFit();
  const truncated = fixture.bytes.slice(0, fixture.bytes.length - 120);
  assert.throws(
    () => parseFit(truncated),
    (error) => error instanceof FitError && error.code === 'TRUNCATED',
  );
});

test('数据被改动：CRC 校验失败', () => {
  const fixture = buildActivityFit({ pointCount: 20 });
  const corrupted = Uint8Array.from(fixture.bytes);
  // 改文件尾部的 CRC，而不是 message 内容（改内容会先撞上定义校验）
  corrupted[corrupted.length - 1] = corrupted[corrupted.length - 1] ^ 0xff;
  assert.throws(
    () => parseFit(corrupted),
    (error) => error instanceof FitError && error.code === 'BAD_CRC',
  );
});

test('不是 FIT 文件：缺少 .FIT 标识', () => {
  const bytes = new Uint8Array(64);
  bytes.set([0x2e, 0x50, 0x4e, 0x47], 8); // .PNG
  assert.throws(
    () => parseFit(bytes),
    (error) => error instanceof FitError && error.code === 'NOT_FIT',
  );
});

test('定义异常：没有 definition 的 data message / 字段长度为 0', () => {
  const orphan = new FitWriter();
  orphan.push(0x00);
  assert.throws(
    () => parseFit(orphan.build()),
    (error) => error instanceof FitError && error.code === 'BAD_DEFINITION',
  );

  const zeroField = new FitWriter();
  zeroField.definition(0, 20, [{ number: 253, type: 'uint32', size: 0 }]);
  assert.throws(
    () => parseFit(zeroField.build()),
    (error) => error instanceof FitError && error.code === 'BAD_DEFINITION',
  );
});

test('字段缺失：解析不崩，缺的字段留空并提示', () => {
  const startTime = fitTimestamp(Date.UTC(2026, 11, 8, 22, 30, 0) / 1000);
  const writer = new FitWriter();
  // session 只有时间戳和开始时间，没有距离/时长
  writer.definition(0, 18, SESSION_FIELDS);
  writer.data(0, { 253: startTime, 2: startTime });
  // record 没有位置（sint32 无效值）
  writer.definition(1, 20, [{ number: 0, type: 'sint32' }]);
  writer.data(1, { 0: undefined });

  const fit = parseFit(writer.build());
  const summary = summarizeFit(fit, { deviceOffsetSec: 8 * 3600 });

  assert.equal(summary.distanceKm, null);
  assert.equal(summary.durationSec, null);
  assert.equal(summary.paceSecPerKm, null);
  assert.deepEqual(summary.positions, []);
  assert.equal(summary.startedAt, '06:30');
  assert.deepEqual(summary.missingFields, ['距离', '时长']);
  assert.equal(buildTrackShape(summary.positions), null);
  assert.deepEqual(appendTrackMissing(summary.missingFields, null), ['距离', '时长', '轨迹']);
  assert.equal(isSummaryWritable(summary), false);
});

test('未知 message 与 64-bit 字段：按 size 跳过，不影响后面的 session', () => {
  const startTime = fitTimestamp(Date.UTC(2026, 11, 8, 22, 30, 0) / 1000);
  const writer = new FitWriter();
  // event（global 21）带一个 uint64 字段，首版不读
  writer.definition(0, 21, [
    { number: 0, type: 'uint32' },
    { number: 1, type: 'uint64' },
  ]);
  writer.data(0, { 0: 7, 1: undefined });
  writer.definition(1, 18, SESSION_FIELDS);
  writer.data(1, { 253: startTime + 600, 2: startTime, 8: 600000, 9: 200000 });

  const fit = parseFit(writer.build());
  const summary = summarizeFit(fit, { deviceOffsetSec: 0 });

  assert.equal(fit.sessions.length, 1);
  assert.equal(summary.distanceKm, 2);
  assert.equal(summary.durationSec, 600);
  assert.equal(summary.startedAt, '22:30');
});

test('本地时区偏移：activity.local_timestamp 决定墙钟时间', () => {
  const fixture = buildActivityFit({ pointCount: 5, localOffsetSec: 0 });
  const summary = summarizeFit(parseFit(fixture.bytes));
  assert.equal(summary.startedAt, '22:30');
});

test('大端文件也能解析', () => {
  const writer = new FitWriter();
  writer.definition(
    0,
    18,
    [
      { number: 253, type: 'uint32' },
      { number: 8, type: 'uint32' },
      { number: 9, type: 'uint32' },
    ],
    { littleEndian: false },
  );
  writer.data(0, { 253: fitTimestamp(1700000000), 8: 1800000, 9: 500000 });

  const fit = parseFit(writer.build());
  assert.equal(fit.sessions[0].totalTimerTimeSec, 1800);
  assert.equal(fit.sessions[0].totalDistanceMeters, 5000);
});

test('轨迹抽稀：静止点与无效点被过滤，冗余点被压掉', () => {
  const still = buildTrackShape([
    { lat: 30, lon: 120 },
    { lat: 30, lon: 120 },
  ]);
  assert.equal(still, null);

  const invalid = buildTrackShape([
    { lat: (0x7fffffff / 2147483648) * 180, lon: 180 },
    { lat: 30, lon: 120 },
  ]);
  assert.equal(invalid, null);

  const line = Array.from({ length: 200 }, (_value, index) => ({
    lat: 30 + index * 0.0001,
    lon: 120,
  }));
  const shape = buildTrackShape(line);
  assert.ok(shape);
  assert.equal(shape.sourceCount, 200);
  assert.equal(shape.points.length, 2);
  shape.points.forEach((point) => {
    assert.ok(point.x >= 0 && point.x <= 1);
    assert.ok(point.y >= 0 && point.y <= 1);
  });
});

test('15000 点合成马拉松轨迹：抽稀到百余点量级', () => {
  const raw = buildTrackLatLon(15000);
  const shape = buildTrackShape(raw);
  assert.ok(shape);
  assert.equal(shape.sourceCount, 15000);
  assert.ok(
    shape.points.length > 40 && shape.points.length < 400,
    `ε=1px 抽稀后点数异常：${shape.points.length}`,
  );
  // 闭环轨迹的宽高比应接近 1，不能被拉伸成一条线
  assert.ok(shape.aspect > 0.5 && shape.aspect < 2);
});
