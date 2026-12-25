-- Seed data for GLA Canteen v2 local development & initial setup

-- 1. Default application settings
insert into public.app_settings (key, value, description) values
  ('timezone',                    '"Asia/Kolkata"', 'Business timezone'),
  ('business_day_cutoff_hours',   '2',              'Hours after midnight that still belong to the previous business day'),
  ('auto_unlock_enabled',         'true',           'Run the automatic daily unlock'),
  ('auto_unlock_time',            '"02:00"',        'Local time (HH:MM) when locked canteens unlock'),
  ('payment_tolerance',           '0.01',           'Allowed difference between payment split and total'),
  ('history_default_days',        '30',             'Default days shown in stock/supply history'),
  ('low_stock_threshold',         '20',             'Low stock warning'),
  ('critical_stock_threshold',    '5',              'Critical stock warning'),
  ('backup_enabled',              'true',           'Run scheduled backups'),
  ('backup_time',                 '"05:00"',        'Local time of the daily backup'),
  ('backup_retention_days',       '30',             'Days of backups to keep'),
  ('backup_recipients',           '[]',             'Email recipients for backups'),
  ('smtp_host',                   '""',             'SMTP host'),
  ('smtp_port',                   '587',            'SMTP port'),
  ('smtp_user',                   '""',             'SMTP username'),
  ('attendance_edit_window_days', '2',              'Days a manager can edit past attendance'),
  ('late_grace_minutes',          '10',             'Default grace before a check-in counts as late'),
  ('mobile_min_version',                    '"5.0.0"',        'Force-update gate'),
  ('mobile_current_version',                '"5.0.3"',        'Latest mobile version'),
  ('biometric_login_enabled',               'true',           'Allow fingerprint / Face ID quick unlock on mobile'),
  ('biometric_lock_timeout_minutes',        '5',              'Minutes in background before mobile requires biometric unlock (0 = always)'),
  ('biometric_allowed_roles',               '["manager","admin","super_admin"]', 'Roles allowed to enroll and use biometric unlock on mobile'),
  ('payroll_unmarked_attendance_mode',      '"block"',        'Behavior when finalizing payroll with unmarked attendance days: block or warn'),
  ('require_second_super_admin_for_clear',  'true',           'Require a second distinct super_admin approval before clearing operational data')
on conflict (key) do nothing;

-- 2. Canteens (1 main with track_stock=false, 2 sub with track_stock=true)
insert into public.canteens (id, name, type, location, contact_number, track_stock) values
  ('10000000-0000-0000-0000-000000000001', 'Main Central Canteen', 'main', 'Academic Block Central', '+91-9000000001', false),
  ('10000000-0000-0000-0000-000000000002', 'Block A Sub Canteen',  'sub',  'Academic Block A',       '+91-9000000002', true),
  ('10000000-0000-0000-0000-000000000003', 'Hostel Sub Canteen',   'sub',  'Hostel Complex',         '+91-9000000003', true)
on conflict (id) do nothing;

-- 3. Categories (including one 'meter' category for machine/vending items)
insert into public.categories (id, name, description, stock_mode) values
  ('20000000-0000-0000-0000-000000000001', 'Beverages',          'Hot and cold drinks',                       'standard'),
  ('20000000-0000-0000-0000-000000000002', 'Snacks',             'Fresh and fried snacks',                    'standard'),
  ('20000000-0000-0000-0000-000000000003', 'Packaged Goods',     'Chips, biscuits, and bottled items',        'standard'),
  ('20000000-0000-0000-0000-000000000004', 'Vending & Machines', 'Meter-tracked beverage vending machines',   'meter')
on conflict (name) do nothing;

-- 4. Units
insert into public.units (id, name, abbreviation, description) values
  ('30000000-0000-0000-0000-000000000001', 'Piece',    'pcs', 'Individual unit count'),
  ('30000000-0000-0000-0000-000000000002', 'Plate',    'plt', 'Single serving plate'),
  ('30000000-0000-0000-0000-000000000003', 'Cup',      'cup', 'Standard beverage cup'),
  ('30000000-0000-0000-0000-000000000004', 'Bottle',   'btl', 'Bottled beverage'),
  ('30000000-0000-0000-0000-000000000005', 'Packet',   'pkt', 'Sealed retail packet')
on conflict (name) do nothing;

