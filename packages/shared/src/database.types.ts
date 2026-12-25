export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      advance_recoveries: {
        Row: {
          advance_id: string;
          amount: number;
          payslip_id: string;
        };
        ComputedFields: never;
        Insert: {
          advance_id: string;
          amount: number;
          payslip_id: string;
        };
        Update: {
          advance_id?: string;
          amount?: number;
          payslip_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'advance_recoveries_advance_id_fkey';
            columns: ['advance_id'];
            isOneToOne: false;
            referencedRelation: 'advances';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'advance_recoveries_payslip_id_fkey';
            columns: ['payslip_id'];
            isOneToOne: false;
            referencedRelation: 'payslips';
            referencedColumns: ['id'];
          },
        ];
      };
      advances: {
        Row: {
          amount: number;
          created_by: string | null;
          given_on: string;
          id: string;
          note: string | null;
          recovery_per_month: number;
          staff_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_by?: string | null;
          given_on: string;
          id?: string;
          note?: string | null;
          recovery_per_month: number;
          staff_id: string;
        };
        Update: {
          amount?: number;
          created_by?: string | null;
          given_on?: string;
          id?: string;
          note?: string | null;
          recovery_per_month?: number;
          staff_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'advances_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'advances_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      alert_rules: {
        Row: {
          config: NonNullable<Json>;
          enabled: boolean;
          key: string;
          notify_email: boolean;
        };
        ComputedFields: never;
        Insert: {
          config: NonNullable<Json>;
          enabled?: boolean;
          key: string;
          notify_email?: boolean;
        };
        Update: {
          config?: NonNullable<Json>;
          enabled?: boolean;
          key?: string;
          notify_email?: boolean;
        };
        Relationships: [];
      };
      alerts: {
        Row: {
          canteen_id: string | null;
          created_at: string;
          dedupe_key: string | null;
          id: string;
          message: string;
          resolution_note: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          rule_key: string;
          severity: string;
          snoozed_until: string | null;
          staff_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          canteen_id?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          message: string;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          rule_key: string;
          severity?: string;
          snoozed_until?: string | null;
          staff_id?: string | null;
        };
        Update: {
          canteen_id?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          message?: string;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          rule_key?: string;
          severity?: string;
          snoozed_until?: string | null;
          staff_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'alerts_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'alerts_resolved_by_fkey';
            columns: ['resolved_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'alerts_rule_key_fkey';
            columns: ['rule_key'];
            isOneToOne: false;
            referencedRelation: 'alert_rules';
            referencedColumns: ['key'];
          },
          {
            foreignKeyName: 'alerts_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      app_settings: {
        Row: {
          description: string | null;
          is_secret: boolean;
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          description?: string | null;
          is_secret?: boolean;
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value: NonNullable<Json>;
        };
        Update: {
          description?: string | null;
          is_secret?: boolean;
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      attendance: {
        Row: {
          business_date: string;
          canteen_id: string;
          check_in: string | null;
          check_out: string | null;
          created_at: string;
          early_leave_minutes: number;
          id: string;
          late_minutes: number;
          leave_type_id: string | null;
          marked_by: string;
          note: string | null;
          overtime_minutes: number;
          staff_id: string;
          status: Database['public']['Enums']['attendance_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_date: string;
          canteen_id: string;
          check_in?: string | null;
          check_out?: string | null;
          created_at?: string;
          early_leave_minutes?: number;
          id?: string;
          late_minutes?: number;
          leave_type_id?: string | null;
          marked_by: string;
          note?: string | null;
          overtime_minutes?: number;
          staff_id: string;
          status: Database['public']['Enums']['attendance_status'];
          updated_at?: string;
        };
        Update: {
          business_date?: string;
          canteen_id?: string;
          check_in?: string | null;
          check_out?: string | null;
          created_at?: string;
          early_leave_minutes?: number;
          id?: string;
          late_minutes?: number;
          leave_type_id?: string | null;
          marked_by?: string;
          note?: string | null;
          overtime_minutes?: number;
          staff_id?: string;
          status?: Database['public']['Enums']['attendance_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'attendance_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_leave_type_id_fkey';
            columns: ['leave_type_id'];
            isOneToOne: false;
            referencedRelation: 'leave_types';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_marked_by_fkey';
            columns: ['marked_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor: string | null;
          at: string;
          id: number;
          new_data: Json | null;
          old_data: Json | null;
          row_id: string | null;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id?: string | null;
          table_name: string;
        };
        Update: {
          action?: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id?: string | null;
          table_name?: string;
        };
        Relationships: [];
      };
      backup_runs: {
        Row: {
          error: string | null;
          finished_at: string | null;
          id: string;
          row_counts: Json | null;
          size_bytes: number | null;
          started_at: string;
          status: string;
          storage_path: string | null;
          trigger: string;
          triggered_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          row_counts?: Json | null;
          size_bytes?: number | null;
          started_at?: string;
          status: string;
          storage_path?: string | null;
          trigger: string;
          triggered_by?: string | null;
        };
        Update: {
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          row_counts?: Json | null;
          size_bytes?: number | null;
          started_at?: string;
          status?: string;
          storage_path?: string | null;
          trigger?: string;
          triggered_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'backup_runs_triggered_by_fkey';
            columns: ['triggered_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      canteens: {
        Row: {
          contact_number: string;
          created_at: string;
          id: string;
          is_active: boolean;
          is_locked: boolean;
          legacy_id: string | null;
          location: string;
          lock_reason: string | null;
          locked_at: string | null;
          locked_by: string | null;
          name: string;
          track_stock: boolean;
          type: Database['public']['Enums']['canteen_type'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          contact_number: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_locked?: boolean;
          legacy_id?: string | null;
          location: string;
          lock_reason?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          name: string;
          track_stock?: boolean;
          type: Database['public']['Enums']['canteen_type'];
          updated_at?: string;
        };
        Update: {
          contact_number?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_locked?: boolean;
          legacy_id?: string | null;
          location?: string;
          lock_reason?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          name?: string;
          track_stock?: boolean;
          type?: Database['public']['Enums']['canteen_type'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'canteens_locked_by_fk';
            columns: ['locked_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      categories: {
        Row: {
          description: string | null;
          id: string;
          is_active: boolean;
          legacy_id: string | null;
          name: string;
          stock_mode: Database['public']['Enums']['stock_mode'];
        };
        ComputedFields: never;
        Insert: {
          description?: string | null;
          id?: string;
          is_active?: boolean;
          legacy_id?: string | null;
          name: string;
          stock_mode?: Database['public']['Enums']['stock_mode'];
        };
        Update: {
          description?: string | null;
          id?: string;
          is_active?: boolean;
          legacy_id?: string | null;
          name?: string;
          stock_mode?: Database['public']['Enums']['stock_mode'];
        };
        Relationships: [];
      };
      clear_data_requests: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          dry_run_counts: NonNullable<Json>;
          executed_at: string | null;
          expires_at: string;
          id: string;
          reason: string;
          requested_by: string;
          require_second_admin: boolean;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          dry_run_counts: NonNullable<Json>;
          executed_at?: string | null;
          expires_at: string;
          id?: string;
          reason: string;
          requested_by: string;
          require_second_admin: boolean;
          status: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          dry_run_counts?: NonNullable<Json>;
          executed_at?: string | null;
          expires_at?: string;
          id?: string;
          reason?: string;
          requested_by?: string;
          require_second_admin?: boolean;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'clear_data_requests_approved_by_fkey';
            columns: ['approved_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'clear_data_requests_requested_by_fkey';
            columns: ['requested_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      holidays: {
        Row: {
          canteen_id: string | null;
          created_at: string;
          created_by: string | null;
          holiday_date: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          canteen_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          holiday_date: string;
          id?: string;
          name: string;
        };
        Update: {
          canteen_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          holiday_date?: string;
          id?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'holidays_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'holidays_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      items: {
        Row: {
          category_id: string;
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          legacy_id: string | null;
          mrp: number;
          name: string;
          name_hindi: string | null;
          unit_id: string;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          legacy_id?: string | null;
          mrp: number;
          name: string;
          name_hindi?: string | null;
          unit_id: string;
        };
        Update: {
          category_id?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          legacy_id?: string | null;
          mrp?: number;
          name?: string;
          name_hindi?: string | null;
          unit_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'items_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'items_unit_id_fkey';
            columns: ['unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['id'];
          },
        ];
      };
      leave_allocations: {
        Row: {
          days: number;
          leave_type_id: string;
          staff_id: string;
          year: number;
        };
        ComputedFields: never;
        Insert: {
          days: number;
          leave_type_id: string;
          staff_id: string;
          year: number;
        };
        Update: {
          days?: number;
          leave_type_id?: string;
          staff_id?: string;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'leave_allocations_leave_type_id_fkey';
            columns: ['leave_type_id'];
            isOneToOne: false;
            referencedRelation: 'leave_types';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leave_allocations_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      leave_types: {
        Row: {
          annual_quota: number;
          id: string;
          is_active: boolean;
          is_paid: boolean;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          annual_quota?: number;
          id?: string;
          is_active?: boolean;
          is_paid?: boolean;
          name: string;
        };
        Update: {
          annual_quota?: number;
          id?: string;
          is_active?: boolean;
          is_paid?: boolean;
          name?: string;
        };
        Relationships: [];
      };
      payroll_runs: {
        Row: {
          canteen_id: string | null;
          created_by: string | null;
          finalized_at: string | null;
          id: string;
          month: string;
          status: Database['public']['Enums']['payroll_status'];
        };
        ComputedFields: never;
        Insert: {
          canteen_id?: string | null;
          created_by?: string | null;
          finalized_at?: string | null;
          id?: string;
          month: string;
          status?: Database['public']['Enums']['payroll_status'];
        };
        Update: {
          canteen_id?: string | null;
          created_by?: string | null;
          finalized_at?: string | null;
          id?: string;
          month?: string;
          status?: Database['public']['Enums']['payroll_status'];
        };
        Relationships: [
          {
            foreignKeyName: 'payroll_runs_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payroll_runs_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      payslip_lines: {
        Row: {
          amount: number;
          id: string;
          kind: Database['public']['Enums']['line_kind'];
          label: string;
          payslip_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          id?: string;
          kind: Database['public']['Enums']['line_kind'];
          label: string;
          payslip_id: string;
        };
        Update: {
          amount?: number;
          id?: string;
          kind?: Database['public']['Enums']['line_kind'];
          label?: string;
          payslip_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payslip_lines_payslip_id_fkey';
            columns: ['payslip_id'];
            isOneToOne: false;
            referencedRelation: 'payslips';
            referencedColumns: ['id'];
          },
        ];
      };
      payslips: {
        Row: {
          advance_recovery: number;
          base_pay: number;
          bonus: number;
          canteen_id: string;
          esi_employee: number;
          esi_employer: number;
          gross_pay: number;
          id: string;
          month_days: number;
          net_pay: number;
          other_deductions: number;
          overtime_hours: number;
          overtime_pay: number;
          paid_leave_days: number;
          paid_on: string | null;
          pf_employee: number;
          pf_employer: number;
          present_days: number;
          run_id: string;
          staff_id: string;
          structure_snapshot: NonNullable<Json>;
          total_deductions: number;
          unpaid_days: number;
        };
        ComputedFields: never;
        Insert: {
          advance_recovery?: number;
          base_pay: number;
          bonus?: number;
          canteen_id: string;
          esi_employee?: number;
          esi_employer?: number;
          gross_pay: number;
          id?: string;
          month_days: number;
          net_pay: number;
          other_deductions?: number;
          overtime_hours?: number;
          overtime_pay?: number;
          paid_leave_days?: number;
          paid_on?: string | null;
          pf_employee?: number;
          pf_employer?: number;
          present_days: number;
          run_id: string;
          staff_id: string;
          structure_snapshot: NonNullable<Json>;
          total_deductions: number;
          unpaid_days?: number;
        };
        Update: {
          advance_recovery?: number;
          base_pay?: number;
          bonus?: number;
          canteen_id?: string;
          esi_employee?: number;
          esi_employer?: number;
          gross_pay?: number;
          id?: string;
          month_days?: number;
          net_pay?: number;
          other_deductions?: number;
          overtime_hours?: number;
          overtime_pay?: number;
          paid_leave_days?: number;
          paid_on?: string | null;
          pf_employee?: number;
          pf_employer?: number;
          present_days?: number;
          run_id?: string;
          staff_id?: string;
          structure_snapshot?: NonNullable<Json>;
          total_deductions?: number;
          unpaid_days?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'payslips_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payslips_run_id_fkey';
            columns: ['run_id'];
            isOneToOne: false;
            referencedRelation: 'payroll_runs';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payslips_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          canteen_id: string | null;
          created_at: string;
          email: string;
          id: string;
          is_active: boolean;
          legacy_id: string | null;
          name: string;
          role: Database['public']['Enums']['user_role'];
          username: string;
        };
        ComputedFields: never;
        Insert: {
          canteen_id?: string | null;
          created_at?: string;
          email: string;
          id: string;
          is_active?: boolean;
          legacy_id?: string | null;
          name: string;
          role: Database['public']['Enums']['user_role'];
          username: string;
        };
        Update: {
          canteen_id?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          is_active?: boolean;
          legacy_id?: string | null;
          name?: string;
          role?: Database['public']['Enums']['user_role'];
          username?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
        ];
      };
      salary_structures: {
        Row: {
          base_salary: number;
          day_basis: string;
          effective_from: string;
          esi_applicable: boolean;
          fixed_days: number | null;
          id: string;
          overtime_rate_hour: number;
          pf_applicable: boolean;
          staff_id: string;
        };
        ComputedFields: never;
        Insert: {
          base_salary: number;
          day_basis?: string;
          effective_from: string;
          esi_applicable?: boolean;
          fixed_days?: number | null;
          id?: string;
          overtime_rate_hour?: number;
          pf_applicable?: boolean;
          staff_id: string;
        };
        Update: {
          base_salary?: number;
          day_basis?: string;
          effective_from?: string;
          esi_applicable?: boolean;
          fixed_days?: number | null;
          id?: string;
          overtime_rate_hour?: number;
          pf_applicable?: boolean;
          staff_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'salary_structures_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
      sale_items: {
        Row: {
          id: string;
          item_id: string;
          quantity: number;
          sale_id: string;
          total_price: number | null;
          unit_price: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          item_id: string;
          quantity: number;
          sale_id: string;
          total_price?: never;
          unit_price: number;
        };
        Update: {
          id?: string;
          item_id?: string;
          quantity?: number;
          sale_id?: string;
          total_price?: never;
          unit_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'sale_items_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sale_items_sale_id_fkey';
            columns: ['sale_id'];
            isOneToOne: false;
            referencedRelation: 'sales';
            referencedColumns: ['id'];
          },
        ];
      };
      sales: {
        Row: {
          business_date: string;
          canteen_id: string;
          cash_amount: number;
          created_at: string;
          created_by: string;
          description: string | null;
          id: string;
          next_day_adjustment: number;
          next_day_reason: string | null;
          online_amount: number;
          other_amount: number;
          previous_day_adjustment: number;
          previous_day_reason: string | null;
          total_amount: number;
          updated_at: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_date?: string;
          canteen_id: string;
          cash_amount?: number;
          created_at?: string;
          created_by: string;
          description?: string | null;
          id?: string;
          next_day_adjustment?: number;
          next_day_reason?: string | null;
          online_amount?: number;
          other_amount?: number;
          previous_day_adjustment?: number;
          previous_day_reason?: string | null;
          total_amount: number;
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          business_date?: string;
          canteen_id?: string;
          cash_amount?: number;
          created_at?: string;
          created_by?: string;
          description?: string | null;
          id?: string;
          next_day_adjustment?: number;
          next_day_reason?: string | null;
          online_amount?: number;
          other_amount?: number;
          previous_day_adjustment?: number;
          previous_day_reason?: string | null;
          total_amount?: number;
          updated_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'sales_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_verified_by_fkey';
            columns: ['verified_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      shifts: {
        Row: {
          canteen_id: string | null;
          end_time: string;
          grace_minutes: number | null;
          id: string;
          is_active: boolean;
          name: string;
          start_time: string;
        };
        ComputedFields: never;
        Insert: {
          canteen_id?: string | null;
          end_time: string;
          grace_minutes?: number | null;
          id?: string;
          is_active?: boolean;
          name: string;
          start_time: string;
        };
        Update: {
          canteen_id?: string | null;
          end_time?: string;
          grace_minutes?: number | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          start_time?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shifts_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
        ];
      };
      staff: {
        Row: {
          canteen_id: string;
          created_at: string;
          designation: string | null;
          employee_code: string;
          id: string;
          is_active: boolean;
          joined_on: string;
          left_on: string | null;
          name: string;
          phone: string | null;
          shift_id: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          canteen_id: string;
          created_at?: string;
          designation?: string | null;
          employee_code: string;
          id?: string;
          is_active?: boolean;
          joined_on: string;
          left_on?: string | null;
          name: string;
          phone?: string | null;
          shift_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          canteen_id?: string;
          created_at?: string;
          designation?: string | null;
          employee_code?: string;
          id?: string;
          is_active?: boolean;
          joined_on?: string;
          left_on?: string | null;
          name?: string;
          phone?: string | null;
          shift_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_shift_id_fkey';
            columns: ['shift_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      staff_transfers: {
        Row: {
          created_by: string | null;
          effective_on: string;
          from_canteen_id: string | null;
          id: string;
          staff_id: string;
          to_canteen_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_by?: string | null;
          effective_on: string;
          from_canteen_id?: string | null;
          id?: string;
          staff_id: string;
          to_canteen_id: string;
        };
        Update: {
          created_by?: string | null;
          effective_on?: string;
          from_canteen_id?: string | null;
          id?: string;
          staff_id?: string;
          to_canteen_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_transfers_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_transfers_from_canteen_id_fkey';
            columns: ['from_canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_transfers_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_transfers_to_canteen_id_fkey';
            columns: ['to_canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
        ];
      };
      statutory_rules: {
        Row: {
          code: string;
          effective_from: string;
          employee_rate: number;
          employer_rate: number;
          id: string;
          wage_ceiling: number | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          effective_from: string;
          employee_rate: number;
          employer_rate: number;
          id?: string;
          wage_ceiling?: number | null;
        };
        Update: {
          code?: string;
          effective_from?: string;
          employee_rate?: number;
          employer_rate?: number;
          id?: string;
          wage_ceiling?: number | null;
        };
        Relationships: [];
      };
      stock: {
        Row: {
          canteen_id: string;
          item_id: string;
          quantity: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          canteen_id: string;
          item_id: string;
          quantity?: number;
          updated_at?: string;
        };
        Update: {
          canteen_id?: string;
          item_id?: string;
          quantity?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
        ];
      };
      stock_history: {
        Row: {
          adjusted_stock: number;
          adjustment_description: string;
          business_date: string;
          canteen_id: string;
          closing_stock: number;
          item_id: string;
          opening_stock: number;
          received_stock: number;
          sold_stock: number;
        };
        ComputedFields: never;
        Insert: {
          adjusted_stock?: number;
          adjustment_description?: string;
          business_date: string;
          canteen_id: string;
          closing_stock: number;
          item_id: string;
          opening_stock: number;
          received_stock?: number;
          sold_stock?: number;
        };
        Update: {
          adjusted_stock?: number;
          adjustment_description?: string;
          business_date?: string;
          canteen_id?: string;
          closing_stock?: number;
          item_id?: string;
          opening_stock?: number;
          received_stock?: number;
          sold_stock?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_history_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_history_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
        ];
      };
      stock_movements: {
        Row: {
          business_date: string;
          canteen_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          item_id: string;
          kind: Database['public']['Enums']['movement_kind'];
          note: string | null;
          quantity: number;
          ref_id: string | null;
          ref_table: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_date?: string;
          canteen_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          item_id: string;
          kind: Database['public']['Enums']['movement_kind'];
          note?: string | null;
          quantity: number;
          ref_id?: string | null;
          ref_table?: string | null;
        };
        Update: {
          business_date?: string;
          canteen_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          item_id?: string;
          kind?: Database['public']['Enums']['movement_kind'];
          note?: string | null;
          quantity?: number;
          ref_id?: string | null;
          ref_table?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_movements_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
        ];
      };
      supplies: {
        Row: {
          business_date: string;
          created_at: string;
          created_by: string;
          from_canteen_id: string;
          id: string;
          to_canteen_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_date?: string;
          created_at?: string;
          created_by: string;
          from_canteen_id: string;
          id?: string;
          to_canteen_id: string;
        };
        Update: {
          business_date?: string;
          created_at?: string;
          created_by?: string;
          from_canteen_id?: string;
          id?: string;
          to_canteen_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'supplies_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'supplies_from_canteen_id_fkey';
            columns: ['from_canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'supplies_to_canteen_id_fkey';
            columns: ['to_canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
        ];
      };
      supply_items: {
        Row: {
          batch_id: string;
          created_at: string;
          created_by: string;
          id: string;
          item_id: string;
          quantity: number;
          reversed_item_id: string | null;
          supply_id: string;
          unit_price: number;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string;
          created_at?: string;
          created_by: string;
          id?: string;
          item_id: string;
          quantity: number;
          reversed_item_id?: string | null;
          supply_id: string;
          unit_price: number;
        };
        Update: {
          batch_id?: string;
          created_at?: string;
          created_by?: string;
          id?: string;
          item_id?: string;
          quantity?: number;
          reversed_item_id?: string | null;
          supply_id?: string;
          unit_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'supply_items_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'supply_items_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'supply_items_reversed_item_id_fkey';
            columns: ['reversed_item_id'];
            isOneToOne: false;
            referencedRelation: 'supply_items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'supply_items_supply_id_fkey';
            columns: ['supply_id'];
            isOneToOne: false;
            referencedRelation: 'supplies';
            referencedColumns: ['id'];
          },
        ];
      };
      units: {
        Row: {
          abbreviation: string;
          description: string | null;
          id: string;
          is_active: boolean;
          legacy_id: string | null;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          abbreviation: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          legacy_id?: string | null;
          name: string;
        };
        Update: {
          abbreviation?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          legacy_id?: string | null;
          name?: string;
        };
        Relationships: [];
      };
      worker_job_runs: {
        Row: {
          job_name: string;
          locked_until: string;
          owner_id: string;
          slot: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          job_name: string;
          locked_until: string;
          owner_id: string;
          slot: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          job_name?: string;
          locked_until?: string;
          owner_id?: string;
          slot?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      canteen_day_productivity: {
        Row: {
          business_date: string;
          canteen_id: string;
          sales_per_staff: number | null;
          staff_present: number;
          total_amount: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'sales_canteen_id_fkey';
            columns: ['canteen_id'];
            isOneToOne: false;
            referencedRelation: 'canteens';
            referencedColumns: ['id'];
          },
        ];
      };
      staff_month_stats: {
        Row: {
          absent_days: number;
          attendance_pct: number | null;
          half_days: number;
          late_count: number;
          late_minutes: number;
          leave_days: number;
          month: string | null;
          overtime_minutes: number;
          present_days: number;
          punctuality_pct: number | null;
          staff_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'attendance_staff_id_fkey';
            columns: ['staff_id'];
            isOneToOne: false;
            referencedRelation: 'staff';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Functions: {
      acquire_worker_job_lock: {
        Args: { p_job_name: string; p_owner: string; p_slot: string; p_ttl_seconds?: number };
        Returns: boolean;
      };
      adjust_stock: {
        Args: {
          p_canteen_id: string;
          p_description: string;
          p_item_id: string;
          p_new_quantity: number;
        };
        Returns: Json;
      };
      admin_upsert_attendance: {
        Args: {
          p_business_date: string;
          p_canteen_id: string;
          p_check_in?: string;
          p_check_out?: string;
          p_leave_type_id?: string;
          p_note?: string;
          p_overtime_minutes?: number;
          p_staff_id: string;
          p_status: Database['public']['Enums']['attendance_status'];
        };
        Returns: Json;
      };
      app_canteen: { Args: Record<PropertyKey, never>; Returns: string };
      app_role: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['Enums']['user_role'];
      };
      assert_canteen_open: { Args: { cid: string }; Returns: undefined };
      bulk_allocate_leave_for_year: {
        Args: { p_canteen_id?: string; p_overwrite?: boolean; p_year: number };
        Returns: Json;
      };
      bulk_mark_attendance: {
        Args: {
          p_canteen_id: string;
          p_dates: string[];
          p_leave_type_id?: string;
          p_note?: string;
          p_overwrite?: boolean;
          p_staff_ids?: string[];
          p_status: Database['public']['Enums']['attendance_status'];
        };
        Returns: Json;
      };
      business_date_of: { Args: { ts?: string }; Returns: string };
      can_access_canteen: { Args: { p_canteen_id: string }; Returns: boolean };
      complete_worker_job_lock: {
        Args: { p_job_name: string; p_slot: string; p_status?: string };
        Returns: undefined;
      };
      create_advance: {
        Args: {
          p_amount: number;
          p_given_on: string;
          p_note?: string;
          p_recovery_per_month: number;
          p_staff_id: string;
        };
        Returns: Json;
      };
      create_or_update_sale: {
        Args: {
          p_canteen_id: string;
          p_cash?: number;
          p_description?: string;
          p_items: Json;
          p_online?: number;
          p_other?: number;
          p_prev_adjustment?: number;
          p_prev_reason?: string;
        };
        Returns: Json;
      };
      create_supply: { Args: { p_from: string; p_items: Json; p_to: string }; Returns: Json };
      delete_holiday: { Args: { p_id: string }; Returns: Json };
      delete_payslip_line: { Args: { p_line_id: string }; Returns: Json };
      delete_salary_structure: { Args: { p_id: string }; Returns: Json };
      evaluate_alerts_now: { Args: Record<PropertyKey, never>; Returns: Json };
      execute_clear_all_data: { Args: { p_actor: string; p_request_id: string }; Returns: Json };
      finalize_payroll_run: { Args: { p_run_id: string }; Returns: Json };
      generate_month_attendance: {
        Args: {
          p_canteen_id: string;
          p_mode?: string;
          p_month: string;
          p_overwrite?: boolean;
          p_week_off_days?: number[];
        };
        Returns: Json;
      };
      generate_payroll_run: { Args: { p_canteen_id?: string; p_month: string }; Returns: Json };
      get_advances_overview: {
        Args: { p_canteen_id?: string; p_staff_id?: string };
        Returns: Json;
      };
      get_attendance_audit_history: {
        Args: { p_canteen_id: string; p_limit?: number; p_month: string; p_staff_id?: string };
        Returns: Json;
      };
      get_canteen_lock_history: { Args: { p_canteen_id: string; p_limit?: number }; Returns: Json };
      get_collection_stats: { Args: Record<PropertyKey, never>; Returns: Json };
      get_decrypted_secret_setting: {
        Args: { p_encryption_key: string; p_key: string };
        Returns: string;
      };
      get_mobile_version_config: { Args: Record<PropertyKey, never>; Returns: Json };
      get_my_payslips: { Args: Record<PropertyKey, never>; Returns: Json };
      get_operational_thresholds: { Args: Record<PropertyKey, never>; Returns: Json };
      get_payroll_run_details: { Args: { p_run_id: string }; Returns: Json };
      get_payslip_detail: { Args: { p_payslip_id: string }; Returns: Json };
      get_profile_labels: {
        Args: { p_ids: string[] };
        Returns: {
          id: string;
          name: string;
          username: string;
        }[];
      };
      get_server_time: { Args: Record<PropertyKey, never>; Returns: Json };
      is_own_staff: { Args: { p_staff_id: string }; Returns: boolean };
      is_staff_in_canteen: { Args: { p_canteen_id: string; p_staff_id: string }; Returns: boolean };
      lock_canteen: { Args: { p_id: string; p_reason?: string }; Returns: Json };
      log_biometric_event: {
        Args: { p_event: string; p_label?: string; p_reason?: string; p_user_id?: string };
        Returns: undefined;
      };
      mark_payslip_paid: { Args: { p_paid_on?: string; p_payslip_id: string }; Returns: Json };
      mark_run_all_paid: { Args: { p_paid_on?: string; p_run_id: string }; Returns: Json };
      preview_clear_all_data: { Args: Record<PropertyKey, never>; Returns: Json };
      preview_purge_old_data: { Args: { p_cutoff_date: string }; Returns: Json };
      purge_old_data: { Args: { p_actor?: string; p_cutoff_date: string }; Returns: Json };
      remove_supply_item: { Args: { p_supply_item_id: string }; Returns: Json };
      reopen_alert: { Args: { p_alert_id: string }; Returns: Json };
      reopen_payroll_run: { Args: { p_reason?: string; p_run_id: string }; Returns: Json };
      resolve_alert: { Args: { p_alert_id: string; p_note?: string }; Returns: Json };
      restore_backup_snapshot: { Args: { p_actor?: string; p_payload: Json }; Returns: Json };
      save_app_settings: {
        Args: { p_encryption_key?: string; p_settings: Json; p_smtp_password?: string };
        Returns: Json;
      };
      save_payslip_line: {
        Args: {
          p_amount: number;
          p_kind: Database['public']['Enums']['line_kind'];
          p_label: string;
          p_line_id?: string;
          p_payslip_id: string;
        };
        Returns: Json;
      };
      set_encrypted_setting: {
        Args: {
          p_description?: string;
          p_encryption_key: string;
          p_key: string;
          p_plaintext: string;
        };
        Returns: undefined;
      };
      setting_text: { Args: { fallback?: string; k: string }; Returns: string };
      snooze_alert: { Args: { p_alert_id: string; p_snooze_hours?: number }; Returns: Json };
      transfer_staff: {
        Args: {
          p_effective_on: string;
          p_new_shift_id?: string;
          p_staff_id: string;
          p_to_canteen_id: string;
        };
        Returns: Json;
      };
      unlock_all_locked_canteens: { Args: { p_reason?: string }; Returns: Json };
      unlock_canteen: { Args: { p_id: string }; Returns: Json };
      update_user_profile: {
        Args: {
          p_canteen_id?: string;
          p_is_active?: boolean;
          p_name: string;
          p_role: Database['public']['Enums']['user_role'];
          p_user_id: string;
        };
        Returns: Json;
      };
      update_verification: {
        Args: { p_adjustment?: number; p_reason?: string; p_sale_id: string };
        Returns: Json;
      };
      upsert_alert_rule: {
        Args: { p_config: Json; p_enabled: boolean; p_key: string; p_notify_email: boolean };
        Returns: Json;
      };
      upsert_canteen: {
        Args: {
          p_contact_number: string;
          p_id?: string;
          p_is_active?: boolean;
          p_location: string;
          p_name: string;
          p_track_stock?: boolean;
          p_type: Database['public']['Enums']['canteen_type'];
        };
        Returns: Json;
      };
      upsert_category: {
        Args: {
          p_description?: string;
          p_id?: string;
          p_is_active?: boolean;
          p_name: string;
          p_stock_mode?: Database['public']['Enums']['stock_mode'];
        };
        Returns: Json;
      };
      upsert_holiday: {
        Args: { p_canteen_id?: string; p_holiday_date: string; p_id?: string; p_name: string };
        Returns: Json;
      };
      upsert_item: {
        Args: {
          p_category_id: string;
          p_description?: string;
          p_id?: string;
          p_is_active?: boolean;
          p_mrp: number;
          p_name: string;
          p_name_hindi?: string;
          p_unit_id: string;
        };
        Returns: Json;
      };
      upsert_leave_allocation: {
        Args: { p_days: number; p_leave_type_id: string; p_staff_id: string; p_year: number };
        Returns: Json;
      };
      upsert_leave_type: {
        Args: {
          p_annual_quota?: number;
          p_id?: string;
          p_is_active?: boolean;
          p_is_paid?: boolean;
          p_name: string;
        };
        Returns: Json;
      };
      upsert_salary_structure: {
        Args: {
          p_base_salary: number;
          p_day_basis?: string;
          p_effective_from: string;
          p_esi_applicable?: boolean;
          p_fixed_days?: number;
          p_id?: string;
          p_overtime_rate_hour?: number;
          p_pf_applicable?: boolean;
          p_staff_id: string;
        };
        Returns: Json;
      };
      upsert_shift: {
        Args: {
          p_canteen_id?: string;
          p_end_time: string;
          p_grace_minutes?: number;
          p_id?: string;
          p_is_active?: boolean;
          p_name: string;
          p_start_time: string;
        };
        Returns: Json;
      };
      upsert_staff: {
        Args: {
          p_canteen_id: string;
          p_designation?: string;
          p_employee_code: string;
          p_id?: string;
          p_is_active?: boolean;
          p_joined_on: string;
          p_left_on?: string;
          p_name: string;
          p_phone?: string;
          p_shift_id?: string;
          p_user_id?: string;
        };
        Returns: Json;
      };
      upsert_statutory_rule: {
        Args: {
          p_code: string;
          p_effective_from?: string;
          p_employee_rate: number;
          p_employer_rate: number;
          p_id?: string;
          p_wage_ceiling?: number;
        };
        Returns: Json;
      };
      upsert_unit: {
        Args: {
          p_abbreviation: string;
          p_description?: string;
          p_id?: string;
          p_is_active?: boolean;
          p_name: string;
        };
        Returns: Json;
      };
      verify_sale: {
        Args: { p_adjustment?: number; p_reason?: string; p_sale_id: string };
        Returns: Json;
      };
    };
    Enums: {
      attendance_status: 'present' | 'absent' | 'half_day' | 'leave' | 'week_off' | 'holiday';
      canteen_type: 'main' | 'sub';
      line_kind: 'earning' | 'deduction';
      movement_kind: 'sale' | 'supply' | 'adjustment' | 'migration_opening';
      payroll_status: 'draft' | 'finalized' | 'paid';
      stock_mode: 'standard' | 'meter';
      user_role: 'manager' | 'admin' | 'super_admin';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      attendance_status: ['present', 'absent', 'half_day', 'leave', 'week_off', 'holiday'],
      canteen_type: ['main', 'sub'],
      line_kind: ['earning', 'deduction'],
      movement_kind: ['sale', 'supply', 'adjustment', 'migration_opening'],
      payroll_status: ['draft', 'finalized', 'paid'],
      stock_mode: ['standard', 'meter'],
      user_role: ['manager', 'admin', 'super_admin'],
    },
  },
} as const;
