import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { Profile, RoleCode, Store } from '../types/database';

interface AuthContextType {
  session: Session | null;
  profile: Profile | null;
  stores: Store[];
  permissions: string[];
  loading: boolean;
  isSuperAdmin: boolean;
  can: (permCode: string) => boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stores, setStores] = useState<Store[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const loadUserContext = useCallback(async (userId: string) => {
    try {
      const { data: prof } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (!prof || !prof.is_active) {
        setProfile(null);
        setStores([]);
        setPermissions([]);
        return;
      }

      setProfile(prof as Profile);

      // Load permissions for role
      if (prof.role_code === 'super_admin') {
        setPermissions(['*']);
        const { data: allStores } = await supabase.from('stores').select('*').eq('is_active', true).order('name');
        setStores((allStores as Store[]) || []);
      } else {
        const { data: roleRow } = await supabase
          .from('roles')
          .select('id, role_permissions(permissions(code))')
          .eq('code', prof.role_code)
          .single();

        const perms: string[] = [];
        const rpList = (roleRow as unknown as { role_permissions?: Array<{ permissions?: { code: string } }> })?.role_permissions || [];
        rpList.forEach((rp) => {
          if (rp.permissions?.code) perms.push(rp.permissions.code);
        });
        setPermissions(perms);

        const { data: empRows } = await supabase
          .from('employees')
          .select('store:stores(*)')
          .eq('user_id', userId)
          .eq('is_active', true);

        const assignedStores = ((empRows || []) as unknown as Array<{ store: Store | null }>)
          .map((r) => r.store)
          .filter((s): s is Store => Boolean(s && s.is_active));
        setStores(assignedStores);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      if (s?.user) {
        loadUserContext(s.user.id);
      } else {
        setLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (s?.user) {
        loadUserContext(s.user.id);
      } else {
        setProfile(null);
        setStores([]);
        setPermissions([]);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [loadUserContext]);

  const signIn = async (identifier: string, password: string) => {
    const clean = identifier.trim();
    let loginEmail = clean;
    if (!clean.includes('@')) {
      const { data: resolved } = await supabase.rpc('resolve_login_email', { p_identifier: clean });
      loginEmail = (resolved as string) || `${clean.toLowerCase()}@store.myphone.ma`;
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
    if (error) {
      return { error: error.message };
    }
    if (data.user) {
      await supabase.rpc('log_audit_event', {
        p_operation_type: 'LOGIN_SUCCESS',
        p_table_name: 'profiles',
        p_record_id: data.user.id,
      });
    }
    return { error: null };
  };

  const signOut = async () => {
    await supabase.rpc('log_audit_event', { p_operation_type: 'LOGOUT' });
    await supabase.auth.signOut();
  };

  const isSuperAdmin = profile?.role_code === ('super_admin' as RoleCode);
  const can = (permCode: string) => isSuperAdmin || permissions.includes('*') || permissions.includes(permCode);

  const refreshAuth = async () => {
    if (session?.user) await loadUserContext(session.user.id);
  };

  return (
    <AuthContext.Provider
      value={{ session, profile, stores, permissions, loading, isSuperAdmin, can, signIn, signOut, refreshAuth }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
