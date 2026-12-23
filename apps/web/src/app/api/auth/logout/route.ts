import { NextResponse } from 'next/server';
import { getBasePath, withBasePath } from '@/lib/paths';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();

  return NextResponse.json({
    ok: true,
    loginUrl: withBasePath('/login', getBasePath()),
  });
}
