import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APPS_SCRIPT_VERSION,
  DEVELOPER_CREDIT_NAME,
  isRestrictedModule,
  sanitizeActiveModule,
  verifyRestrictedMenuPassword,
} from './restrictedAccess';

test('verifyRestrictedMenuPassword accepts only the exact authorized password', () => {
  assert.equal(verifyRestrictedMenuPassword('Rudra123Dear'), true);
  assert.equal(verifyRestrictedMenuPassword(''), false);
  assert.equal(verifyRestrictedMenuPassword('rudra123dear'), false);
  assert.equal(verifyRestrictedMenuPassword('Rudra123Dear '), false);
  assert.equal(verifyRestrictedMenuPassword('wrongpass'), false);
});

test('restricted modules identify Data Sources & Sync and Snapshot Backup & Logs accurately', () => {
  assert.equal(isRestrictedModule('load-workbooks'), true);
  assert.equal(isRestrictedModule('data-sync'), true);
  assert.equal(isRestrictedModule('dashboard'), false);
  assert.equal(isRestrictedModule('budget-analysis'), false);
});

test('sanitizeActiveModule forces restricted views back to dashboard when locked', () => {
  assert.equal(sanitizeActiveModule('load-workbooks', false), 'dashboard');
  assert.equal(sanitizeActiveModule('data-sync', false), 'dashboard');
  assert.equal(sanitizeActiveModule('project-summary', false), 'project-summary');

  assert.equal(sanitizeActiveModule('load-workbooks', true), 'load-workbooks');
  assert.equal(sanitizeActiveModule('data-sync', true), 'data-sync');
});

test('developer credit name and default version match configuration', () => {
  assert.equal(DEVELOPER_CREDIT_NAME, 'Sanju Kr. Mallik');
  assert.ok(DEFAULT_APPS_SCRIPT_VERSION.length > 0);
});
