const STORAGE_KEY = "queue-system-state-v2";
const LEGACY_STORAGE_KEY = "queue-system-state-v1";
const CUSTOMER_TICKET_KEY = "queue-system-ticket";
const ADMIN_SESSION_KEY = "queue-system-admin-session";
const DEFAULT_SHOP_ID = "main-store";

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "venue";
}

function createVenue({ id, name, adminId = null }) {
  return {
    id,
    name,
    adminId,
    queue: [],
    counters: {
      lastNumber: 0,
    },
  };
}

function createDefaultState() {
  return {
    admins: [],
    venues: {},
  };
}

function migrateLegacyState() {
  const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
  if (!legacyRaw) return createDefaultState();

  try {
    const legacy = JSON.parse(legacyRaw);
    const venueId = legacy?.store?.id || DEFAULT_SHOP_ID;
    const venueName = legacy?.store?.name || "Harbor House";

    return {
      admins: [],
      venues: {
        [venueId]: {
          id: venueId,
          name: venueName,
          adminId: null,
          queue: Array.isArray(legacy.queue) ? legacy.queue : [],
          counters: {
            lastNumber: Number(legacy?.counters?.lastNumber || 0),
          },
        },
      },
    };
  } catch {
    return createDefaultState();
  }
}

function normalizeState(rawState) {
  const base = createDefaultState();
  const state = rawState && typeof rawState === "object" ? rawState : {};
  const admins = Array.isArray(state.admins) ? state.admins : [];
  const venuesInput = state.venues && typeof state.venues === "object" ? state.venues : {};
  const venues = {};

  Object.entries(venuesInput).forEach(([key, venue]) => {
    if (!venue || typeof venue !== "object") return;
    const venueId = venue.id || key;
    venues[venueId] = {
      id: venueId,
      name: venue.name || "Untitled Venue",
      adminId: venue.adminId || null,
      queue: Array.isArray(venue.queue) ? venue.queue : [],
      counters: {
        lastNumber: Number(venue?.counters?.lastNumber || 0),
      },
    };
  });

  return {
    ...base,
    admins,
    venues,
  };
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const migrated = migrateLegacyState();
    saveState(migrated);
    return migrated;
  }

  try {
    return normalizeState(JSON.parse(raw));
  } catch {
    const fallback = migrateLegacyState();
    saveState(fallback);
    return fallback;
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeState(state)));
}

function updateState(updater) {
  const current = loadState();
  const nextState = updater(current);
  saveState(nextState);
  return loadState();
}

function shopJoinLink(shopId) {
  const url = new URL("./customer.html", window.location.href);
  url.searchParams.set("shop", shopId);
  return url.toString();
}

function getShopIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("shop") || DEFAULT_SHOP_ID;
}

function setText(id, value) {
  const node = document.getElementById(id);
  if (node) {
    node.textContent = value;
  }
}

function formatQueueNumber(value) {
  return `A${String(value).padStart(2, "0")}`;
}

function getWaitingCustomers(queue) {
  return queue.filter((item) => item.status === "waiting");
}

function getCalledCustomers(queue) {
  return queue.filter((item) => item.status === "called");
}

function getSeatedCustomers(queue) {
  return queue.filter((item) => item.status === "seated");
}

function getStoredTickets() {
  try {
    return JSON.parse(sessionStorage.getItem(CUSTOMER_TICKET_KEY) || "{}");
  } catch {
    return {};
  }
}

function getStoredTicket(shopId) {
  const allTickets = getStoredTickets();
  return allTickets[shopId] || null;
}

function storeTicket(shopId, ticketId) {
  const allTickets = getStoredTickets();
  allTickets[shopId] = ticketId;
  sessionStorage.setItem(CUSTOMER_TICKET_KEY, JSON.stringify(allTickets));
}

function statusLabel(status) {
  if (status === "called") return "Called";
  if (status === "seated") return "Seated";
  return "Waiting";
}

