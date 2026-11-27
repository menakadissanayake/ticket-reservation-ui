const $ = id => document.getElementById(id);

const state = {
    token: sessionStorage.getItem("token"),
    role: "",
    username: "", userId: ""
};

// ==============================
// API FUNCTION
// ==============================

async function api(path, options = {}) {

    const headers = {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true"
    };

    if (state.token) {
        headers.Authorization = "Bearer " + state.token;
    }

    const response = await fetch(path, {
        method: options.method || "GET",
        headers,
        body: options.body
            ? JSON.stringify(options.body)
            : undefined
    });

    const text = await response.text();

    let data;

    try {
        data = text ? JSON.parse(text) : null;
    } catch {
        data = text;
    }

    if (!response.ok) {

        if (response.status === 401 &&
            !path.startsWith("/api/auth/")) {

            logout();
        }

        throw new Error(
            data?.message || `HTTP ${response.status}`
        );
    }

    return data;
}

function message(text, error = false) {
    $("message").textContent = text;
    $("message").className = error ? "error" : "";
}

async function execute(action) {
    try {
        await action();
    } catch (error) {
        message(error.message, true);
    }
}

// ==============================
// AUTHENTICATION
// ==============================

function showLogin() {
    $("loginForm").hidden = false;
    $("registerForm").hidden = true;
}

function showRegister() {
    $("loginForm").hidden = true;
    $("registerForm").hidden = false;
}

$("loginForm").addEventListener("submit", event => {

    event.preventDefault();

    execute(async () => {

        const data = await api("/api/auth/login", {
            method: "POST",
            body: {
                username: $("loginUsername").value,
                password: $("loginPassword").value
            }
        });

        state.token = data.token || data.accessToken;

        if (!state.token) {
            throw new Error("Login response contains no token");
        }

        sessionStorage.setItem("token", state.token);

        await startDashboard();

        message("Login successful");
    });
});

$("registerForm").addEventListener("submit", event => {

    event.preventDefault();

    execute(async () => {

        await api("/api/auth/register", {
            method: "POST",
            body: {
                fullName: $("registerName").value,
                username: $("registerUsername").value,
                password: $("registerPassword").value,
                role: "CUSTOMER"
            }
        });

        message("Registration successful. Please log in.");

        showLogin();
    });
});

function logout() {

    sessionStorage.removeItem("token");

    state.token = null;
    state.role = "";
    state.username = "";

    $("dashboard").hidden = true;
    $("authSection").hidden = false;
    $("logoutBtn").hidden = true;
    $("currentUser").textContent = "";

    $("loginPassword").value = "";

    showLogin();
    message("Logged out");
}

// ==============================
// JWT
// ==============================

function decodePart(part) {

    let base64 = part
        .replace(/-/g, "+")
        .replace(/_/g, "/");

    base64 = base64.padEnd(
        Math.ceil(base64.length / 4) * 4,
        "="
    );

    const bytes = Uint8Array.from(
        atob(base64),
        char => char.charCodeAt(0)
    );

    return JSON.parse(
        new TextDecoder().decode(bytes)
    );
}

function getPayload() {
    return decodePart(state.token.split(".")[1]);
}

function inspectJWT() {

    execute(async () => {

        showSection("jwtSection");

        const parts = state.token.split(".");

        $("jwtHeader").textContent =
            JSON.stringify(decodePart(parts[0]), null, 2);

        $("jwtPayload").textContent =
            JSON.stringify(decodePart(parts[1]), null, 2);
    });
}

// ==============================
// DASHBOARD
// ==============================

async function startDashboard() {

    const payload = getPayload(); const user = await api("/api/auth/me"); state.userId = user.id;

    if (payload.exp && payload.exp * 1000 < Date.now()) {
        logout();
        throw new Error("Session expired");
    }

    state.username = payload.sub || payload.username;

    const role = payload.role ||
        payload.roles?.[0] ||
        payload.authorities?.[0] || "";

    state.role = String(role.authority || role)
        .replace("ROLE_", "");

    $("authSection").hidden = true;
    $("dashboard").hidden = false;
    $("logoutBtn").hidden = false;

    $("currentUser").textContent =
        `${state.username} (${state.role})`;

    $("usersBtn").hidden = state.role !== "ADMIN";
    $("statsBtn").hidden = state.role !== "ADMIN";

    $("newEventBtn").hidden =
        !["ADMIN", "ORGANIZER"].includes(state.role);

    await loadEvents();
}

function showSection(id) {

    const sections = [
        "eventSection",
        "reservationSection",
        "userSection",
        "statsSection",
        "jwtSection"
    ];

    sections.forEach(section => {
        $(section).hidden = section !== id;
    });
}

// ==============================
// SAFE HTML ELEMENTS
// ==============================

function element(tag, text, className) {

    const node = document.createElement(tag);

    node.textContent = text ?? "";

    if (className) {
        node.className = className;
    }

    return node;
}

