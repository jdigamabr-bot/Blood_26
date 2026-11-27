
PRAGMA foreign_keys = ON;

-- USERS
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user'
        CHECK (role IN ('user', 'admin')),
    email_verified INTEGER NOT NULL DEFAULT 0,
    phone_verified INTEGER NOT NULL DEFAULT 0,
    account_status TEXT NOT NULL DEFAULT 'active'
        CHECK (account_status IN ('active', 'suspended', 'deleted')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- DONOR PROFILES
CREATE TABLE IF NOT EXISTS donors (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    blood_group TEXT NOT NULL CHECK (
        blood_group IN (
            'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'
        )
    ),
    city TEXT NOT NULL,
    district TEXT NOT NULL,
    state TEXT NOT NULL,
    pincode TEXT,
    last_donation_date TEXT,
    available INTEGER NOT NULL DEFAULT 1
        CHECK (available IN (0, 1)),
    visibility TEXT NOT NULL DEFAULT 'private'
        CHECK (visibility IN ('private', 'approved')),
    consent_given INTEGER NOT NULL DEFAULT 0
        CHECK (consent_given IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

-- BLOOD REQUESTS
CREATE TABLE IF NOT EXISTS blood_requests (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL,
    blood_group TEXT NOT NULL CHECK (
        blood_group IN (
            'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'
        )
    ),
    units INTEGER NOT NULL CHECK (units BETWEEN 1 AND 20),
    hospital_name TEXT NOT NULL,
    city TEXT NOT NULL,
    district TEXT NOT NULL,
    state TEXT NOT NULL,
    needed_by TEXT NOT NULL,
    urgency TEXT NOT NULL DEFAULT 'normal'
        CHECK (urgency IN ('normal', 'urgent', 'emergency')),
    details TEXT,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'fulfilled', 'cancelled', 'closed')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (requester_id) REFERENCES users(id)
);

-- DONOR CONNECTIONS
CREATE TABLE IF NOT EXISTS donor_connections (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL,
    donor_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending', 'accepted', 'declined', 'completed', 'cancelled'
        )),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (request_id, donor_id),
    FOREIGN KEY (request_id) REFERENCES blood_requests(id),
    FOREIGN KEY (donor_id) REFERENCES donors(id)
);

-- LOGIN SESSIONS
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ADMIN AUDIT LOGS
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (admin_id) REFERENCES users(id)
);

-- INDEXES FOR SEARCH
CREATE INDEX IF NOT EXISTS idx_donors_blood_location
ON donors (blood_group, state, district, city);

CREATE INDEX IF NOT EXISTS idx_donors_availability
ON donors (available, visibility, consent_given);

CREATE INDEX IF NOT EXISTS idx_requests_location
ON blood_requests (state, district, city, status);

CREATE INDEX IF NOT EXISTS idx_requests_needed_by
ON blood_requests (needed_by, status);

CREATE INDEX IF NOT EXISTS idx_connections_request
ON donor_connections (request_id, status);

CREATE INDEX IF NOT EXISTS idx_sessions_user
ON sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expiry
ON sessions (expires_at);
