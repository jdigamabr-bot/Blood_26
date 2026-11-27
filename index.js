
const PBKDF2_ITERATIONS = 100000;
const SESSION_DAYS = 30;

const headers = {
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store"
};

function response(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, ...extraHeaders }
  });
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function randomToken() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function sha256(value) {
  const result = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );
  return base64url(new Uint8Array(result));
}

async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const result = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256"
    },
    key,
    256
  );

  return base64url(new Uint8Array(result));
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;

  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);

  for (let i = 0; i < length; i++) {
    difference |= (a.charCodeAt(i) || 0) ^
                  (b.charCodeAt(i) || 0);
  }

  return difference === 0;
}

async function readJSON(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function validEmail(email) {
  return typeof email === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    email.length <= 254;
}

function validPhone(phone) {
  return typeof phone === "string" &&
    /^[6-9][0-9]{9}$/.test(phone);
}

function validPassword(password) {
  return typeof password === "string" &&
    password.length >= 12 &&
    password.length <= 128;
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = (env.CORS_ORIGIN || "")
    .split(",")
    .map(value => value.trim())
    .filter(Boolean);

  if (!origin) return {};

  if (!allowed.includes(origin)) {
    return null;
  }

  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin"
  };
}

async function authenticate(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]{30,})$/);

  if (!match) return null;

  const tokenHash = await sha256(match[1]);

  const session = await env.DB.prepare(`
    SELECT
      sessions.id AS session_id,
      sessions.user_id,
      users.full_name,
      users.email,
      users.phone,
      users.role,
      users.account_status
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
      AND sessions.expires_at > ?
      AND users.account_status = 'active'
  `).bind(tokenHash, new Date().toISOString()).first();

  return session || null;
}

