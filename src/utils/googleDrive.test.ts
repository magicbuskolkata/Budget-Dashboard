import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_REFRESH_INTERVAL_MS, isManifestIdentical } from './googleDrive';
import type { DriveFileMeta } from '../types/budget';

const BASE_FILE_A: DriveFileMeta = {
  id: 'file-a-0001',
  name: 'Funder List.xlsx',
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  modifiedTime: '2026-12-01T10:00:00.000Z',
  size: '20480',
  md5Checksum: 'v1|2026-12-01T10:00:00.000Z|20480',
};

const BASE_FILE_B: DriveFileMeta = {
  id: 'file-b-0002',
  name: 'Budget Vs Actual Dec 2026.xlsx',
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  modifiedTime: '2026-12-02T12:30:00.000Z',
  size: '102400',
  md5Checksum: 'v1|2026-12-02T12:30:00.000Z|102400',
};

test('isManifestIdentical returns true regardless of ordering when metadata matches', () => {
  assert.equal(
    isManifestIdentical([BASE_FILE_A, BASE_FILE_B], [BASE_FILE_B, BASE_FILE_A]),
    true,
  );
});

test('isManifestIdentical detects modifiedTime, size, file addition, and deletion changes', () => {
  assert.equal(
    isManifestIdentical(
      [BASE_FILE_A, BASE_FILE_B],
      [
        BASE_FILE_A,
        {
          ...BASE_FILE_B,
          modifiedTime: '2026-12-03T08:00:00.000Z',
          md5Checksum: 'v1|2026-12-03T08:00:00.000Z|102400',
        },
      ],
    ),
    false,
  );

  assert.equal(isManifestIdentical([BASE_FILE_A, BASE_FILE_B], [BASE_FILE_A]), false);
  assert.equal(isManifestIdentical([BASE_FILE_A], [BASE_FILE_A, BASE_FILE_B]), false);
  assert.equal(isManifestIdentical(null, [BASE_FILE_A]), false);
});

test('auto refresh interval checks for Drive updates every 1 minute', () => {
  assert.equal(AUTO_REFRESH_INTERVAL_MS, 60_000);
});
