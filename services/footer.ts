import { supabase } from '@/lib/supabase';

export type FooterCategory = 'about' | 'policy' | 'contacts' | 'socials' | 'brands';

export type FooterItem = {
  id: string;
  category: FooterCategory;
  title: string;
  link: string | null;
  caption: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export const CATEGORIES: { key: FooterCategory; label: string }[] = [
  { key: 'about',    label: 'About' },
  { key: 'policy',   label: 'Policy' },
  { key: 'contacts', label: 'Contacts' },
  { key: 'socials',  label: 'Socials' },
  { key: 'brands',   label: 'Our Brands' },
];

export async function fetchFooterItems(): Promise<FooterItem[]> {
  const { data, error } = await supabase
    .from('footer_items')
    .select('*')
    .eq('is_active', true)
    .order('category')
    .order('sort_order');
  if (error) throw error;
  return (data ?? []) as FooterItem[];
}

export async function fetchAllFooterItems(): Promise<FooterItem[]> {
  const { data, error } = await supabase
    .from('footer_items')
    .select('*')
    .order('category')
    .order('sort_order');
  if (error) throw error;
  return (data ?? []) as FooterItem[];
}

export async function createFooterItem(item: Omit<FooterItem, 'id' | 'created_at' | 'updated_at'>): Promise<FooterItem> {
  const { data, error } = await supabase
    .from('footer_items')
    .insert(item)
    .select()
    .single();
  if (error) throw error;
  return data as FooterItem;
}

export async function updateFooterItem(id: string, patch: Partial<Omit<FooterItem, 'id' | 'created_at' | 'updated_at'>>): Promise<void> {
  const { error } = await supabase
    .from('footer_items')
    .update(patch)
    .eq('id', id);
  if (error) throw error;
}

export async function deleteFooterItem(id: string): Promise<void> {
  const { error } = await supabase
    .from('footer_items')
    .delete()
    .eq('id', id);
  if (error) throw error;
}
