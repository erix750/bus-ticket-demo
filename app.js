const buses = {
  express: {
    name: "Wayline Express",
    route: "Kigali → Musanze",
    time: "08:00 PM",
    price: 7000,
  },
  premium: {
    name: "Wayline Premium",
    route: "Kigali → Rubavu",
    time: "09:30 PM",
    price: 9000,
  },
  comfort: {
    name: "Wayline Comfort",
    route: "Kigali → Huye",
    time: "10:00 PM",
    price: 8000,
  },
};

function navMarkup(active) {
  const activeClass = (page) => (active === page ? " active" : "");
  return `
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="index.html" aria-label="Wayline home"><span class="brand-mark" aria-hidden="true"></span><span>WAYLINE</span></a>
      <nav class="main-nav" id="mainNav" aria-label="Main navigation">
        <a class="nav-link${activeClass("home")}" href="index.html">Home</a>
        <div class="nav-dropdown" id="navDropdown">
          <button class="nav-dropdown-button${activeClass("book")}" type="button" id="bookDropdown" aria-expanded="false">Book a Bus <span class="chevron"></span></button>
          <div class="dropdown-menu">
            <a href="book.html?bus=express">Wayline Express</a>
            <a href="book.html?bus=premium">Wayline Premium</a>
            <a href="book.html?bus=comfort">Wayline Comfort</a>
          </div>
        </div>
        <a class="nav-link${activeClass("routes")}" href="routes.html">Routes</a>
        <a class="nav-link${activeClass("about")}" href="about.html">About Us</a>
        <a class="nav-link${activeClass("contact")}" href="contact.html">Contact</a>
      </nav>
      <div class="header-actions"><a class="secondary-button signin-button" href="signin.html"><span class="user-icon" aria-hidden="true"></span><span>Sign In</span></a></div>
      <button class="menu-toggle" id="menuToggle" type="button" aria-label="Open menu" aria-expanded="false"><span></span><span></span><span></span></button>
    </div>
  </header>`;
}

function footerMarkup() {
  return `<footer class="site-footer">Wayline Rwanda · 2026</footer>`;
}

function installWaylineHomepage() {
  if (document.querySelector("[data-wayline-main]")) return;
  document.body.classList.add("wayline-custom");

  document.querySelectorAll("body > *").forEach(function (element) {
    if (
      !element.matches(
        "[data-site-header], [data-site-footer], [data-wayline-main], script",
      )
    ) {
      element.hidden = true;
    }
  });

  const mount = document.createElement("div");
  mount.setAttribute("data-site-header", "");
  document.body.insertBefore(mount, document.body.firstChild);

  const main = document.createElement("main");
  main.className = "home-page";
  main.setAttribute("data-wayline-main", "");
  main.innerHTML = `
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-content"><h1 id="hero-title">All Your Bus Travel<br>Options, <span>In One Place.</span></h1><p>Explore destinations, compare buses, and book your journey with confidence.</p><button class="primary-button" type="button" data-scroll-buses>Explore Available Buses <span aria-hidden="true">&rarr;</span></button></div>
    </section>
    <section class="available-section" id="available-buses" aria-labelledby="available-title"><div class="section-heading"><h2 id="available-title">Available Buses</h2><a class="secondary-button" href="book.html">View All Buses <span aria-hidden="true">&rarr;</span></a></div>
      <div class="bus-grid">
        ${busCard("express")}
        ${busCard("premium")}
        ${busCard("comfort")}
      </div>
    </section>`;
  document.body.appendChild(main);

  const foot = document.createElement("div");
  foot.setAttribute("data-site-footer", "");
  document.body.appendChild(foot);
}

function busCard(key) {
  const bus = buses[key];
  return `<article class="bus-card">
    <div class="bus-thumb"><img src="images/wayline-bus-thumbnail.png" alt="${bus.name} bus"></div>
    <span class="price-badge">RWF ${bus.price.toLocaleString("en-US")}</span>
    <div class="bus-info">
      <h3>${bus.name}</h3>
      <div class="route-line"><span class="pin-dot"></span><span>${bus.route}</span></div>
      <div class="time-line"><span class="clock"></span><span>Dep: ${bus.time}</span></div>
      <button class="dark-button" type="button" data-booking="${key}">Book Now</button>
    </div>
  </article>`;
}

function setupSharedUI() {
  const page = document.body.dataset.page || "home";
  const mount = document.querySelector("[data-site-header]");
  const foot = document.querySelector("[data-site-footer]");
  if (mount) mount.innerHTML = navMarkup(page);
  if (foot) foot.innerHTML = footerMarkup();

  const menu = document.getElementById("menuToggle");
  const nav = document.getElementById("mainNav");
  menu?.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menu.setAttribute("aria-expanded", String(open));
  });

  const dropdown = document.getElementById("navDropdown");
  const dropdownButton = document.getElementById("bookDropdown");
  dropdownButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = dropdown.classList.toggle("open");
    dropdownButton.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", () => {
    dropdown?.classList.remove("open");
    dropdownButton?.setAttribute("aria-expanded", "false");
  });
}