function button(text, action, className) {

    const node = element("button", text, className);

    node.addEventListener("click", action);

    return node;
}

function card(container) {

    const node = element("article", "", "card");

    $(container).appendChild(node);

    return node;
}

function getId(item) {
    return item.id || item._id;
}

function asList(data) {

    if (Array.isArray(data)) {
        return data;
    }

    if (Array.isArray(data?.content)) {
        return data.content;
    }

    throw new Error("Unexpected API response format");
}

function askNumber(label, defaultValue, min, max) {

    const value = prompt(label, defaultValue);

    if (value === null) return null;

    const number = Number(value);

    if (!Number.isInteger(number) ||
        number < min || number > max) {

        throw new Error("Invalid number");
    }

    return number;
}

// ==============================
// EVENTS
// ==============================

async function loadEvents() {

    await execute(async () => {

        showSection("eventSection");

        const keyword = $("searchInput").value;

        const events = asList(await api(
            "/api/events?keyword=" +
            encodeURIComponent(keyword)
        ));

        $("eventList").replaceChildren();

        if (!events.length) {
            $("eventList").textContent = "No events found";
        }

        events.forEach(event => {

            const node = card("eventList");

            node.append(
                element("h3", event.name),
                element("p", "Venue: " + (event.venue || "")),
                element("p", "Date: " + (event.eventDate || "")),
                element("p", event.description),
                element("p", "Rs. " + event.ticketPrice, "price"),
                element("p",
                    event.availableSeats + " / " + event.totalSeats + " seats available")
            );

            const total = Number(event.totalSeats);

            if (total > 0) {

                const progress = document.createElement(
                    "progress"
                );

                progress.max = total;

                progress.value =
                    total - Number(event.availableSeats);

                node.appendChild(progress);
            }

            const actions = element("div", "", "actions");

            if (state.role === "CUSTOMER") {

                actions.appendChild(
                    button("Book Tickets", () =>
                        bookEvent(getId(event)))
                );
            }

            const owner =
                event.organizerId;

            if (state.role === "ADMIN" ||
                (state.role === "ORGANIZER" &&
                 owner === state.userId)) {

                actions.appendChild(
                    button("Edit", () => editEvent(event))
                );
            }

            if (state.role === "ADMIN") {

                actions.appendChild(
                    button("Delete", () =>
                        deleteEvent(getId(event)), "danger")
                );
            }

            node.appendChild(actions);
        });
    });
}

function createNewEvent() {

    execute(async () => {

        const name = prompt("Event name", "Menaka Concert");
        if (!name) return;

        const venue = prompt("Venue", "University of Kelaniya");
        if (!venue) return;

        const eventDate = prompt(
            "Event date (YYYY-MM-DDTHH:mm:ss)",
            "2026-12-20T18:00:00"
        );
        if (!eventDate) return;

        const description = prompt(
            "Description",
            "Live musical concert"
        );
        if (!description) return;

        const totalSeats = askNumber(
            "Total seats", 20, 1, 100000
        );
        if (totalSeats === null) return;

        const priceInput = prompt("Ticket price", "1500");
        if (priceInput === null) return;

        const ticketPrice = Number(priceInput);

        if (!Number.isFinite(ticketPrice) || ticketPrice <= 0) {
            throw new Error("Invalid ticket price");
        }

        await api("/api/events", {
            method: "POST",
            body: {
                name,
                description,
                venue,
                eventDate,
                totalSeats,
                ticketPrice
            }
        });

        $("searchInput").value = "";

        message("Event created successfully");

        await loadEvents();
    });
}
function editEvent(event) {

    execute(async () => {

        const value = prompt("New ticket price", event.ticketPrice);

        if (value === null) return;

        const price = Number(value);

        if (!Number.isFinite(price) || price <= 0) {
            throw new Error("Invalid price");
        }

        await api(`/api/events/${getId(event)}`, {
            method: "PUT",
            body: {
                name: event.name,
                venue: event.venue,
                eventDate: event.eventDate,
                description: event.description,
                totalSeats: event.totalSeats,
                ticketPrice: price
            }
        });

        message("Event updated successfully");

        await loadEvents();
    });
}

function deleteEvent(id) {

    if (!confirm("Delete this event?")) return;

    execute(async () => {

        await api(`/api/events/${id}`, {
            method: "DELETE"
        });

        message("Event deleted");

        await loadEvents();
    });
}

// ==============================
// RESERVATIONS
// ==============================

function bookEvent(eventId) {

    execute(async () => {

        const seats = askNumber(
            "Number of seats (1-10)", 2, 1, 10
        );

        if (seats === null) return;

        await api("/api/reservations", {
            method: "POST",
            body: { eventId, seats }
        });

        message("Reservation successful");

        await loadEvents();
    });
}

