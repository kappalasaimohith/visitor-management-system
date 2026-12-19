import 'dotenv/config';
import supabaseAdmin from '../src/supabaseClient.js';

const DEFAULT_PASSWORD = process.env.SEED_USER_PASSWORD || 'Test@1234';

const TEST_USERS = [
  { email: 'resident1@example.com', name: 'Aarav Kumar', phone: '+91 98765 00001', role: 'resident', flat_no: 'R-101', block: 'Tower A', household_name: 'Kumar Family', intercom: '1101' },
  { email: 'resident2@example.com', name: 'Priya Sharma', phone: '+91 98765 00002', role: 'resident', flat_no: 'R-102', block: 'Tower A', household_name: 'Sharma Residence', intercom: '1102' },
  { email: 'resident3@example.com', name: 'Rohan Patel', phone: '+91 98765 00003', role: 'resident', flat_no: 'R-103', block: 'Tower A', household_name: 'Patel Household', intercom: '1103' },
  { email: 'resident4@example.com', name: 'Ananya Nair', phone: '+91 98765 00004', role: 'resident', flat_no: 'R-104', block: 'Tower A', household_name: 'Nair Family', intercom: '1104' },
  { email: 'resident5@example.com', name: 'Vikram Reddy', phone: '+91 98765 00005', role: 'resident', flat_no: 'R-105', block: 'Tower A', household_name: 'Reddy Residence', intercom: '1105' },
  { email: 'resident6@example.com', name: 'Meera Iyer', phone: '+91 98765 00006', role: 'resident', flat_no: 'R-201', block: 'Tower B', household_name: 'Iyer Household', intercom: '2201' },
  { email: 'resident7@example.com', name: 'Kabir Verma', phone: '+91 98765 00007', role: 'resident', flat_no: 'R-202', block: 'Tower B', household_name: 'Verma Family', intercom: '2202' },
  { email: 'resident8@example.com', name: 'Sneha Joshi', phone: '+91 98765 00008', role: 'resident', flat_no: 'R-203', block: 'Tower B', household_name: 'Joshi Residence', intercom: '2203' },
  { email: 'resident9@example.com', name: 'Arjun Mehta', phone: '+91 98765 00009', role: 'resident', flat_no: 'R-204', block: 'Tower B', household_name: 'Mehta Household', intercom: '2204' },
  { email: 'resident10@example.com', name: 'Divya Singh', phone: '+91 98765 00010', role: 'resident', flat_no: 'R-205', block: 'Tower B', household_name: 'Singh Family', intercom: '2205' },
  { email: 'guard1@example.com', name: 'Rajesh Guard', phone: '+91 98765 10001', role: 'guard' },
  { email: 'guard2@example.com', name: 'Suresh Guard', phone: '+91 98765 10002', role: 'guard' },
  { email: 'guard3@example.com', name: 'Manoj Guard', phone: '+91 98765 10003', role: 'guard' },
  { email: 'admin@example.com', name: 'Society Admin', phone: '+91 98765 90001', role: 'admin' },
];

const CARRIERS = ['Amazon', 'Flipkart', 'BlueDart', 'Swiggy Instamart', 'DTDC', 'FedEx', 'Myntra', 'BigBasket', 'Nykaa', 'DHL'];
const GUESTS = ['Anita Verma', 'Karthik Rao', 'Neha Kapoor', 'Siddharth Malhotra', 'Pooja Menon', 'Rahul Bose', 'Kavya Krishnan', 'Nikhil Agarwal', 'Tanvi Deshmukh', 'Varun Nair'];
const HELPERS = ['Lakshmi Devi', 'Raju Driver', 'Sunita Cook', 'Mohan Caretaker', 'Geeta Nanny', 'Kiran Tutor', 'Savita Maid', 'Deepak Chauffeur', 'Asha Help', 'Harish Gardener'];
const SPOUSES = ['Meenakshi Kumar', 'Arjun Sharma', 'Kavita Patel', 'Ramesh Nair', 'Swapna Reddy', 'Karthik Iyer', 'Nisha Verma', 'Vivek Joshi', 'Pooja Mehta', 'Rohan Singh'];
const PARENTS = ['Suresh Kumar', 'Kamala Sharma', 'Harish Patel', 'Lata Nair', 'Narayana Reddy', 'Subramanian Iyer', 'Rajendra Verma', 'Sunanda Joshi', 'Mahesh Mehta', 'Kiran Singh'];

