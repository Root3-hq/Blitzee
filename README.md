# Blitzee — Zero-Cancellation, Eco-First & Safe-Split Ride-Hailing

**Team Root3** · Rack It Up 2026 (Theme 5: Open Innovation)  
**Live App:** [https://blitzee.vercel.app](https://blitzee.vercel.app)

---

## What Blitzee Solves
Urban commuters face last-minute driver cancellations, surge pricing surprises, solo-ride emissions, and safety anxiety when sharing rides. **Blitzee** pairs locked-fare transparency with real-time Supabase dispatch, corridor ride-splitting, EV prioritization, and live guardian safety tracking.

## Key Features
* **EV-First Vehicle Prioritization:** Places **EV Auto** and **EV Cab** at the top of the booking flow with transparent base + per-km rate cards and real-time **CO₂ Saved (kg)** tracking.
* **1.5 km Driver Proximity Dispatch:** Filters incoming ride requests on `/driver` to riders within a **1.5 km** Haversine radius so pickups stay fast and reliable.
* **1.0 km Corridor & En-Route Ride-Splitting:** Matches nearby riders within a **1.0 km** pickup/drop corridor (including vacant-seat en-route joins) and divides fares proportionally by each rider's trip distance (`km`).
* **Women's Safe-Split Shield (`She-Pool`):** Lets riders restrict pool matching to verified female co-riders, masks contact numbers, enforces safe drop-sequence check-ins, and includes a one-tap **Quick SOS** alert.
* **Zero-Cancellation Accountability & Live Safety Link (`/track/:rideId`):** Locks exact pickup, drop-off, and guaranteed payout upfront, enforces a 4-digit start PIN, tracks driver reliability scores, and provides a public live tracking link with OSRM route-deviation alerts.

---

## Quick Judge Test Guide (2-Tab Live Demo)
1. **Open Rider Mode (`/rider`):**
   * Sign in with any 10-digit Indian phone number (e.g., `9196018219`) and demo OTP **`123456`**.
   * Choose **EV Auto** (or **Auto**), toggle **Ride-Split** + **She-Pool**, review the per-km split and **CO₂ Saved**, and click **Book Locked-Fare Ride**.
2. **Open Driver Mode (`/driver`) in a Second / Incognito Window:**
   * Sign in with a different 10-digit number (e.g., `9876543210`) + OTP **`123456`** (or an approved driver account).
   * Toggle **Online**, accept the incoming request, enter the rider's **4-digit PIN** to start the trip, and test **Simulate Driving Along Route** or **Demo: Simulate Off-Route Detour**.
3. **Open Public Guardian Tracking (`/track/:rideId`):**
   * Share or open the live trip URL in a logged-out tab to inspect real-time route progress, **CO₂ Saved**, and route-deviation safety alerts.

---

## Tech Stack
* **Frontend:** React, Vite, Tailwind CSS, Lucide Icons
* **Maps & Routing:** Leaflet, OpenStreetMap, OSRM API
* **Backend & Realtime:** Supabase (PostgreSQL, Row-Level Security, Realtime Subscriptions, Auth)
* **Deployment:** Vercel

---

## Team Root3
* **Aryan Raj**
* **Arjit Kumar**
* **Atharv Yadav**
