import { vehicleClass } from './rideMatch.js'
import { supabase } from './supabase.js'

const run = async (query) => {
  const { data, error } = await query
  if (error) throw error
  return data
}
const rpc = (name, args) => run(supabase.rpc(name, args))
const from = (table) => supabase.from(table)

// Account
// The app signs in with a phone number + SMS OTP (components/AuthProvider.jsx).
// The email helpers are kept for a future email account type; no screen uses them.
export const signUp = (email, password, fullName) =>
  run(supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } }))
export const signIn = (email, password) => run(supabase.auth.signInWithPassword({ email, password }))
export const signOut = () => supabase.auth.signOut()
export const getProfile = () => run(from('profiles').select('*').single())
export const updateProfile = (id, fields) => run(from('profiles').update(fields).eq('id', id))

// Rides
// EV types (ev_auto / ev_cab) need the matching backend.sql. If that has not
// been run yet, book_ride answers "Unknown vehicle", so booking is retried with
// the petrol class of the same vehicle (ev_auto → auto) instead of failing.
export const bookRide = async ({ pickup, drop, distanceKm, vehicleType, isShared, tip }) => {
  const args = {
    p_from: pickup.name,
    p_from_lat: pickup.lat,
    p_from_lng: pickup.lng,
    p_to: drop.name,
    p_to_lat: drop.lat,
    p_to_lng: drop.lng,
    p_km: distanceKm,
    p_vehicle: vehicleType,
    p_shared: isShared,
    p_tip: tip,
  }

  try {
    return await rpc('book_ride', args)
  } catch (error) {
    const fallback = vehicleClass(vehicleType)
    if (fallback === vehicleType || !/unknown vehicle/i.test(String(error?.message ?? ''))) {
      throw error
    }
    return rpc('book_ride', { ...args, p_vehicle: fallback })
  }
}
export const getPin = async (rideId) =>
  (await run(from('ride_pins').select('pin').eq('ride_id', rideId).single())).pin
export const getRide = (id) => run(from('rides').select('*').eq('id', id).single())
export const listOpenRides = () =>
  run(from('rides').select('*').eq('status', 'requested').order('created_at', { ascending: false }))
export const listDriverActiveRides = (driverId) =>
  run(
    from('rides')
      .select('*')
      .eq('driver_id', driverId)
      .in('status', ['accepted', 'in_progress'])
      .order('created_at', { ascending: false })
      .limit(1),
  )
export const acceptRide = (id) => rpc('accept_ride', { p_ride: id })
export const startRide = (id, pin) => rpc('start_ride', { p_ride: id, p_pin: pin })
export const completeRide = (id) => rpc('complete_ride', { p_ride: id })
export const cancelRide = (id, reason) => rpc('cancel_ride', { p_ride: id, p_reason: reason })
export const updateLocation = (id, lat, lng, offRoute = false) =>
  rpc('update_location', { p_ride: id, p_lat: lat, p_lng: lng, p_off_route: offRoute })
export const rideHistory = () =>
  run(from('rides').select('*').order('created_at', { ascending: false }).limit(50))

// Driver
// Upsert on user_id so re-submitting the form updates the existing driver row
// instead of failing on the drivers_user_id_key unique constraint.
export const registerDriver = async (name, vehicleNumber, vehicleType) => {
  const { data } = await supabase.auth.getUser()
  if (!data?.user) throw new Error('Sign in first')
  return run(
    from('drivers')
      .upsert(
        {
          user_id: data.user.id,
          name,
          vehicle_number: vehicleNumber,
          vehicle_type: vehicleType,
          approved: true,
          is_online: true,
        },
        { onConflict: 'user_id' },
      )
      .select()
      .maybeSingle(),
  )
}
export const setOnline = (online) => rpc('set_online', { p_online: online })
export const getDriver = (id) => run(from('drivers').select('*').eq('id', id).single())
/** The driver profile owned by the signed-in user, or null. */
export const getMyDriver = async () => {
  const { data } = await supabase.auth.getUser()
  if (!data?.user) return null
  return run(from('drivers').select('*').eq('user_id', data.user.id).maybeSingle())
}