async function seedUsersAndSampleData() {
  const { data: listData, error: listErr } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
  if (listErr) throw listErr;

  const existingByEmail = new Map(
    (listData?.users || []).map((u) => [String(u.email || '').toLowerCase(), u])
  );

  const residents = [];
  const guards = [];
  let adminId = null;

  for (const spec of TEST_USERS) {
    const email = spec.email.toLowerCase();
    const userMetadata = {
      name: spec.name,
      phone: spec.phone,
      role: spec.role,
      ...(spec.flat_no ? { flat_no: spec.flat_no, block: spec.block, household_name: spec.household_name } : {}),
    };

    let authUser = existingByEmail.get(email);
    if (!authUser) {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: DEFAULT_PASSWORD,
        email_confirm: true,
        user_metadata: userMetadata,
      });
      if (error) throw new Error(`createUser ${email} failed: ${error.message}`);
      authUser = data.user;
      console.log(`Created auth user: ${email} (${spec.role})`);
    } else {
      const { data, error } = await supabaseAdmin.auth.admin.updateUserById(authUser.id, {
        password: DEFAULT_PASSWORD,
        email_confirm: true,
        ban_duration: 'none',
        user_metadata: userMetadata,
      });
      if (error) throw new Error(`updateUserById ${email} failed: ${error.message}`);
      authUser = data.user;
      console.log(`Reset password & synced: ${email} (${spec.role})`);
    }

    const { data: existingRow } = await supabaseAdmin
      .from('users')
      .select('id, household_id')
      .eq('id', authUser.id)
      .maybeSingle();

    let householdId = existingRow?.household_id || null;
    if (spec.role === 'resident' && !householdId) {
      const { data: hh, error: hhErr } = await supabaseAdmin
        .from('households')
        .insert([
          {
            name: spec.household_name,
            flat_no: spec.flat_no,
            block: spec.block,
            intercom_ext: spec.intercom,
          },
        ])
        .select('id')
        .single();
      if (hhErr) throw hhErr;
      householdId = hh.id;
    } else if (spec.role === 'resident' && householdId && spec.intercom) {
      await supabaseAdmin.from('households').update({ intercom_ext: spec.intercom }).eq('id', householdId);
    }

    await supabaseAdmin.from('users').upsert(
      [
        {
          id: authUser.id,
          display_name: spec.name,
          email,
          phone: spec.phone,
          household_id: spec.role === 'resident' ? householdId : null,
          role: spec.role,
          roles: [spec.role],
          is_active: true,
        },
      ],
      { onConflict: 'id' }
    );

    if (spec.role === 'resident') residents.push({ id: authUser.id, householdId, name: spec.name });
    else if (spec.role === 'guard') guards.push({ id: authUser.id, name: spec.name });
    else if (spec.role === 'admin') adminId = authUser.id;
  }

  for (let i = 0; i < residents.length; i += 1) {
    const resUser = residents[i];
    const guardActor = guards[i % guards.length]?.id || adminId;
    const carrier = CARRIERS[i % CARRIERS.length];
    const num = i + 1;
    const now = Date.now();

    const { count: memberCount } = await supabaseAdmin
      .from('household_members')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', resUser.householdId);

    if (!memberCount) {
      await supabaseAdmin.from('household_members').insert([
        {
          household_id: resUser.householdId,
          full_name: SPOUSES[i % SPOUSES.length],
          relation: 'Spouse',
          phone: `+91 97100 100${String(num).padStart(2, '0')}`,
          notes: 'Primary co-resident',
          added_by: resUser.id,
        },
        {
          household_id: resUser.householdId,
          full_name: PARENTS[i % PARENTS.length],
          relation: 'Parent',
          phone: `+91 97200 200${String(num).padStart(2, '0')}`,
          notes: 'Emergency contact',
          added_by: resUser.id,
        },
      ]);
    }

    const { data: existingVisitors } = await supabaseAdmin
      .from('visitors')
      .select('status')
      .eq('host_household_id', resUser.householdId);

    const existingStatuses = new Set((existingVisitors || []).map((v) => v.status));
    const toInsertVisitors = [];

    if (!existingStatuses.has('pending')) {
      toInsertVisitors.push({
        name: `${carrier} Courier #${num}`,
        phone: `+91 98100 100${String(num).padStart(2, '0')}`,
        purpose: `${carrier} Package Delivery`,
        visitor_type: 'delivery',
        company: carrier,
        vehicle_no: `KA-01-DL-${1000 + num}`,
        host_household_id: resUser.householdId,
        created_by: guardActor,
        status: 'pending',
        is_walkin: true,
        scheduled_from: new Date(now).toISOString(),
        scheduled_to: new Date(now + 2 * 3600 * 1000).toISOString(),
      });
    }
    if (!existingStatuses.has('approved')) {
      toInsertVisitors.push({
        name: GUESTS[i % GUESTS.length],
        phone: `+91 98200 200${String(num).padStart(2, '0')}`,
        purpose: 'Evening Family Visit',
        visitor_type: 'guest',
        vehicle_no: `KA-05-GV-${2000 + num}`,
        guest_count: num % 2 === 0 ? 2 : 1,
        host_household_id: resUser.householdId,
        created_by: resUser.id,
        status: 'approved',
        is_preapproved: true,
        approved_by: resUser.id,
        approved_at: new Date(now - 30 * 60 * 1000).toISOString(),
        scheduled_from: new Date(now).toISOString(),
        scheduled_to: new Date(now + 6 * 3600 * 1000).toISOString(),
      });
    }
    if (!existingStatuses.has('checked_in')) {
      toInsertVisitors.push({
        name: `Suresh Tech #${num}`,
        phone: `+91 98300 300${String(num).padStart(2, '0')}`,
        purpose: num === 1 ? 'Solar Inverter Inspection' : 'Fiber Internet Setup',
        visitor_type: 'service',
        company: 'Urban Company',
        host_household_id: resUser.householdId,
        created_by: resUser.id,
        status: 'checked_in',
        approved_by: resUser.id,
        approved_at: new Date(now - 3 * 3600 * 1000).toISOString(),
        checked_in_by: guardActor,
        checked_in_at: new Date(now - 150 * 60 * 1000).toISOString(),
        scheduled_from: new Date(now - 3 * 3600 * 1000).toISOString(),
        scheduled_to: new Date(num === 1 ? now - 25 * 60 * 1000 : now + 2 * 3600 * 1000).toISOString(),
      });
    }
    if (!existingStatuses.has('checked_out')) {
      toInsertVisitors.push({
        name: `Ramesh Cab #${num}`,
        phone: `+91 98400 400${String(num).padStart(2, '0')}`,
        purpose: 'Airport Drop Pickup',
        visitor_type: 'cab',
        company: 'Uber',
        vehicle_no: `KA-03-UB-${3000 + num}`,
        host_household_id: resUser.householdId,
        created_by: resUser.id,
        status: 'checked_out',
        approved_by: resUser.id,
        approved_at: new Date(now - 5 * 3600 * 1000).toISOString(),
        checked_in_by: guardActor,
        checked_in_at: new Date(now - 4.5 * 3600 * 1000).toISOString(),
        checked_out_by: guardActor,
        checked_out_at: new Date(now - 4 * 3600 * 1000).toISOString(),
      });
    }
    if (!existingStatuses.has('denied')) {
      toInsertVisitors.push({
        name: `Unscheduled Contractor #${num}`,
        phone: `+91 98500 500${String(num).padStart(2, '0')}`,
        purpose: 'Unrequested interior quote',
        visitor_type: 'contractor',
        host_household_id: resUser.householdId,
        created_by: guardActor,
        status: 'denied',
        is_walkin: true,
        denied_by: resUser.id,
        denied_at: new Date(now - 6 * 3600 * 1000).toISOString(),
        denied_reason: 'Not expected today',
      });
    }

    if (toInsertVisitors.length) {
      await supabaseAdmin.from('visitors').insert(toInsertVisitors);
    }

    const { count: fvCount } = await supabaseAdmin
      .from('frequent_visitors')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', resUser.householdId);

    if (!fvCount) {
      await supabaseAdmin.from('frequent_visitors').insert([
        {
          household_id: resUser.householdId,
          created_by: resUser.id,
          name: HELPERS[i % HELPERS.length],
          phone: `+91 90000 700${String(num).padStart(2, '0')}`,
          visitor_type: 'service',
          purpose: 'Daily Housekeeping',
          company: 'Home Staff',
          is_active: true,
          auto_approve: true,
        },
        {
          household_id: resUser.householdId,
          created_by: resUser.id,
          name: `Raju Driver #${num}`,
          phone: `+91 90000 800${String(num).padStart(2, '0')}`,
          visitor_type: 'cab',
          purpose: 'Family Chauffeur',
          company: 'Personal',
          is_active: num % 2 === 1,
          auto_approve: true,
        },
      ]);
    }

    const { data: existingParcels } = await supabaseAdmin
      .from('parcels')
      .select('status')
      .eq('household_id', resUser.householdId);

    const parcelStatuses = new Set((existingParcels || []).map((p) => p.status));
    if (!parcelStatuses.has('at_gate')) {
      await supabaseAdmin.from('parcels').insert([
        {
          household_id: resUser.householdId,
          recipient_name: resUser.name,
          carrier,
          tracking_no: `TRK-${880000 + num}`,
          parcel_count: 1,
          notes: 'Stored at main gate parcel shelf',
          status: 'at_gate',
          received_by: guardActor,
        },
      ]);
    }
    if (!parcelStatuses.has('collected')) {
      await supabaseAdmin.from('parcels').insert([
        {
          household_id: resUser.householdId,
          recipient_name: resUser.name,
          carrier: 'BlueDart',
          tracking_no: `BD-${990000 + num}`,
          parcel_count: 2,
          notes: 'Signed and collected at reception',
          status: 'collected',
          received_by: guardActor,
          collected_by: resUser.id,
          collected_at: new Date(now - 24 * 3600 * 1000).toISOString(),
        },
      ]);
    }

    const { count: wlCount } = await supabaseAdmin
      .from('watchlist')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', resUser.householdId);

    if (!wlCount) {
      await supabaseAdmin.from('watchlist').insert([
        {
          name: `Unwanted Solicitor #${num}`,
          phone: `+91 91111 222${String(num).padStart(2, '0')}`,
          reason: 'Do not allow unscheduled door-to-door sales visits',
          severity: 'block',
          scope: 'household',
          household_id: resUser.householdId,
          created_by: resUser.id,
          is_active: true,
        },
      ]);
    }

    const { count: incCount } = await supabaseAdmin
      .from('incidents')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', resUser.householdId);

    if (!incCount) {
      await supabaseAdmin.from('incidents').insert([
        {
          title: `Visitor Parking Bay Blocked (Unit ${100 + num})`,
          category: num % 3 === 1 ? 'security' : num % 3 === 2 ? 'maintenance' : 'noise',
          severity: num % 3 === 1 ? 'medium' : 'low',
          description: 'Reported via community security desk.',
          location: `Tower Bay #${num}`,
          household_id: resUser.householdId,
          reported_by: resUser.id,
          status: num % 3 === 1 ? 'open' : num % 3 === 2 ? 'acknowledged' : 'resolved',
          acknowledged_by: num % 3 !== 1 ? guardActor : null,
          acknowledged_at: num % 3 !== 1 ? new Date(now - 45 * 60 * 1000).toISOString() : null,
          resolved_by: num % 3 === 0 ? adminId : null,
          resolved_at: num % 3 === 0 ? new Date(now - 20 * 60 * 1000).toISOString() : null,
          resolution_notes: num % 3 === 0 ? 'Resolved with security patrol.' : null,
        },
      ]);
    }
  }

  console.log(`\nAll ${TEST_USERS.length} test users and URL sample data are ready. Password: ${DEFAULT_PASSWORD}`);
}

seedUsersAndSampleData().catch((err) => {
  console.error('Seed users failed:', err);
  process.exit(1);
});
