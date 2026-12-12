const CACHE_NAME = "wayline-shell-v69";
const APP_SHELL = [
  "./",
  "./index.html",
  "./about.html",
  "./book.html",
  "./contact.html",
  "./routes.html",
  "./signin.html",
  "./booking.html",
  "./privacy-policy.html",
  "./terms-and-conditions.html",
  "./cancellation-policy.html",
  "./style.css",
  "./styles.css",
  "./standalone-pages.css",
  "./config.js",
  "./database.js",
  "./booking-status.js",
  "./route-utils.js",
  "./booking-utils.js",
  "./script.js",
  "./app.js",
  "./site-menu.js",
  "./standalone-pages.js",
  "./booking-lookup.js",
  "./footer.js",
  "./pwa.js",
  "./assets/wayline-splash-reference.png",
  "./assets/wayline-feature-bus.jpg",
  "./assets/wayline-feature-trusted.jpg",
  "./assets/wayline-feature-nationwide.jpg",
  "./assets/wayline-feature-rwanda-routes.webp",
  "./assets/wayline-feature-booking-reference.webp",
  "./assets/wayline-feature-rwanda.jpg",
  "./manifest.webmanifest",
  "./icons/wayline-192.png",
  "./icons/wayline-512.png",
  "./icons/wayline-maskable-512.png",
  "./assets/light-mode-sun.png",
  "./wayline-bus-night.jpg",
  "./images/wayline-bus-bg.png",
  "./images/wayline-bus-thumbnail.png",
  "./wayline-home.css",
  "./wayline-home.js",
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(function (cache) {
        return cache.addAll(APP_SHELL);
      })
      .then(function () {
        return self.skipWaiting();
      }),
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (cacheNames) {
        return Promise.all(
          cacheNames
            .filter(function (cacheName) {
              return (
                cacheName.startsWith("wayline-shell-") &&
                cacheName !== CACHE_NAME
              );
            })
            .map(function (cacheName) {
              return caches.delete(cacheName);
            }),
        );
      })
      .then(function () {
        return self.clients.claim();
      }),
  );
});

self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          if (response.ok) {
            const responseCopy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              return cache.put(request, responseCopy);
            });
          }
          return response;
        })
        .catch(function () {
          return caches
            .match(request, { ignoreSearch: true })
            .then(function (cachedPage) {
              return cachedPage || caches.match("./index.html");
            });
        }),
    );
    return;
  }

  if (
    !["document", "style", "script", "image", "font"].includes(
      request.destination,
    )
  )
    return;

  event.respondWith(
    fetch(request)
      .then(function (response) {
        if (response.ok && response.type === "basic") {
          const responseCopy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            return cache.put(request, responseCopy);
          });
        }
        return response;
      })
      .catch(function () {
        return caches.match(request, { ignoreSearch: true });
      }),
  );
});