-- 5. Items (10 items across standard and meter categories)
insert into public.items (id, name, name_hindi, description, category_id, unit_id, mrp) values
  ('40000000-0000-0000-0000-000000000001', 'Masala Tea',          'मसाला चाय',       'Freshly brewed masala chai',             '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', 10.00),
  ('40000000-0000-0000-0000-000000000002', 'Cold Coffee',         'कोल्ड कॉफी',     'Chilled blended coffee',                 '20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', 35.00),
  ('40000000-0000-0000-0000-000000000003', 'Mineral Water 1L',    'मिनरल वाटर',     'Packaged drinking water 1L',             '20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000004', 20.00),
  ('40000000-0000-0000-0000-000000000004', 'Samosa',              'समोसा',          'Crispy potato samosa',                   '20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 15.00),
  ('40000000-0000-0000-0000-000000000005', 'Bread Pakora',        'ब्रेड पकोड़ा',    'Stuffed gram-flour fried bread pakora',  '20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 20.00),
  ('40000000-0000-0000-0000-000000000006', 'Aloo Patties',        'आलू पैटीज',       'Baked puff pastry',                      '20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 25.00),
  ('40000000-0000-0000-0000-000000000007', 'Chole Bhature',       'छोले भटूरे',     'Two bhature with spiced chickpeas',      '20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', 60.00),
  ('40000000-0000-0000-0000-000000000008', 'Salted Chips 50g',    'चिप्स',          'Packaged potato chips',                  '20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000005', 20.00),
  ('40000000-0000-0000-0000-000000000009', 'Biscuit Pack',        'बिस्किट',        'Cream biscuit packet',                   '20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000005', 10.00),
  ('40000000-0000-0000-0000-000000000010', 'Vending Coffee Cup',  'वेंडिंग कॉफी',   'Meter-counted espresso/coffee dispenser', '20000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000003', 15.00)
on conflict (id) do nothing;

-- 6. Leave types
insert into public.leave_types (id, name, is_paid, annual_quota) values
  ('50000000-0000-0000-0000-000000000001', 'Casual', true,  12.0),
  ('50000000-0000-0000-0000-000000000002', 'Sick',   true,  10.0),
  ('50000000-0000-0000-0000-000000000003', 'Unpaid', false,  0.0)
on conflict (name) do nothing;

-- 7. Shifts (2 standard shifts usable across all canteens)
insert into public.shifts (id, name, start_time, end_time, grace_minutes, canteen_id) values
  ('60000000-0000-0000-0000-000000000001', 'Morning Shift', '07:00:00', '15:00:00', 10, null),
  ('60000000-0000-0000-0000-000000000002', 'Evening Shift', '14:00:00', '22:00:00', 10, null)
on conflict (id) do nothing;

-- 8. Statutory rules (PLACEHOLDERS — verify rates & wage ceilings with your accountant!)
insert into public.statutory_rules (id, code, employee_rate, employer_rate, wage_ceiling, effective_from) values
  -- PLACEHOLDER: PF statutory contribution rates & wage ceiling — verify with accountant before production
  ('70000000-0000-0000-0000-000000000001', 'PF',  12.000, 12.000, 15000.00, '2026-01-01'),
  -- PLACEHOLDER: ESI statutory contribution rates & wage ceiling — verify with accountant before production
  ('70000000-0000-0000-0000-000000000002', 'ESI',  0.750,  3.250, 21000.00, '2026-01-01')
on conflict (code, effective_from) do nothing;

-- 9. Default alert rules
insert into public.alert_rules (key, enabled, config, notify_email) values
  ('late_count_month', true, '{"max_late": 5}'::jsonb, false),
  ('absent_streak',    true, '{"min_streak": 3}'::jsonb, false),
  ('overtime_spike',   true, '{"max_overtime_minutes": 1800}'::jsonb, false),
  ('advance_ratio',    true, '{"max_ratio": 0.5}'::jsonb, false)
on conflict (key) do nothing;

-- 10. Sample holidays calendar entries
insert into public.holidays (id, holiday_date, name, canteen_id) values
  ('80000000-0000-0000-0000-000000000001', '2026-01-26', 'Republic Day', null),
  ('80000000-0000-0000-0000-000000000002', '2026-08-15', 'Independence Day', null),
  ('80000000-0000-0000-0000-000000000003', '2026-10-02', 'Gandhi Jayanti', null),
  ('80000000-0000-0000-0000-000000000004', '2026-12-25', 'Christmas Day', null)
on conflict do nothing;
