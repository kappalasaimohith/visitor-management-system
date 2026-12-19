import { generatePassCode, getPrimaryRole, hasRole } from '../src/utils/helpers.js';

describe('Backend helpers', () => {
  test('getPrimaryRole resolves single role and roles[] consistently', () => {
    expect(getPrimaryRole({ role: 'admin', roles: ['admin'] })).toBe('admin');
    expect(getPrimaryRole({ roles: ['guard'] })).toBe('guard');
    expect(getPrimaryRole(null)).toBeNull();
  });

  test('hasRole matches allowed roles across role and roles[]', () => {
    expect(hasRole({ role: 'guard' }, 'guard', 'admin')).toBe(true);
    expect(hasRole({ roles: ['resident', 'admin'] }, 'admin')).toBe(true);
    expect(hasRole({ role: 'resident', roles: ['resident'] }, 'guard')).toBe(false);
  });

  test('generatePassCode creates 6-char unambiguous uppercase codes', () => {
    const code = generatePassCode();
    expect(code).toHaveLength(6);
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
  });
});
