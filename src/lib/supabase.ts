import { createClient } from '@supabase/supabase-js';

// Environment variables or defaults for Supabase Storage
const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://jxiermbsrpzifxmtlfjq.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_O0GOywAFoxbIne6YV12Ybg_2dWH2xKV';

export const isSupabaseConfigured = true;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface UploadResult {
  url: string;
  path: string;
  error?: string;
}

/**
 * Fast file upload helper with timeout protection and instant URL retrieval.
 */
export async function uploadFileToSupabase(
  file: File,
  bucket = 'vault-assets',
  folder = 'uploads'
): Promise<UploadResult> {
  try {
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileName = `${Date.now()}-${cleanName}`;
    const filePath = `${folder}/${fileName}`;

    // Upload with 10s timeout protection
    const uploadPromise = supabase.storage
      .from(bucket)
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type || undefined,
      });

    const timeoutPromise = new Promise<{ error: Error }>((_, reject) =>
      setTimeout(() => reject(new Error('Upload timeout after 10 seconds')), 10000)
    );

    const result = (await Promise.race([uploadPromise, timeoutPromise])) as any;

    if (result.error) {
      throw result.error;
    }

    const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);

    return {
      url: data.publicUrl,
      path: filePath,
    };
  } catch (err: any) {
    console.error('Supabase upload error:', err);
    // Fast fallback to object URL so user form submission never stalls
    return {
      url: URL.createObjectURL(file),
      path: `${folder}/${file.name}`,
      error: err.message,
    };
  }
}
