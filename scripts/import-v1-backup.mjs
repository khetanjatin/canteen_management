import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanteenServiceClient } from '../packages/shared/dist/index.js';

const INTERNAL_EMAIL_DOMAIN = 'users.glacanteen.local';
const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const CHUNK_SIZE = 500;

function unwrapOid(val) {
  if (!val) return null;
  if (typeof val === 'object' && '__type' in val && val.__type === 'ObjectId') {
    return String(val.value);
  }
  return String(val);
}

function unwrapDate(val) {
  if (!val) return null;
  if (typeof val === 'object' && '__type' in val && val.__type === 'Date') {
    return String(val.value);
  }
  return String(val);
}

function toIstBusinessDate(isoStr) {
  const ms = Date.parse(isoStr);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid date value: ${isoStr}`);
  }
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function deterministicUuid(namespace, key) {
  const hex = createHash('sha256').update(`v1:${namespace}:${key}`).digest('hex').slice(0, 32);
  const chars = hex.split('');
  chars[12] = '4';
  const variant = (parseInt(chars[16], 16) & 0x3) | 0x8;
  chars[16] = variant.toString(16);
  const s = chars.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

function normalizeUsername(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9._-]/g, '');
  if (clean.length < 3 || clean.length > 32) {
    throw new Error(`Invalid normalized username from "${raw}" -> "${clean}"`);
  }
  return clean;
}

function sqlStr(val) {
  if (val === null || val === undefined) return 'null';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function sqlNum(val) {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) throw new Error(`Invalid numeric value: ${val}`);
  return String(n);
}

function sqlBool(val) {
  return val ? 'true' : 'false';
}

function round2(val) {
  return Math.round(Number(val) * 100) / 100;
}

function round3(val) {
  return Math.round(Number(val) * 1000) / 1000;
}

function pushInsertBatches(out, table, cols, rows) {
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const slice = rows.slice(i, i + CHUNK_SIZE);
    out.push(`insert into ${table} (${cols.join(', ')}) values`);
    out.push(slice.map((r) => `  (${r.join(', ')})`).join(',\n') + ';');
  }
}

async function main() {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const backupArg = process.argv[2] || 'backup_canteen-management_2026-12-24T13-01-49-683Z.json';
  const backupPath = path.resolve(rootDir, backupArg);
  const scratchSqlPath = process.argv[3]
    ? path.resolve(rootDir, process.argv[3])
    : path.join(rootDir, '.tmp-v1-import.sql');

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  }

  console.log(`Reading backup: ${backupPath}`);
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  const col = backup.collections;

  const supabase = createCanteenServiceClient({ supabaseUrl, serviceRoleKey });

  console.log('Clearing prior sample operational data...');
  const cleanupSql = `
begin;
alter table public.canteens disable trigger user;
alter table public.profiles disable trigger user;
alter table public.items disable trigger user;
alter table public.categories disable trigger user;
alter table public.units disable trigger user;
alter table public.supplies disable trigger user;
alter table public.supply_items disable trigger user;
alter table public.sales disable trigger user;
alter table public.sale_items disable trigger user;
alter table public.stock disable trigger user;
alter table public.stock_history disable trigger user;
alter table public.stock_movements disable trigger user;

delete from public.sale_items;
delete from public.sales;
delete from public.supply_items;
delete from public.supplies;
delete from public.stock_movements;
delete from public.stock_history;
delete from public.stock;
delete from public.attendance;
delete from public.leave_allocations;
delete from public.payslip_lines;
delete from public.advance_recoveries;
delete from public.payslips;
delete from public.payroll_runs;
delete from public.advances;
delete from public.salary_structures;
delete from public.staff_transfers;
delete from public.alerts;
delete from public.staff;
delete from public.holidays;
delete from public.backup_runs;
delete from public.clear_data_requests;
delete from public.audit_log;
update public.shifts set canteen_id = null where canteen_id is not null;
delete from public.items;
delete from public.categories;
delete from public.units;
delete from public.profiles where username <> 'superadmin';
delete from public.canteens;

alter table public.canteens enable trigger user;
alter table public.profiles enable trigger user;
alter table public.items enable trigger user;
alter table public.categories enable trigger user;
alter table public.units enable trigger user;
alter table public.supplies enable trigger user;
alter table public.supply_items enable trigger user;
alter table public.sales enable trigger user;
alter table public.sale_items enable trigger user;
alter table public.stock enable trigger user;
alter table public.stock_history enable trigger user;
alter table public.stock_movements enable trigger user;
commit;
`;
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_V2',
      'psql',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'postgres',
      '-d',
      'postgres',
    ],
    { input: Buffer.from(cleanupSql, 'utf8'), stdio: ['pipe', 'inherit', 'inherit'] },
  );

  // 1. Reconcile Auth users via Supabase Admin API (preserve V2 `superadmin` login)
  console.log('Syncing Supabase Auth users...');
  const { data: listed, error: listErr } = await supabase.auth.admin.listUsers({ perPage: 500 });
  if (listErr) throw listErr;

  const superadminAuth = listed.users.find(
    (u) => u.email?.toLowerCase() === `superadmin@${INTERNAL_EMAIL_DOMAIN}`,
  );
  const preserveIds = new Set(superadminAuth ? [superadminAuth.id] : []);

  for (const authUser of listed.users) {
    if (!preserveIds.has(authUser.id)) {
      const { error: delErr } = await supabase.auth.admin.deleteUser(authUser.id);
      if (delErr) {
        throw new Error(`Failed deleting prior auth user ${authUser.email}: ${delErr.message}`);
      }
    }
  }

  const userMap = new Map();
  const preparedUsers = [];
  for (const u of col.users) {
    const oid = unwrapOid(u._id);
    const username = normalizeUsername(u.username);
    const internalEmail = `${username}@${INTERNAL_EMAIL_DOMAIN}`;
    const tempPassword = `V1Import#${oid.slice(-8)}!`;

    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email: internalEmail,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { username, name: String(u.name || username).trim() },
    });
    if (createErr || !created.user) {
      throw new Error(`Failed creating auth user ${username}: ${createErr?.message}`);
    }

    userMap.set(oid, created.user.id);
    preparedUsers.push({
      oid,
      id: created.user.id,
      username,
      name: String(u.name || username).trim(),
      email: internalEmail,
      role: u.role,
      canteenOid: unwrapOid(u.canteen_id),
      passwordHash: String(u.password || ''),
      createdAt: unwrapDate(u.created_at) || new Date().toISOString(),
    });
  }

  // 2. Build deterministic ID maps for domain records
  const canteenMap = new Map();
  for (const c of col.canteens) {
    const oid = unwrapOid(c._id);
    canteenMap.set(oid, deterministicUuid('canteen', oid));
  }

  const categoryMap = new Map();
  const meterCategoryOids = new Set();
  for (const cat of col.categories) {
    const oid = unwrapOid(cat._id);
    categoryMap.set(oid, deterministicUuid('category', oid));
    if (String(cat.name || '').toUpperCase() === 'MACHINE DRINK') {
      meterCategoryOids.add(oid);
    }
  }

  const unitMap = new Map();
  for (const u of col.units) {
    const oid = unwrapOid(u._id);
    unitMap.set(oid, deterministicUuid('unit', oid));
  }

  const itemMap = new Map();
  const meterItemOids = new Set();
  for (const it of col.items) {
    const oid = unwrapOid(it._id);
    const catOid = unwrapOid(it.category);
    itemMap.set(oid, deterministicUuid('item', oid));
    if (meterCategoryOids.has(catOid)) {
      meterItemOids.add(oid);
    }
  }

  const mainCanteenOids = new Set(
    col.canteens.filter((c) => c.type === 'main').map((c) => unwrapOid(c._id)),
  );

  // 3. Build SQL script inside a single transaction
  const sql = [];
  sql.push('begin;');

  const triggerTables = [
    'canteens',
    'profiles',
    'categories',
    'units',
    'items',
    'supplies',
    'supply_items',
    'sales',
    'sale_items',
    'stock',
    'stock_history',
    'stock_movements',
  ];
  for (const t of triggerTables) {
    sql.push(`alter table public.${t} disable trigger user;`);
  }

  // Preserve V1 bcrypt password hashes in auth.users
  for (const u of preparedUsers) {
    if (u.passwordHash.startsWith('$2')) {
      sql.push(
        `update auth.users set encrypted_password = ${sqlStr(u.passwordHash)} where id = ${sqlStr(u.id)};`,
      );
    }
  }

  // Canteens (insert with locked_by = null first, then link locked_by after profiles)
  pushInsertBatches(
    sql,
    'public.canteens',
    [
      'id',
      'name',
      'type',
      'location',
      'contact_number',
      'track_stock',
      'is_active',
      'is_locked',
      'locked_at',
      'locked_by',
      'lock_reason',
      'legacy_id',
      'created_at',
      'updated_at',
    ],
    col.canteens.map((c) => {
      const oid = unwrapOid(c._id);
      return [
        sqlStr(canteenMap.get(oid)),
        sqlStr(String(c.name || '').trim()),
        sqlStr(c.type),
        sqlStr(String(c.location || '').trim() || '-'),
        sqlStr(String(c.contact_number || '').trim() || '0000000000'),
        sqlBool(c.type !== 'main'),
        'true',
        sqlBool(Boolean(c.is_locked)),
        sqlStr(unwrapDate(c.locked_at)),
        'null',
        sqlStr(c.lock_reason ?? null),
        sqlStr(oid),
        sqlStr(unwrapDate(c.created_at) || new Date().toISOString()),
        sqlStr(unwrapDate(c.updated_at) || unwrapDate(c.created_at) || new Date().toISOString()),
      ];
    }),
  );

  // Profiles
  pushInsertBatches(
    sql,
    'public.profiles',
    [
      'id',
      'username',
      'name',
      'email',
      'role',
      'canteen_id',
      'is_active',
      'legacy_id',
      'created_at',
    ],
    preparedUsers.map((u) => [
      sqlStr(u.id),
      sqlStr(u.username),
      sqlStr(u.name),
      sqlStr(u.email),
      sqlStr(u.role),
      u.role === 'manager' && u.canteenOid ? sqlStr(canteenMap.get(u.canteenOid)) : 'null',
      'true',
      sqlStr(u.oid),
      sqlStr(u.createdAt),
    ]),
  );

  // Link canteens.locked_by now that profiles exist
  for (const c of col.canteens) {
    const lockedByOid = unwrapOid(c.locked_by);
    if (lockedByOid && userMap.has(lockedByOid)) {
      sql.push(
        `update public.canteens set locked_by = ${sqlStr(userMap.get(lockedByOid))} where id = ${sqlStr(canteenMap.get(unwrapOid(c._id)))};`,
      );
    }
  }

  // Categories
  pushInsertBatches(
    sql,
    'public.categories',
    ['id', 'name', 'description', 'stock_mode', 'is_active', 'legacy_id'],
    col.categories.map((cat) => {
      const oid = unwrapOid(cat._id);
      const stockMode = meterCategoryOids.has(oid) ? 'meter' : 'standard';
      return [
        sqlStr(categoryMap.get(oid)),
        sqlStr(String(cat.name || '').trim()),
        sqlStr(cat.description ? String(cat.description) : null),
        sqlStr(stockMode),
        sqlBool(cat.is_active !== false),
        sqlStr(oid),
      ];
    }),
  );

  // Units
  pushInsertBatches(
    sql,
    'public.units',
    ['id', 'name', 'abbreviation', 'description', 'is_active', 'legacy_id'],
    col.units.map((u) => {
      const oid = unwrapOid(u._id);
      return [
        sqlStr(unitMap.get(oid)),
        sqlStr(String(u.name || '').trim()),
        sqlStr(String(u.abbreviation || '').trim()),
        sqlStr(u.description ? String(u.description) : null),
        sqlBool(u.is_active !== false),
        sqlStr(oid),
      ];
    }),
  );

  // Items
  pushInsertBatches(
    sql,
    'public.items',
    [
      'id',
      'name',
      'name_hindi',
      'description',
      'category_id',
      'unit_id',
      'mrp',
      'is_active',
      'legacy_id',
      'created_at',
    ],
    col.items.map((it) => {
      const oid = unwrapOid(it._id);
      return [
        sqlStr(itemMap.get(oid)),
        sqlStr(String(it.name || '').trim()),
        sqlStr(it.name_hindi ? String(it.name_hindi).trim() : null),
        sqlStr(it.description ? String(it.description).trim() : null),
        sqlStr(categoryMap.get(unwrapOid(it.category))),
        sqlStr(unitMap.get(unwrapOid(it.unit))),
        sqlNum(round2(it.mrp)),
        sqlBool(it.is_active !== false),
        sqlStr(oid),
        sqlStr(unwrapDate(it.created_at) || new Date().toISOString()),
      ];
    }),
  );

  // Supplies
  const supplyMap = new Map();
  const supplyMetaByOid = new Map();
  const supplyRows = [];
  for (const s of col.supplies) {
    const oid = unwrapOid(s._id);
    const id = deterministicUuid('supply', oid);
    const businessDate = toIstBusinessDate(unwrapDate(s.date));
    const fromOid = unwrapOid(s.from_canteen_id);
    const toOid = unwrapOid(s.to_canteen_id);
    const createdByOid = unwrapOid(s.created_by);
    const createdAt = unwrapDate(s.created_at) || unwrapDate(s.date);
    supplyMap.set(oid, id);
    supplyMetaByOid.set(oid, {
      id,
      businessDate,
      fromOid,
      toOid,
      createdByOid,
      createdAt,
    });
    supplyRows.push([
      sqlStr(id),
      sqlStr(canteenMap.get(fromOid)),
      sqlStr(canteenMap.get(toOid)),
      sqlStr(businessDate),
      sqlStr(userMap.get(createdByOid)),
      sqlStr(createdAt),
    ]);
  }
  pushInsertBatches(
    sql,
    'public.supplies',
    ['id', 'from_canteen_id', 'to_canteen_id', 'business_date', 'created_by', 'created_at'],
    supplyRows,
  );

  // Supply Items (skip orphan supply_items whose parent supply was deleted in V1)
  const supplyItemRows = [];
  const movementRows = [];
  let skippedOrphanSupplyItems = 0;

  for (const si of col.supplyitems) {
    const supOid = unwrapOid(si.supply_id);
    const parent = supplyMetaByOid.get(supOid);
    if (!parent) {
      skippedOrphanSupplyItems++;
      continue;
    }

    const oid = unwrapOid(si._id);
    const id = deterministicUuid('supply_item', oid);
    const itemOid = unwrapOid(si.item_id);
    const createdByOid = unwrapOid(si.created_by) || parent.createdByOid;
    const createdAt = unwrapDate(si.created_at) || parent.createdAt;
    const secondBucket = String(createdAt).slice(0, 19);
    const batchId = deterministicUuid('supply_batch', `${supOid}:${createdByOid}:${secondBucket}`);
    const qty = round3(si.quantity);
    const price = round2(si.unit_price);

    supplyItemRows.push([
      sqlStr(id),
      sqlStr(parent.id),
      sqlStr(batchId),
      sqlStr(itemMap.get(itemOid)),
      sqlNum(qty),
      sqlNum(price),
      sqlStr(userMap.get(createdByOid)),
      sqlStr(createdAt),
    ]);

    if (!mainCanteenOids.has(parent.toOid)) {
      movementRows.push([
        sqlStr(deterministicUuid('mov_sup', oid)),
        sqlStr(canteenMap.get(parent.toOid)),
        sqlStr(itemMap.get(itemOid)),
        sqlStr(parent.businessDate),
        sqlStr('supply'),
        sqlNum(qty),
        sqlStr('supply_items'),
        sqlStr(id),
        'null',
        sqlStr(userMap.get(createdByOid)),
        sqlStr(createdAt),
      ]);
    }
  }
  pushInsertBatches(
    sql,
    'public.supply_items',
    [
      'id',
      'supply_id',
      'batch_id',
      'item_id',
      'quantity',
      'unit_price',
      'created_by',
      'created_at',
    ],
    supplyItemRows,
  );

  // Sales
  const saleMap = new Map();
  const saleMetaByOid = new Map();
  const saleRows = [];
  for (const s of col.sales) {
    const oid = unwrapOid(s._id);
    const id = deterministicUuid('sale', oid);
    const canteenOid = unwrapOid(s.canteen_id);
    const businessDate = toIstBusinessDate(unwrapDate(s.date));
    const createdByOid = unwrapOid(s.created_by);
    const verifiedByOid = unwrapOid(s.verified_by);
    const createdAt = unwrapDate(s.created_at) || unwrapDate(s.date);
    const updatedAt = unwrapDate(s.updated_at) || createdAt;
    saleMap.set(oid, id);
    saleMetaByOid.set(oid, {
      id,
      canteenOid,
      businessDate,
      createdByOid,
      createdAt,
    });
    saleRows.push([
      sqlStr(id),
      sqlStr(canteenMap.get(canteenOid)),
      sqlStr(businessDate),
      sqlNum(round2(s.total_amount)),
      sqlNum(round2(s.cash_amount ?? 0)),
      sqlNum(round2(s.online_amount ?? 0)),
      sqlNum(round2(s.other_amount ?? 0)),
      sqlStr(s.description ? String(s.description).slice(0, 500) : null),
      sqlNum(round2(s.previous_day_adjustment ?? 0)),
      sqlStr(s.previous_day_reason ?? null),
      sqlNum(round2(s.next_day_adjustment ?? 0)),
      sqlStr(s.next_day_reason ?? null),
      verifiedByOid && userMap.has(verifiedByOid) ? sqlStr(userMap.get(verifiedByOid)) : 'null',
      sqlStr(unwrapDate(s.verified_at)),
      sqlStr(userMap.get(createdByOid)),
      sqlStr(createdAt),
      sqlStr(updatedAt),
    ]);
  }
  pushInsertBatches(
    sql,
    'public.sales',
    [
      'id',
      'canteen_id',
      'business_date',
      'total_amount',
      'cash_amount',
      'online_amount',
      'other_amount',
      'description',
      'previous_day_adjustment',
      'previous_day_reason',
      'next_day_adjustment',
      'next_day_reason',
      'verified_by',
      'verified_at',
      'created_by',
      'created_at',
      'updated_at',
    ],
    saleRows,
  );

  // Sale Items (skip orphan sale_items whose parent sale was deleted in V1)
  const saleItemRows = [];
  let skippedOrphanSaleItems = 0;

  for (const si of col.saleitems) {
    const saleOid = unwrapOid(si.sale_id);
    const parent = saleMetaByOid.get(saleOid);
    if (!parent) {
      skippedOrphanSaleItems++;
      continue;
    }

    const oid = unwrapOid(si._id);
    const id = deterministicUuid('sale_item', oid);
    const itemOid = unwrapOid(si.item_id);
    const qty = round3(si.quantity);
    const price = round2(si.unit_price);

    saleItemRows.push([
      sqlStr(id),
      sqlStr(parent.id),
      sqlStr(itemMap.get(itemOid)),
      sqlNum(qty),
      sqlNum(price),
    ]);

    if (!mainCanteenOids.has(parent.canteenOid)) {
      const sign = meterItemOids.has(itemOid) ? 1 : -1;
      movementRows.push([
        sqlStr(deterministicUuid('mov_sale', oid)),
        sqlStr(canteenMap.get(parent.canteenOid)),
        sqlStr(itemMap.get(itemOid)),
        sqlStr(parent.businessDate),
        sqlStr('sale'),
        sqlNum(round3(sign * qty)),
        sqlStr('sale_items'),
        sqlStr(id),
        'null',
        sqlStr(userMap.get(parent.createdByOid)),
        sqlStr(unwrapDate(si.created_at) || parent.createdAt),
      ]);
    }
  }
  pushInsertBatches(
    sql,
    'public.sale_items',
    ['id', 'sale_id', 'item_id', 'quantity', 'unit_price'],
    saleItemRows,
  );

  // Stock
  pushInsertBatches(
    sql,
    'public.stock',
    ['canteen_id', 'item_id', 'quantity', 'updated_at'],
    col.stocks.map((st) => [
      sqlStr(canteenMap.get(unwrapOid(st.canteen_id))),
      sqlStr(itemMap.get(unwrapOid(st.item_id))),
      sqlNum(round3(st.quantity)),
      sqlStr(unwrapDate(st.updated_at) || new Date().toISOString()),
    ]),
  );

  // Stock History (merge same IST date collisions chronologically)
  const sortedHist = [...col.stockhistories].sort((a, b) => {
    const ca = unwrapDate(a.created_at) || unwrapDate(a.date);
    const cb = unwrapDate(b.created_at) || unwrapDate(b.date);
    return ca.localeCompare(cb);
  });

  const mergedHist = new Map();
  for (const sh of sortedHist) {
    const canteenOid = unwrapOid(sh.canteen_id);
    const itemOid = unwrapOid(sh.item_id);
    const bDate = toIstBusinessDate(unwrapDate(sh.date));
    const key = `${canteenOid}|${itemOid}|${bDate}`;
    const note = String(sh.adjustment_description || '').trim();
    const adj = round3(sh.adjusted_stock ?? 0);
    const existing = mergedHist.get(key);

    if (!existing) {
      mergedHist.set(key, {
        canteenOid,
        itemOid,
        businessDate: bDate,
        opening: round3(sh.opening_stock),
        received: round3(sh.received_stock),
        sold: round3(sh.sold_stock),
        adjusted: adj,
        closing: round3(sh.closing_stock),
        notes: note ? [note] : [],
        createdAt: unwrapDate(sh.created_at) || unwrapDate(sh.date),
      });
    } else {
      existing.received = round3(existing.received + Number(sh.received_stock || 0));
      existing.sold = round3(existing.sold + Number(sh.sold_stock || 0));
      existing.adjusted = round3(existing.adjusted + adj);
      existing.closing = round3(sh.closing_stock);
      if (note && !existing.notes.includes(note)) {
        existing.notes.push(note);
      }
    }
  }

  const stockHistoryRows = [];
  for (const h of mergedHist.values()) {
    stockHistoryRows.push([
      sqlStr(canteenMap.get(h.canteenOid)),
      sqlStr(itemMap.get(h.itemOid)),
      sqlStr(h.businessDate),
      sqlNum(h.opening),
      sqlNum(h.received),
      sqlNum(h.sold),
      sqlNum(h.adjusted),
      sqlNum(h.closing),
      sqlStr(h.notes.join('; ')),
    ]);

    if (h.adjusted !== 0 && !mainCanteenOids.has(h.canteenOid)) {
      movementRows.push([
        sqlStr(deterministicUuid('mov_adj', `${h.canteenOid}:${h.itemOid}:${h.businessDate}`)),
        sqlStr(canteenMap.get(h.canteenOid)),
        sqlStr(itemMap.get(h.itemOid)),
        sqlStr(h.businessDate),
        sqlStr('adjustment'),
        sqlNum(h.adjusted),
        'null',
        'null',
        sqlStr(h.notes.join('; ') || 'Imported V1 stock adjustment'),
        'null',
        sqlStr(h.createdAt),
      ]);
    }
  }

  pushInsertBatches(
    sql,
    'public.stock_history',
    [
      'canteen_id',
      'item_id',
      'business_date',
      'opening_stock',
      'received_stock',
      'sold_stock',
      'adjusted_stock',
      'closing_stock',
      'adjustment_description',
    ],
    stockHistoryRows,
  );

  // Stock Movements (ledger trail matching imported supplies, sales, and adjustments)
  pushInsertBatches(
    sql,
    'public.stock_movements',
    [
      'id',
      'canteen_id',
      'item_id',
      'business_date',
      'kind',
      'quantity',
      'ref_table',
      'ref_id',
      'note',
      'created_by',
      'created_at',
    ],
    movementRows,
  );

  for (const t of triggerTables) {
    sql.push(`alter table public.${t} enable trigger user;`);
  }

  sql.push('commit;');

  fs.writeFileSync(scratchSqlPath, sql.join('\n'), 'utf8');
  console.log(
    `Generated SQL (${(fs.statSync(scratchSqlPath).size / (1024 * 1024)).toFixed(2)} MB)`,
  );
  console.log('Executing transactional import against local Postgres container...');

  const sqlBytes = fs.readFileSync(scratchSqlPath);
  try {
    execFileSync(
      'docker',
      [
        'exec',
        '-i',
        'supabase_db_V2',
        'psql',
        '-v',
        'ON_ERROR_STOP=1',
        '-U',
        'postgres',
        '-d',
        'postgres',
      ],
      { input: sqlBytes, stdio: ['pipe', 'inherit', 'inherit'] },
    );
  } finally {
    fs.rmSync(scratchSqlPath, { force: true });
  }

  console.log('\nImport complete! Summary:');
  console.log({
    usersImported: preparedUsers.length,
    canteensImported: col.canteens.length,
    categoriesImported: col.categories.length,
    unitsImported: col.units.length,
    itemsImported: col.items.length,
    suppliesImported: supplyRows.length,
    supplyItemsImported: supplyItemRows.length,
    skippedOrphanSupplyItems,
    salesImported: saleRows.length,
    saleItemsImported: saleItemRows.length,
    skippedOrphanSaleItems,
    stockRowsImported: col.stocks.length,
    stockHistoryMergedRows: stockHistoryRows.length,
    stockMovementsImported: movementRows.length,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
