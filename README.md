# Queue System Demo

Simple two-role frontend prototype for a restaurant queue:

- `Admin`: login, show join link / QR code, manage who is next, mark seated.
- `Customer`: open the QR link, enter name + party size, join queue, wait for status update.

## Files

- `index.html`: role selection landing page
- `admin.html`: admin login and queue management
- `customer.html`: customer join page and ticket status page
- `app.js`: shared queue logic using `localStorage`
- `styles.css`: shared UI styling

## How to run

Open `index.html` in a browser, or start a simple static server in this folder:

```bash
python3 -m http.server 8000
```

Then visit:

- `http://localhost:8000/index.html`
- `http://localhost:8000/admin.html`
- `http://localhost:8000/customer.html?shop=main-store`

## Demo admin password

```text
admin123
```

## Demo flow

1. Open `admin.html` and log in.
2. Copy or scan the customer join link / QR code.
3. Open the customer page and submit a name + party size.
4. Back on admin, click `Call next customer`.
5. On customer page, the status refreshes every 3 seconds and shows an "It's your turn" modal.
