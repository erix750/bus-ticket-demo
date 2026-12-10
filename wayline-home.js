const waylineBuses = [
  {
    name: "Wayline Express",
    route: "Kigali → Musanze",
    departure: "08:00 PM",
    fare: "RWF 7,000",
    image: "./wayline-bus-night.jpg",
  },
  {
    name: "Wayline Premium",
    route: "Kigali → Rubavu",
    departure: "09:30 PM",
    fare: "RWF 9,000",
    image: "./wayline-bus-night.jpg",
  },
  {
    name: "Wayline Comfort",
    route: "Kigali → Huye",
    departure: "10:00 PM",
    fare: "RWF 8,000",
    image: "./wayline-bus-night.jpg",
  },
];

function renderWaylineBuses() {
  const grid = document.querySelector("#availableBusGrid");
  if (!grid) return;
  grid.innerHTML = waylineBuses
    .map(
      (bus, index) =>
        `<article class="bus-card"><div class="bus-thumb"><img src="${bus.image}" alt="${bus.name} bus" width="132" height="114"></div><div class="bus-info"><h3>${bus.name}</h3><p class="route-line"><span class="pin-dot"></span><span>${bus.route}</span></p><p class="time-line"><span class="clock"></span><span>Dep: ${bus.departure}</span></p></div><span class="price-badge">${bus.fare}</span><a class="book-now" href="./booking.html" aria-label="Book ${bus.name}">Book Now</a></article>`,
    )
    .join("");
}

function setupSplash() {
  const splash = document.querySelector("#wlSplash");
  if (!splash) return;
  let seen = false;
  try {
    seen = sessionStorage.getItem("waylineSplashSeen") === "1";
  } catch (error) {}
  if (seen) {
    splash.remove();
    return;
  }
  try {
    sessionStorage.setItem("waylineSplashSeen", "1");
  } catch (error) {}
  const hide = () => splash.classList.add("is-hidden");
  window.setTimeout(hide, 2500);
  window.setTimeout(() => splash.remove(), 3100);
}

function setupNavigation() {
  const toggle = document.querySelector("#wlMenuToggle");
  const nav = document.querySelector("#wlNav");
  toggle?.addEventListener("click", () => {
    const open = nav.classList.toggle("mobile-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  const dropdown = document.querySelector(".wl-dropdown");
  dropdown?.querySelector("button")?.addEventListener("click", (event) => {
    event.preventEvent?.();
    dropdown.classList.toggle("open");
  });
  document.addEventListener("click", (event) => {
    if (dropdown && !dropdown.contains(event.target))
      dropdown.classList.remove("open");
  });
}

renderWaylineBuses();
setupSplash();
setupNavigation();
