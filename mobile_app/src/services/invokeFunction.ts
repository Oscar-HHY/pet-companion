import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';

/** Error carrying the Edge Function's `error` code (e.g. 'daily_limit_reached'). */
export class EdgeFunctionError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    // Non-2xx: the function's JSON body is on error.context, not in `data`.
    let code = error.message || 'request_failed';
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      if (payload?.error) code = payload.error;
    }
    throw new EdgeFunctionError(code);
  }
  return data as T;
}
