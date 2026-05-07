const CUSTOMER_TICKET_KEY = "qflow-ticket-session";
const ADMIN_SESSION_KEY = "qflow-admin-session";
const API_BASE = window.QFLOW_API_BASE || "";
const VALID_STATUSES = ["waiting", "called", "resolved"];

function setText(id, value) {
  const node = document.getElementById(id);
  if (node) {
    node.textContent = value;
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function clearMessage(node) {
  if (!node) return;
  node.textContent = "";
  node.classList.add("hidden");
}

function showMessage(node, message, type = "error") {
  if (!node) return;
  node.textContent = message;
  node.classList.remove("hidden");
  node.classList.toggle("success-text", type === "success");
  node.classList.toggle("inline-error", type !== "success");
}

function statusLabel(status) {
  if (status === "called") return "Called";
  if (status === "resolved") return "Resolved";
  return "Waiting";
}

function cleanStatus(status) {
  return VALID_STATUSES.includes(status) ? status : "waiting";
}

function ticketNumberLabel(ticketNumber) {
  return ticketNumber ? String(ticketNumber) : "-";
}

function buildQrImageUrl(link) {
  const encoded = encodeURIComponent(link);
  return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encoded}`;
}

function buildJoinUrl(queue) {
  const joinLink = queue?.joinLink || (queue?.queueCode ? `/queue/${queue.queueCode}` : "");
  if (!joinLink) return "";

  try {
    return new URL(joinLink, window.location.origin).toString();
  } catch {
    return joinLink;
  }
}

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const text = await response.text();
  let data = {};

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    throw new Error(data.message || data.error || `Request failed with ${response.status}`);
  }

  return data;
}

function readJsonSession(key, fallback = null) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function getAdminSession() {
  return readJsonSession(ADMIN_SESSION_KEY, null);
}

function setAdminSession(session) {
  sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
}

function updateAdminSession(patch) {
  setAdminSession({
    ...(getAdminSession() || {}),
    ...patch,
  });
}

function clearAdminSession() {
  sessionStorage.removeItem(ADMIN_SESSION_KEY);
}

function normalizeAdminResponse(data, fallbackEmail) {
  const admin = data.admin || data;
  return {
    adminId: Number(admin.adminId ?? admin.id ?? data.adminId ?? data.id),
    email: admin.email || data.email || fallbackEmail,
  };
}

function getQueueCodeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const queryCode = params.get("queueCode") || params.get("code");
  if (queryCode) return queryCode;

  const match = window.location.pathname.match(/\/queue\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

function getSavedTicketId(queueCode) {
  const tickets = readJsonSession(CUSTOMER_TICKET_KEY, {});
  return tickets?.[queueCode] || null;
}

function saveTicketId(queueCode, ticketId) {
  const tickets = readJsonSession(CUSTOMER_TICKET_KEY, {});
  tickets[queueCode] = ticketId;
  sessionStorage.setItem(CUSTOMER_TICKET_KEY, JSON.stringify(tickets));
}

function normalizeTicket(ticket) {
  if (!ticket || typeof ticket !== "object") return null;

  return {
    ticketId: ticket.ticketId ?? ticket.id,
    ticketNumber: ticket.ticketNumber ?? ticket.number,
    customerName: ticket.customerName ?? ticket.name ?? "Guest",
    customerPhone: ticket.customerPhone ?? ticket.phone ?? "",
    answers: Array.isArray(ticket.answers) ? ticket.answers : [],
    status: cleanStatus(ticket.status),
    position: Number(ticket.position ?? 0),
    estimatedWaitMinutes: Number(ticket.estimatedWaitMinutes ?? 0),
    createdAt: ticket.createdAt || ticket.joinedAt || ticket.created_at || "",
  };
}

function normalizeTickets(queue) {
  const rawTickets = queue?.tickets || queue?.customers || queue?.queue || [];
  return Array.isArray(rawTickets)
    ? rawTickets.map(normalizeTicket).filter(Boolean)
    : [];
}

function extractQuestions() {
  return [...document.querySelectorAll("[data-question-row]")]
    .map((row) => ({
      questionText: row.querySelector("[data-question-field='questionText']")?.value.trim() || "",
      questionType: row.querySelector("[data-question-field='questionType']")?.value || "text",
      isRequired: Boolean(row.querySelector("[data-question-field='isRequired']")?.checked),
    }))
    .filter((question) => question.questionText);
}

function addQuestionRow(question = {}) {
  const questionList = document.getElementById("questionList");
  if (!questionList) return;

  const row = document.createElement("div");
  row.className = "question-row";
  row.dataset.questionRow = "true";
  row.innerHTML = `
    <label>
      <span>Question</span>
      <input data-question-field="questionText" type="text" maxlength="80" placeholder="How many pax?" value="${escapeHtml(question.questionText || "")}" />
    </label>
    <label>
      <span>Type</span>
      <select data-question-field="questionType">
        <option value="text">Text</option>
        <option value="number">Number</option>
      </select>
    </label>
    <label class="checkbox-label">
      <input data-question-field="isRequired" type="checkbox" ${question.isRequired !== false ? "checked" : ""} />
      <span>Required</span>
    </label>
    <button type="button" class="pill-button danger-button" data-remove-question>Remove</button>
  `;

  row.querySelector("[data-question-field='questionType']").value = question.questionType || "text";
  row.querySelector("[data-remove-question]").addEventListener("click", () => {
    row.remove();
  });
  questionList.appendChild(row);
}

function initAdminPage() {
  const authShell = document.getElementById("authShell");
  if (!authShell) return;

  const authPanel = document.getElementById("authPanel");
  const adminApp = document.getElementById("adminApp");
  const logoutButton = document.getElementById("logoutButton");
  const signupForm = document.getElementById("signupForm");
  const loginForm = document.getElementById("loginForm");
  const queueForm = document.getElementById("queueForm");
  const signupMessage = document.getElementById("signupMessage");
  const loginMessage = document.getElementById("loginMessage");
  const queueMessage = document.getElementById("queueMessage");
  const loginTabButton = document.getElementById("loginTabButton");
  const signupTabButton = document.getElementById("signupTabButton");
  const authPanels = document.querySelectorAll("[data-auth-panel]");
  const addQuestionButton = document.getElementById("addQuestionButton");
  const questionList = document.getElementById("questionList");
  const joinLinkNode = document.getElementById("joinLink");
  const qrImage = document.getElementById("qrImage");
  const copyLinkButton = document.getElementById("copyLinkButton");
  const callNextButton = document.getElementById("callNextButton");
  const queueList = document.getElementById("queueList");
  const adminIdentity = document.getElementById("adminIdentity");
  const adminSubheading = document.getElementById("adminSubheading");
  let currentQueue = null;
  let currentTickets = [];
  let refreshTimer = null;

  function setAuthTab(tab) {
    authPanels.forEach((panel) => {
      panel.classList.toggle("hidden", panel.dataset.authPanel !== tab);
    });
    loginTabButton.classList.toggle("active", tab === "login");
    signupTabButton.classList.toggle("active", tab === "signup");
    clearMessage(loginMessage);
    clearMessage(signupMessage);
  }

  function renderShell() {
    const adminSession = getAdminSession();
    const isSignedIn = Boolean(adminSession?.adminId);

    authPanel.classList.toggle("hidden", isSignedIn);
    adminApp.classList.toggle("hidden", !isSignedIn);
    logoutButton.classList.toggle("hidden", !isSignedIn);
    adminIdentity.classList.toggle("hidden", !isSignedIn);
    adminIdentity.textContent = isSignedIn ? adminSession.email || `Admin ${adminSession.adminId}` : "";
    adminSubheading.textContent = isSignedIn
      ? "Create a queue, share the QFlow link, and manage live ticket statuses."
      : "Create an account or sign in to manage your venue.";
  }

  function renderQueueArtifacts() {
    const joinUrl = buildJoinUrl(currentQueue);
    joinLinkNode.textContent = joinUrl || "Create a queue to generate a join link.";
    joinLinkNode.href = joinUrl || "#";
    copyLinkButton.disabled = !joinUrl;
    qrImage.classList.toggle("hidden", !joinUrl);
    if (joinUrl) {
      qrImage.src = currentQueue.qrImage || currentQueue.qrCode || buildQrImageUrl(joinUrl);
    }
  }

  function populateQueueForm(queue) {
    if (!queue?.queueCode || queueForm.dataset.loadedQueueCode === queue.queueCode) return;

    document.getElementById("queueNameInput").value = queue.queueName || "";
    document.getElementById("businessNameInput").value = queue.businessName || "";
    document.getElementById("averageServiceTimeInput").value = queue.averageServiceTime || 5;
    questionList.innerHTML = "";

    const questions = Array.isArray(queue.questions) ? queue.questions : [];
    if (questions.length > 0) {
      questions.forEach(addQuestionRow);
    } else {
      addQuestionRow({ isRequired: true });
    }

    queueForm.dataset.loadedQueueCode = queue.queueCode;
  }

  function renderTickets() {
    const waiting = currentTickets.filter((ticket) => ticket.status === "waiting");
    const called = currentTickets.filter((ticket) => ticket.status === "called");
    const resolved = currentTickets.filter((ticket) => ticket.status === "resolved");

    setText("waitingCount", String(waiting.length));
    setText("calledCount", String(called.length));
    setText("resolvedCount", String(resolved.length));
    callNextButton.disabled = waiting.length === 0;
    queueList.innerHTML = "";

    if (!currentQueue?.queueCode) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Create a queue to start receiving guests.";
      queueList.appendChild(empty);
      return;
    }

    if (currentTickets.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No guests in the waitlist yet.";
      queueList.appendChild(empty);
      return;
    }

    [...currentTickets]
      .sort((a, b) => (a.ticketNumber || 0) - (b.ticketNumber || 0))
      .forEach((ticket) => {
        const item = document.createElement("article");
        item.className = "queue-item";
        const answerSummary = ticket.answers
          .map((answer) => answer.answerText || answer.value || "")
          .filter(Boolean)
          .join(" | ");
        const joinedAt = ticket.createdAt
          ? new Date(ticket.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          : "";

        item.innerHTML = `
          <div class="queue-item-head">
            <div>
              <p class="mini-label">Ticket ${escapeHtml(ticketNumberLabel(ticket.ticketNumber))}</p>
              <h3>${escapeHtml(ticket.customerName)}</h3>
            </div>
            <span class="status-badge ${ticket.status}">${statusLabel(ticket.status)}</span>
          </div>
          <div class="queue-item-meta">
            ${ticket.customerPhone ? `<span>${escapeHtml(ticket.customerPhone)}</span>` : ""}
            ${answerSummary ? `<span>${escapeHtml(answerSummary)}</span>` : ""}
            ${joinedAt ? `<span>Joined ${escapeHtml(joinedAt)}</span>` : ""}
          </div>
          <div class="queue-actions"></div>
        `;

        const actions = item.querySelector(".queue-actions");

        if (ticket.status === "waiting") {
          const callButton = document.createElement("button");
          callButton.className = "pill-button";
          callButton.textContent = "Call guest";
          callButton.addEventListener("click", () => updateTicketStatus(ticket.ticketId, "called"));
          actions.appendChild(callButton);
        }

        if (ticket.status === "called") {
          const resolveButton = document.createElement("button");
          resolveButton.className = "pill-button";
          resolveButton.textContent = "Resolve";
          resolveButton.addEventListener("click", () => updateTicketStatus(ticket.ticketId, "resolved"));
          actions.appendChild(resolveButton);
        }

        queueList.appendChild(item);
      });
  }

  function renderDashboard() {
    renderShell();
    renderQueueArtifacts();
    renderTickets();
  }

  async function loadQueueDashboard() {
    const adminSession = getAdminSession();
    const queueCode = adminSession?.queueCode;
    if (!queueCode) {
      currentQueue = null;
      currentTickets = [];
      renderDashboard();
      return;
    }

    try {
      const queue = await requestJson(`/api/queues/${encodeURIComponent(queueCode)}`);
      currentQueue = {
        ...queue,
        queueCode: queue.queueCode || queueCode,
        joinLink: queue.joinLink || `/queue/${queue.queueCode || queueCode}`,
      };
      currentTickets = normalizeTickets(queue);
      populateQueueForm(currentQueue);
      renderDashboard();
    } catch (error) {
      showMessage(queueMessage, error.message);
      renderDashboard();
    }
  }

  async function updateTicketStatus(ticketId, status) {
    if (!ticketId) return;
    await requestJson(`/api/tickets/${encodeURIComponent(ticketId)}/status`, {
      method: "PATCH",
      body: { status },
    });
    await loadQueueDashboard();
  }

  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage(signupMessage);

    const businessName = document.getElementById("signupBusinessName").value.trim();
    const email = document.getElementById("signupEmail").value.trim().toLowerCase();
    const password = document.getElementById("signupPassword").value.trim();

    if (!businessName || !email || !password) {
      showMessage(signupMessage, "Please complete all fields.");
      return;
    }

    try {
      const data = await requestJson("/api/admins/signup", {
        method: "POST",
        body: { businessName, email, password },
      });
      const admin = normalizeAdminResponse(data, email);
      if (!admin.adminId) throw new Error("Signup response did not include adminId.");
      setAdminSession(admin);
      document.getElementById("businessNameInput").value = businessName;
      signupForm.reset();
      renderDashboard();
      await loadQueueDashboard();
    } catch (error) {
      showMessage(signupMessage, error.message);
    }
  });

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage(loginMessage);

    const email = document.getElementById("loginEmail").value.trim().toLowerCase();
    const password = document.getElementById("loginPassword").value.trim();

    try {
      const data = await requestJson("/api/admins/login", {
        method: "POST",
        body: { email, password },
      });
      const admin = normalizeAdminResponse(data, email);
      if (!admin.adminId) throw new Error("Login response did not include adminId.");
      setAdminSession({
        ...admin,
        queueCode: data.queueCode || data.queue?.queueCode || data.admin?.queueCode,
      });
      loginForm.reset();
      renderDashboard();
      await loadQueueDashboard();
    } catch (error) {
      showMessage(loginMessage, error.message);
    }
  });

  queueForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage(queueMessage);

    const adminSession = getAdminSession();
    if (!adminSession?.adminId) return;

    const queueName = document.getElementById("queueNameInput").value.trim();
    const businessName = document.getElementById("businessNameInput").value.trim();
    const averageServiceTime = Number(document.getElementById("averageServiceTimeInput").value);
    const questions = extractQuestions();

    if (!queueName || !businessName || !averageServiceTime) {
      showMessage(queueMessage, "Queue name, business name, and average service time are required.");
      return;
    }

    try {
      const queue = await requestJson("/api/queues", {
        method: "POST",
        body: {
          adminId: adminSession.adminId,
          queueName,
          businessName,
          averageServiceTime,
          questions,
        },
      });
      currentQueue = queue;
      currentTickets = normalizeTickets(queue);
      updateAdminSession({ queueCode: queue.queueCode });
      showMessage(queueMessage, "Queue created. Your QFlow join link is ready.", "success");
      renderDashboard();
      await loadQueueDashboard();
    } catch (error) {
      showMessage(queueMessage, error.message);
    }
  });

  loginTabButton.addEventListener("click", () => setAuthTab("login"));
  signupTabButton.addEventListener("click", () => setAuthTab("signup"));
  logoutButton.addEventListener("click", () => {
    clearAdminSession();
    currentQueue = null;
    currentTickets = [];
    renderDashboard();
  });

  addQuestionButton.addEventListener("click", () => addQuestionRow({ isRequired: true }));

  copyLinkButton.addEventListener("click", async () => {
    const joinUrl = buildJoinUrl(currentQueue);
    if (!joinUrl) return;

    try {
      await navigator.clipboard.writeText(joinUrl);
      copyLinkButton.textContent = "Copied";
      setTimeout(() => {
        copyLinkButton.textContent = "Copy link";
      }, 1400);
    } catch {
      copyLinkButton.textContent = "Copy failed";
    }
  });

  callNextButton.addEventListener("click", async () => {
    const nextTicket = [...currentTickets]
      .filter((ticket) => ticket.status === "waiting")
      .sort((a, b) => (a.position || a.ticketNumber || 0) - (b.position || b.ticketNumber || 0))[0];

    if (nextTicket) {
      await updateTicketStatus(nextTicket.ticketId, "called");
    }
  });

  addQuestionRow({
    questionText: "How many pax?",
    questionType: "number",
    isRequired: true,
  });
  addQuestionRow({
    questionText: "Dine in or takeaway?",
    questionType: "text",
    isRequired: true,
  });
  setAuthTab("login");
  renderDashboard();
  loadQueueDashboard();
  refreshTimer = setInterval(loadQueueDashboard, 5000);
  window.addEventListener("beforeunload", () => clearInterval(refreshTimer));
}

function renderQuestionFields(questions) {
  const questionFields = document.getElementById("questionFields");
  questionFields.innerHTML = "";

  questions.forEach((question) => {
    const label = document.createElement("label");
    const inputType = question.questionType === "number" ? "number" : "text";
    label.innerHTML = `
      <span>${escapeHtml(question.questionText)}</span>
      <input
        data-question-id="${escapeHtml(question.questionId)}"
        type="${inputType}"
        ${question.isRequired ? "required" : ""}
      />
    `;
    questionFields.appendChild(label);
  });
}

function collectAnswers() {
  return [...document.querySelectorAll("[data-question-id]")].map((input) => ({
    questionId: Number(input.dataset.questionId),
    answerText: input.value.trim(),
  }));
}

function initCustomerPage() {
  const joinForm = document.getElementById("joinForm");
  if (!joinForm) return;

  const queueCode = getQueueCodeFromUrl();
  const joinPanel = document.getElementById("joinPanel");
  const ticketPanel = document.getElementById("ticketPanel");
  const turnModal = document.getElementById("turnModal");
  const dismissTurnModal = document.getElementById("dismissTurnModal");
  const customerPageTitle = document.getElementById("customerPageTitle");
  const customerPageEyebrow = document.getElementById("customerPageEyebrow");
  const joinHint = document.getElementById("joinHint");
  const unavailableState = document.getElementById("unavailableState");
  let currentQueue = null;
  let currentTicket = null;
  let modalShown = false;
  let pollTimer = null;

  function showUnavailable(message = "This waitlist link is no longer active.") {
    joinPanel.classList.add("hidden");
    ticketPanel.classList.add("hidden");
    unavailableState.classList.remove("hidden");
    customerPageTitle.textContent = "This waitlist is unavailable";
    customerPageEyebrow.textContent = "QFlow";
    setText("unavailableMessage", message);
  }

  function renderQueue() {
    unavailableState.classList.add("hidden");
    customerPageTitle.textContent = `Join ${currentQueue.businessName}`;
    customerPageEyebrow.textContent = currentQueue.queueName;
    joinHint.textContent = `Add your details to join the ${currentQueue.businessName} waitlist.`;
    renderQuestionFields(currentQueue.questions || []);
  }

  function renderTicket(ticket) {
    currentTicket = normalizeTicket(ticket);
    if (!currentTicket) return;

    joinPanel.classList.add("hidden");
    ticketPanel.classList.remove("hidden");
    setText("ticketNumber", ticketNumberLabel(currentTicket.ticketNumber));
    setText("ticketSummary", `${currentQueue?.businessName || "QFlow"} ticket ${ticketNumberLabel(currentTicket.ticketNumber)}.`);
    setText("queuePosition", String(currentTicket.position || 0));
    setText("estimatedWaitMinutes", String(currentTicket.estimatedWaitMinutes || 0));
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

  async function pollTicketStatus() {
    const ticketId = currentTicket?.ticketId || getSavedTicketId(queueCode);
    if (!ticketId) return;

    try {
      const ticket = await requestJson(`/api/tickets/${encodeURIComponent(ticketId)}/status`);
      renderTicket(ticket);
    } catch (error) {
      showUnavailable(error.message);
    }
  }

  async function loadQueue() {
    if (!queueCode) {
      showUnavailable("Open a valid QFlow join link or scan a queue QR code.");
      return;
    }

    try {
      currentQueue = await requestJson(`/api/queues/${encodeURIComponent(queueCode)}`);
      currentQueue.queueCode = currentQueue.queueCode || queueCode;
      renderQueue();

      const savedTicketId = getSavedTicketId(queueCode);
      if (savedTicketId) {
        await pollTicketStatus();
        pollTimer = setInterval(pollTicketStatus, 3000);
      } else {
        joinPanel.classList.remove("hidden");
        ticketPanel.classList.add("hidden");
      }
    } catch (error) {
      showUnavailable(error.message);
    }
  }

  joinForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const customerName = document.getElementById("customerName").value.trim();
    const customerPhone = document.getElementById("customerPhone").value.trim();
    const answers = collectAnswers();
    if (!customerName || !customerPhone) return;

    try {
      const ticket = await requestJson(`/api/queues/${encodeURIComponent(queueCode)}/join`, {
        method: "POST",
        body: {
          customerName,
          customerPhone,
          answers,
        },
      });
      saveTicketId(queueCode, ticket.ticketId);
      joinForm.reset();
      renderTicket(ticket);
      clearInterval(pollTimer);
      pollTimer = setInterval(pollTicketStatus, 3000);
    } catch (error) {
      showUnavailable(error.message);
    }
  });

  dismissTurnModal.addEventListener("click", () => {
    turnModal.classList.add("hidden");
  });

  loadQueue();
  window.addEventListener("beforeunload", () => clearInterval(pollTimer));
}

document.addEventListener("DOMContentLoaded", () => {
  initAdminPage();
  initCustomerPage();
});
