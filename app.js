const STORAGE_KEY = "queue-system-state-v1";
const CUSTOMER_TICKET_KEY = "queue-system-ticket";
const ADMIN_SESSION_KEY = "queue-system-admin-session";
const ADMIN_PASSWORD = "admin123";
const DEFAULT_SHOP_ID = "main-store";

function createDefaultState() {
  return {
    store: {
      id: DEFAULT_SHOP_ID,
      name: "Harbor House",
    },
    queue: [],
    counters: {
      lastNumber: 0,
    },
  };
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const initial = createDefaultState();
    saveState(initial);
    return initial;
  }

  try {
    const parsed = JSON.parse(raw);
    return {
      ...createDefaultState(),
      ...parsed,
      store: {
        ...createDefaultState().store,
        ...(parsed.store || {}),
      },
      counters: {
        ...createDefaultState().counters,
        ...(parsed.counters || {}),
      },
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
    };
  } catch {
    const reset = createDefaultState();
    saveState(reset);
    return reset;
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function updateState(updater) {
  const current = loadState();
  const nextState = updater(current);
  saveState(nextState);
  return nextState;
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

function getStoredTicket(shopId) {
  const allTickets = JSON.parse(sessionStorage.getItem(CUSTOMER_TICKET_KEY) || "{}");
  return allTickets[shopId] || null;
}

function storeTicket(shopId, ticketId) {
  const allTickets = JSON.parse(sessionStorage.getItem(CUSTOMER_TICKET_KEY) || "{}");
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

function initAdminPage() {
  const loginPanel = document.getElementById("loginPanel");
  if (!loginPanel) return;

  const adminApp = document.getElementById("adminApp");
  const logoutButton = document.getElementById("logoutButton");
  const loginForm = document.getElementById("loginForm");
  const loginError = document.getElementById("loginError");
  const storeForm = document.getElementById("storeForm");
  const storeNameInput = document.getElementById("storeNameInput");
  const joinLinkNode = document.getElementById("joinLink");
  const qrImage = document.getElementById("qrImage");
  const copyLinkButton = document.getElementById("copyLinkButton");
  const callNextButton = document.getElementById("callNextButton");
  const clearQueueButton = document.getElementById("clearQueueButton");
  const queueList = document.getElementById("queueList");

  function isAdminLoggedIn() {
    return sessionStorage.getItem(ADMIN_SESSION_KEY) === "true";
  }

  function updateAuthView() {
    const loggedIn = isAdminLoggedIn();
    loginPanel.classList.toggle("hidden", loggedIn);
    adminApp.classList.toggle("hidden", !loggedIn);
    logoutButton.classList.toggle("hidden", !loggedIn);
    if (loggedIn) {
      renderAdmin();
    }
  }

  function renderAdmin() {
    const state = loadState();
    const joinLink = shopJoinLink(state.store.id);

    storeNameInput.value = state.store.name;
    joinLinkNode.textContent = joinLink;
    joinLinkNode.href = joinLink;
    qrImage.src = buildQrImageUrl(joinLink);

    const waiting = getWaitingCustomers(state.queue);
    const called = getCalledCustomers(state.queue);
    const seated = getSeatedCustomers(state.queue);

    setText("waitingCount", String(waiting.length));
    setText("calledCount", String(called.length));
    setText("seatedCount", String(seated.length));

    callNextButton.disabled = waiting.length === 0;
    queueList.innerHTML = "";

    if (state.queue.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No guests in the waitlist yet.";
      queueList.appendChild(empty);
      return;
    }

    const sortedQueue = [...state.queue].sort((a, b) => a.number - b.number);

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
    updateState((state) => ({
      ...state,
      queue: state.queue.map((item) => (
        item.id === customerId ? { ...item, status } : item
      )),
    }));
    renderAdmin();
  }

  function removeCustomer(customerId) {
    updateState((state) => ({
      ...state,
      queue: state.queue.filter((item) => item.id !== customerId),
    }));
    renderAdmin();
  }

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = document.getElementById("adminPassword").value.trim();
    const success = value === ADMIN_PASSWORD;
    loginError.classList.toggle("hidden", success);
    if (success) {
      sessionStorage.setItem(ADMIN_SESSION_KEY, "true");
      loginForm.reset();
      updateAuthView();
    }
  });

  logoutButton.addEventListener("click", () => {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    updateAuthView();
  });

  storeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = storeNameInput.value.trim() || "Sunset Bistro";
    updateState((state) => ({
      ...state,
      store: {
        ...state.store,
        name,
      },
    }));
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
    updateState((state) => {
      const nextCustomer = [...state.queue]
        .filter((item) => item.status === "waiting")
        .sort((a, b) => a.number - b.number)[0];

      if (!nextCustomer) return state;

      return {
        ...state,
        queue: state.queue.map((item) => (
          item.id === nextCustomer.id ? { ...item, status: "called" } : item
        )),
      };
    });

    renderAdmin();
  });

  clearQueueButton.addEventListener("click", () => {
    updateState((state) => ({
      ...state,
      queue: [],
      counters: {
        ...state.counters,
        lastNumber: 0,
      },
    }));
    renderAdmin();
  });

  window.addEventListener("storage", renderAdmin);
  updateAuthView();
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
  let modalShown = false;

  function renderCustomer() {
    const state = loadState();
    customerPageTitle.textContent = `Join ${state.store.name}`;
    const storedTicketId = getStoredTicket(shopId);
    const currentTicket = state.queue.find((item) => item.id === storedTicketId);

    if (!currentTicket) {
      joinPanel.classList.remove("hidden");
      ticketPanel.classList.add("hidden");
      turnModal.classList.add("hidden");
      modalShown = false;
      return;
    }

    joinPanel.classList.add("hidden");
    ticketPanel.classList.remove("hidden");

    const waitingAhead = state.queue
      .filter((item) => item.status === "waiting" && item.number < currentTicket.number)
      .length;

    setText("ticketNumber", formatQueueNumber(currentTicket.number));
    setText(
      "ticketSummary",
      `${currentTicket.name}, party of ${currentTicket.partySize}.`
    );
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
      const nextNumber = state.counters.lastNumber + 1;

      return {
        ...state,
        counters: {
          ...state.counters,
          lastNumber: nextNumber,
        },
        queue: [
          ...state.queue,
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
      };
    });

    const newTicket = nextState.queue[nextState.queue.length - 1];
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
