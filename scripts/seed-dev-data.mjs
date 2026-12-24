import { createPgPool, createPgServiceClient, hashPassword } from '../packages/db/dist/index.js';

function parsePasswordArg(argv) {
  const flag = argv.find((arg) => arg.startsWith('--password='));
  return flag ? flag.slice('--password='.length) : null;
}

const databaseUrl = process.env.DATABASE_URL?.trim();
const devPassword =
  parsePasswordArg(process.argv.slice(2)) || process.env.DEV_SEED_PASSWORD?.trim();

if (!databaseUrl) {
  console.error('Missing DATABASE_URL in environment.');
  process.exit(1);
}

if (!devPassword || devPassword.length < 8) {
  console.error(
    'Provide a password (>= 8 chars) via DEV_SEED_PASSWORD in .env or --password=... flag.',
  );
  process.exit(1);
}

const pool = createPgPool(databaseUrl);
const db = createPgServiceClient(pool);

const CANTEENS = {
  main: '10000000-0000-0000-0000-000000000001',
  blockA: '10000000-0000-0000-0000-000000000002',
  hostel: '10000000-0000-0000-0000-000000000003',
  engBlock: '10000000-0000-0000-0000-000000000004',
};

const ITEMS = {
  tea: '40000000-0000-0000-0000-000000000001',
  coldCoffee: '40000000-0000-0000-0000-000000000002',
  water: '40000000-0000-0000-0000-000000000003',
  samosa: '40000000-0000-0000-0000-000000000004',
  vendingCoffee: '40000000-0000-0000-0000-000000000010',
};

const SHIFTS = {
  morning: '60000000-0000-0000-0000-000000000001',
  evening: '60000000-0000-0000-0000-000000000002',
};

const SAMPLE_USERS = [
  {
    username: 'superadmin',
    name: 'Super Admin',
    role: 'super_admin',
    canteen_id: null,
  },
  {
    username: 'canteen_admin',
    name: 'Ananya Verma (Reviewer)',
    role: 'admin',
    canteen_id: null,
  },
  {
    username: 'block_a_mgr',
    name: 'Ramesh Sharma',
    role: 'manager',
    canteen_id: CANTEENS.blockA,
  },
  {
    username: 'hostel_mgr',
    name: 'Vikram Patel',
    role: 'manager',
    canteen_id: CANTEENS.hostel,
  },
];

async function ensureUser(userSpec) {
  const internalEmail = `${userSpec.username}@users.glacanteen.local`;
  const passwordHash = await hashPassword(devPassword);

  const { data: existingProfile } = await db
    .from('profiles')
    .select('id, username, role')
    .eq('username', userSpec.username)
    .maybeSingle();

  if (existingProfile) {
    await db
      .from('profiles')
      .update({
        name: userSpec.name,
        role: userSpec.role,
        canteen_id: userSpec.canteen_id,
        is_active: true,
      })
      .eq('id', existingProfile.id);

    await pool.query(
      `insert into public.user_credentials (user_id, password_hash, updated_at)
       values ($1, $2, now())
       on conflict (user_id) do update
       set password_hash = excluded.password_hash, updated_at = now()`,
      [existingProfile.id, passwordHash],
    );
    return existingProfile.id;
  }

  const { data: createdProfile, error: profileErr } = await db
    .from('profiles')
    .insert({
      username: userSpec.username,
      name: userSpec.name,
      email: internalEmail,
      role: userSpec.role,
      canteen_id: userSpec.canteen_id,
      is_active: true,
    })
    .select('id')
    .single();

  if (profileErr || !createdProfile) {
    throw new Error(`Failed creating profile ${userSpec.username}: ${profileErr?.message}`);
  }

  await pool.query(`insert into public.user_credentials (user_id, password_hash) values ($1, $2)`, [
    createdProfile.id,
    passwordHash,
  ]);

  return createdProfile.id;
}

