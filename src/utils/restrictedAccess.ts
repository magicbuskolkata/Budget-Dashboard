import type { AppModuleId } from '../types/budget';

export type ExtendedModuleId = AppModuleId | 'load-workbooks';

export const RESTRICTED_MENU_IDS: readonly ExtendedModuleId[] = [
  'load-workbooks',
  'data-sync',
];

export const RESTRICTED_ACCESS_PASSWORD = String.fromCharCode(
  82, 117, 100, 114, 97, 49, 50, 51, 68, 101, 97, 114,
);

export const DEVELOPER_CREDIT_NAME = 'Sanju Kr. Mallik';
export const DEFAULT_APPS_SCRIPT_VERSION = '4.0.0';

export function isRestrictedModule(moduleId: ExtendedModuleId): boolean {
  return RESTRICTED_MENU_IDS.includes(moduleId);
}

export function verifyRestrictedMenuPassword(input: string): boolean {
  return input === RESTRICTED_ACCESS_PASSWORD;
}

export function sanitizeActiveModule(
  moduleId: ExtendedModuleId,
  isUnlocked: boolean,
): ExtendedModuleId {
  if (!isUnlocked && isRestrictedModule(moduleId)) {
    return 'dashboard';
  }
  return moduleId;
}
