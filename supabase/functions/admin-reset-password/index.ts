// Supabase Edge Function: admin-reset-password
// Runs server-side with SUPABASE_SERVICE_ROLE_KEY (never exposed to frontend)
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Verify caller identity using their JWT
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller }, error: authError } = await userClient.auth.getUser();
    if (authError || !caller) {
      return new Response(JSON.stringify({ error: 'Invalid authentication token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Check caller is super_admin
    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('role_code, is_active')
      .eq('id', caller.id)
      .single();

    if (!callerProfile || callerProfile.role_code !== 'super_admin' || !callerProfile.is_active) {
      return new Response(JSON.stringify({ error: 'Forbidden: Super Admin privileges required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const { action, target_user_id, new_password, email, full_name, role_code, store_id, is_active } = body;

    if (action === 'reset_password') {
      if (!target_user_id || !new_password || new_password.length < 8) {
        return new Response(JSON.stringify({ error: 'Valid target_user_id and password (min 8 chars) required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { error } = await adminClient.auth.admin.updateUserById(target_user_id, { password: new_password });
      if (error) throw error;

      await adminClient.from('audit_logs').insert({
        user_id: caller.id,
        operation_type: 'PASSWORD_RESET',
        table_name: 'profiles',
        record_id: target_user_id,
        new_values: { reset_by: caller.id },
      });

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'create_employee') {
      if (!email || !new_password || !full_name || !role_code || !store_id) {
        return new Response(JSON.stringify({ error: 'Missing required employee fields' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password: new_password,
        email_confirm: true,
        user_metadata: { full_name },
      });
      if (createErr) throw createErr;

      const userId = created.user.id;
      await adminClient.from('profiles').insert({
        id: userId,
        full_name,
        email,
        role_code,
        is_active: true,
      });
      await adminClient.from('employees').insert({
        user_id: userId,
        store_id,
        role_code,
        is_primary_store: true,
        is_active: true,
      });
      await adminClient.from('audit_logs').insert({
        user_id: caller.id,
        store_id,
        operation_type: 'EMPLOYEE_CREATED',
        table_name: 'employees',
        record_id: userId,
        new_values: { email, role_code, store_id },
      });

      return new Response(JSON.stringify({ success: true, user_id: userId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'toggle_status') {
      await adminClient.from('profiles').update({ is_active }).eq('id', target_user_id);
      await adminClient.from('employees').update({ is_active }).eq('user_id', target_user_id);
      await adminClient.from('audit_logs').insert({
        user_id: caller.id,
        operation_type: 'EMPLOYEE_STATUS_CHANGED',
        table_name: 'profiles',
        record_id: target_user_id,
        new_values: { is_active },
      });
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }


    if (action === 'set_store_account') {
      const { store_id, name, code, city, phone, address, username, password } = body;
      const cleanUser = String(username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
      if (!cleanUser || cleanUser.length < 3 || !password || String(password).length < 6) {
        return new Response(
          JSON.stringify({ error: 'Username (min 3 chars, letters/numbers) and password (min 6 chars) are required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      let targetStoreId = store_id as string | undefined;
      let storeName = String(name || '').trim();

      if (!targetStoreId) {
        if (!storeName || !code) {
          return new Response(JSON.stringify({ error: 'Store name and code are required' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        const { data: newStore, error: storeErr } = await adminClient
          .from('stores')
          .insert({
            name: storeName,
            code: String(code).trim().toUpperCase(),
            city: String(city || '').trim() || 'Oued Amlil',
            phone: String(phone || '').trim() || null,
            address: String(address || '').trim() || '',
            login_username: cleanUser,
            is_active: true,
          })
          .select('id, name')
          .single();
        if (storeErr) throw storeErr;
        targetStoreId = newStore.id;
        storeName = newStore.name;
      } else {
        const { data: existingStore } = await adminClient
          .from('stores')
          .select('id, name')
          .eq('id', targetStoreId)
          .single();
        if (!existingStore) {
          return new Response(JSON.stringify({ error: 'Store not found' }), {
            status: 404,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        storeName = existingStore.name;
      }

      const syntheticEmail = `${cleanUser}@store.myphone.ma`;

      // Check if this username already belongs to a profile
      const { data: existingProf } = await adminClient
        .from('profiles')
        .select('id')
        .ilike('username', cleanUser)
        .maybeSingle();

      // Or check if this store already has a dedicated store_manager with @store.myphone.ma
      let existingUserId = existingProf?.id as string | undefined;
      if (!existingUserId) {
        const { data: storeEmps } = await adminClient
          .from('employees')
          .select('user_id, profiles(email)')
          .eq('store_id', targetStoreId)
          .eq('role_code', 'store_manager')
          .eq('is_active', true);
        const match = (storeEmps || []).find((e: any) =>
          String(e.profiles?.email || '').endsWith('@store.myphone.ma')
        );
        if (match) existingUserId = match.user_id;
      }

      if (existingUserId) {
        const { error: updErr } = await adminClient.auth.admin.updateUserById(existingUserId, {
          email: syntheticEmail,
          password: String(password),
          email_confirm: true,
        });
        if (updErr) throw updErr;
        await adminClient
          .from('profiles')
          .update({ email: syntheticEmail, username: cleanUser, is_active: true })
          .eq('id', existingUserId);
      } else {
        const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
          email: syntheticEmail,
          password: String(password),
          email_confirm: true,
          user_metadata: { full_name: storeName },
        });
        if (createErr) throw createErr;
        existingUserId = created.user.id;
        await adminClient.from('profiles').insert({
          id: existingUserId,
          full_name: storeName,
          email: syntheticEmail,
          username: cleanUser,
          role_code: 'store_manager',
          is_active: true,
        });
        await adminClient.from('employees').insert({
          user_id: existingUserId,
          store_id: targetStoreId,
          role_code: 'store_manager',
          is_primary_store: true,
          is_active: true,
        });
      }

      await adminClient
        .from('stores')
        .update({ login_username: cleanUser })
        .eq('id', targetStoreId);

      await adminClient.from('audit_logs').insert({
        user_id: caller.id,
        store_id: targetStoreId,
        operation_type: 'STORE_ACCOUNT_SET',
        table_name: 'stores',
        record_id: targetStoreId,
        new_values: { username: cleanUser },
      });

      return new Response(
        JSON.stringify({ success: true, store_id: targetStoreId, username: cleanUser }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