// Extras
export const listPlaces = () => run(from('saved_places').select('*'))
export const savePlace = (place) => run(from('saved_places').insert(place))
export const deletePlace = (id) => run(from('saved_places').delete().eq('id', id))
export const listContacts = () => run(from('emergency_contacts').select('*'))
export const addContact = (name, phone) => run(from('emergency_contacts').insert({ name, phone }))
export const rateRide = (rideId, stars, comment) =>
  run(from('ratings').insert({ ride_id: rideId, stars, comment }))
export const sendMessage = (rideId, body) => run(from('messages').insert({ ride_id: rideId, body }))
export const listMessages = (rideId) =>
  run(from('messages').select('*').eq('ride_id', rideId).order('created_at'))
export const raiseAlert = (rideId, alertType, lat, lng, message) =>
  run(from('safety_alerts').insert({ ride_id: rideId, alert_type: alertType, lat, lng, message }))
export const raiseSos = (rideId, lat, lng) =>
  raiseAlert(rideId, 'sos', lat, lng, 'SOS pressed')
export const openTicket = (subject, body, rideId = null) =>
  run(from('support_tickets').insert({ subject, body, ride_id: rideId }))

/** Turns a PostgREST/Postgres error into something a rider can act on. */
export function describeApiError(error) {
  if (!error) return 'Something went wrong. Please try again.'

  const code = String(error.code ?? '')
  const message = String(error.message ?? '')

  if (code === '42501' || /permission denied/i.test(message)) {
    return 'Supabase refused the query. Run supabase/backend.sql in the SQL editor to apply the grants and policies.'
  }
  if (code === 'PGRST202' || /could not find the function|function .* does not exist/i.test(message)) {
    return 'The Blitzee backend functions are missing. Run supabase/backend.sql in the SQL editor.'
  }
  if (code === 'PGRST116') {
    return 'That record is not visible to this account.'
  }

  return message || 'Something went wrong. Please try again.'
}
// Active Rides, Driver History, Live Chat & Direct Call Contacts
export const listRiderActiveRides = async () => {
  const { data } = await supabase.auth.getUser()
  if (!data?.user) return []
  const rows = await run(
    from('rides')
      .select('*')
      .in('status', ['requested', 'accepted', 'in_progress'])
      .order('created_at', { ascending: false })
      .limit(20),
  )
  return (rows ?? [])
    .filter((ride) => (ride.rider_id ?? ride.user_id) === data.user.id)
    .slice(0, 1)
}

export const listDriverRideHistory = (driverId) =>
  run(
    from('rides')
      .select('*')
      .eq('driver_id', driverId)
      .in('status', ['completed', 'cancelled'])
      .order('created_at', { ascending: false })
      .limit(30),
  )

export const fetchRideMessages = (rideId) =>
  run(
    from('ride_messages')
      .select('*')
      .eq('ride_id', rideId)
      .order('created_at', { ascending: true }),
  )

export const sendRideMessage = async ({ rideId, senderRole, senderName, body }) => {
  const text = String(body ?? '').trim()
  if (!text) return null
  const { data } = await supabase.auth.getUser()
  if (!data?.user) throw new Error('Sign in required to send messages')
  return run(
    from('ride_messages')
      .insert({
        ride_id: rideId,
        sender_id: data.user.id,
        sender_role: senderRole,
        sender_name: senderName || (senderRole === 'driver' ? 'Driver' : 'Rider'),
        body: text,
      })
      .select()
      .single(),
  )
}

export const subscribeRideMessages = (rideId, onInsert) => {
  const channel = supabase
    .channel(`ride-chat-${rideId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'ride_messages',
        filter: `ride_id=eq.${rideId}`,
      },
      (payload) => {
        if (payload?.new) onInsert(payload.new)
      },
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}

export const upsertRideContact = async (rideId, role, phone) => {
  const cleaned = String(phone ?? '').trim()
  if (!rideId || !cleaned) return null
  const { data } = await supabase.auth.getUser()
  if (!data?.user) return null
  return run(
    from('ride_contacts').upsert(
      {
        ride_id: rideId,
        role,
        user_id: data.user.id,
        phone: cleaned,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'ride_id,role' },
    ),
  )
}

export const fetchRideContacts = (rideId) =>
  run(from('ride_contacts').select('*').eq('ride_id', rideId))

export const subscribeRideContacts = (rideId, onChange) => {
  const channel = supabase
    .channel(`ride-contacts-${rideId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'ride_contacts',
        filter: `ride_id=eq.${rideId}`,
      },
      (payload) => {
        if (payload?.new) onChange(payload.new)
      },
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}