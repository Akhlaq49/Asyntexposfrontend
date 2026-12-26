import menuData, { MenuSection } from '../data/menuData';

/**
 * Menu key format: "SectionHeader/ItemTitle"
 * e.g. "Inventory/Products", "Sales/POS", "User Management/Users"
 *
 * Admin role always has full access (bypasses checks).
 */

/**
 * Menu items that moved to another section keep the access given under their old key:
 * a saved old key is read as the new one (role permissions and tenant hidden menus).
 */
export const MOVED_MENU_KEYS: Record<string, string> = {
  'Finance/Expenses': 'Expenses/Expenses',
};

/** Saved menu keys with any old (moved) key read as its new one */
export const upgradeMenuKeys = (keys: string[]): string[] => [...new Set(keys.map((k) => MOVED_MENU_KEYS[k] ?? k))];

interface MenuKeyInfo {
  key: string;
  title: string;
  sectionHeader: string;
  paths: string[]; // all paths under this top-level item (leaf + child paths)
}

/** Recursively collect all paths from a menu item */
function collectPaths(item: { path?: string; children?: any[] }): string[] {
  const paths: string[] = [];
  if (item.path && item.path !== '#') paths.push(item.path);
  if (item.children) {
    for (const child of item.children) {
      paths.push(...collectPaths(child));
    }
  }
  return paths;
}

type AnyItem = { title: string; path?: string; samePageAs?: string; group?: boolean; children?: AnyItem[] };

/**
 * The items that carry a permission in a section: its top-level items, except that a folder
 * (group: true, e.g. Reports > System Reports) is replaced by its children, so each report keeps its own key.
 */
function permissionItems(section: MenuSection): AnyItem[] {
  return (section.items as AnyItem[]).flatMap((item) => (item.group ? item.children ?? [] : [item]));
}

/** Extract all menu items that carry a permission, with their keys and contained paths */
export function getAllMenuKeys(): MenuKeyInfo[] {
  const result: MenuKeyInfo[] = [];
  for (const section of menuData) {
    for (const item of permissionItems(section)) {
      result.push({
        key: `${section.header}/${item.title}`,
        title: item.title,
        sectionHeader: section.header,
        paths: collectPaths(item),
      });
    }
  }
  return result;
}

/** Group menu keys by section header */
export function getMenuKeysBySection(): { header: string; items: { key: string; title: string }[] }[] {
  return menuData.map((section) => ({
    header: section.header,
    items: permissionItems(section).map((item) => ({ key: `${section.header}/${item.title}`, title: item.title })),
  }));
}

/**
 * Build a map from path → menuKey for route-level permission checks.
 * A page listed in two places (e.g. Profit & Loss under Dashboard and under Accounting) keeps the key of the
 * later one, its home section: the sections are read in menu order and a later entry wins. An entry with its own
 * address for another page (samePageAs) takes the key of that page.
 */
export function buildPathToKeyMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const mk of getAllMenuKeys()) {
    for (const p of mk.paths) map[p] = mk.key;
  }
  const alias = (items: AnyItem[]) => items.forEach((i) => {
    if (i.path && i.samePageAs && map[i.samePageAs]) map[i.path] = map[i.samePageAs];
    if (i.children) alias(i.children);
  });
  for (const section of menuData) alias(section.items as AnyItem[]);
  return map;
}

/**
 * Given a set of allowed menu keys, filter menuData sections.
 * Returns a new array of sections with only the allowed items; a folder keeps only its allowed children
 * and is left out when none is left.
 * If allowedKeys includes "*", returns everything (Admin).
 * tenantHiddenKeys: optional set of menu keys hidden for the tenant.
 */
export function filterMenuDataByKeys(allowedKeys: Set<string>, tenantHiddenKeys?: Set<string>): MenuSection[] {
  const isAdmin = allowedKeys.has('*');
  const pathKeys = buildPathToKeyMap();
  // hidden for the tenant: not shown, even to an admin
  const allowed = (key: string) => !(tenantHiddenKeys?.has(key)) && (isAdmin || allowedKeys.has(key));

  /** an item with a permission of its own: kept if allowed; a child that is a page of another item needs that one */
  const keep = (header: string, item: AnyItem): AnyItem | null => {
    const own = `${header}/${item.title}`;
    if (!allowed(own)) return null;
    if (!item.children) return item;
    const children = item.children.filter((c) => !c.path || (pathKeys[c.path] ?? own) === own || allowed(pathKeys[c.path]));
    return children.length === item.children.length ? item : { ...item, children };
  };

  return menuData
    .map((section) => ({
      ...section,
      items: (section.items as AnyItem[]).flatMap((item) => {
        if (!item.group) { const k = keep(section.header, item); return k ? [k] : []; }
        const children = (item.children ?? []).map((c) => keep(section.header, c)).filter((c): c is AnyItem => c !== null);
        return children.length ? [{ ...item, children }] : [];
      }) as MenuSection['items'],
    }))
    .filter((section) => section.items.length > 0);
}