function loadReservations() {

    execute(async () => {

        showSection("reservationSection");

        const endpoint = state.role === "CUSTOMER"
            ? "/api/reservations/my"
            : "/api/reservations";

        const reservations = asList(await api(endpoint));

        $("reservationList").replaceChildren();

        if (!reservations.length) {
            $("reservationList").textContent =
                "No reservations found";
        }

        reservations.forEach(reservation => {

            const node = card("reservationList");

            node.append(
                element("h3",
                    reservation.eventTitle ||
                    reservation.eventName ||
                    reservation.eventId),

                element("p",
                    "Customer: " + reservation.customerId),

                element("p",
                    "Seats: " + reservation.seats),

                element("p",
                    "Status: " + reservation.status)
            );

            if (reservation.status === "CONFIRMED" &&
                ["CUSTOMER", "ADMIN"].includes(state.role)) {

                const actions = element(
                    "div", "", "actions"
                );

                actions.append(
                    button("Update Seats", () =>
                        updateReservation(reservation)),

                    button("Cancel", () =>
                        cancelReservation(getId(reservation)),
                        "danger")
                );

                node.appendChild(actions);
            }
        });
    });
}

function updateReservation(reservation) {

    execute(async () => {

        const seats = askNumber(
            "New number of seats",
            reservation.seats,
            1,
            10
        );

        if (seats === null) return;

        await api(
            `/api/reservations/${getId(reservation)}`,
            {
                method: "PUT",
                body: { seats }
            }
        );

        message("Reservation updated");

        loadReservations();
    });
}

function cancelReservation(id) {

    if (!confirm("Cancel this reservation?")) return;

    execute(async () => {

        await api(`/api/reservations/${id}`, {
            method: "DELETE"
        });

        message("Reservation cancelled");

        loadReservations();
    });
}

// ==============================
// ADMIN USER MANAGEMENT
// ==============================

function loadUsers() {

    execute(async () => {

        showSection("userSection");

        const users = asList(
            await api("/api/admin/users")
        );

        $("userList").replaceChildren();

        users.forEach(user => {

            const node = card("userList");

            node.append(
                element("h3", user.fullName),
                element("p", "Username: " + user.username),
                element("p", "Role: " + user.role)
            );

            const actions = element("div", "", "actions");

            actions.append(
                button("Edit", () => editUser(user)),
                button("Delete", () =>
                    deleteUser(getId(user)), "danger")
            );

            node.appendChild(actions);
        });
    });
}

function createUser() {

    execute(async () => {

        const fullName = prompt("Full name");

        if (!fullName) return;

        const username = prompt("Username");

        if (!username) return;

        const password = prompt("Temporary password");

        if (!password) return;

        const role = prompt(
            "Role: CUSTOMER, ORGANIZER or ADMIN",
            "CUSTOMER"
        );

        if (!role) return;

        if (!["CUSTOMER", "ORGANIZER", "ADMIN"]
            .includes(role)) {

            throw new Error("Invalid role");
        }

        await api("/api/auth/register", {
            method: "POST",
            body: {
                fullName,
                username,
                password,
                role
            }
        });

        message("User created successfully");

        loadUsers();
    });
}

function editUser(user) {

    execute(async () => {

        const fullName = prompt(
            "Full name", user.fullName
        );

        if (!fullName) return;

        const role = prompt("Role", user.role);

        if (!role) return;

        if (!["CUSTOMER", "ORGANIZER", "ADMIN"]
            .includes(role)) {

            throw new Error("Invalid role");
        }

        const password = prompt(
            "New password (leave empty to keep current)",
            ""
        );

        if (password === null) return;

        const body = { fullName, role };

        if (password) {
            body.password = password;
        }

        await api(`/api/admin/users/${getId(user)}`, {
            method: "PUT",
            body
        });

        message("User updated successfully");

        loadUsers();
    });
}

function deleteUser(id) {

    if (!confirm("Delete this user?")) return;

    execute(async () => {

        await api(`/api/admin/users/${id}`, {
            method: "DELETE"
        });

        message("User deleted successfully");

        loadUsers();
    });
}

// ==============================
// STATISTICS
// ==============================

function loadStats() {

    execute(async () => {

        showSection("statsSection");

        const stats = await api("/api/admin/stats");

        $("statsList").replaceChildren();

        Object.entries(stats).forEach(([key, value]) => {

            const node = card("statsList");

            node.append(
                element("h3", key),
                element("h2", String(value))
            );
        });
    });
}

// ==============================
// DARK MODE
// ==============================

function toggleTheme() {

    document.body.classList.toggle("dark");

    localStorage.setItem(
        "theme",
        document.body.classList.contains("dark")
            ? "dark"
            : "light"
    );
}

if (localStorage.getItem("theme") === "dark") {
    document.body.classList.add("dark");
}

// ==============================
// INITIALIZE
// ==============================

if (state.token) {

    execute(async () => {
        try {
            await startDashboard();
        } catch (error) {
            logout();
            throw error;
        }
    });
}