function buildQrImageUrl(link) {
  const encoded = encodeURIComponent(link);
  return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encoded}`;
}

function getCurrentAdminId() {
  return sessionStorage.getItem(ADMIN_SESSION_KEY);
}

function setCurrentAdminId(adminId) {
  sessionStorage.setItem(ADMIN_SESSION_KEY, adminId);
}

function clearCurrentAdminId() {
  sessionStorage.removeItem(ADMIN_SESSION_KEY);
}

function getCurrentAdmin(state) {
  const adminId = getCurrentAdminId();
  if (!adminId) return null;
  return state.admins.find((admin) => admin.id === adminId) || null;
}

function getVenueByAdmin(state, adminId) {
  return Object.values(state.venues).find((venue) => venue.adminId === adminId) || null;
}

function getVenueByShopId(state, shopId) {
  return state.venues[shopId] || null;
}

function uniqueVenueId(state, venueName) {
  const base = slugify(venueName);
  let candidate = base;
  let index = 2;

  while (state.venues[candidate]) {
    candidate = `${base}-${index}`;
    index += 1;
  }

  return candidate;
}

function clearMessage(node) {
  node.textContent = "";
  node.classList.add("hidden");
}

function showMessage(node, message, type = "error") {
  node.textContent = message;
  node.classList.remove("hidden");
  node.classList.toggle("success-text", type === "success");
  node.classList.toggle("inline-error", type !== "success");
}

function initAdminPage() {
  const authShell = document.getElementById("authShell");
  if (!authShell) return;

  const authPanel = document.getElementById("authPanel");
  const adminApp = document.getElementById("adminApp");
  const logoutButton = document.getElementById("logoutButton");
  const signupForm = document.getElementById("signupForm");
  const loginForm = document.getElementById("loginForm");
  const signupMessage = document.getElementById("signupMessage");
  const loginMessage = document.getElementById("loginMessage");
  const loginTabButton = document.getElementById("loginTabButton");
  const signupTabButton = document.getElementById("signupTabButton");
  const authPanels = document.querySelectorAll("[data-auth-panel]");
  const storeForm = document.getElementById("storeForm");
  const storeNameInput = document.getElementById("storeNameInput");
  const joinLinkNode = document.getElementById("joinLink");
  const qrImage = document.getElementById("qrImage");
  const copyLinkButton = document.getElementById("copyLinkButton");
  const callNextButton = document.getElementById("callNextButton");
  const clearQueueButton = document.getElementById("clearQueueButton");
  const queueList = document.getElementById("queueList");
  const adminIdentity = document.getElementById("adminIdentity");
  const venueSubheading = document.getElementById("venueSubheading");

  function setAuthTab(tab) {
    authPanels.forEach((panel) => {
      panel.classList.toggle("hidden", panel.dataset.authPanel !== tab);
    });
    loginTabButton.classList.toggle("active", tab === "login");
    signupTabButton.classList.toggle("active", tab === "signup");
    clearMessage(loginMessage);
    clearMessage(signupMessage);
  }

  function renderAdmin() {
    const state = loadState();
    const admin = getCurrentAdmin(state);
    const venue = admin ? getVenueByAdmin(state, admin.id) : null;

    authPanel.classList.toggle("hidden", Boolean(admin && venue));
    adminApp.classList.toggle("hidden", !(admin && venue));
    logoutButton.classList.toggle("hidden", !(admin && venue));
    adminIdentity.classList.toggle("hidden", !(admin && venue));

    if (!(admin && venue)) {
      adminIdentity.textContent = "";
      venueSubheading.textContent = "Create an account or sign in to manage your venue.";
      return;
    }

    const joinLink = shopJoinLink(venue.id);
    storeNameInput.value = venue.name;
    adminIdentity.textContent = admin.email;
    venueSubheading.textContent = `Signed in to manage ${venue.name}`;
    joinLinkNode.textContent = joinLink;
    joinLinkNode.href = joinLink;
    qrImage.src = buildQrImageUrl(joinLink);

    const waiting = getWaitingCustomers(venue.queue);
    const called = getCalledCustomers(venue.queue);
    const seated = getSeatedCustomers(venue.queue);

    setText("waitingCount", String(waiting.length));
    setText("calledCount", String(called.length));
    setText("seatedCount", String(seated.length));

    callNextButton.disabled = waiting.length === 0;
    queueList.innerHTML = "";

    if (venue.queue.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No guests in the waitlist yet.";
      queueList.appendChild(empty);
      return;
    }

    const sortedQueue = [...venue.queue].sort((a, b) => a.number - b.number);

    sortedQueue.forEach((customer) => {
      const item = document.createElement("article");
      item.className = "queue-item";
      item.innerHTML = `
        <div class="queue-item-head">
          <div>
            <p class="mini-label">Ticket ${formatQueueNumber(customer.number)}</p>
            <h3>${customer.name}</h3>
          </div>
          <span class="status-badge ${customer.status}">${statusLabel(customer.status)}</span>
        </div>
        <div class="queue-item-meta">
          <span>Party of ${customer.partySize}</span>
          <span>Joined ${new Date(customer.joinedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
        <div class="queue-actions"></div>
      `;

      const actions = item.querySelector(".queue-actions");

      if (customer.status === "waiting") {
        const callButton = document.createElement("button");
        callButton.className = "pill-button";
        callButton.textContent = "Call guest";
        callButton.addEventListener("click", () => setCustomerStatus(customer.id, "called"));
        actions.appendChild(callButton);
      }

      if (customer.status === "called") {
        const seatedButton = document.createElement("button");
        seatedButton.className = "pill-button";
        seatedButton.textContent = "Mark seated";
        seatedButton.addEventListener("click", () => setCustomerStatus(customer.id, "seated"));
        actions.appendChild(seatedButton);
      }

      if (customer.status !== "waiting") {
        const revertButton = document.createElement("button");
        revertButton.className = "pill-button";
        revertButton.textContent = "Move back to waiting";
        revertButton.addEventListener("click", () => setCustomerStatus(customer.id, "waiting"));
        actions.appendChild(revertButton);
      }

      const removeButton = document.createElement("button");
      removeButton.className = "pill-button danger-button";
      removeButton.textContent = "Remove";
      removeButton.addEventListener("click", () => removeCustomer(customer.id));
      actions.appendChild(removeButton);

      queueList.appendChild(item);
    });
  }

  function setCustomerStatus(customerId, status) {
    const adminId = getCurrentAdminId();
    if (!adminId) return;

    updateState((state) => {
      const venue = getVenueByAdmin(state, adminId);
      if (!venue) return state;

      return {
        ...state,
        venues: {
          ...state.venues,
          [venue.id]: {
            ...venue,
            queue: venue.queue.map((item) => (
              item.id === customerId ? { ...item, status } : item
            )),
          },
        },
      };
    });

    renderAdmin();
  }

  function removeCustomer(customerId) {
    const adminId = getCurrentAdminId();
    if (!adminId) return;

    updateState((state) => {
      const venue = getVenueByAdmin(state, adminId);
      if (!venue) return state;

      return {
        ...state,
        venues: {
          ...state.venues,
          [venue.id]: {
            ...venue,
            queue: venue.queue.filter((item) => item.id !== customerId),
          },
        },
      };
    });

    renderAdmin();
  }

  signupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    clearMessage(signupMessage);

    const email = document.getElementById("signupEmail").value.trim().toLowerCase();
    const password = document.getElementById("signupPassword").value.trim();
    const venueName = document.getElementById("signupVenueName").value.trim();
    const existingState = loadState();

    if (!email || !password || !venueName) {
      showMessage(signupMessage, "Please complete all fields.");
      return;
    }

    if (password.length < 4) {
      showMessage(signupMessage, "Password must be at least 4 characters.");
      return;
    }

    if (existingState.admins.find((admin) => admin.email === email)) {
      showMessage(signupMessage, "An account with this email already exists.");
      return;
    }

    const nextState = updateState((state) => {
      const adminId = crypto.randomUUID();
      const venueId = uniqueVenueId(state, venueName);

      return {
        ...state,
        admins: [
          ...state.admins,
          {
            id: adminId,
            email,
            password,
            venueId,
            createdAt: new Date().toISOString(),
          },
        ],
        venues: {
          ...state.venues,
          [venueId]: createVenue({
            id: venueId,
            name: venueName,
            adminId,
          }),
        },
      };
    });

    const createdAdmin = nextState.admins.find((admin) => admin.email === email);
    if (!createdAdmin) {
      showMessage(signupMessage, "We couldn't create the account. Please try again.");
      return;
    }

    setCurrentAdminId(createdAdmin.id);
    signupForm.reset();
    renderAdmin();
  });

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    clearMessage(loginMessage);

    const email = document.getElementById("loginEmail").value.trim().toLowerCase();
    const password = document.getElementById("loginPassword").value.trim();
    const state = loadState();
    const admin = state.admins.find((item) => item.email === email && item.password === password);

    if (!admin) {
      showMessage(loginMessage, "Email or password is incorrect.");
      return;
    }

    setCurrentAdminId(admin.id);
    loginForm.reset();
    renderAdmin();
  });

  loginTabButton.addEventListener("click", () => {
    setAuthTab("login");
  });

  signupTabButton.addEventListener("click", () => {
    setAuthTab("signup");
  });

  logoutButton.addEventListener("click", () => {
    clearCurrentAdminId();
    renderAdmin();
  });

  storeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const adminId = getCurrentAdminId();
    const name = storeNameInput.value.trim() || "Harbor House";
    if (!adminId) return;

    updateState((state) => {
      const venue = getVenueByAdmin(state, adminId);
      if (!venue) return state;

      return {
        ...state,
        venues: {
          ...state.venues,
          [venue.id]: {
            ...venue,
            name,
          },
        },
      };
    });

    renderAdmin();
  });

  copyLinkButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(joinLinkNode.href);
      copyLinkButton.textContent = "Copied";
      setTimeout(() => {
        copyLinkButton.textContent = "Copy link";
      }, 1400);
    } catch {
      copyLinkButton.textContent = "Copy failed";
    }
  });

  callNextButton.addEventListener("click", () => {
    const adminId = getCurrentAdminId();
    if (!adminId) return;

    updateState((state) => {
      const venue = getVenueByAdmin(state, adminId);
      if (!venue) return state;

      const nextCustomer = [...venue.queue]
        .filter((item) => item.status === "waiting")
        .sort((a, b) => a.number - b.number)[0];

      if (!nextCustomer) return state;

      return {
        ...state,
        venues: {
          ...state.venues,
          [venue.id]: {
            ...venue,
            queue: venue.queue.map((item) => (
              item.id === nextCustomer.id ? { ...item, status: "called" } : item
            )),
          },
        },
      };
    });

    renderAdmin();
  });

  clearQueueButton.addEventListener("click", () => {
    const adminId = getCurrentAdminId();
    if (!adminId) return;

    updateState((state) => {
      const venue = getVenueByAdmin(state, adminId);
      if (!venue) return state;

      return {
        ...state,
        venues: {
          ...state.venues,
          [venue.id]: {
            ...venue,
            queue: [],
            counters: {
              ...venue.counters,
              lastNumber: 0,
            },
          },
        },
      };
    });

    renderAdmin();
  });

  window.addEventListener("storage", renderAdmin);
  setAuthTab("login");
  renderAdmin();
}

function initCustomerPage() {
  const joinForm = document.getElementById("joinForm");
  if (!joinForm) return;

  const shopId = getShopIdFromUrl();
  const joinPanel = document.getElementById("joinPanel");
  const ticketPanel = document.getElementById("ticketPanel");
  const turnModal = document.getElementById("turnModal");
  const dismissTurnModal = document.getElementById("dismissTurnModal");
  const customerPageTitle = document.getElementById("customerPageTitle");
  const customerPageEyebrow = document.getElementById("customerPageEyebrow");
  const joinHint = document.getElementById("joinHint");
  const unavailableState = document.getElementById("unavailableState");
  let modalShown = false;

  function renderCustomer() {
    const state = loadState();
    const venue = getVenueByShopId(state, shopId);

    if (!venue) {
      joinPanel.classList.add("hidden");
      ticketPanel.classList.add("hidden");
      unavailableState.classList.remove("hidden");
      customerPageTitle.textContent = "This waitlist is unavailable";
      customerPageEyebrow.textContent = "QueueFlow";
      return;
    }

    unavailableState.classList.add("hidden");
    customerPageTitle.textContent = `Join ${venue.name}`;
    customerPageEyebrow.textContent = venue.name;
    joinHint.textContent = `Add your details to join the ${venue.name} waitlist.`;

    const storedTicketId = getStoredTicket(shopId);
    const currentTicket = venue.queue.find((item) => item.id === storedTicketId);

    if (!currentTicket) {
      joinPanel.classList.remove("hidden");
      ticketPanel.classList.add("hidden");
      turnModal.classList.add("hidden");
      modalShown = false;
      return;
    }

    joinPanel.classList.add("hidden");
    ticketPanel.classList.remove("hidden");

    const waitingAhead = venue.queue
      .filter((item) => item.status === "waiting" && item.number < currentTicket.number)
      .length;

    setText("ticketNumber", formatQueueNumber(currentTicket.number));
    setText("ticketSummary", `${currentTicket.name}, party of ${currentTicket.partySize}.`);
    setText("peopleAhead", String(waitingAhead));
    setText("customerStatusText", statusLabel(currentTicket.status));

    const badge = document.getElementById("statusBadge");
    badge.textContent = statusLabel(currentTicket.status);
    badge.className = `status-badge ${currentTicket.status}`;

    if (currentTicket.status === "called" && !modalShown) {
      turnModal.classList.remove("hidden");
      modalShown = true;
    }

    if (currentTicket.status !== "called") {
      turnModal.classList.add("hidden");
      if (currentTicket.status === "waiting") {
        modalShown = false;
      }
    }
  }

  joinForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const name = document.getElementById("customerName").value.trim();
    const partySize = Number(document.getElementById("partySize").value);
    if (!name || partySize < 1) return;

    const nextState = updateState((state) => {
      const venue = getVenueByShopId(state, shopId);
      if (!venue) return state;

      const nextNumber = venue.counters.lastNumber + 1;

      return {
        ...state,
        venues: {
          ...state.venues,
          [venue.id]: {
            ...venue,
            counters: {
              ...venue.counters,
              lastNumber: nextNumber,
            },
            queue: [
              ...venue.queue,
              {
                id: crypto.randomUUID(),
                shopId,
                name,
                partySize,
                number: nextNumber,
                status: "waiting",
                joinedAt: new Date().toISOString(),
              },
            ],
          },
        },
      };
    });

    const venue = getVenueByShopId(nextState, shopId);
    const newTicket = venue ? venue.queue[venue.queue.length - 1] : null;
    if (!newTicket) return;

    storeTicket(shopId, newTicket.id);
    joinForm.reset();
    document.getElementById("partySize").value = "2";
    renderCustomer();
  });

  dismissTurnModal.addEventListener("click", () => {
    turnModal.classList.add("hidden");
  });

  window.addEventListener("storage", renderCustomer);
  renderCustomer();
  setInterval(renderCustomer, 3000);
}

document.addEventListener("DOMContentLoaded", () => {
  loadState();
  initAdminPage();
  initCustomerPage();
});
