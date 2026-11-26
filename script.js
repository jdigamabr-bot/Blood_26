// ========================================
// BLOODLINK - EVERY DROP COUNTS
// Main JavaScript File
// ========================================

// LOCAL STORAGE KEYS

const DONOR_KEY = "bloodlink_donors";
const REQUEST_KEY = "bloodlink_requests";
const USER_KEY = "bloodlink_users";
const SESSION_KEY = "bloodlink_session";

// ========================================
// HELPER FUNCTIONS
// ========================================

function getData(key) {
    try {
        return JSON.parse(localStorage.getItem(key)) || [];
    } catch {
        return [];
    }
}

function saveData(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function makeId() {
    return Date.now().toString() +
        Math.random().toString(36).slice(2, 7);
}

// ========================================
// FICTIONAL DEMO DONORS
// ========================================

function initializeDemoData() {
    if (localStorage.getItem(DONOR_KEY) === null) {
        const demoDonors = [
            {
                id: makeId(),
                name: "Demo Donor 1",
                email: "donor1@example.test",
                group: "O+",
                city: "Bengaluru",
                phone: "9000000001"
            },
            {
                id: makeId(),
                name: "Demo Donor 2",
                email: "donor2@example.test",
                group: "A+",
                city: "Mysuru",
                phone: "9000000002"
            },
            {
                id: makeId(),
                name: "Demo Donor 3",
                email: "donor3@example.test",
                group: "B+",
                city: "Kalaburagi",
                phone: "9000000003"
            },
            {
                id: makeId(),
                name: "Demo Donor 4",
                email: "donor4@example.test",
                group: "AB+",
                city: "Bengaluru",
                phone: "9000000004"
            },
            {
                id: makeId(),
                name: "Demo Donor 5",
                email: "donor5@example.test",
                group: "O-",
                city: "Hubballi",
                phone: "9000000005"
            },
            {
                id: makeId(),
                name: "Demo Donor 6",
                email: "donor6@example.test",
                group: "B-",
                city: "Mysuru",
                phone: "9000000006"
            }
        ];

        saveData(DONOR_KEY, demoDonors);
    }

    if (localStorage.getItem(REQUEST_KEY) === null) {
        saveData(REQUEST_KEY, []);
    }

    if (localStorage.getItem(USER_KEY) === null) {
        saveData(USER_KEY, []);
    }
}

// ========================================
// DONOR REGISTRATION
// ========================================

document.getElementById("donorForm")
    .addEventListener("submit", function(event) {

    event.preventDefault();

    const name = document.getElementById("donorName").value.trim();
    const email = document.getElementById("donorEmail").value.trim();
    const group = document.getElementById("donorGroup").value;
    const city = document.getElementById("donorCity").value.trim();
    const phone = document.getElementById("donorPhone").value.trim();

    if (!name || !email || !group || !city ||
        !/^[0-9]{10}$/.test(phone)) {
        alert("Please enter valid donor information.");
        return;
    }

    const donors = getData(DONOR_KEY);

    const duplicate = donors.some(donor =>
        donor.email.toLowerCase() === email.toLowerCase()
    );

    if (duplicate) {
        alert("This email is already registered in the demo directory.");
        return;
    }

    const newDonor = {
        id: makeId(),
        name,
        email,
        group,
        city,
        phone
    };

    donors.push(newDonor);

    saveData(DONOR_KEY, donors);

    alert("Donor registered successfully!");

    this.reset();

    displayDonors();
    updateStatistics();
});

// ========================================
// DISPLAY DONORS
// ========================================

function displayDonors(list = getData(DONOR_KEY)) {

    const donorList = document.getElementById("donorList");

    if (list.length === 0) {
        donorList.innerHTML =
            '<p class="empty-message">No matching donors found.</p>';
        return;
    }

    donorList.innerHTML = list.map(donor => `
        <div class="glass-card donor-card">

            <div class="blood-badge">
                ${escapeHTML(donor.group)}
            </div>

            <h3>${escapeHTML(donor.name)}</h3>

            <p>📍 ${escapeHTML(donor.city)}</p>

            <p>Blood Group: ${escapeHTML(donor.group)}</p>

            <p>Demo listing only. Contact details are not displayed.</p>

        </div>
    `).join("");
}

// ========================================
// SEARCH DONORS
// ========================================

function searchDonors() {

    const group = document.getElementById("searchBlood")
        .value.toLowerCase();

    const city = document.getElementById("searchCity")
        .value.trim().toLowerCase();

    const donors = getData(DONOR_KEY);

    const filtered = donors.filter(donor => {

        const groupMatch =
            !group || donor.group.toLowerCase() === group;

        const cityMatch =
            !city || donor.city.toLowerCase().includes(city);

        return groupMatch && cityMatch;
    });

    displayDonors(filtered);
}

// ========================================
// BLOOD REQUEST FORM
// ========================================

document.getElementById("requestForm")
    .addEventListener("submit", function(event) {

    event.preventDefault();

    const patient = document.getElementById("patientName")
        .value.trim();

    const email = document.getElementById("requestEmail")
        .value.trim();

    const group = document.getElementById("requestGroup").value;

    const hospital = document.getElementById("hospital")
        .value.trim();

    const city = document.getElementById("requestCity")
        .value.trim();

    const date = document.getElementById("requiredDate").value;

    if (!patient || !email || !group ||
        !hospital || !city || !date) {

        alert("Please complete all required fields.");
        return;
    }

    // Prevent past dates

    const selectedDate = new Date(date + "T00:00:00");
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (selectedDate < today) {
        alert("Please select today or a future date.");
        return;
    }

    const requests = getData(REQUEST_KEY);

    // Duplicate request warning

    const duplicate = requests.some(request =>
        request.email.toLowerCase() === email.toLowerCase() &&
        request.group === group &&
        request.hospital.toLowerCase() === hospital.toLowerCase() &&
        request.date === date &&
        request.status !== "Completed"
    );

    if (duplicate) {
        const confirmDuplicate = confirm(
            "A similar active request already exists. Submit another request?"
        );

        if (!confirmDuplicate) {
            return;
        }
    }

    const newRequest = {
        id: makeId(),
        patient,
        email,
        group,
        hospital,
        city,
        date,
        status: "Pending"
    };

    requests.push(newRequest);

    saveData(REQUEST_KEY, requests);

    alert("Blood request submitted successfully!");

    this.reset();

    displayRequests();
    updateStatistics();
});

// ========================================
// DISPLAY REQUEST DASHBOARD
// ========================================

function displayRequests() {

    const requests = getData(REQUEST_KEY);

    const table = document.getElementById("requestTable");

    if (requests.length === 0) {
        table.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center">
                    No blood requests available.
                </td>
            </tr>
        `;
        return;
    }

    table.innerHTML = requests.map(request => {

        const statusClass = request.status.replace(/\s+/g, "-");

        return `
            <tr>
                <td>${escapeHTML(request.patient)}</td>

                <td>${escapeHTML(request.group)}</td>

                <td>${escapeHTML(request.hospital)}</td>

                <td>${escapeHTML(request.date)}</td>

                <td>
                    <span class="status ${statusClass}">
                        ${escapeHTML(request.status)}
                    </span>
                </td>

                <td>
                    <button class="action-btn"
                        onclick="changeStatus('${request.id}')">
                        Update
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

// ========================================
// UPDATE REQUEST STATUS
// ========================================

function changeStatus(id) {

    const requests = getData(REQUEST_KEY);

    const request = requests.find(item => item.id === id);

    if (!request) return;

    const statuses = [
        "Pending",
        "In Progress",
        "Completed"
    ];

    const currentIndex = statuses.indexOf(request.status);

    const nextStatus =
        statuses[(currentIndex + 1) % statuses.length];

    const confirmed = confirm(
        "Change status from " + request.status +
        " to " + nextStatus + "?"
    );

    if (!confirmed) return;

    request.status = nextStatus;

    saveData(REQUEST_KEY, requests);

    displayRequests();
    updateStatistics();
}

// ========================================
// UPDATE ALL STATISTICS
// ========================================

function updateStatistics() {

    const donors = getData(DONOR_KEY);
    const requests = getData(REQUEST_KEY);

    const pending = requests.filter(
        request => request.status === "Pending"
    ).length;

    const progress = requests.filter(
        request => request.status === "In Progress"
    ).length;

    const completed = requests.filter(
        request => request.status === "Completed"
    ).length;

    document.getElementById("donorCount").textContent =
        donors.length;

    document.getElementById("requestCount").textContent =
        requests.length;

    document.getElementById("completedCount").textContent =
        completed;

    document.getElementById("totalRequests").textContent =
        requests.length;

    document.getElementById("pendingRequests").textContent =
        pending;

    document.getElementById("progressRequests").textContent =
        progress;

    document.getElementById("doneRequests").textContent =
        completed;
}

// ========================================
// LOGIN MODAL
// ========================================

let isSignup = false;

function showLogin() {

    document.getElementById("loginModal").style.display =
        "flex";

    document.getElementById("authMessage").textContent = "";
}

function closeLogin() {

    document.getElementById("loginModal").style.display =
        "none";
}

function toggleAuth() {

    isSignup = !isSignup;

    document.getElementById("authTitle").textContent =
        isSignup ? "Create Account" : "Welcome Back";

    document.getElementById("authSubmit").textContent =
        isSignup ? "Sign Up" : "Login";

    document.getElementById("authName")
        .classList.toggle("hidden", !isSignup);

    document.getElementById("authName").required = isSignup;

    document.getElementById("switchAuth").textContent =
        isSignup
        ? "Already have an account? Login"
        : "New here? Create an account";

    document.getElementById("authMessage").textContent = "";

}

// ========================================
// DEMO LOGIN AND SIGNUP
// ========================================

document.getElementById("authForm")
    .addEventListener("submit", function(event) {

    event.preventDefault();

    const name = document.getElementById("authName")
        .value.trim();

    const email = document.getElementById("authEmail")
        .value.trim().toLowerCase();

    const password = document.getElementById("authPassword")
        .value;

    const message = document.getElementById("authMessage");

    if (password.length < 6) {
        message.textContent = "Password must have at least 6 characters.";
        return;
    }

    const users = getData(USER_KEY);

    if (isSignup) {

        if (!name) {
            message.textContent = "Please enter your name.";
            return;
        }

        const exists = users.some(user => user.email === email);

        if (exists) {
            message.textContent = "Account already exists.";
            return;
        }

        users.push({
            id: makeId(),
            name,
            email,
            password
        });

        saveData(USER_KEY, users);

        message.textContent =
            "Account created! You can now log in.";

        document.getElementById("authPassword").value = "";

        return;
    }

    const user = users.find(item =>
        item.email === email &&
        item.password === password
    );

    if (!user) {
        message.textContent =
            "Invalid email or password.";
        return;
    }

    // This is only a local demo session.

    localStorage.setItem(SESSION_KEY, JSON.stringify({
        name: user.name,
        email: user.email
    }));

    alert("Welcome to BloodLink, " + user.name + "!");

    closeLogin();
    updateLoginButton();
});

// ========================================
// LOGIN / LOGOUT BUTTON
// ========================================

function updateLoginButton() {

    const button = document.querySelector(".login-btn");

    const session = localStorage.getItem(SESSION_KEY);

    if (session) {
        const user = JSON.parse(session);

        button.textContent = "Logout";
        button.onclick = logout;
    } else {
        button.textContent = "Login";
        button.onclick = showLogin;
    }
}

function logout() {

    localStorage.removeItem(SESSION_KEY);

    alert("You have logged out.");

    updateLoginButton();
}

// ========================================
// INITIALIZE APPLICATION
// ========================================

function initializeBloodLink() {

    initializeDemoData();

    // Set minimum request date to today

    const dateInput = document.getElementById("requiredDate");

    const today = new Date();
    const localDate = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");

    dateInput.min = localDate;

    displayDonors();
    displayRequests();
    updateStatistics();
    updateLoginButton();
}

initializeBloodLink();