async function createSession(userId, env) {
  const token = randomToken();
  const tokenHash = await sha256(token);

  const expires = new Date(
    Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  await env.DB.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, expires_at)
    VALUES (?, ?, ?, ?)
  `).bind(
    crypto.randomUUID(),
    userId,
    tokenHash,
    expires
  ).run();

  return { token, expires };
}

async function register(request, env) {
  const body = await readJSON(request);

  if (!body) {
    return response({ error: "Invalid JSON body" }, 400);
  }

  const fullName = typeof body.full_name === "string"
    ? body.full_name.trim()
    : "";

  const email = typeof body.email === "string"
    ? body.email.trim().toLowerCase()
    : "";

  const phone = typeof body.phone === "string"
    ? body.phone.trim()
    : "";

  const password = body.password;

  if (fullName.length < 2 || fullName.length > 100) {
    return response({ error: "Enter a valid full name" }, 400);
  }

  if (!validEmail(email)) {
    return response({ error: "Enter a valid email address" }, 400);
  }

  if (!validPhone(phone)) {
    return response({
      error: "Enter a valid 10-digit Indian mobile number"
    }, 400);
  }

  if (!validPassword(password)) {
    return response({
      error: "Password must contain 12 to 128 characters"
    }, 400);
  }

  const existing = await env.DB.prepare(`
    SELECT id FROM users WHERE email = ? OR phone = ?
  `).bind(email, phone).first();

  if (existing) {
    return response({
      error: "Email or phone number is already registered"
    }, 409);
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const passwordSalt = base64url(salt);
  const passwordHash = await hashPassword(password, salt);
  const userId = crypto.randomUUID();

  try {
    await env.DB.prepare(`
      INSERT INTO users (
        id, full_name, email, phone,
        password_hash, password_salt, role
      )
      VALUES (?, ?, ?, ?, ?, ?, 'user')
    `).bind(
      userId,
      fullName,
      email,
      phone,
      passwordHash,
      passwordSalt
    ).run();
  } catch (error) {
    return response({
      error: "Registration could not be completed"
    }, 409);
  }

  const session = await createSession(userId, env);

  return response({
    message: "Registration successful",
    user: {
      id: userId,
      full_name: fullName,
      email,
      phone,
      role: "user"
    },
    token: session.token,
    expires_at: session.expires
  }, 201);
}

async function login(request, env) {
  const body = await readJSON(request);

  if (!body ||
      typeof body.email !== "string" ||
      typeof body.password !== "string") {
    return response({ error: "Email and password are required" }, 400);
  }

  const email = body.email.trim().toLowerCase();

  const user = await env.DB.prepare(`
    SELECT
      id, full_name, email, phone,
      password_hash, password_salt, role, account_status
    FROM users
    WHERE email = ?
  `).bind(email).first();

  if (!user || user.account_status !== "active") {
    return response({ error: "Invalid email or password" }, 401);
  }

  let salt;

  try {
    const normalized = user.password_salt
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    const binary = atob(
      normalized + "=".repeat((4 - normalized.length % 4) % 4)
    );

    salt = Uint8Array.from(binary, char => char.charCodeAt(0));
  } catch {
    return response({ error: "Login failed" }, 500);
  }

  const calculatedHash = await hashPassword(body.password, salt);

  if (!safeEqual(calculatedHash, user.password_hash)) {
    return response({ error: "Invalid email or password" }, 401);
  }

  const session = await createSession(user.id, env);

  return response({
    message: "Login successful",
    user: {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role
    },
    token: session.token,
    expires_at: session.expires
  });
}

async function logout(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]{30,})$/);

  if (!match) {
    return response({ error: "Authentication required" }, 401);
  }

  const tokenHash = await sha256(match[1]);

  await env.DB.prepare(`
    DELETE FROM sessions WHERE token_hash = ?
  `).bind(tokenHash).run();

  return response({ message: "Logged out successfully" });
}

async function me(request, env) {
  const user = await authenticate(request, env);

  if (!user) {
    return response({ error: "Invalid or expired session" }, 401);
  }

  return response({
    user: {
      id: user.user_id,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role
    }
  });
}

const BLOOD_GROUPS = [
  "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"
];

function validDate(value) {
  if (value === null || value === "") return true;
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function validLocation(value) {
  return typeof value === "string" &&
    value.trim().length >= 2 &&
    value.trim().length <= 100;
}

async function getDonorProfile(userId, env) {
  return await env.DB.prepare(`
    SELECT
      donors.id,
      donors.user_id,
      users.full_name,
      donors.blood_group,
      donors.city,
      donors.district,
      donors.state,
      donors.pincode,
      donors.last_donation_date,
      donors.available,
      donors.visibility,
      donors.consent_given,
      donors.created_at,
      donors.updated_at
    FROM donors
    JOIN users ON users.id = donors.user_id
    WHERE donors.user_id = ?
  `).bind(userId).first();
}

async function createDonor(request, env) {
  const user = await authenticate(request, env);

  if (!user) {
    return response({ error: "Authentication required" }, 401);
  }

  const body = await readJSON(request);

  if (!body) {
    return response({ error: "Invalid JSON body" }, 400);
  }

  const bloodGroup = body.blood_group;
  const city = typeof body.city === "string" ? body.city.trim() : "";
  const district = typeof body.district === "string" ? body.district.trim() : "";
  const state = typeof body.state === "string" ? body.state.trim() : "";
  const pincode = body.pincode == null ? null : String(body.pincode).trim();
  const lastDonation = body.last_donation_date || null;

  if (!BLOOD_GROUPS.includes(bloodGroup)) {
    return response({ error: "Invalid blood group" }, 400);
  }

  if (!validLocation(city) ||
      !validLocation(district) ||
      !validLocation(state)) {
    return response({ error: "Valid city, district and state are required" }, 400);
  }

  if (pincode && !/^[1-9][0-9]{5}$/.test(pincode)) {
    return response({ error: "Invalid 6-digit pincode" }, 400);
  }

  if (!validDate(lastDonation)) {
    return response({ error: "Invalid last donation date" }, 400);
  }

  if (body.consent_given !== true) {
    return response({
      error: "Donor consent is required to create a donor profile"
    }, 400);
  }

  const existing = await env.DB.prepare(
    "SELECT id FROM donors WHERE user_id = ?"
  ).bind(user.user_id).first();

  if (existing) {
    return response({
      error: "Donor profile already exists. Use profile update."
    }, 409);
  }

  const donorId = crypto.randomUUID();

  try {
    await env.DB.prepare(`
      INSERT INTO donors (
        id, user_id, blood_group, city, district,
        state, pincode, last_donation_date,
        available, visibility, consent_given
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'private', 1)
    `).bind(
      donorId,
      user.user_id,
      bloodGroup,
      city,
      district,
      state,
      pincode,
      lastDonation
    ).run();
  } catch (error) {
    console.error("Donor creation error:", error);
    return response({ error: "Donor profile could not be created" }, 500);
  }

  const donor = await getDonorProfile(user.user_id, env);

  return response({
    message: "Donor profile created. Admin approval is pending.",
    donor
  }, 201);
}

async function myDonorProfile(request, env) {
  const user = await authenticate(request, env);

  if (!user) {
    return response({ error: "Authentication required" }, 401);
  }

  const donor = await getDonorProfile(user.user_id, env);

  if (!donor) {
    return response({ error: "Donor profile not found" }, 404);
  }

  return response({ donor });
}

async function updateDonorProfile(request, env) {
  const user = await authenticate(request, env);

  if (!user) {
    return response({ error: "Authentication required" }, 401);
  }

  const body = await readJSON(request);

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return response({ error: "Invalid JSON body" }, 400);
  }

  const existing = await getDonorProfile(user.user_id, env);

  if (!existing) {
    return response({ error: "Create a donor profile first" }, 404);
  }

  const bloodGroup = body.blood_group ?? existing.blood_group;
  const city = body.city === undefined ? existing.city :
    (typeof body.city === "string" ? body.city.trim() : "");
  const district = body.district === undefined ? existing.district :
    (typeof body.district === "string" ? body.district.trim() : "");
  const state = body.state === undefined ? existing.state :
    (typeof body.state === "string" ? body.state.trim() : "");

  const pincode = body.pincode === undefined
    ? existing.pincode
    : (body.pincode === null || body.pincode === ""
        ? null : String(body.pincode).trim());

  const lastDonation = body.last_donation_date === undefined
    ? existing.last_donation_date
    : body.last_donation_date;

  const available = body.available === undefined
    ? existing.available
    : body.available;

  const consent = body.consent_given === undefined
    ? existing.consent_given
    : body.consent_given;

  if (!BLOOD_GROUPS.includes(bloodGroup) ||
      !validLocation(city) ||
      !validLocation(district) ||
      !validLocation(state)) {
    return response({ error: "Invalid donor profile information" }, 400);
  }

  if (pincode && !/^[1-9][0-9]{5}$/.test(pincode)) {
    return response({ error: "Invalid 6-digit pincode" }, 400);
  }

  if (!validDate(lastDonation)) {
    return response({ error: "Invalid last donation date" }, 400);
  }

  if (![0, 1, true, false].includes(available) ||
      ![0, 1, true, false].includes(consent)) {
    return response({ error: "Invalid availability or consent value" }, 400);
  }

  const consentValue = consent === true || consent === 1 ? 1 : 0;
  const availableValue = available === true || available === 1 ? 1 : 0;

  await env.DB.prepare(`
    UPDATE donors
    SET blood_group = ?,
        city = ?,
        district = ?,
        state = ?,
        pincode = ?,
        last_donation_date = ?,
        available = ?,
        consent_given = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE user_id = ?
  `).bind(
    bloodGroup,
    city,
    district,
    state,
    pincode,
    lastDonation,
    availableValue,
    consentValue,
    user.user_id
  ).run();

  const donor = await getDonorProfile(user.user_id, env);

  return response({
    message: "Donor profile updated",
    donor
  });
}

async function searchDonors(request, env) {
  const url = new URL(request.url);

  const bloodGroup = url.searchParams.get("blood_group");
  const city = url.searchParams.get("city");
  const district = url.searchParams.get("district");
  const state = url.searchParams.get("state");

  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const limit = Math.min(50, Math.max(
    1, Number(url.searchParams.get("limit")) || 20
  ));

  if (bloodGroup && !BLOOD_GROUPS.includes(bloodGroup)) {
    return response({ error: "Invalid blood group" }, 400);
  }

  if (city && !validLocation(city)) {
    return response({ error: "Invalid city" }, 400);
  }

  if (district && !validLocation(district)) {
    return response({ error: "Invalid district" }, 400);
  }

  if (state && !validLocation(state)) {
    return response({ error: "Invalid state" }, 400);
  }

  const conditions = [
    "donors.available = 1",
    "donors.visibility = 'approved'",
    "donors.consent_given = 1",
    "users.account_status = 'active'"
  ];

  const values = [];

  if (bloodGroup) {
    conditions.push("donors.blood_group = ?");
    values.push(bloodGroup);
  }

  if (city) {
    conditions.push("LOWER(donors.city) = LOWER(?)");
    values.push(city.trim());
  }

  if (district) {
    conditions.push("LOWER(donors.district) = LOWER(?)");
    values.push(district.trim());
  }

  if (state) {
    conditions.push("LOWER(donors.state) = LOWER(?)");
    values.push(state.trim());
  }

  const where = conditions.join(" AND ");

  const countResult = await env.DB.prepare(`
    SELECT COUNT(*) AS total
    FROM donors
    JOIN users ON users.id = donors.user_id
    WHERE ${where}
  `).bind(...values).first();

  const donors = await env.DB.prepare(`
    SELECT
      donors.id,
      users.full_name,
      donors.blood_group,
      donors.city,
      donors.district,
      donors.state,
      donors.last_donation_date,
      donors.available
    FROM donors
    JOIN users ON users.id = donors.user_id
    WHERE ${where}
    ORDER BY donors.updated_at DESC
    LIMIT ? OFFSET ?
  `).bind(...values, limit, (page - 1) * limit).all();

  return response({
    donors: donors.results || [],
    pagination: {
      page,
      limit,
      total: countResult.total,
      total_pages: Math.ceil(countResult.total / limit)
    }
  });
}


export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);

    if (cors === null) {
      return response({ error: "Origin not allowed" }, 403);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          ...cors,
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    if (!env.DB) {
      return response({ error: "Database binding is missing" }, 500);
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    try {
      let result;

      if (method === "GET" && path === "/") {
        result = response({
          name: "BloodLink API",
          status: "online",
          version: "1.0.0"
        });
      } else if (method === "GET" && path === "/api/health") {
        await env.DB.prepare("SELECT 1").first();

        result = response({
          status: "healthy",
          database: "connected"
        });
      } else if (method === "POST" && path === "/api/auth/register") {
        result = await register(request, env);
      } else if (method === "POST" && path === "/api/auth/login") {
        result = await login(request, env);
      } else if (method === "POST" && path === "/api/auth/logout") {
        result = await logout(request, env);
       
} else if (method === "GET" && path === "/api/me") {
  result = await me(request, env);
} else if (method === "POST" && path === "/api/donors") {
  result = await createDonor(request, env);
} else if (method === "GET" && path === "/api/donors/me") {
  result = await myDonorProfile(request, env);
} else if (method === "PUT" && path === "/api/donors/me") {
  result = await updateDonorProfile(request, env);
} else if (method === "GET" && path === "/api/donors") {
  result = await searchDonors(request, env);
} else {
  result = response({ error: "Route not found" }, 404);
}




      const finalHeaders = new Headers(result.headers);

      for (const [key, value] of Object.entries(cors)) {
        finalHeaders.set(key, value);
      }

      return new Response(result.body, {
        status: result.status,
        headers: finalHeaders
      });
    } catch (error) {
      console.error("BloodLink API error:", error);

      return response({
        error: "Internal server error"
      }, 500, cors);
    }
  }
};
