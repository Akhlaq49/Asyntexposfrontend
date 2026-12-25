import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useAuth } from './AuthContext';
import { rolePermissionService } from '../services/SECU/rolePermissionService';
import { tenantMenuService } from '../services/SYST/tenantMenuService';

interface PermissionContextType {
  allowedKeys: Set<string>;
  tenantHiddenKeys: Set<string>;
  isLoading: boolean;
  /** true if current user is Admin or has the specific menu key */
  hasAccess: (menuKey: string) => boolean;
  /** true if the current user can access the given path */
  canAccessPath: (path: string) => boolean;
  /** reload permissions from server */
  refresh: () => Promise<void>;
}

const PermissionContext = createContext<PermissionContextType | undefined>(undefined);

// Build path → menuKey map once
import { buildPathToKeyMap, upgradeMenuKeys } from '../utils/menuKeys';
const pathToKeyMap = buildPathToKeyMap();

export const PermissionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Pull isLoading so we wait for token verification before fetching permissions.
  // This prevents a stale-localStorage fetch followed immediately by a second
  // fetch once getCurrentUser() resolves (double-fetch / spinner flicker).
  const { user, isAuthenticated, isLoading: authIsLoading } = useAuth();
  const [allowedKeys, setAllowedKeys] = useState<Set<string>>(new Set());
  const [tenantHiddenKeys, setTenantHiddenKeys] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);

  const loadPermissions = useCallback(async () => {
    // Wait until AuthContext has verified the token before we trust the user object.
    if (authIsLoading) return;

    if (!isAuthenticated || !user) {
      setAllowedKeys(new Set());
      setTenantHiddenKeys(new Set());
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      // Load permissions and tenant hidden keys independently —
      // if one fails, the other still works
      const [keys, hidden] = await Promise.all([
        rolePermissionService.getMyPermissions().catch((err) => {
          console.error('[Permissions] Failed to load role permissions:', err);
          return [] as string[];
        }),
        tenantMenuService.getHiddenKeys().catch((err) => {
          console.error('[Permissions] Failed to load tenant hidden keys:', err);
          return [] as string[];
        }),
      ]);
      console.log('[Permissions] Loaded for role:', user.role, '→', keys);
      console.log('[Permissions] Tenant hidden menus:', hidden);
      setAllowedKeys(new Set(upgradeMenuKeys(keys)));
      setTenantHiddenKeys(new Set(upgradeMenuKeys(hidden)));
    } catch (err) {
      console.error('[Permissions] Unexpected error:', err);
    } finally {
      setIsLoading(false);
    }
  // Use stable primitives (id + role) instead of the whole user object so the
  // callback is NOT re-created just because getCurrentUser() returned a new
  // object reference for the same user.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, user?.id, user?.role, authIsLoading]);

  useEffect(() => {
    loadPermissions();
  }, [loadPermissions]);

  const hasAccess = useCallback(
    (menuKey: string): boolean => {
      if (tenantHiddenKeys.has(menuKey)) return false; // Hidden for tenant
      if (allowedKeys.has('*')) return true; // Admin
      return allowedKeys.has(menuKey);
    },
    [allowedKeys, tenantHiddenKeys]
  );

  const canAccessPath = useCallback(
    (path: string): boolean => {
      if (path === '/user-dashboard') return true; // Always accessible (fallback dashboard)
      const menuKey = pathToKeyMap[path];
      if (!menuKey) return true; // Path not in menu → allow (e.g. profile, auth pages)
      if (tenantHiddenKeys.has(menuKey)) return false; // Hidden for tenant
      if (allowedKeys.has('*')) return true; // Admin
      return allowedKeys.has(menuKey);
    },
    [allowedKeys, tenantHiddenKeys]
  );

  return (
    <PermissionContext.Provider value={{ allowedKeys, tenantHiddenKeys, isLoading, hasAccess, canAccessPath, refresh: loadPermissions }}>
      {children}
    </PermissionContext.Provider>
  );
};

export const usePermissions = (): PermissionContextType => {
  const ctx = useContext(PermissionContext);
  if (!ctx) throw new Error('usePermissions must be used within a PermissionProvider');
  return ctx;
};