function openBookingModal(busKey) {
  const bus = buses[busKey] || buses.express;
  let modal = document.getElementById("bookingModal");
  if (!modal) {
    modal = document.createElement("dialog");
    modal.id = "bookingModal";
    modal.className = "modal";
    modal.innerHTML = `
      <div class="modal-card">
        <button class="modal-close" type="button" aria-label="Close"><span aria-hidden="true">&times;</span></button>
        <h2>Reserve your seats</h2>
        <div class="booking-summary">
          <div><span>Bus</span><strong id="modalBus"></strong></div>
          <div><span>Route</span><strong id="modalRoute"></strong></div>
          <div><span>Departure</span><strong id="modalTime"></strong></div>
          <div><span>Fare / seat</span><strong id="modalPrice"></strong></div>
        </div>
        <form id="bookingForm">
          <div class="form-grid">
            <div class="field"><label for="bookingName">Full name</label><input id="bookingName" name="name" autocomplete="name" required placeholder="e.g. Aline Uwimana"></div>
            <div class="field"><label for="bookingPhone">Phone number</label><input id="bookingPhone" name="phone" type="tel" autocomplete="tel" required placeholder="+250 788 123 456"></div>
            <div class="field"><label for="bookingDate">Travel date</label><input id="bookingDate" name="date" type="date" required></div>
            <div class="field"><label for="bookingSeats">Number of seats</label><input id="bookingSeats" name="seats" type="number" min="1" max="10" value="1" required></div>
          </div>
          <div class="total-box"><span>Live total price</span><strong id="bookingTotal"></strong></div>
          <p class="form-message" id="bookingMessage" role="status"></p>
          <div class="modal-actions"><button class="secondary-button" type="button" id="cancelBooking">Cancel</button><button class="primary-button" type="submit">Confirm Booking</button></div>
        </form>
      </div>`;
    document.body.appendChild(modal);
  }

  modal.querySelector("#modalBus").textContent = bus.name;
  modal.querySelector("#modalRoute").textContent = bus.route;
  modal.querySelector("#modalTime").textContent = bus.time;
  modal.querySelector("#modalPrice").textContent =
    `RWF ${bus.price.toLocaleString()}`;
  const seats = modal.querySelector("#bookingSeats");
  const date = modal.querySelector("#bookingDate");
  const total = modal.querySelector("#bookingTotal");
  const message = modal.querySelector("#bookingMessage");
  date.min = new Date().toISOString().slice(0, 10);
  date.value = date.value || date.min;
  message.textContent = "";
  const updateTotal = () => {
    total.textContent = `RWF ${(bus.price * Math.max(1, Number(seats.value) || 1)).toLocaleString()}`;
  };
  updateTotal();
  seats.oninput = updateTotal;

  const close = () => modal.close();
  modal.querySelector(".modal-close").onclick = close;
  modal.querySelector("#cancelBooking").onclick = close;
  modal.querySelector("#bookingForm").onsubmit = (event) => {
    event.preventDefault();
    message.textContent = `Booking confirmed. Your seat reservation is saved.`;
  };
  modal.showModal();
}

function setupBookings() {
  document.querySelectorAll("[data-booking]").forEach((button) => {
    button.addEventListener("click", () =>
      openBookingModal(button.dataset.booking),
    );
  });
}

document.addEventListener("DOMContentLoaded", () => {
  installWaylineHomepage();
  setupSharedUI();
  setupBookings();

  document.querySelectorAll("[data-scroll-buses]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventEvent?.();
      document
        .getElementById("available-buses")
        ?.scrollIntoView({ behavior: "smooth" });
    });
  });

  const bookingForm = document.getElementById("standaloneBookingForm");
  if (bookingForm) {
    const key = new URLSearchParams(location.search).get("bus") || "express";
    const busSelect = document.getElementById("busSelect");
    if (buses[key]) busSelect.value = key;
    const seats = document.getElementById("standaloneSeats");
    const date = document.getElementById("standaloneDate");
    date.min = new Date().toISOString().slice(0, 10);
    const update = () => {
      const bus = buses[busSelect.value];
      document.getElementById("standaloneTotal").textContent =
        `RWF ${(bus.price * Math.max(1, Number(seats.value) || 1)).toLocaleString()}`;
      document.getElementById("standaloneSummaryBus").textContent = bus.name;
      document.getElementById("standaloneSummaryRoute").textContent = bus.route;
      document.getElementById("standaloneSummaryTime").textContent = bus.time;
    };
    busSelect.addEventListener("change", update);
    seats.addEventListener("input", update);
    update();
    bookingForm.addEventListener("submit", (event) => {
      event.preventDefault();
      document.getElementById("standaloneMessage").textContent =
        "Booking confirmed! Your seat reservation has been saved.";
    });
  }

  document.querySelectorAll("[data-contact-form]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      form.querySelector(".form-message").textContent =
        "Thank you. Your message has been sent successfully.";
      form.reset();
    });
  });

  const signinForm = document.getElementById("signinForm");
  signinForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const email = document.getElementById("signinEmail");
    const password = document.getElementById("signinPassword");
    const message = document.getElementById("signinMessage");
    if (!email.checkValidity() || password.value.length < 6) {
      message.textContent =
        "Enter a valid email and a password of at least 6 characters.";
      return;
    }
    message.textContent = "Sign-in successful. Welcome back to Wayline!";
  });
});
