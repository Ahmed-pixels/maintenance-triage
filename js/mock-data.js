/* =====================================================================
   mock-data.js — Realistic SAMPLE data for the demo (not real people)
   ---------------------------------------------------------------------
   The shapes follow the MySQL schema in the SDD (section 6.2), written in
   camelCase for JavaScript (snake_case column shown in comments).
   Demo passwords are kept in plain text ONLY because this is a browser
   prototype. The real back end stores bcrypt hashes (NFR-09).
   ===================================================================== */

window.MOCK_SEED = (function () {
  "use strict";

  /* categories (category_id, category_name) */
  const categories = [
    { id: 1, name: "Plumbing",               icon: "droplet",     hint: "Leaks, taps, toilets, drains, water heater" },
    { id: 2, name: "Electrical",             icon: "zap",         hint: "Lights, sockets, switches, loss of power" },
    { id: 3, name: "Heating & Cooling",      icon: "thermometer", hint: "Air conditioner, heater, thermostat" },
    { id: 4, name: "Appliances",             icon: "appliance",   hint: "Fridge, oven, washing machine, dishwasher" },
    { id: 5, name: "Doors, Windows & Locks", icon: "key",         hint: "Doors, locks, keys, windows" },
    { id: 6, name: "General Repairs",        icon: "hammer",      hint: "Walls, ceilings, floors, cupboards" },
    { id: 7, name: "Pest Control",           icon: "bug",         hint: "Insects, mice, other pests" },
    /* "Other": nothing matches automatically — the Property Manager chooses
       any Technician (an extension to the SDD assignment rule). */
    { id: 8, name: "Other",                  icon: "help",        hint: "Something that is not on this list", managerAssigns: true }
  ];

  /* users (user_id, username, password_hash*, email, role, is_active, ...) */
  const DEMO_PASSWORD = "demo1234";
  const u = (id, username, fullName, role, extra) => Object.assign({
    id, username, password: DEMO_PASSWORD, fullName, role,
    email: username + "@demo.mapleCourt.example".toLowerCase(),
    isActive: true, failedLoginCount: 0, lockedUntil: null
  }, extra || {});

  const users = [
    // Tenants
    u(101, "margaret", "Margaret Collins", "Tenant", { unit: "Apartment 4B" }),
    u(102, "harold",   "Harold Bennett",   "Tenant", { unit: "Apartment 2A" }),
    u(103, "fatima",   "Fatima Al-Harbi",  "Tenant", { unit: "Apartment 7C" }),
    u(104, "robert",   "Robert Chen",      "Tenant", { unit: "Apartment 1D" }),
    // Technicians
    u(201, "james",  "James Okafor",     "Technician"),
    u(202, "khalid", "Khalid Al-Otaibi", "Technician"),
    u(203, "maria",  "Maria Santos",     "Technician"),
    u(204, "yusuf",  "Yusuf Rahman",     "Technician"),
    u(205, "daniel", "Daniel Park",      "Technician"),
    u(206, "noura",  "Noura Al-Qahtani", "Technician"),
    u(207, "tom",    "Tom Fischer",      "Technician"),
    u(208, "ali",    "Ali Hassan",       "Technician"),
    // Property Manager
    u(301, "sarah", "Sarah Mitchell", "Property Manager")
  ];

  /* technician_profiles (technician_id, category_id).
     Note: no Technician handles "Pest Control" — this shows the documented
     alternate flow where a request stays Submitted and unassigned. */
  const technicianProfiles = [
    { technicianId: 201, categoryId: 1 },
    { technicianId: 202, categoryId: 1 },
    { technicianId: 203, categoryId: 2 },
    { technicianId: 204, categoryId: 2 },
    { technicianId: 205, categoryId: 3 },
    { technicianId: 206, categoryId: 4 },
    { technicianId: 207, categoryId: 5 },
    { technicianId: 208, categoryId: 6 }
  ];

  /* ---- Sample photos: simple illustrations (SVG) so the demo works offline ---- */
  const svg = (body) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560">' + body +
    '<rect x="20" y="20" width="190" height="44" rx="22" fill="#0b1f3a" opacity=".85"/>' +
    '<text x="115" y="49" font-family="Arial" font-size="20" font-weight="700" fill="#fff" text-anchor="middle">Sample photo</text></svg>');

  const photos = {
    sinkLeak: svg(
      '<rect width="800" height="560" fill="#e9eef5"/>' +
      '<rect x="0" y="0" width="800" height="150" fill="#c9d6e6"/>' +
      '<rect x="80" y="150" width="640" height="330" rx="10" fill="#f6efe2" stroke="#b9a27a" stroke-width="6"/>' +
      '<rect x="110" y="180" width="270" height="270" rx="8" fill="#efe3cc"/><rect x="420" y="180" width="270" height="270" rx="8" fill="#efe3cc"/>' +
      '<path d="M400 150 v120 q0 40 -40 40 h-60" stroke="#7b8ba3" stroke-width="28" fill="none" stroke-linecap="round"/>' +
      '<circle cx="372" cy="300" r="22" fill="#5e6f88"/>' +
      '<path d="M372 330 q-12 22 0 34 q12 -12 0 -34z" fill="#3b7bc8"/>' +
      '<path d="M352 390 q-10 18 0 28 q10 -10 0 -28z" fill="#3b7bc8"/>' +
      '<ellipse cx="380" cy="500" rx="170" ry="26" fill="#3b7bc8" opacity=".35"/>' +
      '<ellipse cx="380" cy="500" rx="100" ry="14" fill="#3b7bc8" opacity=".45"/>'),
    burntSocket: svg(
      '<rect width="800" height="560" fill="#efe9de"/>' +
      '<rect x="270" y="130" width="260" height="300" rx="28" fill="#fdfcf8" stroke="#cfc6b4" stroke-width="6"/>' +
      '<ellipse cx="400" cy="280" rx="150" ry="130" fill="#3a2a1c" opacity=".18"/>' +
      '<ellipse cx="410" cy="260" rx="90" ry="70" fill="#2b1d12" opacity=".35"/>' +
      '<rect x="345" y="230" width="22" height="60" rx="8" fill="#2b2b2b"/><rect x="433" y="230" width="22" height="60" rx="8" fill="#2b2b2b"/>' +
      '<circle cx="400" cy="345" r="16" fill="#2b2b2b"/>' +
      '<path d="M560 160 l40 -20 M570 200 l50 0 M560 240 l40 20" stroke="#c8281c" stroke-width="8" stroke-linecap="round"/>'),
    ceilingDrip: svg(
      '<rect width="800" height="560" fill="#f1f4f8"/>' +
      '<rect x="0" y="0" width="800" height="230" fill="#e4e9f0"/>' +
      '<path d="M220 40 q80 -30 170 10 q120 40 200 -5 q60 30 40 110 q-40 70 -150 60 q-120 -10 -190 20 q-90 10 -100 -70 q-5 -90 30 -125z" fill="#b99b63" opacity=".45"/>' +
      '<path d="M300 70 q60 -20 120 10 q70 30 120 0 q30 30 10 70 q-60 40 -140 25 q-80 -5 -110 -40z" fill="#9c7c40" opacity=".4"/>' +
      '<circle cx="560" cy="190" r="34" fill="#fff6d6" stroke="#c9b070" stroke-width="5"/>' +
      '<path d="M430 210 q-14 26 0 40 q14 -14 0 -40z" fill="#3b7bc8"/>' +
      '<path d="M430 300 q-12 22 0 34 q12 -12 0 -34z" fill="#3b7bc8"/>' +
      '<path d="M430 380 q-10 18 0 28 q10 -10 0 -28z" fill="#3b7bc8"/>' +
      '<rect x="360" y="460" width="140" height="70" rx="8" fill="#7b8ba3"/><ellipse cx="430" cy="465" rx="70" ry="12" fill="#3b7bc8" opacity=".6"/>')
  };

  /* Sample maintenance requests, replayed through the real mock modules at
     first load so history, assignments and notifications are consistent.
     Times are relative to "now" so the demo always looks current.
       ago:      when it was submitted (hours before now)
       assignAfter: minutes until first assignment (response time)
       byManager:   true if a Property Manager assigned it
       startAfter / resolveAfter: hours after submission
       replace:  Technician reported the item cannot be repaired
       outcome:  "Repaired" or "Replaced" when Resolved
       review:   Tenant's star rating, `after` = hours after it was resolved
       access:   when the technician may visit (addition)
       cancel:   the Tenant cancelled it, `after` = hours after submission */
  const requests = [
    { id: 1001, tenant: 101, cat: 1, loc: "Kitchen — under the sink", urgency: "Medium", safety: false,
      desc: "Water is dripping from the pipe under my kitchen sink. There is a small puddle on the floor every morning.",
      photo: "sinkLeak", tech: 201, ago: 72, assignAfter: 1, startAfter: 20,
      access: { time: "Morning", enter: false, note: "Please ring the bell twice. I am a little hard of hearing." } },
    { id: 1002, tenant: 101, cat: 2, loc: "Bathroom", urgency: "Low", safety: false,
      desc: "The bathroom light flickers and sometimes goes off completely.",
      tech: 203, ago: 290, assignAfter: 1, startAfter: 26, resolveAfter: 29,
      review: { rating: 5, comment: "Maria was quick and polite, and she cleaned up after herself.", after: 3 } },
    { id: 1003, tenant: 101, cat: 3, loc: "Living room", urgency: "High", safety: false,
      desc: "The air conditioner is blowing warm air. It gets very hot in the afternoon.",
      tech: 205, ago: 26, assignAfter: 1,
      access: { time: "Afternoon", enter: true, note: "" } },
    { id: 1004, tenant: 102, cat: 2, loc: "Hallway, near the front door", urgency: "High", safety: true,
      desc: "A wall socket in the hallway made a popping sound and now has a burn mark around it. I have stopped using it.",
      photo: "burntSocket", tech: 204, ago: 5, assignAfter: 1, startAfter: 1 },
    { id: 1005, tenant: 102, cat: 5, loc: "Front door", urgency: "Medium", safety: false,
      desc: "The front door lock is stiff and the key is very hard to turn.",
      tech: 207, ago: 216, assignAfter: 95, byManager: true, startAfter: 22, resolveAfter: 24,
      review: { rating: 4, comment: "The lock works well now. It took a day before someone came.", after: 5 } },
    { id: 1006, tenant: 103, cat: 1, loc: "Bathroom — toilet", urgency: "Medium", safety: false,
      desc: "The toilet keeps running after flushing and will not stop.",
      tech: 202, ago: 50, assignAfter: 1 },
    { id: 1007, tenant: 103, cat: 4, loc: "Kitchen — oven", urgency: "Low", safety: false,
      desc: "The oven does not heat up. The light turns on but it stays cold.",
      tech: 206, ago: 98, assignAfter: 1, startAfter: 30,
      replace: { after: 32, item: "Oven heating element", note: "The heating element has burnt out and cannot be repaired. A new one has been ordered and should arrive in 2–3 days." } },
    { id: 1008, tenant: 104, cat: 1, loc: "Bathroom ceiling", urgency: "High", safety: true,
      desc: "Water is coming through the bathroom ceiling from the flat above. It is dripping near the light fitting.",
      photo: "ceilingDrip", tech: 201, ago: 2, assignAfter: 1,
      access: { time: "Any time", enter: true, note: "I have a small dog. He is friendly." } },
    { id: 1009, tenant: 104, cat: 6, loc: "Bedroom wardrobe", urgency: "Low", safety: false,
      desc: "A wardrobe door has come off its top hinge.",
      tech: 208, ago: 360, assignAfter: 240, byManager: true, startAfter: 48, resolveAfter: 49,
      review: { rating: 5, comment: "Very friendly. Fixed in ten minutes.", after: 2 } },
    { id: 1010, tenant: 104, cat: 7, loc: "Kitchen window", urgency: "Low", safety: false,
      desc: "I have seen small ants coming in near the kitchen window.",
      ago: 23 },
    { id: 1011, tenant: 102, cat: 3, loc: "Bedroom", urgency: "Low", safety: false,
      desc: "The heater thermostat shows the wrong temperature.",
      tech: 205, ago: 480, assignAfter: 1, startAfter: 30, resolveAfter: 50, outcome: "Replaced",
      replace: { after: 30.5, item: "Wall thermostat", note: "The old thermostat is faulty. Fitting a new one tomorrow." },
      review: { rating: 4, comment: "The new thermostat is much easier to read.", after: 6 } },
    { id: 1012, tenant: 103, cat: 2, loc: "Kitchen ceiling light", urgency: "Medium", safety: false,
      desc: "The kitchen ceiling light does not turn on, even with a new bulb.",
      tech: 203, ago: 170, assignAfter: 1, startAfter: 5, resolveAfter: 6,
      review: { rating: 3, comment: "", after: 20 } },
    { id: 1013, tenant: 101, cat: 4, loc: "Laundry area", urgency: "Medium", safety: false,
      desc: "The washing machine shakes very loudly during the spin cycle.",
      tech: 206, ago: 600, assignAfter: 180, byManager: true, startAfter: 26, resolveAfter: 27 },
    { id: 1014, tenant: 102, cat: 6, loc: "Living room wall", urgency: "Medium", safety: false,
      desc: "There is a crack in the living room wall that is slowly getting longer.",
      tech: 208, ago: 75, assignAfter: 1, startAfter: 44 },
    { id: 1015, tenant: 103, cat: 8, loc: "Building entrance — my mailbox", urgency: "Low", safety: false,
      desc: "The door of my mailbox in the entrance hall will not close, so letters can fall out.",
      ago: 6 },
    { id: 1016, tenant: 104, cat: 6, loc: "Balcony door handle", urgency: "Low", safety: false,
      desc: "The balcony door handle is loose and moves when I turn it.",
      tech: 208, ago: 30, assignAfter: 1, cancel: { after: 4, reason: "I fixed it myself", note: "My son tightened the screw." } }
  ];

  return { categories, users, technicianProfiles, photos, requests, DEMO_PASSWORD };
})();
