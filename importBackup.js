const { readFileSync } = require('fs');
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

function toDate(value) {
  if (!value) return null;
  const idx = value.indexOf('T');
  if (idx > 0) return value.slice(0, idx);
  return value;
}

async function insertMany(table, rows) {
  if (!rows || rows.length === 0) return;
  const chunkSize = 500;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase
      .from(table)
      .upsert(chunk, { onConflict: 'id' });
    if (error) {
      console.error(`Error inserting into ${table}:`, error.message);
      throw error;
    }
  }
}

async function main() {
  try {
    const json = readFileSync('backup_salao_2025-12-23.json', 'utf8');
    const data = JSON.parse(json);
    const collections = data.collections || {};

    const clientes = (collections.clientes || [])
      .map((x) => ({
        id: x && x.id ? x.id : null,
        name: x && x.name ? x.name : null,
        phone: x && x.phone ? x.phone : null,
        birth: x && x.birth ? toDate(x.birth) : null,
        obs: x && x.obs ? x.obs : null,
        created_at: x && x.createdAt ? x.createdAt : null,
      }))
      .filter((x) => x.id);

    const fichas = (collections.fichas || [])
      .map((x) => ({
        id: x && x.id ? x.id : null,
        client_name: x && x.clientName ? x.clientName : null,
        professional_name: x && x.professionalName ? x.professionalName : null,
        date:
          x && x.date
            ? toDate(x.date)
            : x && x.dateTs
            ? toDate(x.dateTs)
            : null,
        date_ts: x && x.dateTs ? x.dateTs : null,
        total: x && typeof x.total === 'number' ? x.total : null,
        obs: x && x.obs ? x.obs : null,
        created_by: x && x.createdBy ? x.createdBy : null,
        creator_email: x && x.creatorEmail ? x.creatorEmail : null,
        created_at: x && x.createdAt ? x.createdAt : null,
        items: x && Array.isArray(x.items) ? x.items : [],
      }))
      .filter((x) => x.id);

    const expenses = (collections.expenses || [])
      .map((x) => ({
        id: x && x.id ? x.id : null,
        date: x && x.date ? toDate(x.date) : null,
        desc: x && x.desc ? x.desc : null,
        category: x && x.category ? x.category : null,
        type: x && x.type ? x.type : null,
        value: x && typeof x.value === 'number' ? x.value : null,
        created_at: x && x.createdAt ? x.createdAt : null,
      }))
      .filter((x) => x.id);

    const estoque = (collections.estoque || [])
      .map((x) => ({
        id: x && x.id ? x.id : null,
        name: x && x.name ? x.name : null,
        category: x && x.category ? x.category : null,
        qty: x && typeof x.qty === 'number' ? x.qty : 0,
        min: x && typeof x.min === 'number' ? x.min : 0,
        created_at: x && x.createdAt ? x.createdAt : null,
      }))
      .filter((x) => x.id);

    const agenda = (collections.agenda || [])
      .map((x) => ({
        id: x && x.id ? x.id : null,
        date: x && x.date ? toDate(x.date) : null,
        time: x && x.time ? x.time : null,
        prof: x && x.prof ? x.prof : null,
        client: x && x.client ? x.client : null,
        services: x && Array.isArray(x.services) ? x.services : [],
        obs: x && x.obs ? x.obs : null,
      }))
      .filter((x) => x.id);

    const fechamentosSemanais = (collections.fechamentosSemanais || [])
      .map((x) => ({
        id: x && x.id ? x.id : null,
        start: x && x.start ? toDate(x.start) : null,
        end: x && x.end ? toDate(x.end) : null,
        gross: x && typeof x.gross === 'number' ? x.gross : null,
        fees: x && typeof x.fees === 'number' ? x.fees : null,
        net: x && typeof x.net === 'number' ? x.net : null,
        paid_to_staff:
          x && typeof x.paidToStaff === 'number' ? x.paidToStaff : null,
        collabs: x && x.collabs ? x.collabs : {},
        products: x && Array.isArray(x.products) ? x.products : [],
        updated_at: x && x.updatedAt ? x.updatedAt : null,
        name: x && x.name ? x.name : null,
      }))
      .filter((x) => x.id);

    const fechamentosMensais = (collections.fechamentosMensais || [])
      .map((x) => ({
        id: x && x.id ? x.id : null,
        start: x && x.start ? toDate(x.start) : null,
        end: x && x.end ? toDate(x.end) : null,
        gross: x && typeof x.gross === 'number' ? x.gross : null,
        fees: x && typeof x.fees === 'number' ? x.fees : null,
        net: x && typeof x.net === 'number' ? x.net : null,
        paid_to_staff:
          x && typeof x.paidToStaff === 'number' ? x.paidToStaff : null,
        collabs: x && x.collabs ? x.collabs : {},
        products: x && Array.isArray(x.products) ? x.products : [],
        updated_at: x && x.updatedAt ? x.updatedAt : null,
        name: x && x.name ? x.name : null,
      }))
      .filter((x) => x.id);

    await insertMany('clientes', clientes);
    await insertMany('fichas', fichas);
    await insertMany('expenses', expenses);
    await insertMany('estoque', estoque);
    await insertMany('agenda', agenda);
    await insertMany('fechamentos_semanais', fechamentosSemanais);
    await insertMany('fechamentos_mensais', fechamentosMensais);

    console.log('Import finished');
  } catch (error) {
    console.error('Error importing backup:', error.message || error);
    process.exit(1);
  }
}

main();