async function main() {
  // 1. Ensure extra sample canteen & items exist
  await db.from('canteens').upsert(
    {
      id: CANTEENS.engBlock,
      name: 'Engineering Block Canteen',
      type: 'sub',
      location: 'Engineering Wing B',
      contact_number: '+91-9000000004',
      track_stock: true,
      is_active: true,
    },
    { onConflict: 'id' },
  );

  // 2. Ensure dev users exist
  const userIds = {};
  for (const spec of SAMPLE_USERS) {
    userIds[spec.username] = await ensureUser(spec);
  }

  // 3. Seed sample staff + salary structures
  const sampleStaff = [
    {
      id: 'e1000000-0000-0000-0000-000000000001',
      employee_code: 'EMP-101',
      name: 'Ramesh Sharma',
      phone: '+91-9811000101',
      designation: 'Canteen Supervisor',
      canteen_id: CANTEENS.blockA,
      shift_id: SHIFTS.morning,
      user_id: userIds.block_a_mgr,
      joined_on: '2025-04-01',
      is_active: true,
    },
    {
      id: 'e1000000-0000-0000-0000-000000000002',
      employee_code: 'EMP-102',
      name: 'Suresh Yadav',
      phone: '+91-9811000102',
      designation: 'Counter Cashier',
      canteen_id: CANTEENS.blockA,
      shift_id: SHIFTS.morning,
      user_id: null,
      joined_on: '2025-06-15',
      is_active: true,
    },
    {
      id: 'e1000000-0000-0000-0000-000000000003',
      employee_code: 'EMP-103',
      name: 'Vikram Patel',
      phone: '+91-9811000103',
      designation: 'Hostel Lead',
      canteen_id: CANTEENS.hostel,
      shift_id: SHIFTS.evening,
      user_id: userIds.hostel_mgr,
      joined_on: '2025-03-10',
      is_active: true,
    },
    {
      id: 'e1000000-0000-0000-0000-000000000004',
      employee_code: 'EMP-104',
      name: 'Mohan Verma',
      phone: '+91-9811000104',
      designation: 'Head Cook',
      canteen_id: CANTEENS.main,
      shift_id: SHIFTS.morning,
      user_id: null,
      joined_on: '2024-09-01',
      is_active: true,
    },
  ];

  await db.from('staff').upsert(sampleStaff, { onConflict: 'id' });

  await db.from('salary_structures').upsert(
    [
      {
        id: 'f1000000-0000-0000-0000-000000000001',
        staff_id: sampleStaff[0].id,
        effective_from: '2026-01-01',
        base_salary: 18500,
        overtime_rate_hour: 120,
        pf_applicable: true,
        esi_applicable: true,
        day_basis: 'calendar',
      },
      {
        id: 'f1000000-0000-0000-0000-000000000002',
        staff_id: sampleStaff[1].id,
        effective_from: '2026-01-01',
        base_salary: 13500,
        overtime_rate_hour: 90,
        pf_applicable: true,
        esi_applicable: true,
        day_basis: 'calendar',
      },
      {
        id: 'f1000000-0000-0000-0000-000000000003',
        staff_id: sampleStaff[2].id,
        effective_from: '2026-01-01',
        base_salary: 19000,
        overtime_rate_hour: 125,
        pf_applicable: true,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      {
        id: 'f1000000-0000-0000-0000-000000000004',
        staff_id: sampleStaff[3].id,
        effective_from: '2026-01-01',
        base_salary: 22000,
        overtime_rate_hour: 140,
        pf_applicable: true,
        esi_applicable: false,
        day_basis: 'calendar',
      },
    ],
    { onConflict: 'staff_id,effective_from' },
  );

  // 4. Seed sample supply & sale for today if none exist yet
  const { data: serverTime } = await db.rpc('get_server_time');
  const businessDate = serverTime?.business_date ?? new Date().toISOString().slice(0, 10);

  const { data: existingSupply } = await db
    .from('supplies')
    .select('id')
    .eq('from_canteen_id', CANTEENS.main)
    .eq('to_canteen_id', CANTEENS.blockA)
    .eq('business_date', businessDate)
    .maybeSingle();

  if (!existingSupply) {
    const { data: supplyRow, error: supErr } = await db
      .from('supplies')
      .insert({
        from_canteen_id: CANTEENS.main,
        to_canteen_id: CANTEENS.blockA,
        business_date: businessDate,
        created_by: userIds.superadmin,
      })
      .select('id')
      .single();

    if (!supErr && supplyRow) {
      await db.from('supply_items').insert([
        {
          supply_id: supplyRow.id,
          item_id: ITEMS.tea,
          quantity: 120,
          unit_price: 10,
          created_by: userIds.superadmin,
        },
        {
          supply_id: supplyRow.id,
          item_id: ITEMS.samosa,
          quantity: 18, // lands in 'low' stock range after sale (<= 20)
          unit_price: 15,
          created_by: userIds.superadmin,
        },
        {
          supply_id: supplyRow.id,
          item_id: ITEMS.water,
          quantity: 4, // lands in 'critical' stock range (<= 5)
          unit_price: 20,
          created_by: userIds.superadmin,
        },
      ]);
    }
  }

  // 4b. Seed a sample multi-item sale for Block A today (if none exists yet)
  const { data: existingSale } = await db
    .from('sales')
    .select('id')
    .eq('canteen_id', CANTEENS.blockA)
    .eq('business_date', businessDate)
    .maybeSingle();

  if (!existingSale) {
    const { data: saleRow, error: saleErr } = await db
      .from('sales')
      .insert({
        canteen_id: CANTEENS.blockA,
        business_date: businessDate,
        total_amount: 330, // 20*10 (tea) + 4*15 (samosa) + 4*15 (vending) + 10 (prev_adj) = 330
        cash_amount: 200,
        online_amount: 130,
        other_amount: 0,
        previous_day_adjustment: 10,
        previous_day_reason: 'Rounding carry-forward',
        description: 'Sample daily counter sales',
        created_by: userIds.block_a_mgr,
      })
      .select('id')
      .single();

    if (!saleErr && saleRow) {
      await db.from('sale_items').insert([
        { sale_id: saleRow.id, item_id: ITEMS.tea, quantity: 20, unit_price: 10 },
        { sale_id: saleRow.id, item_id: ITEMS.samosa, quantity: 4, unit_price: 15 },
        { sale_id: saleRow.id, item_id: ITEMS.vendingCoffee, quantity: 4, unit_price: 15 },
      ]);
    }
  }

  // 5. Seed sample lock history if none exists yet on Block A or Hostel
  const { count: lockHistoryCount } = await db
    .from('audit_log')
    .select('*', { count: 'exact', head: true })
    .eq('table_name', 'canteens')
    .in('action', ['LOCK', 'UNLOCK']);

  if (!lockHistoryCount) {
    await db.from('audit_log').insert([
      {
        table_name: 'canteens',
        row_id: CANTEENS.blockA,
        action: 'LOCK',
        old_data: { is_locked: false },
        new_data: { is_locked: true, lock_reason: 'Evening stock verification' },
        actor: userIds.canteen_admin,
      },
      {
        table_name: 'canteens',
        row_id: CANTEENS.blockA,
        action: 'UNLOCK',
        old_data: { is_locked: true, lock_reason: 'Evening stock verification' },
        new_data: { is_locked: false },
        actor: userIds.superadmin,
      },
      {
        table_name: 'canteens',
        row_id: CANTEENS.hostel,
        action: 'LOCK',
        old_data: { is_locked: false },
        new_data: { is_locked: true, lock_reason: 'Verified daily closing audit' },
        actor: userIds.canteen_admin,
      },
    ]);

    await db
      .from('canteens')
      .update({
        is_locked: true,
        locked_at: new Date().toISOString(),
        locked_by: userIds.canteen_admin,
        lock_reason: 'Verified daily closing audit',
      })
      .eq('id', CANTEENS.hostel);
  }

  // 6. Seed sample alerts if none exist
  const { count: alertCount } = await db.from('alerts').select('*', { count: 'exact', head: true });

  if (!alertCount) {
    await db.from('alerts').insert([
      {
        rule_key: 'late_count_month',
        staff_id: sampleStaff[1].id,
        canteen_id: CANTEENS.blockA,
        severity: 'warning',
        message: 'Suresh Yadav has 6 late check-ins this month (threshold: 5).',
        dedupe_key: `late_count_month:${sampleStaff[1].id}:${businessDate.slice(0, 7)}`,
      },
    ]);
  }

  console.log('Seeded local dev users and sample operational data successfully.');
  console.log('Users created/updated:');
  for (const spec of SAMPLE_USERS) {
    console.log(`  - username: ${spec.username} | role: ${spec.role}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => {});
  });
