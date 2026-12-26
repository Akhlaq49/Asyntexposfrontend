import { describe, expect, it } from 'vitest';
import { buildPathToKeyMap, filterMenuDataByKeys, getAllMenuKeys, upgradeMenuKeys } from './menuKeys';

describe('menu permissions', () => {
  const keys = getAllMenuKeys().map((k) => k.key);

  it('menu keys are "<Section>/<Item>" and unique', () => {
    expect(keys.every((k) => k.split('/').length === 2)).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('Expenses has its own section, and access saved under the old Finance key still works', () => {
    expect(buildPathToKeyMap()['/expense-list']).toBe('Expenses/Expenses');
    expect(buildPathToKeyMap()['/expense-category']).toBe('Expenses/Expenses');
    const upgraded = upgradeMenuKeys(['Finance/Expenses', 'Finance/Transactions', 'Expenses/Expenses']);
    expect(upgraded).toEqual(['Expenses/Expenses', 'Finance/Transactions']);
    const menu = filterMenuDataByKeys(new Set(upgraded));
    expect(menu.map((s) => s.header)).toEqual(['Expenses', 'Finance']);
  });

  it('Profit & Loss is under Dashboard too, but only for those allowed Accounting', () => {
    expect(buildPathToKeyMap()['/ledger-profit-loss']).toBe('Finance/Accounting');
    // its own address under Dashboard, so only the entry clicked is highlighted, with the same permission
    expect(buildPathToKeyMap()['/dashboard-profit-loss']).toBe('Finance/Accounting');
    const dashboard = (keys: string[], hidden: string[] = []) =>
      filterMenuDataByKeys(new Set(keys), new Set(hidden)).flatMap((s) => s.items).find((i) => i.title === 'Dashboard')?.children?.map((c) => c.path) ?? [];
    expect(dashboard(['*'])).toContain('/dashboard-profit-loss');
    expect(dashboard(['Main/Dashboard', 'Finance/Accounting'])).toContain('/dashboard-profit-loss');
    expect(dashboard(['Main/Dashboard'])).not.toContain('/dashboard-profit-loss');
    expect(dashboard(['Main/Dashboard'])).toContain('/admin-dashboard');
    expect(dashboard(['*'], ['Finance/Accounting'])).not.toContain('/dashboard-profit-loss');
  });

  it('an admin sees everything', () => {
    // a folder (System Reports) counts as its reports
    const all = filterMenuDataByKeys(new Set(['*'])).flatMap((s) => s.items)
      .flatMap((i: any) => (i.group ? i.children : [i])).length;
    expect(all).toBe(keys.length);
  });

  it('Reports open from one System Reports folder, each report keeping its own permission', () => {
    const reports = (allowed: string[], hidden: string[] = []) =>
      filterMenuDataByKeys(new Set(allowed), new Set(hidden)).find((s) => s.header === 'Reports')?.items ?? [];
    const all = reports(['*']);
    expect(all.map((i) => i.title)).toEqual(['System Reports']);
    expect((all[0] as any).children.map((c: any) => c.title)).toContain('Tax Report');
    expect(keys).toContain('Reports/Sales Report');   // the saved keys stay the same
    expect(keys).not.toContain('Reports/System Reports');
    const one = reports(['Reports/Tax Report', 'Reports/Annual Report']);
    expect((one[0] as any).children.map((c: any) => c.title)).toEqual(['Tax Report', 'Annual Report']);
    expect(reports(['Main/Dashboard'])).toEqual([]);
    expect((reports(['*'], ['Reports/Tax Report'])[0] as any).children.map((c: any) => c.title)).not.toContain('Tax Report');
    expect(buildPathToKeyMap()['/best-seller']).toBe('Reports/Sales Report');
  });

  it('a user sees only the items allowed, and sections without items disappear', () => {
    const menu = filterMenuDataByKeys(new Set(['Finance/Accounting']));
    expect(menu.map((s) => s.header)).toEqual(['Finance']);
    expect(menu[0].items.map((i) => i.title)).toEqual(['Accounting']);
  });

  it('a menu hidden for the company is hidden even for an admin', () => {
    const menu = filterMenuDataByKeys(new Set(['*']), new Set(['Finance/Accounting']));
    expect(menu.flatMap((s) => s.items).some((i) => i.title === 'Accounting')).toBe(false);
  });

  it('every page path maps back to its menu key', () => {
    const map = buildPathToKeyMap();
    expect(map['/chart-of-accounts']).toBe('Finance/Accounting');
    expect(map['/ledger-trial-balance']).toBe('Finance/Accounting');
    expect(map['/journal-vouchers']).toBe('Finance/Accounting');
    expect(map['/gl-balances']).toBe('Finance/Accounting');
  });
});
