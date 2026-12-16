// frontend/src/lib/supabase/types.ts

export type ModuleName = "User Detail" | "Knowledge Base" | "Role Management" | "Permission Matrix";

export interface Role {
  id: string;
  role_name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface Permission {
  id: string;
  role_id: string;
  module_name: ModuleName;
  can_view: boolean;
  can_insert: boolean;
  can_edit: boolean;
  can_delete: boolean;
  created_at: string;
  updated_at?: string;
}

export interface ModuleActionPermissions {
  view: boolean;
  insert: boolean;
  edit: boolean;
  delete: boolean;
}

export type PermissionMatrixMap = Record<ModuleName, ModuleActionPermissions>;

export interface Profile {
  id: string;
  full_name: string | null;
  email: string | null;
  role_id?: string | null;
  role_name?: string | null;
  is_active?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface UserManagementRecord {
  id: string;
  full_name: string;
  email: string;
  role_id: string | null;
  role_name: string;
  is_active: boolean;
  created_at?: string | null;
  updated_at?: string | null;
}

export type Database = {
  public: {
    Tables: {
      roles: {
        Row: Role;
        Insert: {
          id?: string;
          role_name: string;
          description?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          role_name?: string;
          description?: string | null;
          is_active?: boolean;
          updated_at?: string;
        };
      };
      permissions: {
        Row: Permission;
        Insert: {
          id?: string;
          role_id: string;
          module_name: ModuleName;
          can_view?: boolean;
          can_insert?: boolean;
          can_edit?: boolean;
          can_delete?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          can_view?: boolean;
          can_insert?: boolean;
          can_edit?: boolean;
          can_delete?: boolean;
          updated_at?: string;
        };
      };
      profiles: {
        Row: Profile;
        Insert: {
          id: string;
          full_name?: string | null;
          email?: string | null;
          role_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          email?: string | null;
          role_id?: string | null;
          updated_at?: string;
        };
      };
    };
  };
};
